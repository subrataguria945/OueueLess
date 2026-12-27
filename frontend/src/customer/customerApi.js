import {
  API_BASE_URL,
  authFetch,
  formatApiError,
  hasBackendEndpoint,
  hasCustomerSession,
} from "../apiClient";
import { formatMemberSince, formatName, decodeJwt } from "../authRole";
import { parseWktPoint } from "../locationUtils";

const UNSUPPORTED_STATUSES = new Set([404, 405, 501]);

function readStoredUser() {
  try {
    const raw = localStorage.getItem("user") || sessionStorage.getItem("user");
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

const CUSTOMER_BOOKINGS_BY_ACCOUNT_KEY = "ql_customer_bookings_by_account";

function getCustomerAccountKeys() {
  if (!hasCustomerSession()) return [];
  const u = readStoredUser();
  const token =
    localStorage.getItem("token") ||
    sessionStorage.getItem("token") ||
    localStorage.getItem("access_token") ||
    sessionStorage.getItem("access_token");
  const jwt = token ? decodeJwt(token) : null;

  const userId = u?.user_id ?? u?.userid ?? u?.id ?? jwt?.user_id ?? jwt?.id ?? null;
  const email = String(u?.email || jwt?.email || "").trim().toLowerCase();

  const keys = [];
  if (userId !== null && userId !== undefined && String(userId).trim() !== "") {
    keys.push(`u:${String(userId).trim()}`);
  }
  if (email) {
    keys.push(`e:${email}`);
  }
  return keys;
}

/**
 * Loads saved bookings for the currently authenticated customer account
 * so bookings remain visible after logout -> login even before GET /users/tokens exists.
 */
export function loadCustomerAccountBookings() {
  const keys = getCustomerAccountKeys();
  if (keys.length === 0) {
    return { activeToken: null, history: [] };
  }
  try {
    const raw = localStorage.getItem(CUSTOMER_BOOKINGS_BY_ACCOUNT_KEY);
    if (!raw) return { activeToken: null, history: [] };
    const store = JSON.parse(raw);
    if (!store || typeof store !== "object") return { activeToken: null, history: [] };

    for (const key of keys) {
      const entry = store[key];
      if (entry && typeof entry === "object") {
        const history = Array.isArray(entry.history) ? entry.history : [];
        const activeToken =
          entry.activeToken && typeof entry.activeToken === "object"
            ? entry.activeToken
            : history.find((t) => isActiveTokenStatus(t?.status)) || null;
        return { activeToken, history };
      }
    }
  } catch {
    // Ignore malformed booking store
  }
  return { activeToken: null, history: [] };
}

/**
 * Persists bookings scoped to the currently authenticated customer account.
 */
export function saveCustomerAccountBookings({ activeToken = null, history = [] } = {}) {
  const keys = getCustomerAccountKeys();
  if (keys.length === 0) return;
  try {
    const raw = localStorage.getItem(CUSTOMER_BOOKINGS_BY_ACCOUNT_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    const nextStore =
      parsed && typeof parsed === "object" && !Array.isArray(parsed) ? { ...parsed } : {};

    const cleanHistory = Array.isArray(history) ? history : [];
    const payload = {
      activeToken: activeToken && typeof activeToken === "object" ? activeToken : null,
      history: cleanHistory,
      updatedAt: Date.now(),
    };
    for (const key of keys) {
      nextStore[key] = payload;
    }
    localStorage.setItem(CUSTOMER_BOOKINGS_BY_ACCOUNT_KEY, JSON.stringify(nextStore));
  } catch {
    // Ignore storage quota errors
  }
}

export function persistUpdatedCustomerUser(patch) {
  try {
    for (const store of [localStorage, sessionStorage]) {
      const raw = store.getItem("user");
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      const next = { ...parsed, ...patch };
      store.setItem("user", JSON.stringify(next));
    }
  } catch {
    // Ignore storage errors
  }
}

/**
 * Normalizes a customer user record returned by /users/me or /auth/login.
 */
export function normalizeCustomerProfile(raw, fallback = {}) {
  const u = raw && typeof raw === "object" ? raw : {};
  const name =
    u.fullname ||
    u.full_name ||
    u.name ||
    fallback.fullname ||
    fallback.name ||
    "";
  const address = u.address ?? u.location ?? fallback.address ?? fallback.location ?? "";
  const avatar =
    u.profile_image ||
    u.profileimage ||
    u.avatar ||
    u.avatarImg ||
    fallback.avatar ||
    localStorage.getItem("customerAvatar") ||
    null;
  const joined = u.joined_date || u.createdat || u.created_at || fallback.joined_date || null;
  const role = u.user_role || u.role || fallback.role || "Customer";

  return {
    userId: u.user_id ?? u.userid ?? u.id ?? fallback.userId ?? null,
    name: formatName(name) || "",
    fullname: formatName(name) || "",
    email: u.email ?? fallback.email ?? "",
    phone: u.phone ?? fallback.phone ?? "",
    location: address,
    address,
    avatar,
    role: role === "Customer" || role === "CUSTOMER" || role === 1 ? "Customer" : role,
    joined_date: joined,
    memberSince: joined ? formatMemberSince(joined) : fallback.memberSince || "Recently",
  };
}

/**
 * Normalizes a token/booking record from the backend database.
 */
export function normalizeBackendToken(raw) {
  if (!raw || typeof raw !== "object") return null;

  const id = raw.token_id ?? raw.booking_id ?? raw.id;
  const tokenNumber =
    raw.token_number ||
    raw.token_no ||
    raw.tokenNumber ||
    (raw.token_code ? `#${raw.token_code}` : raw.queue_number ? `#${raw.queue_number}` : id !== undefined ? `#${id}` : "--");

  const rawWait = raw.est_wait_mins ?? raw.estimated_wait_mins ?? raw.average_wait_time;
  const parsedWait = Number(rawWait);
  const estWaitMins = Number.isFinite(parsedWait) && parsedWait > 0 ? parsedWait : null;

  const envelopeOrTokenStatus = String(raw.token_status || raw.queue_status || "").trim();
  const fallbackRawStatus =
    raw.status && !["SUCCESS", "OK", "CREATED"].includes(String(raw.status).trim().toUpperCase())
      ? raw.status
      : "WAITING";
  const rawStatus = String(envelopeOrTokenStatus || fallbackRawStatus || "WAITING").toUpperCase();
  const status =
    rawStatus === "IN_QUEUE"
      ? "WAITING"
      : ["CANCELED", "CANCELLED", "SKIPPED", "NO_SHOW"].includes(rawStatus)
      ? "CANCELLED"
      : rawStatus;

  const addressParts = [raw.address, raw.city, raw.state].filter(
    (p) => p && String(p).trim() && String(p).trim() !== "N/A"
  );
  const displayLocation =
    raw.location && !parseWktPoint(raw.location)
      ? raw.location
      : addressParts.length > 0
      ? Array.from(new Set(addressParts)).join(", ")
      : raw.shop_address || "Store Location";

  const createdRaw =
    raw.issue_time || raw.created_at || raw.booked_at || raw.booking_date;
  let formattedDate = raw.date || "Today";
  let formattedIssueTime = "";
  if (createdRaw) {
    const parsedDate = new Date(createdRaw);
    if (!Number.isNaN(parsedDate.getTime())) {
      if (!raw.date) {
        formattedDate = parsedDate.toLocaleDateString("en-IN", {
          day: "numeric",
          month: "short",
          year: "numeric",
        });
      }
      formattedIssueTime = parsedDate.toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      });
    }
  }
  const resolvedTimeSlot =
    raw.time_slot || raw.timeSlot || raw.slot_start_time || formattedIssueTime || "";

  return {
    id,
    tokenNumber,
    shopId: raw.shop_id ?? raw.shopId ?? null,
    shopName: raw.shop_name || raw.shopName || "Shop",
    category: raw.category || raw.shop_category || "General",
    serviceId: raw.service_id ?? raw.serviceId ?? null,
    service: raw.service_name || raw.service || "General Service",
    preferredStaffId: raw.preferred_staff_id ?? raw.preferredStaffId ?? raw.staff_id ?? null,
    staffName:
      raw.preferred_staff_name ||
      raw.preferredStaffName ||
      raw.staff_name ||
      raw.staffName ||
      null,
    counter:
      raw.counter_name ||
      raw.counter ||
      (raw.preferred_staff_id || raw.preferred_staff_name || raw.staff_name
        ? "Auto-allocates with staff"
        : "Any Counter"),
    location: displayLocation,
    currentServing: raw.current_serving || raw.currentServing || raw.now_serving || "--",
    peopleAhead:
      raw.people_ahead ??
      raw.peopleAhead ??
      raw.waiting_ahead ??
      raw.queue_position ??
      raw.position ??
      0,
    estWaitMins,
    estWait: estWaitMins ? `${estWaitMins} mins` : raw.est_wait || "--",
    totalQueueLength: raw.total_queue_length ?? raw.totalQueueLength ?? 0,
    progressPct:
      status === "SERVING"
        ? 90
        : status === "COMPLETED"
        ? 100
        : raw.progress_pct ?? 20,
    status,
    date: formattedDate,
    timeSlot: resolvedTimeSlot,
    bookedAt: createdRaw || "",
    qrCode: raw.qr_code || raw.qrCode || `QL-${id || tokenNumber}`,
    notes: raw.notes || "",
    isServerRecord: true,
  };
}

export function isActiveTokenStatus(status) {
  const s = String(status || "").toUpperCase();
  return ["ACTIVE", "WAITING", "SERVING", "IN_QUEUE", "CALLED", "ON_HOLD", "ON HOLD", "HOLD", "HELD"].includes(s);
}

/**
 * Fetches the authenticated customer's profile from GET /users/me if available.
 * If the backend endpoint isn't implemented yet (404/405/501), fails silently.
 */
export async function fetchCustomerProfileFromApi() {
  if (!hasCustomerSession()) {
    return { supported: false, profile: null };
  }
  if (!(await hasBackendEndpoint("get", "/users/me"))) {
    return { supported: false, profile: null };
  }
  try {
    const res = await authFetch(`${API_BASE_URL}/users/me`, { method: "GET" });
    if (UNSUPPORTED_STATUSES.has(res.status)) {
      return { supported: false, profile: null };
    }
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || data.status === "failed") {
      return { supported: false, profile: null };
    }
    const rawUser = data.user || data.data || data;
    const stored = readStoredUser();
    const normalized = normalizeCustomerProfile(rawUser, stored);
    persistUpdatedCustomerUser({
      fullname: normalized.fullname,
      name: normalized.name,
      email: normalized.email,
      phone: normalized.phone,
      address: normalized.address,
      location: normalized.location,
      profile_image: normalized.avatar,
      avatar: normalized.avatar,
      joined_date: normalized.joined_date,
    });
    if (normalized.avatar) {
      localStorage.setItem("customerAvatar", normalized.avatar);
    }
    return { supported: true, profile: normalized };
  } catch {
    return { supported: false, profile: null };
  }
}

