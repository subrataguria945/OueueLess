// ==========================================================================
// QUEUELESS — RAZORPAY PAYMENT API & CHECKOUT HELPER (TEST / LIVE SAFE)
// Uses ONLY the public `key_id` returned by POST /payments/create-order.
// Never store or expose RAZORPAY_KEY_SECRET in the frontend.
// ==========================================================================

import { API_BASE_URL, authFetch, formatApiError } from "../apiClient";

const RAZORPAY_SCRIPT_SRC = "https://checkout.razorpay.com/v1/checkout.js";

function unwrapPayload(data) {
  if (data && typeof data === "object" && data.data && typeof data.data === "object") {
    return { ...data, ...data.data };
  }
  return data || {};
}

export function loadRazorpayScript() {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Razorpay Checkout is only available in the browser."));
  }
  if (window.Razorpay) {
    return Promise.resolve(true);
  }
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${RAZORPAY_SCRIPT_SRC}"]`);
    if (existing) {
      const checkTimer = setInterval(() => {
        if (window.Razorpay) {
          clearInterval(checkTimer);
          resolve(true);
        }
      }, 100);
      setTimeout(() => {
        clearInterval(checkTimer);
        if (window.Razorpay) resolve(true);
        else reject(new Error("Unable to load Razorpay Checkout. Please check your internet connection."));
      }, 10000);
      return;
    }

    const script = document.createElement("script");
    script.src = RAZORPAY_SCRIPT_SRC;
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () =>
      reject(new Error("Unable to load Razorpay Checkout script. Please try again."));
    document.head.appendChild(script);
  });
}

/**
 * Step 1: Create a Razorpay order for a booked token.
 * Auth: Bearer token required.
 */
export async function createPaymentOrder(tokenId) {
  const numericId = Number(tokenId);
  if (!Number.isFinite(numericId) || numericId <= 0) {
    throw new Error("Invalid token ID for payment.");
  }
  const res = await authFetch(`${API_BASE_URL}/payments/create-order`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token_id: numericId }),
  });
  const raw = await res.json().catch(() => null);
  if (!res.ok || raw?.status === "failed" || raw?.status === "error") {
    throw new Error(formatApiError(raw, `Could not create payment order (HTTP ${res.status}).`));
  }
  return unwrapPayload(raw);
}

/**
 * Step 2: Verify Razorpay payment signature on the backend.
 */
export async function verifyPaymentSignature({
  razorpay_order_id,
  razorpay_payment_id,
  razorpay_signature,
}) {
  const res = await authFetch(`${API_BASE_URL}/payments/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    }),
  });
  const raw = await res.json().catch(() => null);
  if (!res.ok || raw?.status === "failed" || raw?.status === "error") {
    throw new Error(formatApiError(raw, `Payment verification failed (HTTP ${res.status}).`));
  }
  return unwrapPayload(raw);
}

/**
 * Check payment status for a single token.
 * Returns { is_paid: boolean, payments: Array }
 */
export async function fetchTokenPaymentStatus(tokenId) {
  const numericId = Number(tokenId);
  if (!Number.isFinite(numericId) || numericId <= 0) {
    return { is_paid: false, payments: [] };
  }
  const res = await authFetch(`${API_BASE_URL}/payments/token/${numericId}`, {
    method: "GET",
  });
  const raw = await res.json().catch(() => null);
  if (!res.ok) {
    return { is_paid: false, payments: [] };
  }
  const payload = unwrapPayload(raw);
  return {
    is_paid: Boolean(payload?.is_paid),
    payments: Array.isArray(payload?.payments) ? payload.payments : [],
  };
}

/**
 * Fetch logged-in user's payment history.
 */
export async function fetchMyPayments({ limit = 20, offset = 0 } = {}) {
  const res = await authFetch(
    `${API_BASE_URL}/payments/my?limit=${encodeURIComponent(limit)}&offset=${encodeURIComponent(offset)}`,
    { method: "GET" }
  );
  const raw = await res.json().catch(() => null);
  if (!res.ok || raw?.status === "failed" || raw?.status === "error") {
    throw new Error(formatApiError(raw, `Could not load payment history (HTTP ${res.status}).`));
  }
  const payload = unwrapPayload(raw);
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.payments)
    ? payload.payments
    : Array.isArray(payload?.items)
    ? payload.items
    : [];
  const total = Number.isFinite(Number(payload?.total ?? payload?.total_count))
    ? Number(payload.total ?? payload.total_count)
    : list.length;
  return { payments: list, total };
}

/**
 * Full Razorpay Checkout flow:
 * 1) Ensures checkout.js is loaded
 * 2) Calls POST /payments/create-order
 * 3) Opens Razorpay popup with key_id from backend
 * 4) Verifies payment with POST /payments/verify on success
 */
export async function openRazorpayCheckoutForToken({
  tokenId,
  prefill = {},
  onVerified,
  onFailed,
  onDismiss,
}) {
  await loadRazorpayScript();
  const order = await createPaymentOrder(tokenId);

  if (!order?.key_id || !order?.order_id) {
    throw new Error("Payment order response is missing Razorpay key_id or order_id.");
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const options = {
      key: order.key_id,
      amount: order.amount,
      currency: order.currency || "INR",
      name: order.shop_name || "QueueLess",
      description: `${order.item_name || "Queue Token"}${order.token_str ? ` (${order.token_str})` : ""}`,
      order_id: order.order_id,
      prefill: {
        name: prefill.name || undefined,
        email: prefill.email || undefined,
        contact: prefill.contact || prefill.phone || undefined,
      },
      theme: { color: "#1665d8" },
      modal: {
        ondismiss: () => {
          onDismiss?.();
          finish({ status: "dismissed" });
        },
      },
      handler: async (response) => {
        try {
          const verified = await verifyPaymentSignature({
            razorpay_order_id: response.razorpay_order_id,
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature,
          });
          onVerified?.(verified, order);
          finish({ status: "paid", verified, order });
        } catch (err) {
          onFailed?.(err);
          finish({ status: "error", error: err });
        }
      },
    };

    const rzp = new window.Razorpay(options);
    rzp.on("payment.failed", (resp) => {
      const msg =
        resp?.error?.description ||
        resp?.error?.reason ||
        "Payment failed. Please try again.";
      const err = new Error(msg);
      onFailed?.(err);
      finish({ status: "failed", error: err });
    });
    rzp.open();
  });
}
