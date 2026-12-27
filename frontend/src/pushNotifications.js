// ==========================================================================
// QUEUELESS — WEB PUSH NOTIFICATIONS HELPER
// Registers /sw.js and syncs push subscription with backend:
// - POST   /users/push/subscribe  (on login if granted, or "Allow Notifications")
// - DELETE /users/push/subscribe  (on logout, before clearing auth tokens)
// ==========================================================================

import { API_BASE_URL, authFetch, formatApiError, getAccessToken } from "./apiClient";

const VAPID_PUBLIC_KEY = String(import.meta.env.VITE_VAPID_PUBLIC_KEY || "").trim();
const PUSH_ENDPOINT_STORAGE_KEY = "ql_push_endpoint";
const PUSH_SUBSCRIBE_URL = `${API_BASE_URL}/users/push/subscribe`;

export function isPushSupported() {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export function getNotificationPermission() {
  if (!isPushSupported()) return "unsupported";
  return Notification.permission;
}

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function registerPushServiceWorker() {
  if (!isPushSupported()) return null;
  const existing = await navigator.serviceWorker.getRegistration("/sw.js");
  if (!existing) {
    await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  }
  return navigator.serviceWorker.ready;
}

/**
 * Subscribe the current browser to Web Push and register it with the backend.
 * - Pass { requestPermission: true } from a user click ("Allow Notifications").
 * - Pass { requestPermission: false } on automatic Login sync (no unsolicited prompt).
 */
export async function subscribeToPushNotifications({ requestPermission = false } = {}) {
  if (!isPushSupported()) {
    return { ok: false, reason: "unsupported", message: "Push notifications are not supported in this browser." };
  }
  if (!VAPID_PUBLIC_KEY) {
    return { ok: false, reason: "missing_vapid", message: "VAPID public key is not configured." };
  }
  if (!getAccessToken()) {
    return { ok: false, reason: "unauthenticated", message: "Please log in to enable notifications." };
  }

  let permission = Notification.permission;
  if (permission === "default") {
    if (!requestPermission) {
      return { ok: false, reason: "permission_needed", message: "Notification permission not granted yet." };
    }
    permission = await Notification.requestPermission();
  }

  if (permission !== "granted") {
    return {
      ok: false,
      reason: "denied",
      message: "Notifications are blocked. Please allow them in your browser settings.",
    };
  }

  const registration = await registerPushServiceWorker();
  if (!registration) {
    return { ok: false, reason: "sw_failed", message: "Could not register notification service worker." };
  }

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
    });
  }

  const subJson = typeof subscription.toJSON === "function" ? subscription.toJSON() : null;
  const endpoint = subJson?.endpoint || subscription.endpoint;
  const p256dh = subJson?.keys?.p256dh;
  const auth = subJson?.keys?.auth;

  if (!endpoint || !p256dh || !auth) {
    return { ok: false, reason: "invalid_subscription", message: "Could not read browser push subscription keys." };
  }

  const res = await authFetch(PUSH_SUBSCRIBE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    timeoutMs: 8000,
    retry: false,
    body: JSON.stringify({
      endpoint,
      keys: { p256dh, auth },
    }),
  });

  const data = await res.json().catch(() => null);
  if (!res.ok || data?.status === "failed" || data?.status === "error") {
    throw new Error(formatApiError(data, `Failed to enable push notifications (HTTP ${res.status}).`));
  }

  try {
    localStorage.setItem(PUSH_ENDPOINT_STORAGE_KEY, endpoint);
  } catch {
    // Ignore storage errors
  }

  return { ok: true, endpoint, subscription, data };
}

/**
 * Unsubscribe the current browser from Web Push on the backend and locally.
 * Safe to call during logout — never throws and never blocks logout.
 */
export async function unsubscribeFromPushNotifications() {
  let endpoint = "";
  let subscription = null;

  try {
    if (isPushSupported()) {
      const registration = await navigator.serviceWorker.getRegistration("/sw.js");
      if (registration) {
        subscription = await registration.pushManager.getSubscription();
        endpoint = subscription?.endpoint || "";
      }
    }
  } catch {
    // Ignore service worker lookup errors
  }

  if (!endpoint) {
    try {
      endpoint = localStorage.getItem(PUSH_ENDPOINT_STORAGE_KEY) || "";
    } catch {
      endpoint = "";
    }
  }

  if (endpoint && getAccessToken()) {
    try {
      await authFetch(PUSH_SUBSCRIBE_URL, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        timeoutMs: 4000,
        retry: false,
        body: JSON.stringify({ endpoint }),
      });
    } catch {
      // Never block logout if backend/network fails
    }
  }

  if (subscription) {
    try {
      await subscription.unsubscribe();
    } catch {
      // Ignore browser unsubscribe errors
    }
  }

  try {
    localStorage.removeItem(PUSH_ENDPOINT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
