// ==========================================================================
// QUEUELESS — OFFICIAL HTTP API CLIENT WITH AUTOMATIC TOKEN REFRESH
// Features:
// 1. Axios client with automatic Bearer token injection.
// 2. Axios Interceptor: On 401 Unauthorized, automatically calls
//    POST /user/refresh, saves the new access_token, and retries the original request!
// 3. Concurrency-safe queue: Prevents multiple simultaneous refresh calls.
// 4. Drop-in authFetch() wrapper for seamless fetch() backwards compatibility.
// ==========================================================================

import axios from "axios";

export const RAW_API_BASE_URL = (
  import.meta.env.VITE_API_URL ||
  import.meta.env.VITE_BACKEND_URL ||
  "https://queueless-backend-b2qh.onrender.com"
).replace(/\/+$/, "");

export const API_BASE_URL = RAW_API_BASE_URL;

/**
 * Rewrites direct backend URLs to the same-origin `/api-proxy` path when
 * running in the browser (Vite dev/preview or Vercel rewrite) to avoid
 * cross-origin preflight failures when backend CORS rules reject localhost.
 */
export function resolveBackendUrl(url) {
  if (typeof url !== "string" || typeof window === "undefined") return url;
  const trimmed = url.trim();
  if (trimmed.startsWith(RAW_API_BASE_URL)) {
    return `/api-proxy${trimmed.slice(RAW_API_BASE_URL.length)}`;
  }
  return trimmed;
}

export const REFRESH_TOKEN_URL =
  import.meta.env.VITE_REFRESH_TOKEN_URL || `${API_BASE_URL}/auth/refresh`;

export function isDemoSessionToken(token) {
  const t = String(token || "").trim();
  return t === "ql_admin_session" || t === "admin_session" || t.startsWith("ql_demo_");
}

/**
 * Retrieve the current access token from storage.
 */
export function getAccessToken() {
  return (
    localStorage.getItem("token") ||
    localStorage.getItem("ql_admin_token") ||
    sessionStorage.getItem("token") ||
    ""
  );
}

/**
 * Retrieve the current refresh token from storage.
 */
export function getRefreshToken() {
  return (
    localStorage.getItem("refresh_token") ||
    sessionStorage.getItem("refresh_token") ||
    ""
  );
}

/**
 * Save new tokens to storage.
 */
export function setTokens({ accessToken, refreshToken }) {
  const isLocalStorage =
    localStorage.getItem("token") !== null ||
    localStorage.getItem("ql_admin_token") !== null ||
    localStorage.getItem("refresh_token") !== null;

  if (accessToken) {
    if (isLocalStorage) {
      localStorage.setItem("token", accessToken);
      if (localStorage.getItem("ql_admin_token")) {
        localStorage.setItem("ql_admin_token", accessToken);
      }
    } else {
      sessionStorage.setItem("token", accessToken);
    }
  }

  if (refreshToken) {
    if (isLocalStorage) {
      localStorage.setItem("refresh_token", refreshToken);
    } else {
      sessionStorage.setItem("refresh_token", refreshToken);
    }
  }
}

export const EMPTY_CUSTOMER_PROFILE = {
  userId: null,
  name: "",
  fullname: "",
  email: "",
  phone: "",
  location: "",
  address: "",
  avatar: null,
  role: "Customer",
  joined_date: null,
  memberSince: "Recently",
  smsAlerts: true,
  whatsappUpdates: true,
  soundAlerts: true,
};

/**
 * Returns true if a non-empty auth token and user record exist in storage.
 */
export function hasCustomerSession() {
  try {
    const token = localStorage.getItem("token") || sessionStorage.getItem("token");
    const userStr = localStorage.getItem("user") || sessionStorage.getItem("user");
    return Boolean(token && userStr);
  } catch {
    return false;
  }
}

/**
 * Clear all authentication tokens on session logout/expiry.
 */
export function clearTokens() {
  localStorage.removeItem("token");
  localStorage.removeItem("ql_admin_token");
  localStorage.removeItem("refresh_token");
  localStorage.removeItem("user");
  localStorage.removeItem("role");
  sessionStorage.removeItem("token");
  sessionStorage.removeItem("refresh_token");
}

/**
 * Clear all customer auth tokens AND personal cached details (profile, tokens,
 * favorites, notifications, avatar, location) so nothing remains after logout.
 */
