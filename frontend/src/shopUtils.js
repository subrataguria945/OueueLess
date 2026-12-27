import { authFetch, fetchWithTimeoutAndRetry, formatApiError, safeCacheJson } from "./apiClient";
import { parseWktPoint, isValidLatLng } from "./locationUtils";

const API_BASE = (
  import.meta.env.VITE_API_URL ||
  import.meta.env.VITE_BACKEND_URL ||
  "https://queueless-backend-b2qh.onrender.com"
).replace(/\/+$/, "");

/**
 * Resolves a real shop image URL or base64 data URI from backend or cached shop objects.
 */
export function resolveShopImage(s) {
  if (!s) return null;
  const raw =
    s.shop_image ||
    s.rawShop?.shop_image ||
    s.shopImage ||
    s.profile_image ||
    s.rawShop?.profile_image ||
    s.logo ||
    s.rawShop?.logo ||
    s.image ||
    s.rawShop?.image ||
    null;

  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes("photo-1555396273-367ea4eb4db5")) return null;

  // Handle raw base64 strings missing data URI prefix
  if (!trimmed.startsWith("http") && !trimmed.startsWith("data:") && !trimmed.startsWith("/") && /^[A-Za-z0-9+/=]{60,}$/.test(trimmed)) {
    return `data:image/jpeg;base64,${trimmed}`;
  }

  // Handle relative paths returned by backend
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return `${API_BASE}${trimmed}`;
  }

  return trimmed;
}

/**
 * Derives a category emoji fallback icon when a shop has no custom image.
 */
export function getCategoryIcon(category) {
  const c = String(category || "").toLowerCase();
  if (c.includes("health") || c.includes("clinic") || c.includes("dental")) return "🏥";
  if (c.includes("salon") || c.includes("spa")) return "✂️";
  if (c.includes("dine") || c.includes("cafe") || c.includes("food")) return "☕";
  if (c.includes("bank")) return "🏦";
  if (c.includes("retail") || c.includes("market")) return "🛍️";
  return "🏪";
}

/**
 * Normalizes a shop record from either the FastAPI backend or cached localStorage.
 */
export function normalizeCustomerShop(s) {
  const cat = s.categoryLabel || s.category || "General";
  const isOpen =
    s.is_open !== undefined
      ? Boolean(s.is_open)
      : s.is_queue_open !== undefined && s.is_queue_open !== null
      ? Boolean(s.is_queue_open)
      : s.isOpen !== undefined
      ? Boolean(s.isOpen)
      : s.openStatus !== undefined
      ? s.openStatus === "Open"
      : s.status === "Closed" || s.status === "closed"
      ? false
      : true;

  const wktCoords =
    parseWktPoint(s.location) ||
    parseWktPoint(s.geo_location) ||
    parseWktPoint(s.coordinates) ||
    parseWktPoint(s.rawShop?.location) ||
    parseWktPoint(s.rawShop?.geo_location);

  const addressParts = [s.address, s.city, s.state].filter(
    (part) => part && typeof part !== "object" && String(part).trim() && String(part).trim() !== "N/A"
  );
  const rawLocationText =
    typeof s.location === "string" && !parseWktPoint(s.location)
      ? s.location.trim()
      : "";
  const displayLocation =
    rawLocationText
      ? rawLocationText
      : addressParts.length > 0
      ? Array.from(new Set(addressParts.map((p) => String(p).trim()))).join(", ")
      : "Store Location";

  const sourceRaw = s.rawShop || s;
  const rawLat =
    sourceRaw.latitude ?? sourceRaw.lat ?? wktCoords?.latitude ?? s.latitude ?? s.lat ?? null;
  const rawLng =
    sourceRaw.longitude ?? sourceRaw.lng ?? sourceRaw.lon ?? wktCoords?.longitude ?? s.longitude ?? s.lng ?? s.lon ?? null;
  const hasRealCoords = isValidLatLng(rawLat, rawLng);
  const parsedLat = hasRealCoords ? Number(rawLat) : null;
  const parsedLng = hasRealCoords ? Number(rawLng) : null;

  const rawDist = s.distance_km ?? s.distance ?? s.distanceKm ?? sourceRaw.distance_km ?? null;
  const parsedDist =
    rawDist !== null && rawDist !== undefined && String(rawDist).trim() !== "" && Number.isFinite(Number(rawDist))
      ? Number(rawDist)
      : null;

  const rawWait = s.average_wait_time ?? s.est_wait_mins;
  const parsedWait = Number(rawWait);
  const resolvedEstWait =
    Number.isFinite(parsedWait) && parsedWait > 0
      ? `${parsedWait} mins`
      : s.estWait || s.avgWaitTime || "--";

  const rawServices = Array.isArray(s.services) ? s.services : [];
  const serviceNames = rawServices
    .map((srv) =>
      typeof srv === "string"
        ? srv
        : srv?.service_name || srv?.name || srv?.title || ""
    )
    .filter(Boolean);

  return {
    id: s.shop_id || s.id,
    name: s.shop_name || s.name || "Store Counter",
    description: s.description || s.rawShop?.description || "",
    category: String(cat).toLowerCase(),
    categoryLabel: cat,
    location: displayLocation,
    city: s.city || s.rawShop?.city || "",
    state: s.state || s.rawShop?.state || "",
    pincode: s.pincode || s.rawShop?.pincode || "",
    latitude: parsedLat,
    longitude: parsedLng,
    distanceKm: parsedDist,
    currentToken: s.current_token || s.currentToken || "--",
    currentServing: s.current_serving || s.currentServing || "--",
    estWait: resolvedEstWait,
    peopleInQueue: s.waiting_count ?? s.peopleInQueue ?? s.waitingCount ?? 0,
    status: isOpen ? "open" : "closed",
    statusLabel: isOpen ? "Queue Active" : "Closed",
    icon: s.icon || getCategoryIcon(cat),
    image: resolveShopImage(s),
    counters:
      Array.isArray(s.counters) && s.counters.length > 0
        ? s.counters
        : ["Main Counter #01"],
    services: serviceNames.length > 0 ? serviceNames : ["General Service"],
    rawServices,
    serviceId: s.service_id ?? s.rawShop?.service_id ?? null,
    rating: s.rating || null,
    rawShop: s.rawShop || s,
  };
}

/**
 * Loads non-demo cached shops from localStorage if present.
 */
export function loadCachedCustomerShops() {
  try {
    const adminRaw = localStorage.getItem("ql_admin_shops_list");
    const customerRaw = localStorage.getItem("ql_shops");
    const adminList = adminRaw ? JSON.parse(adminRaw) : [];
    const customerList = customerRaw ? JSON.parse(customerRaw) : [];

    const source =
      Array.isArray(customerList) && customerList.length > 0
        ? customerList
        : Array.isArray(adminList)
        ? adminList
        : [];

    if (Array.isArray(source) && source.length > 0) {
      const adminById = new Map(
        (Array.isArray(adminList) ? adminList : []).map((a) => [
          String(a?.shop_id || a?.id || ""),
          a,
        ])
      );

      return source
        .filter(
          (s) =>
            s &&
            !String(s.name || s.shop_name || "")
              .toLowerCase()
              .includes("demo")
        )
        .map((s) => {
          const normalized = normalizeCustomerShop(s.rawShop || s);
          if (!normalized.image) {
            const match = adminById.get(String(normalized.id || ""));
            const fallbackImg = resolveShopImage(match);
            if (fallbackImg) normalized.image = fallbackImg;
          }
          return normalized;
        });
    }
  } catch {
    // Ignore malformed localStorage cache
  }
  return [];
}

function getOptionalAuthHeaders() {
  const token =
    localStorage.getItem("token") ||
    localStorage.getItem("ql_admin_token") ||
    sessionStorage.getItem("token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function extractNormalizedCustomerShops(data) {
  const rawList = Array.isArray(data)
    ? data
    : Array.isArray(data?.shops)
    ? data.shops
    : Array.isArray(data?.data)
    ? data.data
    : [];

  return rawList
    .filter(
      (s) =>
        s &&
        !String(s.name || s.shop_name || "")
          .toLowerCase()
          .includes("demo")
    )
    .map(normalizeCustomerShop);
}

/**
 * Extracts a clean city label for a shop record.
 */
export function getShopCityLabel(s) {
  const direct = String(s?.city || s?.rawShop?.city || "").trim();
  if (direct && direct !== "N/A") return direct;
  const parts = String(s?.location || "")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 2) return parts[parts.length - 2];
  return parts[0] || "";
}

let preloadedShopsData = null;
let preloadShopsPromise = null;
let preloadSettled = false;

/**
 * Fetches live registered shops from the backend API.
 */