/**
 * Updates the authenticated customer's profile in the database via PATCH /users/me.
 */
export async function updateCustomerProfileInApi({ fullname, phone, address, profile_image }) {
  const payload = {};
  if (fullname !== undefined) payload.fullname = String(fullname || "").trim() || null;
  if (phone !== undefined) payload.phone = String(phone || "").trim() || null;
  if (address !== undefined) payload.address = String(address || "").trim() || null;
  if (profile_image !== undefined) payload.profile_image = profile_image || null;

  const res = await authFetch(`${API_BASE_URL}/users/me`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const data = await res.json().catch(() => null);
  if (UNSUPPORTED_STATUSES.has(res.status)) {
    const serverMsg = formatApiError(data, "");
    throw new Error(
      serverMsg
        ? `${serverMsg} (HTTP ${res.status})`
        : `Profile update endpoint returned HTTP ${res.status}.`
    );
  }

  if (!res.ok || data?.status === "failed" || data?.status === 404 || data?.error) {
    throw new Error(formatApiError(data, `Failed to update profile (HTTP ${res.status}).`));
  }

  persistUpdatedCustomerUser({
    ...(payload.fullname !== undefined ? { fullname: payload.fullname, name: payload.fullname } : {}),
    ...(payload.phone !== undefined ? { phone: payload.phone } : {}),
    ...(payload.address !== undefined ? { address: payload.address, location: payload.address } : {}),
    ...(payload.profile_image !== undefined
      ? { profile_image: payload.profile_image, avatar: payload.profile_image }
      : {}),
  });

  return { supported: true, ok: true, data };
}

/**
 * Changes the authenticated customer's password via PUT /auth/password.
 */
export async function changeCustomerPasswordInApi({ email, oldpassword, newpassword }) {
  const res = await authFetch(`${API_BASE_URL}/auth/password`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...(email ? { email } : {}),
      oldpassword,
      newpassword,
    }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || data?.status === "failed" || data?.status === "error") {
    throw new Error(formatApiError(data, "Failed to change password."));
  }
  return data;
}