export function clearCustomerSession() {
  clearTokens();
  localStorage.removeItem("customerAvatar");
  localStorage.removeItem("activeToken");
  localStorage.removeItem("customer_token_history");
  localStorage.removeItem("customer_favorite_shops");
  localStorage.removeItem("customer_notifications");
  localStorage.removeItem("ql_customer_location");
  sessionStorage.clear();
}

/**
 * Core Axios instance
 */
export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
  timeout: 30000,
});

// State for handling concurrent requests during refresh
let isRefreshing = false;
let failedQueue = [];

const processQueue = (error, token = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

/**
 * REQUEST INTERCEPTOR:
 * Automatically injects the latest access token as Bearer authorization header.
 */
apiClient.interceptors.request.use(
  (config) => {
    if (config.url && config.url.startsWith("http")) {
      config.url = resolveBackendUrl(config.url);
    } else if (config.baseURL && config.baseURL.startsWith(RAW_API_BASE_URL)) {
      config.baseURL = resolveBackendUrl(config.baseURL);
    }
    const token = getAccessToken();
    if (
      token &&
      !isDemoSessionToken(token) &&
      !config.headers.Authorization &&
      !config.headers.authorization
    ) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

/**
 * RESPONSE INTERCEPTOR:
 * Catches 401 Unauthorized (15-min token expiration),
 * calls POST /user/refresh behind the scenes, and transparently retries the failed call!
 */
apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    // If no response object or status is not 401, reject normally
    if (!error.response || error.response.status !== 401 || isDemoSessionToken(getAccessToken())) {
      return Promise.reject(error);
    }

    // Do not attempt refresh on auth endpoints to prevent loops
    const requestUrl = originalRequest.url || "";
    if (
      requestUrl.includes("/auth/refresh") ||
      requestUrl.includes("/user/refresh") ||
      requestUrl.includes("/auth/login") ||
      requestUrl.includes("/user/login")
    ) {
      return Promise.reject(error);
    }

    // Do not retry more than once
    if (originalRequest._retry) {
      return Promise.reject(error);
    }

    // If already refreshing, queue this request until the refresh completes
    if (isRefreshing) {
      return new Promise((resolve, reject) => {
        failedQueue.push({ resolve, reject });
      })
        .then((newAccessToken) => {
          originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
          return apiClient(originalRequest);
        })
        .catch((err) => Promise.reject(err));
    }

    originalRequest._retry = true;
    isRefreshing = true;

    const currentRefreshToken = getRefreshToken();

    if (!currentRefreshToken) {
      isRefreshing = false;
      processQueue(new Error("No refresh token available"));
      clearTokens();
      if (!window.location.pathname.includes("/login")) {
        window.location.href = "/login?session_expired=true";
      }
      return Promise.reject(error);
    }

    try {
      // Call POST /auth/refresh directly with plain axios
      const response = await axios.post(
        resolveBackendUrl(REFRESH_TOKEN_URL),
        { refresh_token: currentRefreshToken },
        { headers: { "Content-Type": "application/json" } }
      );

      const data = response.data || {};
      const newAccessToken =
        data.access_token ||
        data.token ||
        data.accessToken ||
        data.data?.access_token ||
        data.data?.token;

      const newRefreshToken =
        data.refresh_token ||
        data.refreshToken ||
        data.data?.refresh_token;

      if (!newAccessToken || data.status === "failed" || data.status === "error") {
        throw new Error(data.message || "No access_token returned by /user/refresh endpoint.");
      }

      // Save refreshed tokens
      setTokens({
        accessToken: newAccessToken,
        refreshToken: newRefreshToken || currentRefreshToken,
      });

      // Update default axios Authorization header
      apiClient.defaults.headers.common["Authorization"] = `Bearer ${newAccessToken}`;

      // Notify and resolve all queued requests with the new token
      processQueue(null, newAccessToken);
      isRefreshing = false;

      // Retry the original request
      originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
      return apiClient(originalRequest);
    } catch (refreshErr) {
      // Refresh token expired or revoked -> user must re-login
      processQueue(refreshErr, null);
      isRefreshing = false;
      clearTokens();

      console.warn("🔒 Session expired. Redirecting to login page...");
      if (!window.location.pathname.includes("/login")) {
        window.location.href = "/login?session_expired=true";
      }
      return Promise.reject(refreshErr);
    }
  }
);

/**
 * Safely write JSON to localStorage without throwing QuotaExceededError.
 * If the payload exceeds storage quota, strips heavy raw/base64 image fields and retries.
 */
export function safeCacheJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    try {
      if (Array.isArray(value)) {
        const slimmed = value.map((item) => {
          if (!item || typeof item !== "object") return item;
          const copy = { ...item };
          delete copy.rawShop;
          delete copy.rawUser;
          delete copy.shopDetails;
          delete copy.parsedShopDetails;
          for (const field of ["image", "avatarImg", "shop_image", "profile_image", "profileimage"]) {
            if (typeof copy[field] === "string" && copy[field].length > 2048) {
              copy[field] = null;
            }
          }
          return copy;
        });
        localStorage.setItem(key, JSON.stringify(slimmed));
        return true;
      }
    } catch {
      // Storage quota completely full or unavailable; skip caching without failing API calls
    }
    return false;
  }
}