export async function fetchCustomerShops() {
  const res = await fetchWithTimeoutAndRetry(
    `${API_BASE}/shops/search?location=&search=`,
    { headers: getOptionalAuthHeaders() }
  );
  if (!res.ok) return null;

  const data = await res.json();
  const normalized = extractNormalizedCustomerShops(data);
  if (Array.isArray(normalized) && normalized.length > 0) {
    preloadedShopsData = normalized;
    preloadSettled = true;
    safeCacheJson("ql_shops", normalized);
  }
  return normalized;
}

/**
 * Starts eager background preload of shops at app startup (deduplicated across callers).
 */
export function preloadCustomerShops({ timeoutMs = 9000 } = {}) {
  if (preloadSettled && Array.isArray(preloadedShopsData)) {
    return Promise.resolve(preloadedShopsData);
  }
  if (!preloadShopsPromise) {
    preloadShopsPromise = fetchCustomerShops()
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) {
          preloadedShopsData = list;
        }
        preloadSettled = true;
        return preloadedShopsData || loadCachedCustomerShops();
      })
      .catch(() => {
        preloadSettled = true;
        return loadCachedCustomerShops();
      });
  }

  return Promise.race([
    preloadShopsPromise,
    new Promise((resolve) => {
      setTimeout(() => {
        preloadSettled = true;
        resolve(preloadedShopsData || loadCachedCustomerShops());
      }, timeoutMs);
    }),
  ]);
}

export function getPreloadedCustomerShops() {
  return preloadedShopsData;
}

export function isCustomerShopsPreloadDone() {
  return preloadSettled;
}

/**
 * Queries live shops using GET /shops/search?location=...&search=...
 */
export async function searchCustomerShops({ location = "", search = "" } = {}) {
  const params = new URLSearchParams({
    location: String(location || "").trim(),
    search: String(search || "").trim(),
  });
  const res = await fetchWithTimeoutAndRetry(
    `${API_BASE}/shops/search?${params.toString()}`,
    { headers: getOptionalAuthHeaders() }
  );
  if (!res.ok) return null;

  const data = await res.json().catch(() => null);
  return data ? extractNormalizedCustomerShops(data) : null;
}

/**
 * Fetches nearest shops ordered by distance from GET /shops/nearby.
 */
export async function fetchNearbyShops({
  latitude,
  longitude,
  radiusKm = null,
  search = "",
  limit = 50,
  offset = 0,
} = {}) {
  const latNum = Number(latitude);
  const lngNum = Number(longitude);
  if (
    !Number.isFinite(latNum) ||
    !Number.isFinite(lngNum) ||
    latNum < -90 ||
    latNum > 90 ||
    lngNum < -180 ||
    lngNum > 180
  ) {
    return null;
  }

  const params = new URLSearchParams({
    latitude: String(latNum),
    longitude: String(lngNum),
    limit: String(Math.min(100, Math.max(1, Number(limit) || 50))),
    offset: String(Math.max(0, Number(offset) || 0)),
  });
  if (radiusKm !== null && radiusKm !== undefined && Number(radiusKm) > 0) {
    params.set("radius_km", String(Number(radiusKm)));
  }
  const cleanSearch = String(search || "").trim();
  if (cleanSearch) {
    params.set("search", cleanSearch.slice(0, 120));
  }

  const res = await fetchWithTimeoutAndRetry(
    `${API_BASE}/shops/nearby?${params.toString()}`,
    { headers: getOptionalAuthHeaders() }
  );
  if (!res.ok) return null;

  const data = await res.json().catch(() => null);
  return data ? extractNormalizedCustomerShops(data) : null;
}

/**
 * Fetches active shops matching a postal pincode from GET /shops/activeshops-by-pincode.
 */
export async function fetchActiveShopsByPincode(pincode) {
  const cleanPin = String(pincode || "").trim();
  if (!cleanPin) return [];

  try {
    const res = await fetchWithTimeoutAndRetry(
      `${API_BASE}/shops/activeshops-by-pincode?pincode=${encodeURIComponent(cleanPin)}`,
      { headers: getOptionalAuthHeaders() }
    );
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    return data ? extractNormalizedCustomerShops(data) : null;
  } catch {
    return null;
  }
}

/**
 * Returns today's local date in YYYY-MM-DD format.
 */
export function getTodayIsoDate() {
  return new Date().toLocaleDateString("en-CA");
}

/**
 * Returns today's UTC date in YYYY-MM-DD format.
 */
export function getUtcIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Returns the default from_date for live shop queues.
 * When local time is ahead of UTC (e.g. 00:00–05:30 IST), uses the earlier UTC date
 * so tokens written with server UTC dates remain visible right after local midnight.
 */
export function getQueueDefaultFromDate() {
  const local = getTodayIsoDate();
  const utc = getUtcIsoDate();
  return utc < local ? utc : local;
}

/**
 * Returns the default to_date (local date + daysAhead) so today's IST tokens
 * and upcoming slot bookings are included automatically in live queues.
 */
export function getQueueDefaultToDate(daysAhead = 7) {
  const base = new Date();
  base.setDate(base.getDate() + Math.max(0, Number(daysAhead) || 0));
  return base.toLocaleDateString("en-CA");
}

function normalizeTokenStatusLabel(rawStatus) {
  const s = String(rawStatus || "Waiting").trim().toUpperCase();
  if (["SERVING", "CALLED", "IN_PROGRESS", "ACTIVE"].includes(s)) return "Serving";
  if (["ON_HOLD", "ON HOLD", "HOLD", "HELD"].includes(s)) return "On Hold";
  if (["COMPLETED", "DONE", "SERVED"].includes(s)) return "Completed";
  if (["CANCELLED", "CANCELED", "SKIPPED", "NO_SHOW", "REJECTED"].includes(s)) {
    return "Cancelled";
  }
  return "Waiting";
}

/**
 * Normalizes a backend token item from GET /shops/{shop_id}/tokens into a shared
 * object shape compatible with both Owner and Admin Queue views.
 */
export function normalizeShopToken(raw) {
  if (!raw || typeof raw !== "object") return null;

  const id = raw.token_id ?? raw.id ?? raw.booking_id ?? raw.tokenid ?? raw.called_token_id;
  const tokenNumber =
    raw.token_number ||
    raw.tokenNumber ||
    raw.called_token_number ||
    raw.token_code ||
    raw.token ||
    (id !== undefined ? `#${id}` : "--");

  const customerName =
    raw.customer_name ||
    raw.customerName ||
    raw.guest_name ||
    raw.guestName ||
    raw.fullname ||
    raw.full_name ||
    raw.user_name ||
    raw.name ||
    "Customer";

  const phone = raw.phone || raw.customer_phone || raw.guest_phone || raw.guestPhone || raw.mobile || "—";
  const service =
    raw.service_name ||
    raw.serviceName ||
    raw.service ||
    raw.service_type ||
    "General Service";
  const counter = raw.counter_name || raw.counter || "Any Counter";
  const status = normalizeTokenStatusLabel(raw.status ?? raw.token_status);

  const createdRaw =
    raw.created_at ||
    raw.issue_time ||
    raw.issued_at ||
    raw.booked_at ||
    raw.booking_time ||
    raw.token_time ||
    null;

  let issuedTime = "--";
  if (createdRaw) {
    const parsed = new Date(createdRaw);
    if (!Number.isNaN(parsed.getTime())) {
      issuedTime = parsed.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
    } else if (typeof createdRaw === "string") {
      issuedTime = createdRaw;
    }
  }

  const rawWait =
    raw.est_wait_mins ??
    raw.estimated_wait_mins ??
    raw.estimated_service_minutes ??
    raw.wait_mins;
  const parsedWait = Number(rawWait);
  const wait =
    Number.isFinite(parsedWait) && parsedWait > 0
      ? `${parsedWait} mins`
      : raw.est_wait || raw.wait || "--";

  return {
    id: id ?? tokenNumber,
    tokenNumber,
    token: tokenNumber,
    customerName,
    name: customerName,
    phone,
    service,
    counter,
    status,
    issuedAt: issuedTime,
    time: issuedTime,
    wait,
    bookingDate: raw.booking_date || raw.date || "",
    slotStartTime: raw.slot_start_time || "",
    createdAt: createdRaw || "",
    rawToken: raw,
    isServerRecord: true,
  };
}

/**
 * Fetches tokens for a given shop from GET /shops/{shop_id}/tokens.
 * Requires `from_date` (YYYY-MM-DD) and supports optional `to_date` (YYYY-MM-DD).
 */