/**
 * Fetches all bookings/tokens for the authenticated customer from GET /users/tokens.
 * If the backend GET route isn't implemented yet (404/405/501), returns supported: false silently.
 */
export async function fetchCustomerBookingsFromApi() {
  if (!hasCustomerSession()) {
    return { supported: false, activeToken: null, history: [] };
  }
  try {
    const res = await authFetch(`${API_BASE_URL}/users/tokens`, { method: "GET" });
    if (UNSUPPORTED_STATUSES.has(res.status)) {
      return { supported: false, activeToken: null, history: [] };
    }
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || data.status === "failed") {
      return { supported: false, activeToken: null, history: [] };
    }

    const rawList = Array.isArray(data)
      ? data
      : Array.isArray(data.tokens)
      ? data.tokens
      : Array.isArray(data.bookings)
      ? data.bookings
      : Array.isArray(data.items)
      ? data.items
      : Array.isArray(data.results)
      ? data.results
      : Array.isArray(data.records)
      ? data.records
      : Array.isArray(data.data)
      ? data.data
      : Array.isArray(data.data?.tokens)
      ? data.data.tokens
      : Array.isArray(data.data?.bookings)
      ? data.data.bookings
      : Array.isArray(data.data?.items)
      ? data.data.items
      : null;

    if (!rawList) {
      return { supported: false, activeToken: null, history: [] };
    }

    const cached = loadCustomerAccountBookings();
    const cachedByKey = new Map();
    [cached.activeToken, ...(cached.history || [])].filter(Boolean).forEach((ct) => {
      if (ct.id !== undefined && ct.id !== null) cachedByKey.set(`id:${ct.id}`, ct);
      if (ct.shopId && ct.tokenNumber) {
        cachedByKey.set(`st:${ct.shopId}:${ct.tokenNumber}`, ct);
      }
    });

    const history = rawList
      .map(normalizeBackendToken)
      .filter(Boolean)
      .map((item) => {
        const prev =
          cachedByKey.get(`id:${item.id}`) ||
          cachedByKey.get(`st:${item.shopId}:${item.tokenNumber}`) ||
          null;
        if (!prev) return item;
        return {
          ...item,
          preferredStaffId: item.preferredStaffId ?? prev.preferredStaffId ?? null,
          staffName: item.staffName || prev.staffName || null,
          timeSlot: item.timeSlot || prev.timeSlot || "",
          servicePrice: item.servicePrice ?? prev.servicePrice ?? null,
          shopAddress: item.shopAddress || prev.shopAddress || undefined,
          counter:
            item.counter && item.counter !== "Any Counter"
              ? item.counter
              : item.staffName || prev.staffName
              ? "Auto-allocates with staff"
              : item.counter,
        };
      });
    const activeToken = history.find((t) => isActiveTokenStatus(t.status)) || null;
    saveCustomerAccountBookings({ activeToken, history });
    return { supported: true, activeToken, history };
  } catch {
    return { supported: false, activeToken: null, history: [] };
  }
}

