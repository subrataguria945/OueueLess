import { useEffect, useState } from "react";
import { fetchTokenPaymentStatus, openRazorpayCheckoutForToken } from "./razorpayApi";

/**
 * Reusable "Pay Now" button / "✓ Paid" badge backed by Razorpay + backend verification.
 * Checks GET /payments/token/{token_id} automatically on mount when tokenId is valid.
 */
export function PayTokenButton({
  tokenId,
  amount = null,
  prefill = {},
  initialIsPaid = false,
  className = "",
  style = undefined,
  compact = false,
  onPaid,
  onError,
}) {
  const [isPaid, setIsPaid] = useState(Boolean(initialIsPaid));
  const [isChecking, setIsChecking] = useState(false);
  const [isPaying, setIsPaying] = useState(false);
  const [localError, setLocalError] = useState("");

  useEffect(() => {
    setIsPaid(Boolean(initialIsPaid));
  }, [initialIsPaid, tokenId]);

  useEffect(() => {
    const numericId = Number(tokenId);
    if (!Number.isFinite(numericId) || numericId <= 0 || initialIsPaid) return undefined;

    let active = true;
    setIsChecking(true);
    fetchTokenPaymentStatus(numericId)
      .then((res) => {
        if (!active) return;
        if (res?.is_paid) setIsPaid(true);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setIsChecking(false);
      });

    return () => {
      active = false;
    };
  }, [tokenId, initialIsPaid]);

  const numericId = Number(tokenId);
  if (!Number.isFinite(numericId) || numericId <= 0) {
    return null;
  }

  if (isPaid) {
    return (
      <span
        className={className}
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          gap: "5px",
          padding: compact ? "5px 10px" : "9px 16px",
          borderRadius: compact ? "999px" : "10px",
          fontSize: compact ? "11.5px" : "13.5px",
          fontWeight: 700,
          background: "rgba(22, 163, 74, 0.14)",
          border: "1px solid rgba(22, 163, 74, 0.35)",
          color: "#15803d",
          whiteSpace: "nowrap",
          ...style,
        }}
      >
        ✓ Paid
      </span>
    );
  }

  const parsedAmount = Number(amount);
  const hasPositiveAmount = Number.isFinite(parsedAmount) && parsedAmount > 0;
  const label = isPaying
    ? "Opening..."
    : isChecking
    ? "Checking..."
    : hasPositiveAmount
    ? `Pay Now • ₹${parsedAmount.toLocaleString("en-IN")}`
    : "Pay Now";

  const handlePayClick = async (e) => {
    e?.stopPropagation?.();
    if (isPaying || isChecking) return;
    setLocalError("");
    setIsPaying(true);
    try {
      await openRazorpayCheckoutForToken({
        tokenId: numericId,
        prefill,
        onVerified: (verified, order) => {
          setIsPaid(true);
          onPaid?.(verified, order);
        },
        onFailed: (err) => {
          const msg = err?.message || "Payment failed. Please try again.";
          setLocalError(msg);
          onError?.(msg);
        },
      });
    } catch (err) {
      const msg = err?.message || "Could not start payment. Please try again.";
      setLocalError(msg);
      onError?.(msg);
    } finally {
      setIsPaying(false);
    }
  };

  return (
    <div style={{ display: compact ? "inline-flex" : "flex", flexDirection: "column", gap: "4px", width: compact ? "auto" : "100%" }}>
      <button
        type="button"
        className={className}
        disabled={isPaying || isChecking}
        onClick={handlePayClick}
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          gap: "6px",
          padding: compact ? "6px 12px" : "11px 16px",
          borderRadius: compact ? "8px" : "10px",
          fontSize: compact ? "12px" : "14px",
          fontWeight: 700,
          background: "#4f46e5",
          border: "1px solid #4338ca",
          color: "#ffffff",
          cursor: isPaying || isChecking ? "wait" : "pointer",
          whiteSpace: "nowrap",
          width: compact ? "auto" : "100%",
          ...style,
        }}
      >
        <span>{label}</span>
      </button>
      {localError && !compact && (
        <span style={{ fontSize: "12px", color: "#dc2626", textAlign: "center" }}>
          {localError}
        </span>
      )}
    </div>
  );
}