export async function fetchShopTokensFromApi(shopId, { fromDate, toDate } = {}) {
  if (!shopId) {
    return { ok: false, tokens: [], error: "Invalid shop ID." };
  }

  const resolvedFrom = String(fromDate || getQueueDefaultFromDate()).trim();
  const defaultTo = getQueueDefaultToDate(7);
  const resolvedTo = String(toDate || "").trim() || (defaultTo < resolvedFrom ? resolvedFrom : defaultTo);
  const params = new URLSearchParams({
    from_date: resolvedFrom,
    to_date: resolvedTo < resolvedFrom ? resolvedFrom : resolvedTo,
  });

  try {
    const res = await authFetch(
      `${API_BASE}/shops/${shopId}/tokens?${params.toString()}`,
      { method: "GET" }
    );
    const data = await res.json().catch(() => null);

    if (!res.ok || data?.status === "failed") {
      return {
        ok: false,
        status: res.status,
        tokens: [],
        error: formatApiError(
          data,
          `Unable to load tokens (HTTP ${res.status}).`
        ),
      };
    }

    const rawList = Array.isArray(data)
      ? data
      : Array.isArray(data?.tokens)
      ? data.tokens
      : Array.isArray(data?.items)
      ? data.items
      : Array.isArray(data?.queue)
      ? data.queue
      : Array.isArray(data?.shop_tokens)
      ? data.shop_tokens
      : Array.isArray(data?.results)
      ? data.results
      : Array.isArray(data?.records)
      ? data.records
      : Array.isArray(data?.data)
      ? data.data
      : Array.isArray(data?.data?.tokens)
      ? data.data.tokens
      : Array.isArray(data?.data?.items)
      ? data.data.items
      : Array.isArray(data?.data?.queue)
      ? data.data.queue
      : [];

    return {
      ok: true,
      tokens: rawList.map(normalizeShopToken).filter(Boolean),
      error: null,
      raw: data,
    };
  } catch (err) {
    return {
      ok: false,
      tokens: [],
      error: err?.message || "Failed to fetch shop tokens.",
    };
  }
}

/**
 * Normalizes a counter record returned by GET /shops/{shop_id}/counters.
 */
export function normalizeShopCounter(raw) {
  if (!raw || typeof raw !== "object") return null;
  const counterId = raw.counter_id ?? raw.counterid ?? raw.id;
  if (counterId === undefined || counterId === null) return null;

  const counterName =
    raw.counter_name ||
    raw.counterName ||
    raw.name ||
    (raw.counter_number !== undefined ? `Counter #${raw.counter_number}` : `Counter #${counterId}`);

  const rawStaffId =
    raw.staff_id ??
    raw.staffid ??
    raw.assigned_staff_id ??
    raw.current_staff_id ??
    raw.operator_id ??
    raw.staff_user_id ??
    raw.user_id ??
    raw.staff?.staff_id ??
    raw.staff?.user_id ??
    raw.staff?.id ??
    null;

  const staffIdNum =
    rawStaffId !== null && rawStaffId !== undefined && Number(rawStaffId) > 0
      ? Number(rawStaffId)
      : null;

  const rawStaffName =
    raw.staff_name ||
    raw.staffName ||
    raw.assigned_staff_name ||
    raw.operator_name ||
    raw.staff_fullname ||
    raw.fullname ||
    raw.staff?.fullname ||
    raw.staff?.full_name ||
    raw.staff?.name ||
    null;

  const staffName =
    rawStaffName && String(rawStaffName).trim() && String(rawStaffName).trim().toLowerCase() !== "none"
      ? String(rawStaffName).trim()
      : null;

  const statusText = String(raw.status ?? raw.counter_status ?? "").trim().toUpperCase();
  const isOpen =
    raw.is_open !== undefined && raw.is_open !== null
      ? Boolean(raw.is_open)
      : raw.is_active !== undefined && raw.is_active !== null
      ? Boolean(raw.is_active)
      : statusText !== "CLOSED" && statusText !== "INACTIVE";

  const isOccupied = Boolean(staffIdNum || staffName);

  return {
    id: Number(counterId),
    counterId: Number(counterId),
    name: String(counterName).trim(),
    staffId: staffIdNum,
    staffUserId:
      raw.staff_user_id !== undefined && raw.staff_user_id !== null
        ? Number(raw.staff_user_id)
        : raw.user_id !== undefined && raw.user_id !== null
        ? Number(raw.user_id)
        : staffIdNum,
    staffName,
    staffEmail: raw.staff_email || raw.staff?.email || null,
    isOpen,
    status: statusText || (isOpen ? "OPEN" : "CLOSED"),
    isOccupied,
    currentToken: raw.current_token || raw.serving_token || raw.token_number || null,
    rawCounter: raw,
  };
}

/**
 * Fetches counters for a shop from GET /shops/{shop_id}/counters.
 */
export async function fetchShopCountersFromApi(shopId) {
  if (!shopId) {
    return { ok: false, counters: [], error: "Invalid shop ID." };
  }

  try {
    const res = await authFetch(`${API_BASE}/shops/${shopId}/counters`, {
      method: "GET",
    });
    const data = await res.json().catch(() => null);

    if (!res.ok || data?.status === "failed") {
      return {
        ok: false,
        status: res.status,
        counters: [],
        error: formatApiError(data, `Unable to load counters (HTTP ${res.status}).`),
      };
    }

    const rawList = Array.isArray(data)
      ? data
      : Array.isArray(data?.counters)
      ? data.counters
      : Array.isArray(data?.data)
      ? data.data
      : Array.isArray(data?.items)
      ? data.items
      : [];

    return {
      ok: true,
      counters: rawList.map(normalizeShopCounter).filter(Boolean),
      error: null,
      raw: data,
    };
  } catch (err) {
    return {
      ok: false,
      counters: [],
      error: err?.message || "Failed to fetch shop counters.",
    };
  }
}

/**
 * Updates a counter via PATCH /shops/{shop_id}/counters/{counter_id}.
 * Supported actions: JOIN, LEAVE, ASSIGN, OPEN, CLOSE.
 */
export async function updateShopCounterInApi(shopId, counterId, { action, staffId = null } = {}) {
  if (!shopId || !counterId) {
    return { ok: false, error: "Shop ID and Counter ID are required." };
  }

  const normalizedAction = String(action || "").trim().toUpperCase();
  if (!["JOIN", "LEAVE", "ASSIGN", "OPEN", "CLOSE"].includes(normalizedAction)) {
    return { ok: false, error: "Invalid counter action." };
  }

  try {
    const body = {
      action: normalizedAction,
      staff_id: staffId !== null && staffId !== undefined && Number(staffId) > 0 ? Number(staffId) : null,
    };

    const res = await authFetch(`${API_BASE}/shops/${shopId}/counters/${counterId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => null);

    if (!res.ok || data?.status === "failed" || data?.status === "error") {
      return {
        ok: false,
        status: res.status,
        error: formatApiError(data, `Counter action failed (HTTP ${res.status}).`),
      };
    }

    return {
      ok: true,
      data,
      message: data?.message || `Counter updated (${normalizedAction}).`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || "Failed to update counter.",
    };
  }
}

/**
 * Calls the next waiting token via POST /shops/{shop_id}/tokens/call-next.
 * - Staff callers do NOT pass counter_id (backend resolves their joined counter).
 * - Owner / Admin callers MUST pass counter_id in the JSON body.
 */
export async function callNextTokenInApi(shopId, { counterId = null, isStaff = false } = {}) {
  if (!shopId) {
    return { ok: false, error: "Shop ID is required." };
  }

  const parsedCounterId =
    counterId !== null && counterId !== undefined && String(counterId).trim() !== ""
      ? Number(counterId)
      : null;

  if (!isStaff && (!parsedCounterId || !Number.isFinite(parsedCounterId) || parsedCounterId <= 0)) {
    return {
      ok: false,
      error: "Please select an active counter before calling the next token.",
    };
  }

  try {
    const fetchOpts = isStaff
      ? { method: "POST" }
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ counter_id: parsedCounterId }),
        };

    const res = await authFetch(`${API_BASE}/shops/${shopId}/tokens/call-next`, fetchOpts);
    const data = await res.json().catch(() => null);

    if (!res.ok || data?.status === "failed" || data?.status === "error") {
      return {
        ok: false,
        status: res.status,
        error: formatApiError(data, `Could not call next token (HTTP ${res.status}).`),
      };
    }

    const rawCalledToken =
      data?.token ||
      data?.next_token ||
      data?.called_token ||
      data?.data?.token ||
      (data?.data && (data.data.token_id || data.data.id || data.data.token_number) ? data.data : null) ||
      (data?.token_id || data?.called_token_id || data?.token_number ? data : null);

    return {
      ok: true,
      data,
      token: normalizeShopToken(rawCalledToken),
      message: data?.message || "Moved to next waiting token.",
    };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || "Failed to call next token.",
    };
  }
}

export function normalizeMediaItems(rawMedia = []) {
  if (!Array.isArray(rawMedia)) return [];
  return rawMedia
    .filter((m) => m && typeof m === "object" && (m.media_url || m.mediaUrl || m.url))
    .map((m, idx) => ({
      mediaType: String(m.media_type || m.mediaType || "IMAGE").toUpperCase() === "VIDEO" ? "VIDEO" : "IMAGE",
      mediaUrl: String(m.media_url || m.mediaUrl || m.url || "").trim(),
      thumbnailUrl: m.thumbnail_url || m.thumbnailUrl || null,
      publicId: m.public_id || m.publicId || null,
      displayOrder: Number.isFinite(Number(m.display_order ?? m.displayOrder))
        ? Number(m.display_order ?? m.displayOrder)
        : idx,
    }));
}

function serializeMediaItems(rawMedia = []) {
  if (!Array.isArray(rawMedia)) return [];
  return rawMedia
    .filter((m) => m && String(m.media_url ?? m.mediaUrl ?? "").trim())
    .map((m, idx) => ({
      media_type: String(m.media_type ?? m.mediaType ?? "IMAGE").toUpperCase() === "VIDEO" ? "VIDEO" : "IMAGE",
      media_url: String(m.media_url ?? m.mediaUrl ?? "").trim(),
      thumbnail_url: String(m.thumbnail_url ?? m.thumbnailUrl ?? "").trim() || null,
      public_id: String(m.public_id ?? m.publicId ?? "").trim() || null,
      display_order: Number.isFinite(Number(m.display_order ?? m.displayOrder))
        ? Math.max(0, Math.round(Number(m.display_order ?? m.displayOrder)))
        : idx,
    }));
}

/**
 * Normalizes a shop's services list returned by GET /shops/{shop_id}/services or GET /shops/{shop_id}.
 */
export function normalizeShopServicesList(data) {
  const container = data?.data && typeof data.data === "object" ? data.data : data;
  const rawList =
    (Array.isArray(data) && data) ||
    (Array.isArray(data?.services) && data.services) ||
    (Array.isArray(data?.items) && data.items) ||
    (Array.isArray(container) && container) ||
    (Array.isArray(container?.services) && container.services) ||
    (Array.isArray(container?.items) && container.items) ||
    (Array.isArray(container?.shop?.services) && container.shop.services) ||
    [];

  return rawList
    .map((srv) => {
      if (!srv || typeof srv !== "object") return null;
      const serviceId = Number(srv.serviceId ?? srv.service_id ?? srv.serviceid ?? srv.id);
      if (!Number.isFinite(serviceId) || serviceId <= 0) return null;
      const name = String(srv.name || srv.service_name || srv.servicename || `Service #${serviceId}`).trim();
      const isActive =
        srv.is_active !== undefined
          ? Boolean(srv.is_active)
          : srv.isActive !== undefined
          ? Boolean(srv.isActive)
          : true;
      return {
        serviceId,
        name,
        description: srv.description || "",
        price: srv.price ?? "0.00",
        estimatedTimeMin: srv.estimatedTimeMin ?? srv.estimated_time_min ?? 15,
        isActive,
        media: normalizeMediaItems(srv.media),
      };
    })
    .filter(Boolean);
}