const shopServiceDetailsCache = new Map();

function normalizeServiceList(rawList) {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .map((srv) => {
      if (srv === null || srv === undefined) return null;
      if (typeof srv === "number") {
        return { id: srv, name: `Service #${srv}`, price: null, estimatedTimeMin: null, isActive: true };
      }
      if (typeof srv === "object") {
        const idVal = srv.service_id ?? srv.serviceid ?? srv.id ?? srv.serviceId;
        const idNum =
          idVal !== null && idVal !== undefined && Number.isFinite(Number(idVal))
            ? Number(idVal)
            : null;
        const name = String(
          srv.service_name ||
            srv.servicename ||
            srv.name ||
            srv.title ||
            srv.service ||
            (idNum !== null ? `Service #${idNum}` : "")
        ).trim();
        if (!name && idNum === null) return null;
        const rawPrice = srv.price ?? srv.service_price ?? srv.fee ?? srv.amount ?? null;
        const parsedPrice =
          rawPrice !== null && rawPrice !== undefined && String(rawPrice).trim() !== "" && Number.isFinite(Number(rawPrice))
            ? Number(rawPrice)
            : null;
        const rawEst = srv.estimated_time_min ?? srv.estimatedTimeMin ?? srv.duration_min ?? srv.duration ?? null;
        const parsedEst =
          rawEst !== null && rawEst !== undefined && Number.isFinite(Number(rawEst)) && Number(rawEst) > 0
            ? Number(rawEst)
            : null;
        const isActive =
          srv.is_active !== undefined
            ? Boolean(srv.is_active)
            : srv.isActive !== undefined
            ? Boolean(srv.isActive)
            : true;
        return {
          id: idNum,
          name: name || `Service #${idNum}`,
          price: parsedPrice,
          estimatedTimeMin: parsedEst,
          description: String(srv.description || srv.details || "").trim(),
          isActive,
        };
      }
      if (typeof srv === "string" && srv.trim()) {
        return { id: null, name: srv.trim(), price: null, estimatedTimeMin: null, isActive: true };
      }
      return null;
    })
    .filter(Boolean);
}

