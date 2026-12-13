import { authFetch, fetchWithTimeoutAndRetry, formatApiError } from "./apiClient";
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

/**
 * Fetches live registered shops from the backend API.
 */
export async function fetchCustomerShops() {
  const token =
    localStorage.getItem("token") ||
    localStorage.getItem("ql_admin_token") ||
    sessionStorage.getItem("token");
  const headers = token ? { Authorization: `Bearer ${token}` } : {};

  const res = await fetchWithTimeoutAndRetry(
    `${API_BASE}/shops/search?location=&search=`,
    { headers }
  );
  if (!res.ok) return null;

  const data = await res.json();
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
 * Fetches active shops matching a postal pincode from GET /shops/activeshops-by-pincode.
 */
export async function fetchActiveShopsByPincode(pincode) {
  const cleanPin = String(pincode || "").trim();
  if (!cleanPin) return [];

  const token =
    localStorage.getItem("token") ||
    localStorage.getItem("ql_admin_token") ||
    sessionStorage.getItem("token");
  const headers = token ? { Authorization: `Bearer ${token}` } : {};

  try {
    const res = await fetchWithTimeoutAndRetry(
      `${API_BASE}/shops/activeshops-by-pincode?pincode=${encodeURIComponent(cleanPin)}`,
      { headers }
    );
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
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
  const counter = raw.counter_name || raw.counter || service || "Counter #01";
  const status = normalizeTokenStatusLabel(raw.status ?? raw.token_status);

  const createdRaw =
    raw.created_at ||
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

  const rawWait = raw.est_wait_mins ?? raw.estimated_wait_mins ?? raw.wait_mins;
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
  const params = new URLSearchParams({ from_date: resolvedFrom });
  if (toDate && String(toDate).trim()) {
    params.set("to_date", String(toDate).trim());
  }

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
        price: srv.price ?? "0.00",
        estimatedTimeMin: srv.estimatedTimeMin ?? srv.estimated_time_min ?? 15,
        isActive,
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
    let res = await authFetch(`${API_BASE}/shops/${shopId}/services`, { method: "GET" });
    if (res.status === 404 || res.status === 405) {
      res = await authFetch(`${API_BASE}/shops/${shopId}`, { method: "GET" });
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
  { serviceName, estimatedTimeMin = 15, price = "0.00" } = {}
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

  try {
    const res = await authFetch(`${API_BASE}/shops/${shopId}/services`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        service_name: cleanName,
        estimated_time_min: Math.round(parsedMins),
        price: parsedPrice,
      }),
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
  { serviceName, estimatedTimeMin, price, isActive } = {}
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
    roleId,
    roleName,
    salary: raw.salary ?? "0.00",
    isActive,
    rawStaff: raw,
  };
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
 * Body: { staff_user_id, role_id, salary }.
 */
export async function addShopStaffInApi(
  shopId,
  { staffUserId, roleId, salary = "0.00" } = {}
) {
  if (!shopId) {
    return { ok: false, error: "Shop ID is required." };
  }
  const parsedUserId = Number(staffUserId);
  const parsedRoleId = Number(roleId);
  if (!Number.isFinite(parsedUserId) || parsedUserId <= 0) {
    return { ok: false, error: "Valid Staff User ID (> 0) is required." };
  }
  if (!Number.isFinite(parsedRoleId) || parsedRoleId <= 0) {
    return { ok: false, error: "Valid Staff Role ID (> 0) is required." };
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
        staff_user_id: Math.round(parsedUserId),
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