/**
 * Fetches services for a shop from GET /shops/{shop_id}/services (with GET /shops/{shop_id} fallback).
 */
export async function fetchShopServicesFromApi(shopId) {
  if (!shopId) {
    return { ok: false, services: [], error: "Invalid shop ID." };
  }
  try {
    let res = await fetchWithTimeoutAndRetry(`${API_BASE}/shops/${shopId}/services`, {
      method: "GET",
      retry: true,
      timeoutMs: 25000,
    });
    if (res.status === 404 || res.status === 405) {
      res = await fetchWithTimeoutAndRetry(`${API_BASE}/shops/${shopId}`, {
        method: "GET",
        retry: true,
        timeoutMs: 25000,
      });
    }
    const data = await res.json().catch(() => null);
    if (!res.ok || data?.status === "failed") {
      return {
        ok: false,
        status: res.status,
        services: [],
        error: formatApiError(data, `Unable to load services (HTTP ${res.status}).`),
      };
    }
    return {
      ok: true,
      services: normalizeShopServicesList(data),
      raw: data,
    };
  } catch (err) {
    return {
      ok: false,
      services: [],
      error: err?.message || "Failed to load shop services.",
    };
  }
}

/**
 * Creates a shop service via POST /shops/{shop_id}/services.
 * Body: { service_name, estimated_time_min, price }.
 */
export async function createShopServiceInApi(
  shopId,
  { serviceName, estimatedTimeMin = 15, price = "0.00", description, media } = {}
) {
  if (!shopId) {
    return { ok: false, error: "Shop ID is required." };
  }
  const cleanName = String(serviceName || "").trim();
  if (!cleanName) {
    return { ok: false, error: "Service name is required." };
  }
  const parsedMins = Number(estimatedTimeMin);
  if (!Number.isFinite(parsedMins) || parsedMins <= 0) {
    return { ok: false, error: "Estimated time must be greater than 0 minutes." };
  }
  const parsedPrice = Number(price === "" || price === null || price === undefined ? 0 : price);
  if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
    return { ok: false, error: "Price must be 0 or greater." };
  }

  const body = {
    service_name: cleanName,
    estimated_time_min: Math.round(parsedMins),
    price: parsedPrice,
  };
  if (description !== undefined) {
    body.description = String(description || "").trim() || null;
  }
  const cleanedMedia = serializeMediaItems(media);
  if (cleanedMedia.length > 0) {
    body.media = cleanedMedia;
  }

  try {
    const res = await authFetch(`${API_BASE}/shops/${shopId}/services`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || data?.status === "failed" || data?.status === "error") {
      return {
        ok: false,
        status: res.status,
        error: formatApiError(data, `Failed to add service (HTTP ${res.status}).`),
      };
    }
    return {
      ok: true,
      data,
      message: data?.message || "Service added successfully!",
    };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || "Failed to add service.",
    };
  }
}

/**
 * Updates a shop service via PATCH /shops/{shop_id}/services/{service_id}.
 * Body: { service_name?, estimated_time_min?, price?, is_active? }.
 */
export async function updateShopServiceInApi(
  shopId,
  serviceId,
  { serviceName, estimatedTimeMin, price, isActive, description, media } = {}
) {
  if (!shopId || !serviceId) {
    return { ok: false, error: "Shop ID and Service ID are required." };
  }
  const body = {};
  if (serviceName !== undefined) {
    const cleanName = String(serviceName || "").trim();
    if (!cleanName) return { ok: false, error: "Service name cannot be empty." };
    body.service_name = cleanName;
  }
  if (description !== undefined) {
    body.description = String(description || "").trim() || null;
  }
  if (estimatedTimeMin !== undefined && estimatedTimeMin !== null && estimatedTimeMin !== "") {
    const parsedMins = Number(estimatedTimeMin);
    if (!Number.isFinite(parsedMins) || parsedMins <= 0) {
      return { ok: false, error: "Estimated time must be greater than 0 minutes." };
    }
    body.estimated_time_min = Math.round(parsedMins);
  }
  if (price !== undefined && price !== null && price !== "") {
    const parsedPrice = Number(price);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      return { ok: false, error: "Price must be 0 or greater." };
    }
    body.price = parsedPrice;
  }
  if (isActive !== undefined && isActive !== null) {
    body.is_active = Boolean(isActive);
  }
  if (media !== undefined) {
    body.media = serializeMediaItems(media);
  }

  try {
    const res = await authFetch(`${API_BASE}/shops/${shopId}/services/${serviceId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || data?.status === "failed" || data?.status === "error") {
      return {
        ok: false,
        status: res.status,
        error: formatApiError(data, `Failed to update service (HTTP ${res.status}).`),
      };
    }
    return {
      ok: true,
      data,
      message: data?.message || "Service updated successfully!",
    };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || "Failed to update service.",
    };
  }
}

export function normalizeShopCombosList(data) {
  const rawList = Array.isArray(data)
    ? data
    : Array.isArray(data?.combos)
    ? data.combos
    : Array.isArray(data?.data?.combos)
    ? data.data.combos
    : Array.isArray(data?.data)
    ? data.data
    : Array.isArray(data?.items)
    ? data.items
    : [];

  return rawList
    .filter((c) => c && typeof c === "object")
    .map((c) => {
      const comboId = c.combo_id ?? c.comboId ?? c.id;
      const rawServices = Array.isArray(c.services) ? c.services : [];
      const services = rawServices
        .filter((s) => s && typeof s === "object")
        .map((s) => ({
          serviceId: Number(s.service_id ?? s.serviceId ?? s.id),
          quantity: Math.max(1, Number(s.quantity ?? 1) || 1),
          serviceName: s.service_name || s.name || "",
          price: s.price ?? null,
        }))
        .filter((s) => Number.isFinite(s.serviceId) && s.serviceId > 0);

      const rawMedia = Array.isArray(c.media) ? c.media : [];
      const media = rawMedia
        .filter((m) => m && typeof m === "object" && (m.media_url || m.mediaUrl || m.url))
        .map((m, idx) => ({
          mediaType: String(m.media_type || m.mediaType || "IMAGE").toUpperCase() === "VIDEO" ? "VIDEO" : "IMAGE",
          mediaUrl: String(m.media_url || m.mediaUrl || m.url || "").trim(),
          thumbnailUrl: m.thumbnail_url || m.thumbnailUrl || null,
          publicId: m.public_id || m.publicId || null,
          displayOrder: Number.isFinite(Number(m.display_order ?? m.displayOrder))
            ? Number(m.display_order ?? m.displayOrder)
            : idx,
        }));

      return {
        comboId,
        comboName: c.combo_name || c.comboName || c.name || `Combo #${comboId}`,
        description: c.description || "",
        comboPrice: Number(c.combo_price ?? c.comboPrice ?? 0),
        isActive: c.is_active !== undefined ? Boolean(c.is_active) : c.isActive !== undefined ? Boolean(c.isActive) : true,
        validFrom: c.valid_from || c.validFrom || null,
        validUntil: c.valid_until || c.validUntil || null,
        services,
        media,
        raw: c,
      };
    })
    .filter((c) => c.comboId !== undefined && c.comboId !== null);
}