/**
 * Fetches shop services and service_id from GET /shops/{shop_id}.
 * Supports top-level or nested `{ shop, services, service_id, serviceid }` payloads.
 */
export async function fetchShopServiceDetails(shopId, { fresh = false } = {}) {
  if (!hasCustomerSession() || !shopId) return null;
  const cacheKey = String(shopId);
  if (!fresh && shopServiceDetailsCache.has(cacheKey)) {
    return shopServiceDetailsCache.get(cacheKey);
  }

  try {
    const res = await authFetch(`${API_BASE_URL}/shops/${shopId}`, { method: "GET" });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    if (!data || typeof data !== "object") return null;

    const container = data.data && typeof data.data === "object" ? data.data : data;
    const shopObj = container.shop || data.shop || container;
    const rawServices =
      (Array.isArray(container.services) && container.services) ||
      (Array.isArray(data.services) && data.services) ||
      (Array.isArray(data.shop_services) && data.shop_services) ||
      (Array.isArray(data.service_list) && data.service_list) ||
      (Array.isArray(data.available_services) && data.available_services) ||
      (Array.isArray(shopObj?.services) && shopObj.services) ||
      (Array.isArray(shopObj?.shop_services) && shopObj.shop_services) ||
      (Array.isArray(shopObj?.service_list) && shopObj.service_list) ||
      [];

    const qObj = container.queue || data.queue || null;
    const capObj = container.capacity || data.capacity || null;
    const currentlyServingArr = Array.isArray(qObj?.currentlyServing) ? qObj.currentlyServing : [];
    const firstServing = currentlyServingArr[0] || null;
    const currentServingToken =
      firstServing?.tokenNumber ||
      firstServing?.token_number ||
      (firstServing?.tokenId ? `#${firstServing.tokenId}` : null) ||
      shopObj?.current_token ||
      "--";
    const waitingCount = Number(qObj?.waitingCount ?? shopObj?.waiting_count ?? 0);
    const avgWait =
      Number(qObj?.shopAverageServiceMinLast30Days ?? shopObj?.average_wait_time ?? 0) || null;

    const services = normalizeServiceList(rawServices);
    const directIdCandidate =
      data.service_id ??
      data.serviceid ??
      shopObj?.service_id ??
      shopObj?.serviceid ??
      services.find((s) => s.id !== null)?.id ??
      null;

    const parsedDirectId =
      directIdCandidate !== null &&
      directIdCandidate !== undefined &&
      Number.isFinite(Number(directIdCandidate))
        ? Number(directIdCandidate)
        : null;

    if (services.length === 0 && parsedDirectId !== null) {
      services.push({
        id: parsedDirectId,
        name:
          String(
            data.service_name ||
              data.servicename ||
              shopObj?.service_name ||
              shopObj?.servicename ||
              "General Service"
          ).trim() || "General Service",
      });
    }

    const result = {
      shop: shopObj,
      services,
      serviceId: parsedDirectId,
      queue: {
        waitingCount: Number.isFinite(waitingCount) ? waitingCount : 0,
        servingCount: Number(qObj?.servingCount ?? 0),
        onHoldCount: Number(qObj?.onHoldCount ?? 0),
        currentServing: currentServingToken,
        estWaitMins: avgWait,
      },
      capacity: capObj,
      raw: data,
    };
    shopServiceDetailsCache.set(cacheKey, result);
    return result;
  } catch {
    return null;
  }
}

/**
 * Books a queue token via POST /users/tokens.
 * Resolves service_id from modal selection, shop object, or GET /shops/{shop_id}.
 */
