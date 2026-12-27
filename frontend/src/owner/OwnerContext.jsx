import { useState, useEffect, useCallback } from "react";
import { authFetch, clearTokens, API_BASE_URL, safeCacheJson, isNetworkFailure, getAccessToken, formatApiError, resolveBackendUrl, isDemoSessionToken } from "../apiClient";
import { unsubscribeFromPushNotifications } from "../pushNotifications";
import { decodeJwt } from "../authRole";
import {
  resolveShopImage,
  fetchShopTokensFromApi,
  fetchShopCountersFromApi,
  fetchShopServicesFromApi,
  fetchShopCombosFromApi,
  fetchShopStaffFromApi,
  createShopServiceInApi,
  updateShopServiceInApi,
  createShopComboInApi,
  updateShopComboInApi,
  createShopCounterInApi,
  updateShopCounterInApi,
  addShopStaffInApi,
  updateShopStaffInApi,
  callNextTokenInApi,
  issueWalkinTokenInApi,
  manageShopTokenInApi,
  normalizeOperatingHours,
} from "../shopUtils";
import { parseWktPoint } from "../locationUtils";
import { runThemeTransition } from "../themeTransition";
import { OwnerContext } from "./useOwner";

function getStoredUser() {
  try {
    const raw = localStorage.getItem("user") || sessionStorage.getItem("user");
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function normalizeOwnerShop(s) {
  const isActive =
    s.is_active !== undefined
      ? Boolean(s.is_active)
      : s.isActive !== undefined
      ? Boolean(s.isActive)
      : true;

  const isQueueOpen =
    s.is_queue_open !== undefined && s.is_queue_open !== null
      ? Boolean(s.is_queue_open)
      : s.isQueueOpen !== undefined
      ? Boolean(s.isQueueOpen)
      : s.is_open !== undefined
      ? Boolean(s.is_open)
      : true;

  const wktCoords =
    parseWktPoint(s.location) ||
    parseWktPoint(s.geo_location) ||
    parseWktPoint(s.coordinates) ||
    parseWktPoint(s.rawShop?.location);

  const addressParts = [s.address, s.city, s.state, s.pincode].filter(
    (p) => p && typeof p !== "object" && String(p).trim() && String(p).trim() !== "N/A"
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
      : "Location not set";

  return {
    id: s.shop_id ?? s.id,
    ownerId: s.owner_id ?? s.ownerId ?? null,
    name: s.shop_name || s.name || "Untitled Shop",
    description: s.description || "",
    address: s.address || "",
    city: s.city || "",
    state: s.state || "",
    pincode: s.pincode || "",
    location: displayLocation,
    phone: s.phone || "",
    email: s.email || "",
    latitude: s.latitude ?? s.lat ?? wktCoords?.latitude ?? "",
    longitude: s.longitude ?? s.lng ?? s.lon ?? wktCoords?.longitude ?? "",
    image: resolveShopImage(s),
    maxDailyTokens: s.max_daily_tokens ?? s.maxDailyTokens ?? null,
    isActive,
    isQueueOpen,
    operatingHours: s.operating_hours || s.operatingHours || null,
    currentToken: s.current_token || s.currentToken || "--",
    waitingCount: s.waiting_count ?? s.waitingCount ?? 0,
    avgWaitTime: s.average_wait_time ? `${s.average_wait_time} mins` : s.avgWaitTime || "--",
    rawShop: s,
  };
}

export function OwnerProvider({ children }) {
  const [theme, setTheme] = useState(() => localStorage.getItem("ql_owner_theme") || "light");
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth > 1024 : true
  );
  const [dashboardToast, setDashboardToast] = useState(null);

  const showToast = useCallback((message, type = "success") => {
    setDashboardToast({ message, type });
    setTimeout(() => {
      setDashboardToast((curr) => (curr?.message === message ? null : curr));
    }, 4000);
  }, []);

  const toggleTheme = useCallback((event) => {
    runThemeTransition(event, () => {
      setTheme((prev) => {
        const next = prev === "light" ? "dark" : "light";
        localStorage.setItem("ql_owner_theme", next);
        return next;
      });
    });
  }, []);

  const [ownerProfile, setOwnerProfile] = useState(() => {
    const u = getStoredUser();
    return {
      userId: u.user_id ?? u.userid ?? u.id ?? null,
      ownerId: u.owner_id ?? u.ownerid ?? null,
      name: u.fullname || u.full_name || u.name || "Shop Owner",
      email: u.email || "",
      phone: u.phone || "",
      address: u.address || "",
      avatarImg: u.profile_image || u.profileimage || u.avatar || null,
      role: "Shop Owner",
    };
  });

  const userStorageKey = ownerProfile.userId || ownerProfile.email || "default";
  const shopsStorageKey = `ql_owner_shops_${userStorageKey}`;
  const queueStorageKey = `ql_owner_queue_${userStorageKey}`;

  const [shops, setShops] = useState(() => {
    try {
      const saved = localStorage.getItem(shopsStorageKey);
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed.map(normalizeOwnerShop) : [];
    } catch {
      return [];
    }
  });
  const [isShopsLoading, setIsShopsLoading] = useState(false);
  const [shopsError, setShopsError] = useState(null);
  const [togglingShopId, setTogglingShopId] = useState(null);
  const [isQueueLoading, setIsQueueLoading] = useState(false);
  const [queueError, setQueueError] = useState(null);
  const [countersByShop, setCountersByShop] = useState({});
  const [servicesByShop, setServicesByShop] = useState({});
  const [combosByShop, setCombosByShop] = useState({});
  const [staffByShop, setStaffByShop] = useState({});
  const [isCountersLoading, setIsCountersLoading] = useState(false);
  const [countersError, setCountersError] = useState(null);
  const [isCombosLoading, setIsCombosLoading] = useState(false);
  const [combosError, setCombosError] = useState(null);
  const [isStaffLoading, setIsStaffLoading] = useState(false);
  const [staffError, setStaffError] = useState(null);

  const [queueByShop, setQueueByShop] = useState(() => {
    try {
      const saved = localStorage.getItem(queueStorageKey);
      const parsed = saved ? JSON.parse(saved) : {};
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  });

  const saveShopsCache = useCallback(
    (list) => {
      safeCacheJson(shopsStorageKey, list);
    },
    [shopsStorageKey]
  );

  const saveQueueCache = useCallback(
    (nextMap) => {
      try {
        localStorage.setItem(queueStorageKey, JSON.stringify(nextMap));
      } catch {
        // Ignore storage quota errors
      }
    },
    [queueStorageKey]
  );

  const fetchShopTokens = useCallback(
    async (shopId, { fromDate, toDate, silent = false } = {}) => {
      if (!shopId) return { ok: false, tokens: [] };
      if (!silent) {
        setIsQueueLoading(true);
        setQueueError(null);
      }

      const result = await fetchShopTokensFromApi(shopId, { fromDate, toDate });
      if (result.ok) {
        const key = String(shopId);
        setQueueByShop((prev) => {
          if (JSON.stringify(prev[key]) === JSON.stringify(result.tokens)) {
            return prev;
          }
          const next = { ...prev, [key]: result.tokens };
          saveQueueCache(next);
          return next;
        });
        if (!silent) setQueueError(null);
      } else if (result.status === 404) {
        const key = String(shopId);
        setQueueByShop((prev) => {
          if (Array.isArray(prev[key]) && prev[key].length === 0) return prev;
          const next = { ...prev, [key]: [] };
          saveQueueCache(next);
          return next;
        });
        if (!silent) setQueueError(null);
      } else if (!silent) {
        setQueueError(result.error || "Could not load shop tokens.");
      }

      if (!silent) setIsQueueLoading(false);
      return result;
    },
    [saveQueueCache]
  );

  const fetchShopCounters = useCallback(async (shopId, { silent = false } = {}) => {
    if (!shopId) return { ok: false, counters: [] };
    if (!silent) {
      setIsCountersLoading(true);
      setCountersError(null);
    }

    const result = await fetchShopCountersFromApi(shopId);
    if (result.ok) {
      setCountersByShop((prev) => ({ ...prev, [String(shopId)]: result.counters }));
      if (!silent) setCountersError(null);
    } else if (!silent && result.status !== 404) {
      setCountersError(result.error || "Could not load counters.");
    }

    if (!silent) setIsCountersLoading(false);
    return result;
  }, []);

  const fetchShopServices = useCallback(async (shopId) => {
    if (!shopId) return { ok: false, services: [] };
    const result = await fetchShopServicesFromApi(shopId);
    if (result.ok) {
      setServicesByShop((prev) => ({ ...prev, [String(shopId)]: result.services }));
    }
    return result;
  }, []);

  const fetchShopStaff = useCallback(async (shopId, { silent = false } = {}) => {
    if (!shopId) return { ok: false, staff: [] };
    if (!silent) {
      setIsStaffLoading(true);
      setStaffError(null);
    }
    const result = await fetchShopStaffFromApi(shopId);
    if (result.ok) {
      setStaffByShop((prev) => ({ ...prev, [String(shopId)]: result.staff }));
      if (!silent) setStaffError(null);
    } else if (!silent && result.status !== 404) {
      setStaffError(result.error || "Could not load shop staff.");
    }
    if (!silent) setIsStaffLoading(false);
    return result;
  }, []);

  const createShopService = useCallback(
    async (shopId, payload, { skipRefetch = false, silent = false } = {}) => {
      const res = await createShopServiceInApi(shopId, payload);
      if (!res.ok) {
        if (!silent) showToast(res.error || "Failed to add service.", "error");
        return res;
      }
      if (!silent) showToast(res.message || "Service added successfully!", "success");
      if (!skipRefetch) await fetchShopServices(shopId);
      return res;
    },
    [fetchShopServices, showToast]
  );

  const updateShopService = useCallback(
    async (shopId, serviceId, payload) => {
      const res = await updateShopServiceInApi(shopId, serviceId, payload);
      if (!res.ok) {
        showToast(res.error || "Failed to update service.", "error");
        return res;
      }
      showToast(res.message || "Service updated successfully!", "success");
      await fetchShopServices(shopId);
      return res;
    },
    [fetchShopServices, showToast]
  );

  const fetchShopCombos = useCallback(async (shopId, { silent = false } = {}) => {
    if (!shopId) return { ok: false, combos: [] };
    if (!silent) {
      setIsCombosLoading(true);
      setCombosError(null);
    }
    const result = await fetchShopCombosFromApi(shopId);
    if (result.ok) {
      setCombosByShop((prev) => ({ ...prev, [String(shopId)]: result.combos }));
      if (!silent) setCombosError(null);
    } else if (!silent && result.status !== 404) {
      setCombosError(result.error || "Could not load combos.");
    }
    if (!silent) setIsCombosLoading(false);
    return result;
  }, []);

  const createShopCombo = useCallback(
    async (shopId, payload, { skipRefetch = false, silent = false } = {}) => {
      const res = await createShopComboInApi(shopId, payload);
      if (!res.ok) {
        if (!silent) showToast(res.error || "Failed to create combo.", "error");
        return res;
      }
      if (!silent) showToast(res.message || "Combo created successfully!", "success");
      if (!skipRefetch) await fetchShopCombos(shopId, { silent: true });
      return res;
    },
    [fetchShopCombos, showToast]
  );

  const updateShopCombo = useCallback(
    async (shopId, comboId, payload) => {
      const res = await updateShopComboInApi(shopId, comboId, payload);
      if (!res.ok) {
        showToast(res.error || "Failed to update combo.", "error");
        return res;
      }
      showToast(res.message || "Combo updated successfully!", "success");
      await fetchShopCombos(shopId, { silent: true });
      return res;
    },
    [fetchShopCombos, showToast]
  );

  const createShopCounter = useCallback(
    async (shopId, payload) => {
      const res = await createShopCounterInApi(shopId, payload);
      if (!res.ok) {
        showToast(res.error || "Failed to add counter.", "error");
        return res;
      }
      showToast(res.message || "Counter created!", "success");
      await fetchShopCounters(shopId, { silent: true });
      return res;
    },
    [fetchShopCounters, showToast]
  );

  const addShopStaff = useCallback(
    async (shopId, payload, { skipRefetch = false, silent = false } = {}) => {
      const res = await addShopStaffInApi(shopId, payload);
      if (!res.ok) {
        if (!silent) showToast(res.error || "Failed to add staff.", "error");
        return res;
      }
      if (!silent) showToast(res.message || "Staff member added!", "success");
      if (!skipRefetch) await fetchShopStaff(shopId, { silent: true });
      return res;
    },
    [fetchShopStaff, showToast]
  );

  const updateShopStaff = useCallback(
    async (shopId, staffId, payload) => {
      const res = await updateShopStaffInApi(shopId, staffId, payload);
      if (!res.ok) {
        showToast(res.error || "Failed to update staff.", "error");
        return res;
      }
      showToast(res.message || "Staff details updated!", "success");
      await fetchShopStaff(shopId, { silent: true });
      return res;
    },
    [fetchShopStaff, showToast]
  );

  const saveOwnerIdToStorage = useCallback((resolvedId, meta = {}) => {
    const numId = Number(resolvedId);
    if (!Number.isFinite(numId) || numId <= 0) return;
    setOwnerProfile((prev) => (prev.ownerId === numId ? prev : { ...prev, ownerId: numId }));
    try {
      for (const store of [localStorage, sessionStorage]) {
        const raw = store.getItem("user");
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Number(parsed.owner_id) !== numId) {
            store.setItem("user", JSON.stringify({ ...parsed, owner_id: numId }));
          }
        }
      }
      const userObj = getStoredUser();
      const uid = meta.userId ?? userObj?.user_id ?? userObj?.userid ?? userObj?.id;
      const em = String(meta.email ?? userObj?.email ?? "").trim().toLowerCase();
      const mapRaw = localStorage.getItem("ql_owner_id_map");
      const idMap = mapRaw ? JSON.parse(mapRaw) : {};
      const nextMap = idMap && typeof idMap === "object" && !Array.isArray(idMap) ? { ...idMap } : {};
      if (uid) nextMap[`u:${uid}`] = numId;
      if (em) nextMap[`e:${em}`] = numId;
      localStorage.setItem("ql_owner_id_map", JSON.stringify(nextMap));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const resolveOwnerIdCandidate = useCallback(async () => {
    if (ownerProfile.ownerId) return ownerProfile.ownerId;

    const stored = getStoredUser();
    const jwtPayload = decodeJwt(getAccessToken());
    const cleanOwnerEmail = String(ownerProfile.email || "").trim().toLowerCase();
    const cleanOwnerPhone = String(ownerProfile.phone || "").replace(/\D/g, "").slice(-10);
    const cleanOwnerName = String(ownerProfile.name || "").trim().toLowerCase();

    let mappedOwnerId = null;
    try {
      const mapRaw = localStorage.getItem("ql_owner_id_map");
      const idMap = mapRaw ? JSON.parse(mapRaw) : null;
      if (idMap && typeof idMap === "object") {
        mappedOwnerId =
          (ownerProfile.userId ? idMap[`u:${ownerProfile.userId}`] : null) ??
          (cleanOwnerEmail ? idMap[`e:${cleanOwnerEmail}`] : null) ??
          null;
      }
    } catch {
      // Ignore malformed id map
    }

    const storedOwnerId =
      stored?.owner_id ??
      stored?.ownerid ??
      stored?.ownerId ??
      jwtPayload?.owner_id ??
      jwtPayload?.ownerid ??
      jwtPayload?.ownerId ??
      mappedOwnerId ??
      null;
    if (storedOwnerId) {
      const numericId = Number(storedOwnerId);
      if (Number.isFinite(numericId) && numericId > 0) {
        saveOwnerIdToStorage(numericId, { userId: ownerProfile.userId, email: cleanOwnerEmail });
        return numericId;
      }
    }

    const shopMatchesOwner = (s) => {
      if (!s || typeof s !== "object") return false;
      const raw = s.rawShop || s;
      const sOwnerUserId = raw.owner_user_id ?? raw.ownerUserId ?? s.owner_user_id ?? s.user_id;
      if (ownerProfile.userId && sOwnerUserId && Number(sOwnerUserId) === Number(ownerProfile.userId)) {
        return true;
      }
      const sEmail = String(raw.owner_email || s.owner_email || raw.email || s.email || "")
        .trim()
        .toLowerCase();
      if (cleanOwnerEmail && sEmail && sEmail === cleanOwnerEmail) {
        return true;
      }
      const sPhone = String(raw.phone || s.phone || "").replace(/\D/g, "").slice(-10);
      if (cleanOwnerPhone && sPhone && sPhone === cleanOwnerPhone) {
        return true;
      }
      const sOwnerName = String(raw.owner_name || s.owner_name || raw.owner || s.owner || "")
        .trim()
        .toLowerCase();
      return Boolean(cleanOwnerName && sOwnerName && sOwnerName === cleanOwnerName);
    };

    // Check cached owners directory or shop caches if present on same browser
    try {
      const savedOwners = JSON.parse(localStorage.getItem("ql_admin_owners_list") || "[]");
      if (Array.isArray(savedOwners)) {
        const match = savedOwners.find(
          (o) =>
            (ownerProfile.userId && Number(o.userId || o.user_id) === Number(ownerProfile.userId)) ||
            (cleanOwnerEmail && String(o.email || "").trim().toLowerCase() === cleanOwnerEmail)
        );
        const foundId = match?.owner_id ?? match?.id;
        if (foundId) {
          saveOwnerIdToStorage(Number(foundId), { userId: ownerProfile.userId, email: cleanOwnerEmail });
          return Number(foundId);
        }
      }

      for (const cacheKey of ["ql_admin_shops_list", "ql_shops"]) {
        const cachedShops = JSON.parse(localStorage.getItem(cacheKey) || "[]");
        if (!Array.isArray(cachedShops)) continue;
        const matchedShop = cachedShops.find(shopMatchesOwner);
        const foundOwnerId =
          matchedShop?.owner_id ??
          matchedShop?.ownerId ??
          matchedShop?.rawShop?.owner_id ??
          null;
        if (foundOwnerId) {
          saveOwnerIdToStorage(Number(foundOwnerId), { userId: ownerProfile.userId, email: cleanOwnerEmail });
          return Number(foundOwnerId);
        }
      }
    } catch {
      // Ignore malformed cache
    }

    // Check public /shops/search + /shops/{shop_id} detail lookup + /owners/shops?owner_id=...
    if (ownerProfile.userId || cleanOwnerEmail || cleanOwnerPhone || cleanOwnerName) {
      let maxKnownOwnerId = 0;

      try {
        const searchUrls = [];
        if (cleanOwnerName) {
          searchUrls.push(
            `${API_BASE_URL}/shops/search?location=&search=${encodeURIComponent(cleanOwnerName)}`
          );
        }
        searchUrls.push(`${API_BASE_URL}/shops/search?location=&search=`);

        const seenIds = new Set();
        const combinedList = [];
        for (const url of searchUrls) {
          const searchRes = await fetch(resolveBackendUrl(url)).catch(() => null);
          if (!searchRes?.ok) continue;
          const searchData = await searchRes.json().catch(() => null);
          const list = Array.isArray(searchData)
            ? searchData
            : Array.isArray(searchData?.shops)
            ? searchData.shops
            : Array.isArray(searchData?.data)
            ? searchData.data
            : [];

          for (const item of list) {
            const oid = Number(item?.owner_id ?? item?.ownerId ?? 0);
            if (Number.isFinite(oid) && oid > maxKnownOwnerId) maxKnownOwnerId = oid;
            const sid = item?.shop_id ?? item?.id;
            const key = sid !== undefined && sid !== null ? String(sid) : JSON.stringify(item);
            if (!seenIds.has(key)) {
              seenIds.add(key);
              combinedList.push(item);
            }
          }

          const directMatch = combinedList.find(shopMatchesOwner);
          if (directMatch) {
            const directOwnerId = directMatch.owner_id ?? directMatch.ownerId;
            if (directOwnerId) {
              saveOwnerIdToStorage(Number(directOwnerId), { userId: ownerProfile.userId, email: cleanOwnerEmail });
              return Number(directOwnerId);
            }
            const matchedShopId = directMatch.shop_id ?? directMatch.id;
            if (matchedShopId) {
              const detRes = await authFetch(`${API_BASE_URL}/shops/${matchedShopId}`, { method: "GET" });
              if (detRes.ok) {
                const det = await detRes.json().catch(() => null);
                const detObj = det?.shop || det?.data || det;
                if (detObj?.owner_id) {
                  saveOwnerIdToStorage(Number(detObj.owner_id), { userId: ownerProfile.userId, email: cleanOwnerEmail });
                  return Number(detObj.owner_id);
                }
              }
            }
          }
        }

        // Probe candidate owner_ids directly via GET /owners/shops?owner_id={cid}
        // (ShopDetails includes owner_user_id and owner_name, and returns both open and closed shops).
        const seenListOwnerIds = [];
        const seenSet = new Set();
        const sortedByNewest = [...combinedList].sort(
          (a, b) => Number(b?.shop_id ?? b?.id ?? 0) - Number(a?.shop_id ?? a?.id ?? 0)
        );
        for (const s of sortedByNewest) {
          const oid = Number(s?.owner_id ?? s?.ownerId ?? 0);
          if (Number.isFinite(oid) && oid > 0 && !seenSet.has(oid)) {
            seenSet.add(oid);
            seenListOwnerIds.push(oid);
          }
        }

        const upper = Math.min(Math.max(maxKnownOwnerId + 8, 25), 50);
        const unseenOwnerIds = [];
        for (let cid = upper; cid >= 1; cid--) {
          if (!seenSet.has(cid)) {
            unseenOwnerIds.push(cid);
          }
        }
        const candidateOwnerIds = [...seenListOwnerIds, ...unseenOwnerIds];

        for (let i = 0; i < candidateOwnerIds.length; i += 6) {
          const batch = candidateOwnerIds.slice(i, i + 6);
          const results = await Promise.all(
            batch.map(async (cid) => {
              try {
                const r = await authFetch(
                  `${API_BASE_URL}/owners/shops?owner_id=${cid}&page=1&limit=10`,
                  { method: "GET" }
                );
                if (!r.ok) return null;
                const d = await r.json().catch(() => null);
                const arr = Array.isArray(d)
                  ? d
                  : Array.isArray(d?.data)
                  ? d.data
                  : Array.isArray(d?.shops)
                  ? d.shops
                  : [];
                if (arr.some(shopMatchesOwner)) return cid;
                return null;
              } catch {
                return null;
              }
            })
          );
          const foundCid = results.find(Boolean);
          if (foundCid) {
            saveOwnerIdToStorage(Number(foundCid), { userId: ownerProfile.userId, email: cleanOwnerEmail });
            return Number(foundCid);
          }
        }
      } catch {
        // Ignore network error during fallback lookup
      }
    }

    return null;
  }, [ownerProfile.ownerId, ownerProfile.userId, ownerProfile.email, ownerProfile.phone, ownerProfile.name, saveOwnerIdToStorage]);

  const fetchOwnerShops = useCallback(async (overrideOwnerId = null, options = {}) => {
    const opts =
      overrideOwnerId && typeof overrideOwnerId === "object" && !Array.isArray(overrideOwnerId)
        ? overrideOwnerId
        : options;
    const silent = Boolean(opts?.silent);
    if (isDemoSessionToken(getAccessToken())) {
      if (!silent) setIsShopsLoading(false);
      return;
    }
    if (!silent) {
      setIsShopsLoading(true);
      setShopsError(null);
    }
    const validOverride =
      overrideOwnerId && (typeof overrideOwnerId === "number" || typeof overrideOwnerId === "string")
        ? overrideOwnerId
        : null;
    const lookupOwnerId = validOverride || (await resolveOwnerIdCandidate());

    if (!lookupOwnerId) {
      if (!silent) setIsShopsLoading(false);
      return;
    }

    try {
      const combined = [];
      let page = 1;
      let lastRes = null;
      let lastData = null;

      while (page <= 10) {
        const params = new URLSearchParams({
          owner_id: String(lookupOwnerId),
          page: String(page),
          limit: "50",
        });
        const res = await authFetch(
          `${API_BASE_URL}/owners/shops?${params.toString()}`,
          { method: "GET" }
        );
        const data = await res.json().catch(() => null);
        lastRes = res;
        lastData = data;

        if (!res.ok) break;

        const pageList = Array.isArray(data)
          ? data
          : Array.isArray(data?.shops)
          ? data.shops
          : Array.isArray(data?.data)
          ? data.data
          : null;

        if (!pageList) break;
        combined.push(...pageList);
        if (!data?.pagination?.has_next) break;
        page += 1;
      }

      if (lastRes?.ok) {
        const normalized = combined.map(normalizeOwnerShop);
        setShops((prev) =>
          JSON.stringify(prev) === JSON.stringify(normalized) ? prev : normalized
        );
        saveShopsCache(normalized);
        if (normalized[0]?.ownerId) {
          saveOwnerIdToStorage(Number(normalized[0].ownerId));
        }
        setShopsError(null);

        // Only pre-sync tokens on initial non-silent load so we don't overwrite active date filters
        if (!silent) {
          Promise.all(
            normalized.map((s) => fetchShopTokens(s.id, { silent: true }))
          ).catch(() => {});
        }
      } else if (lastRes?.status === 404) {
        setShops((prev) => (prev.length === 0 ? prev : []));
        saveShopsCache([]);
        setShopsError(null);
      } else if (!silent) {
        setShopsError(
          formatApiError(lastData, `Unable to sync shops (HTTP ${lastRes?.status || 500}).`)
        );
      }
    } catch (err) {
      if (!silent) {
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          setShopsError("You appear to be offline. Showing cached shop data if available.");
        } else if (isNetworkFailure(err)) {
          setShopsError("Could not connect to server. Showing cached shop data if available.");
        } else {
          setShopsError(err?.message || "Unable to load shop data.");
        }
      }
    } finally {
      if (!silent) setIsShopsLoading(false);
    }
  }, [resolveOwnerIdCandidate, saveShopsCache, saveOwnerIdToStorage, fetchShopTokens]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) fetchOwnerShops();
    });

    // Sync Owner profile from GET /users/me if token is valid
    if (getAccessToken()) {
      authFetch(`${API_BASE_URL}/users/me`, { method: "GET" })
        .then((res) => (res.ok ? res.json().catch(() => null) : null))
        .then((data) => {
          const u = data?.data || data?.user || data;
          if (!active || !u || typeof u !== "object" || (!u.email && !u.user_id)) return;
          setOwnerProfile((prev) => ({
            ...prev,
            userId: u.user_id ?? u.userid ?? prev.userId,
            name: u.fullname || u.full_name || u.name || prev.name,
            email: u.email || prev.email,
            phone: u.phone ?? prev.phone,
            address: u.address ?? prev.address,
            avatarImg: u.profile_image || u.profileimage || prev.avatarImg,
          }));
        })
        .catch(() => {});
    }

    return () => {
      active = false;
    };
  }, [fetchOwnerShops]);

  // Refresh owner shops silently in background without flickering
  useEffect(() => {
    const syncLiveData = () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      if (!getAccessToken()) return;
      fetchOwnerShops({ silent: true });
    };

    const timerId = setInterval(syncLiveData, 20000);
    document.addEventListener("visibilitychange", syncLiveData);
    return () => {
      clearInterval(timerId);
      document.removeEventListener("visibilitychange", syncLiveData);
    };
  }, [fetchOwnerShops]);