/**
 * Fetches shop combos from GET /shops/{shop_id}/combos?include_inactive=true.
 */
export async function fetchShopCombosFromApi(shopId, { includeInactive = true } = {}) {
  if (!shopId) {
    return { ok: false, combos: [], error: "Invalid shop ID." };
  }
  try {
    const query = includeInactive ? "?include_inactive=true" : "";
    const res = await authFetch(`${API_BASE}/shops/${shopId}/combos${query}`, { method: "GET" });
    const data = await res.json().catch(() => null);
    if (!res.ok || data?.status === "failed") {
      return {
        ok: false,
        status: res.status,
        combos: [],
        error: formatApiError(data, `Unable to load combos (HTTP ${res.status}).`),
      };
    }
    return {
      ok: true,
      combos: normalizeShopCombosList(data),
      raw: data,
    };
  } catch (err) {
    return {
      ok: false,
      combos: [],
      error: err?.message || "Failed to load shop combos.",
    };
  }
}

function buildComboPayload(input = {}, { isUpdate = false } = {}) {
  const body = {};

  if (!isUpdate || input.comboName !== undefined) {
    const cleanName = String(input.comboName || "").trim();
    if (!cleanName) return { error: "Combo name is required." };
    body.combo_name = cleanName;
  }

  if (!isUpdate || input.description !== undefined) {
    const desc = String(input.description || "").trim();
    body.description = desc || null;
  }

  if (!isUpdate || input.comboPrice !== undefined) {
    const parsedPrice = Number(input.comboPrice === "" || input.comboPrice === null ? 0 : input.comboPrice);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      return { error: "Combo price must be 0 or greater." };
    }
    body.combo_price = parsedPrice;
  }

  if (!isUpdate || input.isActive !== undefined) {
    body.is_active = input.isActive !== undefined ? Boolean(input.isActive) : true;
  }

  if (!isUpdate || input.validFrom !== undefined) {
    if (input.validFrom) {
      const d = new Date(input.validFrom);
      body.valid_from = Number.isNaN(d.getTime()) ? null : d.toISOString();
    } else {
      body.valid_from = null;
    }
  }

  if (!isUpdate || input.validUntil !== undefined) {
    if (input.validUntil) {
      const d = new Date(input.validUntil);
      body.valid_until = Number.isNaN(d.getTime()) ? null : d.toISOString();
    } else {
      body.valid_until = null;
    }
  }

  if (!isUpdate || input.services !== undefined) {
    const rawServices = Array.isArray(input.services) ? input.services : [];
    const cleanedServices = rawServices
      .map((s) => ({
        service_id: Number(s?.service_id ?? s?.serviceId),
        quantity: Math.max(1, Math.round(Number(s?.quantity ?? 1) || 1)),
      }))
      .filter((s) => Number.isFinite(s.service_id) && s.service_id > 0);
    if (cleanedServices.length === 0) {
      return { error: "Please select at least 1 service for the combo." };
    }
    body.services = cleanedServices;
  }

  if (!isUpdate || input.media !== undefined) {
    const rawMedia = Array.isArray(input.media) ? input.media : [];
    body.media = rawMedia
      .filter((m) => m && String(m.media_url ?? m.mediaUrl ?? "").trim())
      .map((m, idx) => ({
        media_type: String(m.media_type ?? m.mediaType ?? "IMAGE").toUpperCase() === "VIDEO" ? "VIDEO" : "IMAGE",
        media_url: String(m.media_url ?? m.mediaUrl ?? "").trim(),
        thumbnail_url: String(m.thumbnail_url ?? m.thumbnailUrl ?? "").trim() || null,
        public_id: String(m.public_id ?? m.publicId ?? "").trim() || null,
        display_order: Number.isFinite(Number(m.display_order ?? m.displayOrder))
          ? Math.max(0, Math.round(Number(m.display_order ?? m.displayOrder)))
          : idx,
      }));
  }

  return { body };
}

/**
 * Creates a shop combo via POST /shops/{shop_id}/combos.
 */
export async function createShopComboInApi(shopId, payload = {}) {
  if (!shopId) {
    return { ok: false, error: "Shop ID is required." };
  }
  const { body, error } = buildComboPayload(payload, { isUpdate: false });
  if (error) return { ok: false, error };

  try {
    const res = await authFetch(`${API_BASE}/shops/${shopId}/combos`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || data?.status === "failed" || data?.status === "error") {
      return {
        ok: false,
        status: res.status,
        error: formatApiError(data, `Failed to create combo (HTTP ${res.status}).`),
      };
    }
    return {
      ok: true,
      data,
      message: data?.message || "Combo created successfully!",
    };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || "Failed to create combo.",
    };
  }
}

/**
 * Updates a shop combo via PATCH /shops/{shop_id}/combos/{combo_id}.
 */