export function safeStoreUserRecord(storage, userObj, role) {
  try {
    storage.setItem("user", JSON.stringify(userObj));
  } catch {
    try {
      const slim = { ...userObj };
      delete slim.profile_image;
      delete slim.avatar;
      delete slim.avatarImg;
      storage.setItem("user", JSON.stringify(slim));
    } catch {
      // Ignore storage quota failure
    }
  }
  if (role) {
    try {
      storage.setItem("role", role);
    } catch {
      // Ignore storage quota failure
    }
  }
}

const TRANSIENT_STATUSES = new Set([502, 503, 504]);

export function isNetworkFailure(err) {
  if (!err) return false;
  if (err.name === "AbortError" || err.name === "TypeError") return true;
  const msg = String(err.message || "").toLowerCase();
  return (
    msg.includes("failed to fetch") ||
    msg.includes("network") ||
    msg.includes("load failed") ||
    msg.includes("err_connection") ||
    msg.includes("fetch")
  );
}

export async function fetchWithTimeoutAndRetry(url, options = {}) {
  const targetUrl = resolveBackendUrl(url);
  const method = String(options.method || "GET").toUpperCase();
  const canRetry =
    options.retry !== false && (method === "GET" || method === "HEAD" || options.retry === true);
  const maxAttempts = canRetry ? 3 : 1;
  const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : 35000;

  let lastError = null;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const controller = !options.signal ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const fetchOptions = { ...options };
      delete fetchOptions.retry;
      delete fetchOptions.timeoutMs;
      if (controller) fetchOptions.signal = controller.signal;

      const response = await fetch(targetUrl, fetchOptions);
      if (TRANSIENT_STATUSES.has(response.status) && attempt < maxAttempts - 1) {
        await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
        continue;
      }
      return response;
    } catch (err) {
      lastError = err;
      const shouldRetry =
        attempt < maxAttempts - 1 &&
        isNetworkFailure(err) &&
        !(options.signal && options.signal.aborted);

      // Probe backend root to distinguish offline/cold-start from an endpoint 500/CORS crash
      if (isNetworkFailure(err)) {
        try {
          const healthRes = await fetch(resolveBackendUrl(`${API_BASE_URL}/`), {
            method: "GET",
            mode: "cors",
          });
          if (healthRes.ok) {
            err.isBackendEndpointError = true;
            throw err;
          }
        } catch (probeErr) {
          if (probeErr === err) throw err;
        }
      }

      if (!shouldRetry) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  throw lastError;
}

/**
 * Drop-in wrapper around window.fetch with automatic 401 token refresh
 * and transient cold-start retry for idempotent requests.
 * Allows any fetch() call to automatically benefit from token auto-refresh!
 */