function extractApiErrorMessage(data, fallback) {
  return formatApiError(data, fallback);
}

  const buildShopApiPayload = (form, shopId = null) => {
    const parsedMax = Number(form.maxDailyTokens);
    const maxTokens =
      Number.isFinite(parsedMax) && parsedMax >= 1 ? Math.floor(parsedMax) : 100;

    const payload = {
      shop_name: String(form.name || "").trim(),
      description: String(form.description || "").trim() || null,
      address: String(form.address || "").trim(),
      city: String(form.city || "").trim(),
      state: String(form.state || "").trim() || null,
      pincode: String(form.pincode || "").trim() || null,
      phone: String(form.phone || "").trim() || null,
      email: String(form.email || "").trim() || null,
      shop_image: String(form.image || "").trim() || null,
      max_daily_tokens: maxTokens,
      is_queue_open: Boolean(form.isQueueOpen),
      operating_hours: normalizeOperatingHours(form.operatingHours),
    };

    const hasLat =
      form.latitude !== "" && form.latitude !== null && form.latitude !== undefined;
    const hasLng =
      form.longitude !== "" && form.longitude !== null && form.longitude !== undefined;
    const latNum = hasLat ? Number(form.latitude) : NaN;
    const lngNum = hasLng ? Number(form.longitude) : NaN;
    if (Number.isFinite(latNum) && Number.isFinite(lngNum)) {
      payload.latitude = latNum;
      payload.longitude = lngNum;
    }

    if (shopId !== null) {
      payload.shop_id = Number(shopId);
    }
    return payload;
  };

  const createShop = useCallback(
    async (form) => {
      const payload = buildShopApiPayload(form);
      const res = await authFetch(`${API_BASE_URL}/shops`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);

      if (!res.ok || data?.status === "failed") {
        throw new Error(extractApiErrorMessage(data, "Failed to create shop."));
      }

      let resolvedOwnerId = ownerProfile.ownerId || (data?.owner_id ? Number(data.owner_id) : null);
      if (resolvedOwnerId && !ownerProfile.ownerId) {
        saveOwnerIdToStorage(resolvedOwnerId);
      }
      if (!resolvedOwnerId && data?.shop_id) {
        try {
          const detailRes = await authFetch(`${API_BASE_URL}/shops/${data.shop_id}`, { method: "GET" });
          if (detailRes.ok) {
            const detailData = await detailRes.json().catch(() => null);
            const detObj = detailData?.data?.shop || detailData?.shop || detailData?.data || detailData;
            if (detObj?.owner_id) {
              resolvedOwnerId = Number(detObj.owner_id);
              saveOwnerIdToStorage(resolvedOwnerId);
            }
          }
        } catch {
          // Ignore detail lookup error
        }
      }

      const created = normalizeOwnerShop({
        ...payload,
        shop_id: data?.shop_id ?? Date.now(),
        owner_id: resolvedOwnerId,
        is_active: true,
      });

      setShops((prev) => {
        const next = [created, ...prev];
        saveShopsCache(next);
        return next;
      });
      showToast(data?.message || "Shop created successfully!", "success");
      fetchOwnerShops(resolvedOwnerId);
      return created;
    },
    [ownerProfile.ownerId, saveOwnerIdToStorage, saveShopsCache, showToast, fetchOwnerShops]
  );

  const updateShop = useCallback(
    async (shopId, form, { silent = false } = {}) => {
      const payload = buildShopApiPayload(form);
      const res = await authFetch(`${API_BASE_URL}/shops/${shopId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);

      if (!res.ok || data?.status === "failed") {
        throw new Error(formatApiError(data, "Failed to update shop."));
      }

      setShops((prev) => {
        const next = prev.map((s) =>
          String(s.id) === String(shopId)
            ? normalizeOwnerShop({ ...s.rawShop, ...s, ...payload, shop_id: shopId })
            : s
        );
        saveShopsCache(next);
        return next;
      });
      if (!silent) showToast(data?.message || "Shop updated successfully!", "success");
      return true;
    },
    [saveShopsCache, showToast]
  );

  const toggleShopQueueOpen = useCallback(
    async (shop) => {
      if (!shop?.id) return;
      const nextOpen = !shop.isQueueOpen;
      setTogglingShopId(shop.id);

      try {
        let shopName = String(shop.name || shop.rawShop?.shop_name || "").trim();
        let shopAddress = String(shop.address || shop.rawShop?.address || "").trim();
        let shopCity = String(shop.city || shop.rawShop?.city || "").trim();

        // sp_update_shop requires shop_name, address, and city even on status-only toggles
        if (!shopName || !shopAddress || !shopCity) {
          try {
            const detailRes = await authFetch(`${API_BASE_URL}/shops/${shop.id}`, {
              method: "GET",
            });
            if (detailRes.ok) {
              const detailData = await detailRes.json().catch(() => null);
              const detailObj =
                detailData?.data?.shop ||
                detailData?.shop ||
                detailData?.data ||
                detailData;
              if (detailObj && typeof detailObj === "object") {
                shopName = shopName || String(detailObj.shop_name || detailObj.name || "").trim();
                shopAddress = shopAddress || String(detailObj.address || "").trim();
                shopCity = shopCity || String(detailObj.city || "").trim();
              }
            }
          } catch {
            // Proceed with available fields if detail lookup fails
          }
        }

        const payload = {
          is_queue_open: nextOpen,
          ...(shopName ? { shop_name: shopName } : {}),
          ...(shopAddress ? { address: shopAddress } : {}),
          ...(shopCity ? { city: shopCity } : {}),
        };

        const res = await authFetch(`${API_BASE_URL}/shops/${shop.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || data?.status === "failed") {
          throw new Error(formatApiError(data, "Could not update queue status."));
        }
        setShops((prev) => {
          const next = prev.map((s) =>
            String(s.id) === String(shop.id)
              ? {
                  ...s,
                  isQueueOpen: nextOpen,
                  rawShop: { ...(s.rawShop || {}), is_queue_open: nextOpen },
                }
              : s
          );
          saveShopsCache(next);
          return next;
        });
        showToast(
          `${shop.name} queue is now ${nextOpen ? "OPEN" : "CLOSED"}.`,
          "success"
        );
      } catch (err) {
        showToast(err.message || "Failed to toggle queue status.", "error");
      } finally {
        setTogglingShopId((curr) => (String(curr) === String(shop.id) ? null : curr));
      }
    },
    [saveShopsCache, showToast]
  );

  const deactivateShop = useCallback(
    async (shopId) => {
      const res = await authFetch(`${API_BASE_URL}/shops/${shopId}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(formatApiError(data, "Failed to deactivate shop."));
      }

      setShops((prev) => {
        const next = prev.map((s) =>
          String(s.id) === String(shopId) ? { ...s, isActive: false, isQueueOpen: false } : s
        );
        saveShopsCache(next);
        return next;
      });
      showToast(data?.message || "Shop deactivated.", "success");
    },
    [saveShopsCache, showToast]
  );

  const issueCounterToken = useCallback(
    async (shopId, { customerName, phone, serviceId, isPriority = false }) => {
      const res = await issueWalkinTokenInApi(shopId, {
        serviceId,
        guestName: customerName,
        guestPhone: phone,
        isPriority,
      });
      if (!res.ok) {
        showToast(res.error || "Could not issue walk-in token.", "error");
        return res;
      }
      const label = res.token?.tokenNumber ? `Issued ${res.token.tokenNumber}` : res.message;
      showToast(label, "success");
      await fetchShopTokens(shopId, { silent: true });
      return res;
    },
    [fetchShopTokens, showToast]
  );

  const updateShopCounter = useCallback(
    async (shopId, counterId, { action, staffId = null } = {}) => {
      const res = await updateShopCounterInApi(shopId, counterId, { action, staffId });
      if (!res.ok) {
        showToast(res.error || "Failed to update counter.", "error");
        return res;
      }
      showToast(res.message || "Counter updated.", "success");
      await fetchShopCounters(shopId, { silent: true });
      return res;
    },
    [fetchShopCounters, showToast]
  );

  const callNextToken = useCallback(
    async (shopId, counterId = null) => {
      const res = await callNextTokenInApi(shopId, { counterId, isStaff: false });
      if (!res.ok) {
        showToast(res.error || "Could not call next token.", "error");
        return res;
      }
      const calledNum = res.token?.tokenNumber;
      showToast(calledNum ? `Called ${calledNum} to counter.` : res.message, "success");
      await Promise.all([
        fetchShopTokens(shopId, { silent: true }),
        fetchShopCounters(shopId, { silent: true }),
      ]);
      return res;
    },
    [fetchShopTokens, fetchShopCounters, showToast]
  );

  const updateTokenStatus = useCallback(
    async (shopId, tokenId, actionOrStatus, { counterId = null } = {}) => {
      const res = await manageShopTokenInApi(shopId, tokenId, {
        action: actionOrStatus,
        counterId,
        isStaff: false,
      });
      if (!res.ok) {
        showToast(res.error || "Could not update token status.", "error");
        return res;
      }
      showToast(res.message || "Token updated.", "success");
      await Promise.all([
        fetchShopTokens(shopId, { silent: true }),
        fetchShopCounters(shopId, { silent: true }),
      ]);
      return res;
    },
    [fetchShopTokens, fetchShopCounters, showToast]
  );

  const updateOwnerProfile = useCallback(
    async ({ name, phone, address, avatarImg }) => {
      const res = await authFetch(`${API_BASE_URL}/users/me`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullname: String(name || "").trim() || null,
          phone: String(phone || "").trim() || null,
          address: String(address || "").trim() || null,
          profile_image: avatarImg || null,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(formatApiError(data, "Failed to update profile."));
      }

      setOwnerProfile((prev) => {
        const next = { ...prev, name, phone, address, avatarImg };
        try {
          const existing = getStoredUser();
          const updatedUser = {
            ...existing,
            fullname: name,
            full_name: name,
            name,
            phone,
            address,
            profile_image: avatarImg,
          };
          if (localStorage.getItem("user")) {
            localStorage.setItem("user", JSON.stringify(updatedUser));
          }
          if (sessionStorage.getItem("user")) {
            sessionStorage.setItem("user", JSON.stringify(updatedUser));
          }
        } catch {
          // Ignore storage errors
        }
        return next;
      });
      showToast("Owner profile updated!", "success");
    },
    [showToast]
  );

  const changeOwnerPassword = useCallback(
    async ({ oldPassword, newPassword }) => {
      const res = await authFetch(`${API_BASE_URL}/auth/password`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: ownerProfile.email || undefined,
          oldpassword: oldPassword,
          newpassword: newPassword,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.status === "failed" || data?.status === "error") {
        throw new Error(formatApiError(data, "Failed to update password."));
      }
      showToast(data?.message || "Password updated successfully!", "success");
    },
    [ownerProfile.email, showToast]
  );

  const handleLogout = useCallback(async () => {
    const token = getAccessToken();
    await unsubscribeFromPushNotifications();
    if (token) {
      await fetch(resolveBackendUrl(`${API_BASE_URL}/auth/logout`), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
    try {
      localStorage.removeItem(shopsStorageKey);
      localStorage.removeItem(queueStorageKey);
    } catch {
      // Ignore storage cleanup errors
    }
    clearTokens();
    window.location.href = "/login?logout=true";
  }, [shopsStorageKey, queueStorageKey]);

  return (
    <OwnerContext.Provider
      value={{
        theme,
        toggleTheme,
        sidebarOpen,
        setSidebarOpen,
        dashboardToast,
        showToast,
        ownerProfile,
        updateOwnerProfile,
        changeOwnerPassword,
        shops,
        isShopsLoading,
        shopsError,
        fetchOwnerShops,
        createShop,
        updateShop,
        toggleShopQueueOpen,
        togglingShopId,
        deactivateShop,
        queueByShop,
        isQueueLoading,
        queueError,
        fetchShopTokens,
        countersByShop,
        servicesByShop,
        combosByShop,
        staffByShop,
        isCountersLoading,
        countersError,
        isCombosLoading,
        combosError,
        isStaffLoading,
        staffError,
        fetchShopCounters,
        fetchShopServices,
        fetchShopCombos,
        fetchShopStaff,
        createShopService,
        updateShopService,
        createShopCombo,
        updateShopCombo,
        createShopCounter,
        updateShopCounter,
        addShopStaff,
        updateShopStaff,
        issueCounterToken,
        callNextToken,
        updateTokenStatus,
        handleLogout,
      }}
    >
      {children}
    </OwnerContext.Provider>
  );
}