export async function updateShopComboInApi(shopId, comboId, payload = {}) {
  if (!shopId || !comboId) {
    return { ok: false, error: "Shop ID and Combo ID are required." };
  }
  const { body, error } = buildComboPayload(payload, { isUpdate: true });
  if (error) return { ok: false, error };

  try {
    const res = await authFetch(`${API_BASE}/shops/${shopId}/combos/${comboId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || data?.status === "failed" || data?.status === "error") {
      return {
        ok: false,
        status: res.status,
        error: formatApiError(data, `Failed to update combo (HTTP ${res.status}).`),
      };
    }
    return {
      ok: true,
      data,
      message: data?.message || "Combo updated successfully!",
    };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || "Failed to update combo.",
    };
  }
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Could not read file."));
    };
    reader.onerror = () => reject(new Error("Could not read file."));
    reader.readAsDataURL(file);
  });
}

/**
 * Requests a Cloudinary upload signature from POST /shops/{shop_id}/media/signature,
 * then uploads the image/video directly to Cloudinary into the returned folder.
 * Falls back to local Data URL preview for images if shopId is not created yet or
 * server Cloudinary credentials are not configured yet.
 */
export async function uploadShopMediaViaSignature(
  shopId,
  file,
  { folderSuffix = "combos" } = {}
) {
  if (!file) {
    return { ok: false, error: "No file selected." };
  }
  const isVideo = String(file.type || "").startsWith("video/");
  const maxBytes = isVideo ? 25 * 1024 * 1024 : 5 * 1024 * 1024;
  if (file.size > maxBytes) {
    return {
      ok: false,
      error: isVideo
        ? "Please select a video smaller than 25 MB."
        : "Please select an image smaller than 5 MB.",
    };
  }

  // If shopId is not available yet (e.g. creating a new shop), queue the raw File
  // with an instant local preview URL so it uploads to Cloudinary right after shop creation.
  if (!shopId) {
    const previewUrl = typeof URL !== "undefined" && URL.createObjectURL ? URL.createObjectURL(file) : "";
    return {
      ok: true,
      isPendingUpload: true,
      pendingFile: file,
      mediaType: isVideo ? "VIDEO" : "IMAGE",
      mediaUrl: previewUrl,
      thumbnailUrl: null,
      publicId: null,
    };
  }

  try {
    const sigRes = await authFetch(`${API_BASE}/shops/${shopId}/media/signature`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder_suffix: folderSuffix }),
    });
    const sigJson = await sigRes.json().catch(() => null);

    if (!sigRes.ok || sigJson?.status === "failed") {
      // If Cloudinary is not configured on backend yet (500), gracefully fall back for images
      if (!isVideo && sigRes.status >= 500 && file.size <= 2 * 1024 * 1024) {
        const dataUrl = await readFileAsDataUrl(file);
        return {
          ok: true,
          usedFallback: true,
          notice: sigJson?.detail || "Cloud storage is not configured on server yet; using local preview.",
          mediaType: "IMAGE",
          mediaUrl: dataUrl,
          thumbnailUrl: null,
          publicId: null,
        };
      }
      return {
        ok: false,
        error: formatApiError(sigJson, `Could not get upload signature (HTTP ${sigRes.status}).`),
      };
    }

    const sig = sigJson?.data && typeof sigJson.data === "object" ? sigJson.data : sigJson;
    const cloudName = sig?.cloud_name || sig?.cloudName || "";
    const apiKey = sig?.api_key || sig?.apiKey || "";
    const timestamp = sig?.timestamp;
    const signature = sig?.signature || "";
    const folder = sig?.folder || "";
    const resourceType = isVideo ? "video" : "image";
    const uploadUrl =
      sig?.upload_url ||
      sig?.uploadUrl ||
      (cloudName ? `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/upload` : "");

    if (!uploadUrl || !signature || !apiKey || !timestamp) {
      return { ok: false, error: "Server returned an incomplete Cloudinary signature." };
    }

    const formData = new FormData();
    formData.append("file", file);
    formData.append("api_key", String(apiKey));
    formData.append("timestamp", String(timestamp));
    formData.append("signature", String(signature));
    if (folder) {
      formData.append("folder", String(folder));
    }

    const cloudRes = await fetch(uploadUrl, {
      method: "POST",
      body: formData,
    });
    const cloudData = await cloudRes.json().catch(() => null);
    if (!cloudRes.ok || !cloudData?.secure_url) {
      return {
        ok: false,
        error: cloudData?.error?.message || `Cloud upload failed (HTTP ${cloudRes.status}).`,
      };
    }

    const detectedVideo = cloudData.resource_type === "video" || isVideo;
    const secureUrl = cloudData.secure_url || cloudData.url;
    const thumbUrl = detectedVideo
      ? secureUrl.replace(/\.[^.]+$/, ".jpg")
      : null;

    return {
      ok: true,
      usedFallback: false,
      folder,
      mediaType: detectedVideo ? "VIDEO" : "IMAGE",
      mediaUrl: secureUrl,
      thumbnailUrl: thumbUrl,
      publicId: cloudData.public_id || null,
    };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || "Failed to upload media.",
    };
  }
}

/**
 * Uploads any pending File items in a media list once a shopId exists,
 * returning clean Cloudinary media items ready for service/combo API calls.
 */
export async function resolvePendingMediaItems(shopId, mediaList = [], folderSuffix = "services") {
  if (!Array.isArray(mediaList) || mediaList.length === 0) return [];
  const results = await Promise.all(
    mediaList.map(async (item, idx) => {
      if (!item) return null;
      if (item.pendingFile && shopId) {
        const uploaded = await uploadShopMediaViaSignature(shopId, item.pendingFile, { folderSuffix });
        if (uploaded?.ok && uploaded.mediaUrl) {
          return {
            mediaType: uploaded.mediaType || item.mediaType || "IMAGE",
            mediaUrl: uploaded.mediaUrl,
            thumbnailUrl: uploaded.thumbnailUrl || null,
            publicId: uploaded.publicId || null,
            displayOrder: item.displayOrder ?? idx,
          };
        }
        return null;
      }
      if (item.mediaUrl && !String(item.mediaUrl).startsWith("blob:")) {
        return {
          mediaType: item.mediaType || "IMAGE",
          mediaUrl: item.mediaUrl,
          thumbnailUrl: item.thumbnailUrl || null,
          publicId: item.publicId || null,
          displayOrder: item.displayOrder ?? idx,
        };
      }
      return null;
    })
  );
  return results.filter(Boolean);
}

/**
 * Creates a shop counter via POST /shops/{shop_id}/counters.
 * Body: { counter_name, status: "OPEN" | "CLOSED", current_staff_id }.
 */
export async function createShopCounterInApi(
  shopId,
  { counterName, status = "CLOSED", currentStaffId = null } = {}
) {
  if (!shopId) {
    return { ok: false, error: "Shop ID is required." };
  }
  const cleanName = String(counterName || "").trim();
  if (!cleanName || cleanName.length > 100) {
    return { ok: false, error: "Counter name must be 1 to 100 characters." };
  }
  const normalizedStatus = String(status || "CLOSED").trim().toUpperCase() === "OPEN" ? "OPEN" : "CLOSED";
  const parsedStaff =
    currentStaffId !== null && currentStaffId !== undefined && String(currentStaffId).trim() !== ""
      ? Number(currentStaffId)
      : null;
  if (parsedStaff !== null && (!Number.isFinite(parsedStaff) || parsedStaff <= 0)) {
    return { ok: false, error: "Staff ID must be a positive number." };
  }

  try {
    const res = await authFetch(`${API_BASE}/shops/${shopId}/counters`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        counter_name: cleanName,
        status: normalizedStatus,
        current_staff_id: parsedStaff,
      }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || data?.status === "failed" || data?.status === "error") {
      return {
        ok: false,
        status: res.status,
        error: formatApiError(data, `Failed to create counter (HTTP ${res.status}).`),
      };
    }
    return {
      ok: true,
      data,
      message: data?.message || `Counter "${cleanName}" created!`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || "Failed to create counter.",
    };
  }
}

/**
 * Normalizes a staff record returned by GET /shops/{shop_id}/staff.
 */
export function normalizeShopStaff(raw) {
  if (!raw || typeof raw !== "object") return null;
  const staffId = Number(raw.staff_id ?? raw.staffid ?? raw.id);
  if (!Number.isFinite(staffId) || staffId <= 0) return null;

  const userId = Number(raw.user_id ?? raw.staff_user_id ?? raw.userid ?? 0) || null;
  const name = String(
    raw.fullname || raw.full_name || raw.staff_name || raw.name || `Staff #${staffId}`
  ).trim();
  const roleId = Number(raw.role_id ?? raw.roleid ?? 0) || null;
  const roleName = String(raw.role_name || raw.rolename || raw.role || (roleId ? `Role #${roleId}` : "Staff")).trim();
  const isActive =
    raw.is_active !== undefined
      ? Boolean(raw.is_active)
      : raw.isActive !== undefined
      ? Boolean(raw.isActive)
      : true;

  return {
    staffId,
    userId,
    name,
    email: raw.email || "",
    phone: raw.phone || "—",
    profileImage: raw.profile_image || raw.profileImage || null,
    bio: raw.bio || "",
    specialty: raw.specialty || "",
    experienceYears: raw.experience_years ?? raw.experienceYears ?? null,
    roleId,
    roleName,
    salary: raw.salary ?? "0.00",
    isActive,
    currentCounterId: raw.current_counter_id ?? raw.currentCounterId ?? null,
    currentCounterName: raw.current_counter_name || raw.currentCounterName || null,
    rawStaff: raw,
  };
}

/**
 * Fetches public staff list for customers via GET /shops/{shop_id}/staff/public.
 */
export async function fetchPublicShopStaffFromApi(shopId) {
  if (!shopId) {
    return { ok: false, staff: [], error: "Invalid shop ID." };
  }
  try {
    const res = await fetchWithTimeoutAndRetry(`${API_BASE}/shops/${shopId}/staff/public`, {
      method: "GET",
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || data?.status === "failed") {
      return {
        ok: false,
        status: res.status,
        staff: [],
        error: formatApiError(data, `Unable to load shop staff (HTTP ${res.status}).`),
      };
    }
    const rawList = Array.isArray(data)
      ? data
      : Array.isArray(data?.staff)
      ? data.staff
      : Array.isArray(data?.data)
      ? data.data
      : Array.isArray(data?.data?.staff)
      ? data.data.staff
      : [];

    return {
      ok: true,
      staff: rawList.map(normalizeShopStaff).filter(Boolean),
      error: null,
      raw: data,
    };
  } catch (err) {
    return {
      ok: false,
      staff: [],
      error: err?.message || "Failed to load shop staff.",
    };
  }
}

/**
 * Fetches staff assigned to a shop from GET /shops/{shop_id}/staff.
 */
export async function fetchShopStaffFromApi(shopId) {
  if (!shopId) {
    return { ok: false, staff: [], error: "Invalid shop ID." };
  }
  try {
    const res = await authFetch(`${API_BASE}/shops/${shopId}/staff`, { method: "GET" });
    const data = await res.json().catch(() => null);
    if (!res.ok || data?.status === "failed") {
      return {
        ok: false,
        status: res.status,
        staff: [],
        error: formatApiError(data, `Unable to load shop staff (HTTP ${res.status}).`),
      };
    }
    const rawList = Array.isArray(data)
      ? data
      : Array.isArray(data?.staff)
      ? data.staff
      : Array.isArray(data?.data)
      ? data.data
      : Array.isArray(data?.data?.staff)
      ? data.data.staff
      : Array.isArray(data?.items)
      ? data.items
      : [];

    return {
      ok: true,
      staff: rawList.map(normalizeShopStaff).filter(Boolean),
      error: null,
      raw: data,
    };
  } catch (err) {
    return {
      ok: false,
      staff: [],
      error: err?.message || "Failed to load shop staff.",
    };
  }
}

/**
 * Adds a staff member to a shop via POST /shops/{shop_id}/staff.
 * Body: { fullname, email, password, phone, address, role_id, salary }.
 */
export async function addShopStaffInApi(
  shopId,
  { fullname, email, password, phone = null, address = null, roleId, salary = "0.00" } = {}
) {
  if (!shopId) {
    return { ok: false, error: "Shop ID is required." };
  }
  const cleanName = String(fullname || "").trim();
  if (cleanName.length < 2 || cleanName.length > 100) {
    return { ok: false, error: "Full name must be between 2 and 100 characters." };
  }
  const cleanEmail = String(email || "").trim();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { ok: false, error: "Valid email address is required." };
  }
  const cleanPassword = String(password || "");
  if (cleanPassword.length < 8) {
    return { ok: false, error: "Password must be at least 8 characters." };
  }
  const cleanPhone = String(phone || "").trim();
  if (cleanPhone && !/^\d{10,15}$/.test(cleanPhone.replace(/[\s()-]/g, ""))) {
    return { ok: false, error: "Phone number must be 10 to 15 digits." };
  }
  const cleanAddress = String(address || "").trim();
  const parsedRoleId = Number(roleId);
  if (!Number.isFinite(parsedRoleId) || parsedRoleId <= 0) {
    return { ok: false, error: "Valid Staff Role is required." };
  }
  const parsedSalary = Number(salary === "" || salary === null || salary === undefined ? 0 : salary);
  if (!Number.isFinite(parsedSalary) || parsedSalary < 0) {
    return { ok: false, error: "Salary must be 0 or greater." };
  }

  try {
    const res = await authFetch(`${API_BASE}/shops/${shopId}/staff`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullname: cleanName,
        email: cleanEmail,
        password: cleanPassword,
        phone: cleanPhone || null,
        address: cleanAddress || null,
        role_id: Math.round(parsedRoleId),
        salary: parsedSalary,
      }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || data?.status === "failed" || data?.status === "error") {
      return {
        ok: false,
        status: res.status,
        error: formatApiError(data, `Failed to add staff (HTTP ${res.status}).`),
      };
    }
    return {
      ok: true,
      data,
      message: data?.message || "Staff member added to shop!",
    };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || "Failed to add staff.",
    };
  }
}