export async function bookCustomerTokenInApi({
  shop,
  serviceId,
  comboId = null,
  bookingMode = null,
  slotDate = null,
  slotTime = null,
  counterId = null,
  preferredStaffId = null,
  service,
}) {
  if (!hasCustomerSession() || !shop?.id) {
    return { supported: false, reason: "no_session_or_shop", token: null };
  }

  let resolvedServiceId =
    serviceId !== undefined && serviceId !== null && Number.isFinite(Number(serviceId))
      ? Number(serviceId)
      : null;

  const pickServiceIdFromList = (list) => {
    const normalized = normalizeServiceList(list);
    if (normalized.length === 0) return null;
    const matched = service
      ? normalized.find((srv) => srv.name.toLowerCase() === String(service).toLowerCase())
      : null;
    return matched?.id ?? normalized.find((srv) => srv.id !== null)?.id ?? null;
  };

  if (!resolvedServiceId) {
    resolvedServiceId = pickServiceIdFromList(shop.rawServices);
  }
  if (!resolvedServiceId) {
    const direct =
      shop.serviceId ?? shop.rawShop?.service_id ?? shop.rawShop?.serviceid ?? null;
    if (direct !== null && direct !== undefined && Number.isFinite(Number(direct))) {
      resolvedServiceId = Number(direct);
    }
  }

  if (!resolvedServiceId) {
    const detail = await fetchShopServiceDetails(shop.id);
    if (detail) {
      resolvedServiceId = pickServiceIdFromList(detail.services) ?? detail.serviceId ?? null;
    }
  }

  const finalServiceId = resolvedServiceId ?? 1;
  const parsedComboId =
    comboId !== null && comboId !== undefined && Number.isFinite(Number(comboId))
      ? Number(comboId)
      : null;
  const parsedCounterId =
    counterId !== null && counterId !== undefined && Number.isFinite(Number(counterId)) && Number(counterId) > 0
      ? Number(counterId)
      : null;
  const parsedPreferredStaffId =
    preferredStaffId !== null &&
    preferredStaffId !== undefined &&
    Number.isFinite(Number(preferredStaffId)) &&
    Number(preferredStaffId) > 0
      ? Number(preferredStaffId)
      : null;
  const normalizedMode =
    bookingMode === 1 || bookingMode === 2 ? Number(bookingMode) : null;

  const requestBody = {
    shop_id: Number(shop.id),
    service_id: parsedComboId ? null : finalServiceId,
    ...(parsedComboId ? { combo_id: parsedComboId } : {}),
    booking_mode_id: normalizedMode || 1,
    booking_date: normalizedMode === 2 ? slotDate || null : null,
    slot_start_time: normalizedMode === 2 ? slotTime || null : null,
    ...(parsedCounterId ? { counter_id: parsedCounterId } : {}),
    ...(parsedPreferredStaffId ? { preferred_staff_id: parsedPreferredStaffId } : {}),
  };

  const res = await authFetch(`${API_BASE_URL}/users/tokens`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(requestBody),
  });

  if (UNSUPPORTED_STATUSES.has(res.status)) {
    return { supported: false, reason: "endpoint_not_ready", token: null };
  }

  const data = await res.json().catch(() => null);
  if (!res.ok || data?.status === "failed" || data?.status === "error") {
    throw new Error(formatApiError(data, "Failed to book queue token."));
  }

  const rawPayload =
    data?.token ||
    data?.booking ||
    (data?.data && typeof data.data === "object" ? data.data : null) ||
    (data && typeof data === "object" ? data : {});

  const normalized = normalizeBackendToken({
    shop_id: shop.id,
    shop_name: shop.name,
    address: shop.location,
    service_name: service,
    service_id: finalServiceId,
    ...rawPayload,
  });
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("ql:notifications-refresh"));
    setTimeout(() => window.dispatchEvent(new CustomEvent("ql:notifications-refresh")), 1500);
  }
  return { supported: true, token: normalized, data };
}

/**
 * Attempts to cancel an active token via DELETE /users/tokens/{id} if backend supports it.
 */
export async function cancelCustomerTokenInApi(tokenId) {
  if (!hasCustomerSession() || !tokenId || String(tokenId).startsWith("TKN-")) {
    return { supported: false };
  }
  try {
    const res = await authFetch(`${API_BASE_URL}/users/tokens/${tokenId}`, {
      method: "DELETE",
    });
    if (UNSUPPORTED_STATUSES.has(res.status)) {
      return { supported: false };
    }
    const data = await res.json().catch(() => null);
    if (!res.ok || data?.status === "failed") {
      throw new Error(formatApiError(data, "Failed to cancel token."));
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("ql:notifications-refresh"));
      setTimeout(() => window.dispatchEvent(new CustomEvent("ql:notifications-refresh")), 1500);
    }
    return { supported: true, data };
  } catch (err) {
    if (err?.message) throw err;
    return { supported: false };
  }
}