export async function authFetch(url, options = {}) {
  const token = getAccessToken();
  const headers = { ...(options.headers || {}) };

  if (
    token &&
    !isDemoSessionToken(token) &&
    !headers["Authorization"] &&
    !headers["authorization"]
  ) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  let response = await fetchWithTimeoutAndRetry(url, { ...options, headers });

  // Handle 401 token expiration with seamless auto-refresh (skip for local demo tokens)
  if (
    response.status === 401 &&
    !isDemoSessionToken(token) &&
    !url.includes("/auth/refresh") &&
    !url.includes("/user/refresh") &&
    !url.includes("/auth/login") &&
    !url.includes("/user/login")
  ) {
    const refreshToken = getRefreshToken();
    let refreshed = false;

    if (refreshToken) {
      try {
        const refreshRes = await fetchWithTimeoutAndRetry(REFRESH_TOKEN_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refresh_token: refreshToken }),
        });

        const refreshData = await refreshRes.json().catch(() => ({}));
        const newAccessToken =
          refreshData.access_token ||
          refreshData.token ||
          refreshData.accessToken;

        if (
          refreshRes.ok &&
          newAccessToken &&
          refreshData.status !== "failed" &&
          refreshData.status !== "error"
        ) {
          setTokens({
            accessToken: newAccessToken,
            refreshToken: refreshData.refresh_token || refreshToken,
          });

          headers["Authorization"] = `Bearer ${newAccessToken}`;
          // Retry the request with the refreshed token!
          response = await fetchWithTimeoutAndRetry(url, { ...options, headers });
          refreshed = true;
        }
      } catch (err) {
        console.error("Auto-refresh fetch failed:", err);
      }
    }

    if (!refreshed) {
      clearTokens();
      if (!window.location.pathname.includes("/login")) {
        window.location.href = "/login?session_expired=true";
      }
    }
  }

  return response;
}

let openApiPathsCache = null;
let openApiPathsPromise = null;

/**
 * Checks once per browser session whether the live backend OpenAPI spec defines
 * a given HTTP method + path (e.g. ("get", "/users/tokens")), preventing 404/405
 * console noise for upcoming backend routes while auto-enabling them once deployed.
 */
export async function hasBackendEndpoint(method, pathPattern) {
  const m = String(method || "get").toLowerCase();
  const target = String(pathPattern || "").trim();
  if (!target) return false;

  if (!openApiPathsCache) {
    if (!openApiPathsPromise) {
      openApiPathsPromise = fetch(resolveBackendUrl(`${API_BASE_URL}/openapi.json`), { method: "GET" })
        .then((res) => (res.ok ? res.json() : null))
        .then((spec) => {
          openApiPathsCache = spec?.paths && typeof spec.paths === "object" ? spec.paths : {};
          return openApiPathsCache;
        })
        .catch(() => {
          openApiPathsCache = null;
          return null;
        })
        .finally(() => {
          openApiPathsPromise = null;
        });
    }
    await openApiPathsPromise;
  }

  if (!openApiPathsCache) return false;

  if (openApiPathsCache[target]?.[m]) return true;
  const normalizedPrefix = target.replace(/\{[^}]+\}/g, "{");
  return Object.entries(openApiPathsCache).some(([routePath, methods]) => {
    const routeNormalized = routePath.replace(/\{[^}]+\}/g, "{");
    return routeNormalized === normalizedPrefix && Boolean(methods?.[m]);
  });
}

/**
 * Safely converts any FastAPI / backend error payload (string, object, or Pydantic
 * 422 validation array `[{ type, loc, msg, input }]`) into a human-readable string
 * so raw validation objects are never passed directly into React JSX.
 */
export function formatApiError(payload, fallback = "Request failed.") {
  if (payload === null || payload === undefined) return fallback;
  if (typeof payload === "string") {
    return payload.trim() || fallback;
  }
  if (Array.isArray(payload)) {
    const msgs = payload
      .map((item) => {
        if (item === null || item === undefined) return "";
        if (typeof item === "string") return item.trim();
        if (typeof item === "object") {
          const field = Array.isArray(item.loc) ? item.loc[item.loc.length - 1] : "";
          const msg = item.msg || item.message || item.detail || "";
          if (field && msg && field !== "body" && field !== "query") {
            return `${field}: ${msg}`;
          }
          return typeof msg === "string" ? msg : formatApiError(msg, "");
        }
        return String(item);
      })
      .filter(Boolean);
    return msgs.length > 0 ? msgs.join(", ") : fallback;
  }
  if (typeof payload === "object") {
    if (payload.detail !== undefined) return formatApiError(payload.detail, fallback);
    if (payload.message !== undefined) return formatApiError(payload.message, fallback);
    if (payload.error !== undefined) return formatApiError(payload.error, fallback);
    if (payload.msg !== undefined) return formatApiError(payload.msg, fallback);
    return fallback;
  }
  return String(payload) || fallback;
}

export default apiClient;