/**
 * Updates a shop staff member via PATCH /shops/{shop_id}/staff/{staff_id}.
 * Body: { role_id?, salary?, is_active? }.
 */
export async function updateShopStaffInApi(
  shopId,
  staffId,
  { roleId, salary, isActive } = {}
) {
  if (!shopId || !staffId) {
    return { ok: false, error: "Shop ID and Staff ID are required." };
  }
  const body = {};
  if (roleId !== undefined && roleId !== null && roleId !== "") {
    const parsedRole = Number(roleId);
    if (!Number.isFinite(parsedRole) || parsedRole <= 0) {
      return { ok: false, error: "Role ID must be greater than 0." };
    }
    body.role_id = Math.round(parsedRole);
  }
  if (salary !== undefined && salary !== null && salary !== "") {
    const parsedSalary = Number(salary);
    if (!Number.isFinite(parsedSalary) || parsedSalary < 0) {
      return { ok: false, error: "Salary must be 0 or greater." };
    }
    body.salary = parsedSalary;
  }
  if (isActive !== undefined && isActive !== null) {
    body.is_active = Boolean(isActive);
  }

  try {
    const res = await authFetch(`${API_BASE}/shops/${shopId}/staff/${staffId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || data?.status === "failed" || data?.status === "error") {
      return {
        ok: false,
        status: res.status,
        error: formatApiError(data, `Failed to update staff (HTTP ${res.status}).`),
      };
    }
    return {
      ok: true,
      data,
      message: data?.message || "Staff details updated!",
    };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || "Failed to update staff.",
    };
  }
}

/**
 * Issues a walk-in/guest token via POST /shops/{shop_id}/tokens.
 * Body: { service_id, guest_name, guest_phone?, is_priority }.
 */
export async function issueWalkinTokenInApi(
  shopId,
  { serviceId, guestName, guestPhone = null, isPriority = false } = {}
) {
  if (!shopId) {
    return { ok: false, error: "Shop ID is required." };
  }
  const parsedServiceId = Number(serviceId);
  if (!Number.isFinite(parsedServiceId) || parsedServiceId <= 0) {
    return { ok: false, error: "Please select a valid service." };
  }
  const cleanName = String(guestName || "").trim();
  if (cleanName.length < 2 || cleanName.length > 100) {
    return { ok: false, error: "Guest name must be between 2 and 100 characters." };
  }
  const cleanPhoneRaw = String(guestPhone || "").trim();
  if (cleanPhoneRaw && (cleanPhoneRaw.length < 10 || cleanPhoneRaw.length > 15)) {
    return { ok: false, error: "Guest phone must be 10 to 15 digits (or leave blank)." };
  }

  try {
    const payload = {
      service_id: parsedServiceId,
      guest_name: cleanName,
      guest_phone: cleanPhoneRaw || null,
      is_priority: Boolean(isPriority),
    };
    const res = await authFetch(`${API_BASE}/shops/${shopId}/tokens`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || data?.status === "failed" || data?.status === "error") {
      return {
        ok: false,
        status: res.status,
        error: formatApiError(data, `Failed to issue walk-in token (HTTP ${res.status}).`),
      };
    }
    const rawTok = data?.token || data?.data?.token || data?.data || data;
    return {
      ok: true,
      data,
      token: normalizeShopToken(rawTok),
      message: data?.message || "Walk-in token issued!",
    };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || "Failed to issue walk-in token.",
    };
  }
}

const TOKEN_ACTION_ALIASES = {
  COMPLETE: "COMPLETE",
  COMPLETED: "COMPLETE",
  DONE: "COMPLETE",
  RECALL: "RECALL",
  HOLD: "HOLD",
  ON_HOLD: "HOLD",
  "ON HOLD": "HOLD",
  SKIP: "SKIP",
  SERVE: "SERVE",
  SERVING: "SERVE",
  CANCEL: "CANCEL",
  CANCELLED: "CANCEL",
  CANCELED: "CANCEL",
};

/**
 * Updates a specific token via PATCH /shops/{shop_id}/tokens/{token_id}.
 * Supported actions: COMPLETE, RECALL, HOLD, SKIP, SERVE, CANCEL.
 */
export async function manageShopTokenInApi(
  shopId,
  tokenId,
  { action, counterId = null, isStaff = false } = {}
) {
  if (!shopId || !tokenId) {
    return { ok: false, error: "Shop ID and Token ID are required." };
  }
  const normalizedAction = TOKEN_ACTION_ALIASES[String(action || "").trim().toUpperCase()];
  if (!normalizedAction) {
    return { ok: false, error: "Invalid token action." };
  }

  const parsedCounterId =
    counterId !== null && counterId !== undefined && String(counterId).trim() !== ""
      ? Number(counterId)
      : null;

  try {
    const body = {
      action: normalizedAction,
      ...(!isStaff && parsedCounterId && Number.isFinite(parsedCounterId) && parsedCounterId > 0
        ? { counter_id: parsedCounterId }
        : {}),
    };
    const res = await authFetch(`${API_BASE}/shops/${shopId}/tokens/${tokenId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || data?.status === "failed" || data?.status === "error") {
      return {
        ok: false,
        status: res.status,
        error: formatApiError(data, `Token action failed (HTTP ${res.status}).`),
      };
    }
    return {
      ok: true,
      action: normalizedAction,
      data,
      token: normalizeShopToken(data?.token || data?.data?.token || data?.data),
      message: data?.message || `Token updated (${normalizedAction}).`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || "Failed to update token.",
    };
  }
}

export const WEEK_DAYS = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
];

export const DEFAULT_OPERATING_HOURS = {
  monday: { open: "09:00", close: "20:00", is_closed: false },
  tuesday: { open: "09:00", close: "20:00", is_closed: false },
  wednesday: { open: "09:00", close: "20:00", is_closed: false },
  thursday: { open: "09:00", close: "20:00", is_closed: false },
  friday: { open: "09:00", close: "20:00", is_closed: false },
  saturday: { open: "10:00", close: "16:00", is_closed: false },
  sunday: { open: null, close: null, is_closed: true },
};

const TIME_HHMM_RE = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

function cleanOperatingTime(value, fallback) {
  if (!value || typeof value !== "string") return fallback;
  const trimmed = value.trim().slice(0, 5);
  return TIME_HHMM_RE.test(trimmed) ? trimmed : fallback;
}

/**
 * Normalizes a 7-day operating_hours object into the backend OperatingHours schema.
 */
export function normalizeOperatingHours(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const result = {};
  for (const day of WEEK_DAYS) {
    const def = DEFAULT_OPERATING_HOURS[day];
    const entry = src[day] && typeof src[day] === "object" ? src[day] : {};
    const isClosed = entry.is_closed !== undefined ? Boolean(entry.is_closed) : def.is_closed;
    const open = isClosed
      ? cleanOperatingTime(entry.open, null)
      : cleanOperatingTime(entry.open, def.open || "09:00");
    const close = isClosed
      ? cleanOperatingTime(entry.close, null)
      : cleanOperatingTime(entry.close, def.close || "20:00");
    result[day] = { open, close, is_closed: isClosed };
  }
  return result;
}