function getSlotPeriodLabel(timeStr) {
  const hour = Number(String(timeStr || "").split(":")[0]);
  if (!Number.isFinite(hour)) return "Morning";
  if (hour < 12) return "Morning";
  if (hour < 17) return "Afternoon";
  return "Evening";
}

function formatSlotTime12h(timeStr) {
  const raw = String(timeStr || "").trim();
  const [hStr, mStr] = raw.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return raw;
  const ampm = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 || 12;
  return `${String(h12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${ampm}`;
}

/**
 * Fetches available time slots for a shop via GET /shops/{shop_id}/slots.
 * Requires date and either serviceId or comboId. counterId is optional.
 */
export async function fetchShopSlotsFromApi(
  shopId,
  { date, serviceId = null, comboId = null, counterId = null } = {}
) {
  if (!shopId || !date || (!serviceId && !comboId)) {
    return { supported: true, slots: [], error: null };
  }

  const params = new URLSearchParams();
  params.set("date", String(date));
  if (serviceId) {
    params.set("service_id", String(serviceId));
  }
  if (comboId) {
    params.set("combo_id", String(comboId));
  }
  if (counterId && counterId !== "any" && Number.isFinite(Number(counterId))) {
    params.set("counter_id", String(counterId));
  }

  try {
    const res = await authFetch(`${API_BASE_URL}/shops/${shopId}/slots?${params.toString()}`, {
      method: "GET",
    });
    if (UNSUPPORTED_STATUSES.has(res.status)) {
      return { supported: false, slots: [], error: null };
    }
    const data = await res.json().catch(() => null);
    if (!res.ok || data?.status === "failed" || data?.status === "error") {
      return {
        supported: true,
        slots: [],
        error: formatApiError(data, `Could not load slots (HTTP ${res.status}).`),
      };
    }

    const rawList = Array.isArray(data)
      ? data
      : Array.isArray(data?.slots)
      ? data.slots
      : Array.isArray(data?.data?.slots)
      ? data.data.slots
      : Array.isArray(data?.data)
      ? data.data
      : [];

    const slots = rawList
      .filter((s) => s && typeof s === "object")
      .map((s, idx) => {
        const rawTime = String(
          s.slot_start_time || s.slotStartTime || s.slot_time || s.slotTime || s.start_time || s.time || ""
        ).trim();
        const rawEnd = String(s.slot_end_time || s.slotEndTime || s.end_time || s.endTime || "").trim();
        const label = rawTime ? formatSlotTime12h(rawTime) : s.slot_label || s.label || `Slot ${idx + 1}`;
        const rangeLabel = rawEnd
          ? `${label} – ${formatSlotTime12h(rawEnd)}`
          : s.slot_label || label;
        const availCount =
          s.available_counters_count !== undefined
            ? Number(s.available_counters_count)
            : s.available_counters !== undefined
            ? Number(s.available_counters)
            : s.availableCounters !== undefined
            ? Number(s.availableCounters)
            : null;
        const isFull = Boolean(
          s.is_full ?? s.isFull ?? (availCount !== null && Number.isFinite(availCount) && availCount <= 0)
        );
        const isAvailable =
          !isFull &&
          (s.is_available !== undefined
            ? Boolean(s.is_available)
            : s.isAvailable !== undefined
            ? Boolean(s.isAvailable)
            : true);
        return {
          id: s.id || rawTime || `slot-${idx}`,
          slotTime: rawTime || label,
          label,
          rangeLabel,
          period: s.period || getSlotPeriodLabel(rawTime),
          availableCounters: availCount,
          isFull,
          isAvailable,
          statusText: isFull
            ? "Full"
            : !isAvailable
            ? "Unavailable"
            : availCount !== null && Number.isFinite(availCount)
            ? `${availCount} free`
            : "Available",
        };
      });

    return { supported: true, slots, error: null, raw: data };
  } catch (err) {
    return {
      supported: true,
      slots: [],
      error: err?.message || "Failed to load time slots.",
    };
  }
}