export const BOOKING_SLOT_INTERVALS = [15, 20, 30, 45, 60];

export function getShopBookingSlotInterval(shopId, rawShop = null) {
  const apiVal = Number(
    rawShop?.slot_interval_min ??
      rawShop?.slotIntervalMin ??
      rawShop?.booking_slot_minutes ??
      rawShop?.slot_duration
  );
  if (Number.isFinite(apiVal) && apiVal >= 5 && apiVal <= 180) {
    return apiVal;
  }
  if (shopId) {
    try {
      const saved = Number(localStorage.getItem(`ql_shop_slot_interval_${shopId}`));
      if (Number.isFinite(saved) && saved >= 5 && saved <= 180) {
        return saved;
      }
    } catch {
      // Ignore storage read errors
    }
  }
  return 30;
}

export function saveShopBookingSlotInterval(shopId, intervalMins) {
  if (!shopId) return;
  const parsed = Number(intervalMins);
  if (!Number.isFinite(parsed) || parsed < 5 || parsed > 180) return;
  try {
    localStorage.setItem(`ql_shop_slot_interval_${shopId}`, String(Math.round(parsed)));
  } catch {
    // Ignore storage write errors
  }
}

export function getWeekdayKeyFromIsoDate(isoDateStr) {
  const [y, m, d] = String(isoDateStr || "").split("-").map(Number);
  const dt = y && m && d ? new Date(y, m - 1, d) : new Date();
  const idx = dt.getDay(); // 0 = Sunday ... 6 = Saturday
  return idx === 0 ? "sunday" : WEEK_DAYS[idx - 1];
}

export function getOperatingHoursForDate(
  operatingHours,
  isoDateStr,
  fallbackOpen = "",
  fallbackClose = ""
) {
  const dayKey = getWeekdayKeyFromIsoDate(isoDateStr);
  const dayLabel = dayKey.charAt(0).toUpperCase() + dayKey.slice(1);
  const entry =
    operatingHours && typeof operatingHours === "object" ? operatingHours[dayKey] : null;

  if (entry && typeof entry === "object") {
    return {
      dayKey,
      dayLabel,
      open: entry.open || fallbackOpen || "09:00",
      close: entry.close || fallbackClose || "20:00",
      isClosed: Boolean(entry.is_closed),
    };
  }

  return {
    dayKey,
    dayLabel,
    open: fallbackOpen || "09:00",
    close: fallbackClose || "22:00",
    isClosed: false,
  };
}

export function parseClockToMinutes(timeStr, fallbackMinutes) {
  if (!timeStr || typeof timeStr !== "string") return fallbackMinutes;
  const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!match) return fallbackMinutes;
  let hrs = Number(match[1]);
  const mins = Number(match[2]);
  const meridiem = match[3]?.toUpperCase();
  if (meridiem === "PM" && hrs < 12) hrs += 12;
  if (meridiem === "AM" && hrs === 12) hrs = 0;
  if (!Number.isFinite(hrs) || !Number.isFinite(mins)) return fallbackMinutes;
  return hrs * 60 + mins;
}

export function formatMinutesTo12Hr(totalMins) {
  const h24 = Math.floor(totalMins / 60) % 24;
  const mins = totalMins % 60;
  const suffix = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, "0")}:${String(mins).padStart(2, "0")} ${suffix}`;
}

export function generateDayTimeSlots({
  selectedDate,
  todayStr,
  isShopOpen = true,
  isDayClosed = false,
  openTimeStr = "",
  closeTimeStr = "",
  intervalMins = 30,
  busyCountsByLabel = null,
  maxPerSlot = 4,
}) {
  if (isDayClosed) return [];

  const startMins = parseClockToMinutes(openTimeStr, 9 * 60); // 09:00 AM
  const endMins = parseClockToMinutes(closeTimeStr, 20 * 60); // 08:00 PM
  const safeEnd = endMins > startMins ? endMins : 22 * 60;
  const step = Number.isFinite(Number(intervalMins)) && Number(intervalMins) >= 10 ? Number(intervalMins) : 30;

  const now = new Date();
  const currentMins = now.getHours() * 60 + now.getMinutes();
  const isToday = Boolean(todayStr && selectedDate === todayStr);

  const slots = [];
  for (let m = startMins; m + step <= safeEnd; m += step) {
    const label = formatMinutesTo12Hr(m);
    const endLabel = formatMinutesTo12Hr(m + step);
    const rangeLabel = `${label} – ${endLabel}`;
    const period = m < 12 * 60 ? "Morning" : m < 17 * 60 ? "Afternoon" : "Evening";

    const busyCount = busyCountsByLabel?.get(label) || 0;
    let status = "available";
    let statusText = "Available";

    if (isToday && m <= currentMins + 5) {
      status = "passed";
      statusText = "Time Passed";
    } else if (isToday && !isShopOpen) {
      status = "closed";
      statusText = "Closed";
    } else if (busyCount >= maxPerSlot) {
      status = "full";
      statusText = "Full";
    }

    slots.push({
      id: `slot-${m}`,
      minutes: m,
      label,
      rangeLabel,
      period,
      status,
      statusText,
      isAvailable: status === "available",
    });
  }
  return slots;
}

/**
 * Builds ranked shop and keyword/service suggestions for customer search inputs.
 */
export function buildShopSearchSuggestions(shops = [], query = "", maxShops = 6, maxKeywords = 4) {
  const list = Array.isArray(shops) ? shops.filter(Boolean) : [];
  const q = String(query || "").trim().toLowerCase();

  if (!q) {
    const openFirst = [...list].sort((a, b) => {
      const aOpen = a.status === "open" ? 0 : 1;
      const bOpen = b.status === "open" ? 0 : 1;
      if (aOpen !== bOpen) return aOpen - bOpen;
      return String(a.name || "").localeCompare(String(b.name || ""));
    });
    return {
      shops: openFirst.slice(0, maxShops),
      keywords: [],
    };
  }

  const scoredShops = [];
  const keywordMap = new Map();

  const registerKeyword = (label, kind) => {
    const clean = String(label || "").trim();
    if (!clean) return;
    const lower = clean.toLowerCase();
    if (!lower.includes(q) || lower === q) return;
    const key = `${kind}:${lower}`;
    if (!keywordMap.has(key)) {
      keywordMap.set(key, { label: clean, kind });
    }
  };

  for (const shop of list) {
    const name = String(shop.name || "").trim();
    const nameLower = name.toLowerCase();
    const cat = String(shop.categoryLabel || shop.category || "").trim();
    const catLower = cat.toLowerCase();
    const city = String(getShopCityLabel(shop) || "").trim();
    const loc = String(shop.location || shop.address || "").trim();
    const locLower = loc.toLowerCase();
    const pin = String(shop.pincode || shop.rawShop?.pincode || "").trim();
    const descLower = String(shop.description || shop.rawShop?.description || "").toLowerCase();

    const servicesList = [];
    if (Array.isArray(shop.services)) {
      shop.services.forEach((s) => {
        if (typeof s === "string") servicesList.push(s);
        else if (s?.service_name || s?.name) servicesList.push(s.service_name || s.name);
      });
    }
    if (Array.isArray(shop.rawServices)) {
      shop.rawServices.forEach((s) => {
        if (s?.service_name || s?.name) servicesList.push(s.service_name || s.name);
      });
    }
    servicesList.forEach((srv) => registerKeyword(srv, "service"));
    registerKeyword(cat, "category");
    registerKeyword(city, "location");

    let score = 0;
    let matchedHint = "";
    if (nameLower.startsWith(q)) {
      score = 100;
    } else if (nameLower.includes(q)) {
      score = 80;
    } else {
      const matchedService = servicesList.find((s) => String(s).toLowerCase().includes(q));
      if (matchedService) {
        score = 65;
        matchedHint = `Service: ${matchedService}`;
      } else if (catLower.includes(q)) {
        score = 55;
      } else if (pin.includes(q)) {
        score = 50;
        matchedHint = `PIN: ${pin}`;
      } else if (locLower.includes(q)) {
        score = 45;
      } else if (descLower.includes(q)) {
        score = 30;
      }
    }

    if (score > 0) {
      scoredShops.push({
        shop,
        score: score + (shop.status === "open" ? 5 : 0),
        matchedHint,
      });
    }
  }

  scoredShops.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return String(a.shop.name || "").localeCompare(String(b.shop.name || ""));
  });

  return {
    shops: scoredShops.slice(0, maxShops).map((entry) => ({
      ...entry.shop,
      _matchedHint: entry.matchedHint,
    })),
    keywords: Array.from(keywordMap.values()).slice(0, maxKeywords),
  };
}
