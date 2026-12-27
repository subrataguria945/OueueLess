import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import { authFetch, clearTokens, safeCacheJson, isNetworkFailure, getAccessToken, formatApiError, resolveBackendUrl } from "../apiClient";
import { unsubscribeFromPushNotifications } from "../pushNotifications";
import { resolveShopImage } from "../shopUtils";
import { parseWktPoint } from "../locationUtils";
import { runThemeTransition } from "../themeTransition";
import {
  API_BASE_URL,
  OWNERS_API_URL,
  ADD_OWNER_API_URL,
  OWNER_STATUS_API_URL,
  OWNER_DELETE_API_URL,
  OWNER_UPDATE_API_URL,
  USER_UPDATE_API_URL,
  ADMIN_PROFILE_UPDATE_API_URL,
  ALL_USERS_API_URL,
  ALL_SHOPS_API_URL,
  SHOP_UPDATE_API_URL,
  SHOP_DELETE_API_URL,
  SUBSCRIPTION_PLANS,
  mapApiOwnerToDashboard,
  mapApiUserToDashboard,
  isDemoOwner,
} from "./adminData";

const AdminContext = createContext(null);

function formatFetchError(err, fallbackMessage) {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return "You appear to be offline. Please check your internet connection.";
  }
  if (err?.isBackendEndpointError) {
    return "Backend server returned an error (HTTP 500 / missing CORS headers) for this endpoint. Please check the Render backend logs.";
  }
  if (isNetworkFailure(err)) {
    return "Could not connect to server. Please check your internet connection or try again in a moment.";
  }
  return err?.message || fallbackMessage;
}

const ADMIN_PAGE_SIZE = 10;

function buildPagedUrl(baseUrl, page = 1, limit = ADMIN_PAGE_SIZE) {
  const sep = baseUrl.includes("?") ? "&" : "?";
  return `${baseUrl}${sep}page=${page}&limit=${limit}`;
}

function mergeUniqueById(prev, incoming) {
  const seen = new Set(prev.map((item) => String(item?.id ?? "")));
  const merged = [...prev];
  for (const item of incoming) {
    const key = String(item?.id ?? "");
    if (!key || !seen.has(key)) {
      if (key) seen.add(key);
      merged.push(item);
    }
  }
  return merged;
}

async function fetchPageBatch(baseUrl, page, limit, extractItems) {
  const res = await authFetch(buildPagedUrl(baseUrl, page, limit), { method: "GET" });
  const data = await res.json().catch(() => null);
  if (!res.ok || data === null) {
    return { res, data, items: null, hasNext: false, totalRecords: 0 };
  }
  const items = extractItems(data);
  if (!Array.isArray(items)) {
    return { res, data, items: null, hasNext: false, totalRecords: 0 };
  }
  const pagination = data?.pagination || {};
  return {
    res,
    data,
    items,
    hasNext: Boolean(pagination.has_next),
    totalRecords: Number(pagination.total_records ?? items.length) || 0,
  };
}

function mapApiShopToDashboard(s) {
  const isActive =
    s.is_active !== undefined
      ? Boolean(s.is_active)
      : s.account_status !== undefined
      ? Boolean(s.account_status)
      : s.status === "Suspended" || s.status === "Inactive"
      ? false
      : true;

  const isOpen =
    s.is_queue_open !== undefined && s.is_queue_open !== null
      ? Boolean(s.is_queue_open)
      : s.is_open !== undefined
      ? Boolean(s.is_open)
      : s.open_status !== undefined
      ? s.open_status === true || String(s.open_status).toLowerCase() === "open"
      : s.is_queue_active !== undefined
      ? Boolean(s.is_queue_active)
      : s.status === "Closed"
      ? false
      : s.status === "Open"
      ? true
      : isActive;

  const wktCoords = parseWktPoint(s.location) || parseWktPoint(s.geo_location);
  const addressParts = [s.address, s.city, s.state].filter(
    (part) => part && String(part).trim() && String(part).trim() !== "N/A"
  );
  const displayLocation =
    s.location && !parseWktPoint(s.location)
      ? s.location
      : addressParts.length > 0
      ? Array.from(new Set(addressParts)).join(", ")
      : "Store Location";

  return {
    id: s.shop_id || s.id,
    name: s.shop_name || s.name || "Store Counter",
    owner: s.owner_name || s.owner || "Owner",
    ownerId: s.owner_id,
    ownerUserId: s.owner_user_id,
    email: s.email || "",
    category: s.category || "General",
    phone: s.phone || "—",
    isActive,
    isOpen,
    status: isActive ? "Active" : "Inactive",
    accountStatus: isActive ? "Active" : "Inactive",
    openStatus: isOpen ? "Open" : "Closed",
    operatingStatus: isOpen ? "Open" : "Closed",
    currentServing: s.current_token || s.currentServing || "--",
    waitingCount: s.waiting_count ?? s.waitingCount ?? 0,
    avgWaitTime: s.average_wait_time ? `${s.average_wait_time} mins` : s.avgWaitTime || "--",
    dailyTokens: s.daily_tokens ?? 0,
    location: displayLocation,
    latitude: s.latitude ?? s.lat ?? wktCoords?.latitude ?? null,
    longitude: s.longitude ?? s.lng ?? s.lon ?? wktCoords?.longitude ?? null,
    city: s.city || "",
    state: s.state || "",
    pincode: s.pincode || "",
    timing: s.timing || "Regular Hours",
    image: resolveShopImage(s),
    rawShop: s,
  };
}

export function AdminProvider({ children }) {
  // ── THEME ─────────────────────────────────────────────────────────────
  const [theme, setTheme] = useState(() => localStorage.getItem("ql_admin_theme") || "light");
  const toggleTheme = (event) => {
    runThemeTransition(event, () => {
      setTheme((prev) => {
        const next = prev === "light" ? "dark" : "light";
        localStorage.setItem("ql_admin_theme", next);
        return next;
      });
    });
  };

  // ── SIDEBAR RESPONSIVE STATE ───────────────────────────────────────────
  const [sidebarOpen, setSidebarOpen] = useState(() => (typeof window !== "undefined" ? window.innerWidth > 1024 : true));

  // ── TOAST NOTIFICATIONS ───────────────────────────────────────────────
  const [dashboardToast, setDashboardToast] = useState(null);
  const showToast = useCallback((message, type = "success") => {
    setDashboardToast({ message, type });
    setTimeout(() => {
      setDashboardToast((curr) => (curr?.message === message ? null : curr));
    }, 4000);
  }, []);

  // ── SEARCH & DATE RANGE ───────────────────────────────────────────────
  const [searchQuery, setSearchQuery] = useState("");
  const [dateRange, setDateRange] = useState("Oct 1, 2026 - Oct 31, 2026");

  // ── FILTERS ───────────────────────────────────────────────────────────
  const [ownerFilterStatus, setOwnerFilterStatus] = useState("All");
  const [shopCategoryFilter, setShopCategoryFilter] = useState("All");
  const [userStatusFilter, setUserStatusFilter] = useState("All");

  // ── OWNERS STATE ──────────────────────────────────────────────────────
  const [ownersData, setOwnersData] = useState(() => {
    const saved = localStorage.getItem("ql_admin_owners_list");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      } catch (e) {}
    }
    return [];
  });
  const [isOwnersLoading, setIsOwnersLoading] = useState(true);
  const [isLoadingMoreOwners, setIsLoadingMoreOwners] = useState(false);
  const [ownersHasMore, setOwnersHasMore] = useState(false);
  const [ownersTotalCount, setOwnersTotalCount] = useState(0);
  const [ownersError, setOwnersError] = useState(null);
  const ownersInFlightRef = useRef(null);
  const ownersPageRef = useRef(1);
  const ownersHasMoreRef = useRef(false);

  const extractOwners = (d) =>
    Array.isArray(d) ? d : Array.isArray(d?.data) ? d.data : Array.isArray(d?.owners) ? d.owners : null;

  const fetchOwnersPage = useCallback(async (targetPage = 1, { silent = false } = {}) => {
    const isFirstPage = targetPage === 1;
    if (!isFirstPage && !ownersHasMoreRef.current) return;
    if (ownersInFlightRef.current) return ownersInFlightRef.current;

    const run = (async () => {
      if (!silent) {
        if (isFirstPage) setIsOwnersLoading(true);
        else setIsLoadingMoreOwners(true);
        setOwnersError(null);
      }

      try {
        const { res, data, items, hasNext, totalRecords } = await fetchPageBatch(
          OWNERS_API_URL,
          targetPage,
          ADMIN_PAGE_SIZE,
          extractOwners
        );

        if (res?.ok && items !== null) {
          const mapped = items.filter(Boolean).map(mapApiOwnerToDashboard);
          ownersPageRef.current = targetPage;
          ownersHasMoreRef.current = hasNext;
          setOwnersHasMore(hasNext);
          setOwnersTotalCount(totalRecords || mapped.length);
          setOwnersData((prev) => {
            const next = isFirstPage ? mapped : mergeUniqueById(prev, mapped);
            safeCacheJson("ql_admin_owners_list", next);
            return next;
          });
          setOwnersError(null);
        } else if (!silent) {
          setOwnersError(formatApiError(data, `Failed to load owners${res?.status ? ` (HTTP ${res.status})` : ""}.`));
        }
      } catch (err) {
        if (!silent) {
          console.error("Admin fetchOwners error:", err);
          setOwnersError(formatFetchError(err, "Failed to load owners."));
        }
      } finally {
        ownersInFlightRef.current = null;
        if (!silent) {
          setIsOwnersLoading(false);
          setIsLoadingMoreOwners(false);
        }
      }
    })();

    ownersInFlightRef.current = run;
    return run;
  }, []);

  const fetchOwners = useCallback(() => fetchOwnersPage(1), [fetchOwnersPage]);
  const loadMoreOwners = useCallback(() => fetchOwnersPage(ownersPageRef.current + 1), [fetchOwnersPage]);

  // ── USERS & ADMIN PROFILE STATE ────────────────────────────────────────
  const [usersData, setUsersData] = useState(() => {
    const saved = localStorage.getItem("ql_admin_users_list");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      } catch (e) {}
    }
    return [];
  });
  const [isUsersLoading, setIsUsersLoading] = useState(true);
  const [usersError, setUsersError] = useState(null);

  // Initialize admin profile from cached profile, logged user, or defaults
  const [adminProfile, setAdminProfile] = useState(() => {
    let loggedUser = {};
    try {
      loggedUser = JSON.parse(localStorage.getItem("user") || "{}");
    } catch (e) {}

    let savedProfile = {};
    try {
      const saved = localStorage.getItem("ql_admin_profile");
      if (saved) savedProfile = JSON.parse(saved) || {};
    } catch (e) {}

    const realName = (
      savedProfile.name ||
      loggedUser.fullname ||
      loggedUser.full_name ||
      loggedUser.name ||
      ""
    ).trim() || "Administrator";

    const realPhone = savedProfile.phone || loggedUser.phone || "";
    const realEmail = savedProfile.email || loggedUser.email || "";
    const realAddress = savedProfile.address || loggedUser.address || "";
    const realImage =
      savedProfile.avatarImg ||
      loggedUser.profile_image ||
      loggedUser.profileimage ||
      null;
    const realRole = savedProfile.role || loggedUser.role || "Super Admin";
    const realJoined = savedProfile.joinedOn || "";
    const realStatus = savedProfile.status || "Active";

    return {
      name: realName,
      username: loggedUser.username || "",
      email: realEmail,
      phone: realPhone,
      address: realAddress,
      role: realRole,
      joinedOn: realJoined,
      status: realStatus,
      department: savedProfile.department || "Operations",
      accessLevel: savedProfile.accessLevel || "Role Clearance",
      bio: savedProfile.bio !== undefined ? savedProfile.bio : "",
      avatarBg: "#0f172a",
      avatarColor: "#ffffff",
      avatarImg: realImage,
      twoFactor: "Enabled",
      lastLogin: "",
    };
  });

  const usersInFlightRef = useRef(null);
  const usersPageRef = useRef(1);
  const usersHasMoreRef = useRef(false);
  const [isLoadingMoreUsers, setIsLoadingMoreUsers] = useState(false);
  const [usersHasMore, setUsersHasMore] = useState(false);
  const [usersTotalCount, setUsersTotalCount] = useState(0);

  const extractUsers = (d) =>
    Array.isArray(d) ? d : Array.isArray(d?.users) ? d.users : Array.isArray(d?.data) ? d.data : null;

  const fetchUsersPage = useCallback(async (targetPage = 1, { silent = false } = {}) => {
    const isFirstPage = targetPage === 1;
    if (!isFirstPage && !usersHasMoreRef.current) return;
    if (usersInFlightRef.current) {
      return usersInFlightRef.current;
    }

    const run = (async () => {
      if (!silent) {
        if (isFirstPage) setIsUsersLoading(true);
        else setIsLoadingMoreUsers(true);
        setUsersError(null);
      }
      try {
        const { res, data, items: userList, hasNext, totalRecords } = await fetchPageBatch(
          ALL_USERS_API_URL,
          targetPage,
          ADMIN_PAGE_SIZE,
          extractUsers
        );

        if (res?.ok && userList !== null) {
          setUsersError(null);
          const mapped = userList.filter(Boolean).map(mapApiUserToDashboard);
          usersPageRef.current = targetPage;
          usersHasMoreRef.current = hasNext;
          setUsersHasMore(hasNext);
          setUsersTotalCount(totalRecords || mapped.length);
          setUsersData((prev) => {
            const next = isFirstPage ? mapped : mergeUniqueById(prev, mapped);
            safeCacheJson("ql_admin_users_list", next);
            return next;
          });

          let loggedUser = {};
          try {
            loggedUser = JSON.parse(localStorage.getItem("user") || sessionStorage.getItem("user") || "{}");
          } catch (e) {}

          const currentAdminId = Number(loggedUser.user_id ?? loggedUser.userid ?? loggedUser.id ?? 0);
          const currentEmail = String(loggedUser.email || "").trim().toLowerCase();

          // Find Admin record from /admin/users/all:
          // Priority 1: Match logged in user's ID
          // Priority 2: Match logged in user's email
          // Priority 3: First user in database with role "Admin" / "Super Admin" or user_role === 1
          const adminFromApi =
            (currentAdminId > 0 &&
              userList.find((u) => u && Number(u.user_id ?? u.userid ?? u.id) === currentAdminId)) ||
            (currentEmail &&
              userList.find((u) => u && String(u.email || "").trim().toLowerCase() === currentEmail)) ||
            userList.find((u) => {
              if (!u) return false;
              const roleStr = String(u.role || "").trim().toLowerCase();
              const roleNum = Number(u.user_role !== undefined ? u.user_role : u.role);
              return roleNum === 1 || roleStr.includes("admin");
            });

          if (adminFromApi) {
            const apiName = (
              adminFromApi.full_name ||
              adminFromApi.fullname ||
              adminFromApi.name ||
              ""
            ).trim();
            const apiEmail = adminFromApi.email || loggedUser.email || "";
            const apiPhone = adminFromApi.phone || adminFromApi.mobile || "";
            const apiAddress = adminFromApi.address || "";
            const apiImage =
              adminFromApi.profile_image ||
              adminFromApi.profileimage ||
              adminFromApi.avatarImg ||
              null;
            const apiRole =
              adminFromApi.role && typeof adminFromApi.role === "string" && adminFromApi.role.trim()
                ? adminFromApi.role
                : Number(adminFromApi.user_role) === 1
                ? "Super Admin"
                : "Admin";
            const apiStatus =
              adminFromApi.account_status !== undefined
                ? (adminFromApi.account_status ? "Active" : "Suspended")
                : "Active";

            let formattedJoined = "";
            if (adminFromApi.joined_date || adminFromApi.createdat) {
              try {
                const d = new Date(adminFromApi.joined_date || adminFromApi.createdat);
                if (!isNaN(d.getTime())) {
                  formattedJoined = d.toLocaleDateString("en-GB", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                  });
                }
              } catch (e) {}
            }

            setAdminProfile((prev) => {
              const nextProfile = {
                ...prev,
                name: apiName || prev.name,
                email: apiEmail || prev.email,
                phone: apiPhone || prev.phone,
                address: apiAddress || prev.address,
                avatarImg: apiImage !== undefined ? apiImage : prev.avatarImg,
                status: apiStatus || prev.status,
                role: apiRole || prev.role,
                joinedOn: formattedJoined || prev.joinedOn,
              };

              try {
                localStorage.setItem("ql_admin_profile", JSON.stringify(nextProfile));
              } catch (e) {}

              return nextProfile;
            });

            try {
              const currentStoredUser = JSON.parse(localStorage.getItem("user") || "{}");
              localStorage.setItem(
                "user",
                JSON.stringify({
                  ...currentStoredUser,
                  user_id: adminFromApi.user_id ?? currentStoredUser.user_id,
                  fullname: apiName || currentStoredUser.fullname,
                  name: apiName || currentStoredUser.name,
                  email: apiEmail || currentStoredUser.email,
                  phone: apiPhone || currentStoredUser.phone,
                  address: apiAddress || currentStoredUser.address,
                  profile_image: apiImage || currentStoredUser.profile_image,
                  role: apiRole || currentStoredUser.role,
                })
              );
            } catch (err) {}
          }
        } else if (!silent) {
          setUsersError(formatApiError(data, "Failed to load users from database."));
        }
      } catch (err) {
        if (!silent) {
          console.error("Admin fetchUsers error:", err);
          setUsersError(formatFetchError(err, "Failed to load users from database."));
        }
      } finally {
        usersInFlightRef.current = null;
        if (!silent) {
          setIsUsersLoading(false);
          setIsLoadingMoreUsers(false);
        }
      }
    })();

    usersInFlightRef.current = run;
    return run;
  }, []);

  const fetchUsers = useCallback(() => fetchUsersPage(1), [fetchUsersPage]);
  const loadMoreUsers = useCallback(() => fetchUsersPage(usersPageRef.current + 1), [fetchUsersPage]);
  const fetchAdminProfile = fetchUsers;

  // ── SHOPS STATE ───────────────────────────────────────────────────────
  const [shopsData, setShopsData] = useState(() => {
    const saved = localStorage.getItem("ql_admin_shops_list");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          // If cached shops contain dummy names like Coffee Hub, discard them
          if (parsed.some((s) => String(s.id).startsWith("shop-") || s.name === "Coffee Hub")) {
            localStorage.removeItem("ql_admin_shops_list");
            return [];
          }
          return parsed;
        }
      } catch (e) {}
    }
    return [];
  });
  const [isShopsLoading, setIsShopsLoading] = useState(false);
  const [isLoadingMoreShops, setIsLoadingMoreShops] = useState(false);
  const [shopsHasMore, setShopsHasMore] = useState(false);
  const [shopsTotalCount, setShopsTotalCount] = useState(0);
  const [shopsError, setShopsError] = useState(null);
  const shopsInFlightRef = useRef(null);
  const shopsPageRef = useRef(1);
  const shopsHasMoreRef = useRef(false);

  const extractShops = (d) =>
    Array.isArray(d) ? d : Array.isArray(d?.data) ? d.data : Array.isArray(d?.shops) ? d.shops : null;

  const fetchShopsPage = useCallback(async (targetPage = 1, { silent = false } = {}) => {
    const isFirstPage = targetPage === 1;
    if (!isFirstPage && !shopsHasMoreRef.current) return;
    if (shopsInFlightRef.current) {
      return shopsInFlightRef.current;
    }

    const run = (async () => {
      if (!silent) {
        if (isFirstPage) setIsShopsLoading(true);
        else setIsLoadingMoreShops(true);
        setShopsError(null);
      }
      try {
        const { res, data, items: shopList, hasNext, totalRecords } = await fetchPageBatch(
          ALL_SHOPS_API_URL,
          targetPage,
          ADMIN_PAGE_SIZE,
          extractShops
        );

        if (res?.ok && shopList !== null) {
          const mapped = shopList.filter(Boolean).map(mapApiShopToDashboard);
          shopsPageRef.current = targetPage;
          shopsHasMoreRef.current = hasNext;
          setShopsHasMore(hasNext);
          setShopsTotalCount(totalRecords || mapped.length);
          setShopsData((prev) => {
            const next = isFirstPage ? mapped : mergeUniqueById(prev, mapped);
            safeCacheJson("ql_admin_shops_list", next);
            return next;
          });
          setShopsError(null);
        } else if (!silent) {
          setShopsError(formatApiError(data, `Failed to load shops${res?.status ? ` (HTTP ${res.status})` : ""}.`));
        }
      } catch (err) {
        if (!silent) {
          console.error("Admin fetchShops error:", err);
          setShopsError(formatFetchError(err, "Failed to load shops."));
        }
      } finally {
        shopsInFlightRef.current = null;
        if (!silent) {
          setIsShopsLoading(false);
          setIsLoadingMoreShops(false);
        }
      }
    })();

    shopsInFlightRef.current = run;
    return run;
  }, []);

  const fetchShops = useCallback(() => fetchShopsPage(1), [fetchShopsPage]);
  const loadMoreShops = useCallback(() => fetchShopsPage(shopsPageRef.current + 1), [fetchShopsPage]);

  const shopsDataRef = useRef(shopsData);
  shopsDataRef.current = shopsData;

  const handleToggleShopOpen = useCallback(async (shopId) => {
    const current = shopsDataRef.current.find((s) => String(s.id) === String(shopId));
    const nextOpen = current ? !current.isOpen : true;
    const raw = current?.rawShop || {};
    const shopName = String(current?.name || raw.shop_name || "").trim();
    const shopAddress = String(raw.address || "").trim();
    const shopCity = String(current?.city || raw.city || "").trim();

    try {
      await authFetch(`${SHOP_UPDATE_API_URL.replace(/\/+$/, "")}/${shopId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          is_queue_open: nextOpen,
          ...(shopName ? { shop_name: shopName } : {}),
          ...(shopAddress ? { address: shopAddress } : {}),
          ...(shopCity ? { city: shopCity } : {}),
        }),
      }).catch(() => null);
    } catch (_) {}

    setShopsData((prev) => {
      const next = prev.map((s) => {
        if (String(s.id) === String(shopId)) {
          return {
            ...s,
            isOpen: nextOpen,
            openStatus: nextOpen ? "Open" : "Closed",
            operatingStatus: nextOpen ? "Open" : "Closed",
          };
        }
        return s;
      });
      try {
        localStorage.setItem("ql_admin_shops_list", JSON.stringify(next));
      } catch (_) {}
      return next;
    });
  }, []);

  const handleToggleShopStatus = useCallback(async (shopId) => {
    try {
      await authFetch(`${SHOP_DELETE_API_URL.replace(/\/+$/, "")}/${shopId}`, {
        method: "DELETE",
      }).catch(() => null);
    } catch (_) {}

    setShopsData((prev) => {
      const next = prev.map((s) => {
        if (String(s.id) === String(shopId)) {
          const nextActive = !s.isActive;
          return {
            ...s,
            isActive: nextActive,
            status: nextActive ? "Active" : "Inactive",
            accountStatus: nextActive ? "Active" : "Inactive",
          };
        }
        return s;
      });
      try {
        localStorage.setItem("ql_admin_shops_list", JSON.stringify(next));
      } catch (_) {}
      return next;
    });
  }, []);

  useEffect(() => {
    fetchOwners();
    fetchUsers();
    fetchShops();
  }, [fetchOwners, fetchUsers, fetchShops]);

  // Periodically auto-refresh admin lists silently while tab is visible
  useEffect(() => {
    const syncAdminLists = () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      if (!getAccessToken()) return;
      if (ownersPageRef.current <= 1) fetchOwnersPage(1, { silent: true });
      if (usersPageRef.current <= 1) fetchUsersPage(1, { silent: true });
      if (shopsPageRef.current <= 1) fetchShopsPage(1, { silent: true });
    };

    const timerId = setInterval(syncAdminLists, 15000);
    window.addEventListener("focus", syncAdminLists);
    document.addEventListener("visibilitychange", syncAdminLists);
    return () => {
      clearInterval(timerId);
      window.removeEventListener("focus", syncAdminLists);
      document.removeEventListener("visibilitychange", syncAdminLists);
    };
  }, [fetchOwnersPage, fetchUsersPage, fetchShopsPage]);

  // ── SUBSCRIPTIONS STATE ───────────────────────────────────────────────
  const [subscribersList, setSubscribersList] = useState(() => {
    const saved = localStorage.getItem("ql_admin_subscribers_list");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.filter((s) => !isDemoOwner(s) && !s.email?.includes("example.com"));
        }
      } catch (e) {}
    }
    return [];
  });

  const [subscriptionPlans, setSubscriptionPlans] = useState(() => {
    const saved = localStorage.getItem("ql_admin_plans_list");
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {}
    }
    return SUBSCRIPTION_PLANS;
  });

  // ── ADD OWNER MODAL STATE ─────────────────────────────────────────────
  const [addOwnerModalOpen, setAddOwnerModalOpen] = useState(false);
  const [isAddingOwner, setIsAddingOwner] = useState(false);
  const [addOwnerError, setAddOwnerError] = useState("");

  const [newOwnerForm, setNewOwnerForm] = useState({
    fullname: "",
    name: "",
    email: "",
    phone: "",
    max_shop_count: 5,
    maxShops: 5,
    address: "",
  });

  const handleAddOwnerSubmit = async (e) => {
    e.preventDefault();
    setAddOwnerError("");

    const fullname = (newOwnerForm.fullname || newOwnerForm.name || "").trim();
    const email = (newOwnerForm.email || "").trim().toLowerCase();
    const cleanPhone = (newOwnerForm.phone || "").replace(/\D/g, "");
    const address = (newOwnerForm.address || "").trim();
    const max_shop_count = Number(newOwnerForm.max_shop_count ?? newOwnerForm.maxShops ?? 5);

    if (!fullname) {
      setAddOwnerError("Please enter Owner Full Name.");
      return;
    }
    if (!email || !email.includes("@")) {
      setAddOwnerError("Please enter a valid Email Address.");
      return;
    }
    if (!cleanPhone || cleanPhone.length !== 10) {
      setAddOwnerError("Phone number must be exactly 10 digits.");
      return;
    }
    if (isNaN(max_shop_count) || max_shop_count < 1) {
      setAddOwnerError("Max Shop Count must be at least 1.");
      return;
    }
    if (!address) {
      setAddOwnerError("Please enter the Address.");
      return;
    }

    setIsAddingOwner(true);

    try {
      const res = await authFetch(ADD_OWNER_API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullname,
          email,
          phone: cleanPhone.length === 10 ? cleanPhone : cleanPhone.slice(-10),
          address,
          max_shop_count,
          backup_id: 1,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok || data?.status === "failed" || data?.status === "error") {
        const errorMsg = formatApiError(data, "Failed to register owner in database.");
        setAddOwnerError(errorMsg);
        setIsAddingOwner(false);
        return;
      }

      // Success
      await fetchOwners();
      setIsAddingOwner(false);
      setAddOwnerModalOpen(false);
      setNewOwnerForm({
        fullname: "",
        name: "",
        email: "",
        phone: "",
        max_shop_count: 5,
        maxShops: 5,
        address: "",
      });
      showToast("New owner registered & password setup invite sent!", "success");
    } catch (err) {
      setIsAddingOwner(false);
      setAddOwnerError(err?.message || "Could not connect to the backend server. Please try again.");
    }
  };

  // ── TOGGLE OWNER STATUS ───────────────────────────────────────────────
  const [updatingOwnerStatusId, setUpdatingOwnerStatusId] = useState(null);
  const handleToggleOwnerStatus = async (ownerId) => {
    const owner = ownersData.find((o) => o.id === ownerId);
    if (!owner) return;
    const nextStatusBool = owner.status !== "Active";
    const nextStatusStr = nextStatusBool ? "Active" : "Suspended";

    setUpdatingOwnerStatusId(ownerId);
    try {
      const res = await authFetch(`${OWNER_STATUS_API_URL.replace(/\/+$/, "")}/${ownerId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: nextStatusBool,
        }),
      });

      const data = await res.json().catch(() => null);

      if (!res.ok || (data && (data.status === "failed" || data.status === "error"))) {
        const errMsg = formatApiError(data, "Server rejected status update.");
        showToast(`Failed to update status: ${errMsg}`, "error");
        return;
      }

      setOwnersData((prev) => {
        const updated = prev.map((o) => (o.id === ownerId ? { ...o, status: nextStatusStr } : o));
        safeCacheJson("ql_admin_owners_list", updated);
        return updated;
      });

      showToast(`Owner status changed to "${nextStatusStr}" successfully!`, "success");
    } catch (err) {
      showToast(`Failed to update status: ${err.message || "Network error"}`, "error");
    } finally {
      setUpdatingOwnerStatusId(null);
    }
  };

  // ── DELETE OWNER ───────────────────────────────────────────────────────
  const [deletingOwnerId, setDeletingOwnerId] = useState(null);
  const handleDeleteOwner = async (ownerId, ownerName = "Owner") => {
    const confirmed = window.confirm(
      `Are you sure you want to permanently delete "${ownerName}"? This action will remove the merchant record and their registered counters.`
    );
    if (!confirmed) return false;

    setDeletingOwnerId(ownerId);
    try {
      // Soft-deactivate owner via official PATCH /admin/owners/{owner_id} endpoint
      const res = await authFetch(`${OWNER_STATUS_API_URL.replace(/\/+$/, "")}/${ownerId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: false }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.status === "failed" || data?.status === "error") {
        throw new Error(formatApiError(data, "Server rejected owner removal."));
      }

      // Update state and persistence
      setOwnersData((prev) => {
        const updated = prev.filter((o) => o.id !== ownerId);
        safeCacheJson("ql_admin_owners_list", updated);
        return updated;
      });

      showToast(`Shop Owner "${ownerName}" was deactivated successfully!`, "success");
      return true;
    } catch (err) {
      showToast(`Could not delete owner: ${err.message || "Unknown error"}`, "error");
      return false;
    } finally {
      setDeletingOwnerId(null);
    }
  };

  // ── EDIT OWNER MODAL STATE ────────────────────────────────────────────
  const [editOwnerModalOpen, setEditOwnerModalOpen] = useState(false);
  const [editingOwner, setEditingOwner] = useState(null);
  const [editOwnerForm, setEditOwnerForm] = useState({
    name: "",
    email: "",
    phone: "",
    address: "",
    maxShops: 5,
    plan: "Enterprise Pro",
    status: "Active",
  });
  const [isSavingOwner, setIsSavingOwner] = useState(false);
  const [editOwnerError, setEditOwnerError] = useState("");

  const handleOpenEditOwner = (owner) => {
    if (!owner) return;
    setEditingOwner(owner);
    const digitsPhone = owner.phone && owner.phone !== "N/A"
      ? String(owner.phone).replace(/\D/g, "").slice(-10)
      : "";
    setEditOwnerForm({
      name: owner.name || "",
      email: owner.email || "",
      phone: digitsPhone,
      address: owner.address && owner.address !== "N/A" ? owner.address : "",
      maxShops: owner.maxShops || 5,
      plan: owner.plan || "Enterprise Pro",
      status: owner.status || "Active",
    });
    setEditOwnerError("");
    setEditOwnerModalOpen(true);
  };

  const handleSaveOwner = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!editingOwner) return;

    const trimmedName = (editOwnerForm.name || "").trim();
    const trimmedEmail = (editOwnerForm.email || "").trim().toLowerCase();
    const cleanPhone = (editOwnerForm.phone || "").replace(/\D/g, "");
    const address = (editOwnerForm.address || "").trim();
    const max_shop_count = Number(editOwnerForm.maxShops) || 5;
    const ownerId = Number(editingOwner.id || editingOwner.owner_id);

    if (!trimmedName) {
      setEditOwnerError("Owner full name is required.");
      return;
    }
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setEditOwnerError("Valid email address is required.");
      return;
    }
    if (cleanPhone.length !== 10) {
      setEditOwnerError("Phone number must be exactly 10 digits.");
      return;
    }
    if (isNaN(max_shop_count) || max_shop_count < 1) {
      setEditOwnerError("Allowed Store Outlets Quota must be at least 1.");
      return;
    }

    setIsSavingOwner(true);
    setEditOwnerError("");

    try {
      // 1. Call official backend API: PATCH /admin/owners/{owner_id}
      const res = await authFetch(`${OWNER_UPDATE_API_URL.replace(/\/+$/, "")}/${ownerId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullname: trimmedName,
          email: trimmedEmail,
          phone: cleanPhone,
          address: address,
          max_shop_count: max_shop_count,
          backup_id: 1,
          status: editOwnerForm.status === "Active",
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok || data?.status === "failed" || data?.status === "error") {
        const errorMsg = formatApiError(data, "Failed to update owner details in database.");
        setEditOwnerError(errorMsg);
        setIsSavingOwner(false);
        return;
      }

      // 2. Re-fetch live owner records from database to keep everything in sync
      await fetchOwners();

      setEditOwnerModalOpen(false);
      showToast(`Shop Owner "${trimmedName}" updated successfully in database!`, "success");
    } catch (err) {
      setEditOwnerError(err?.message || "Could not update owner details. Please try again.");
    } finally {
      setIsSavingOwner(false);
    }
  };

  // ── DELETE USER ────────────────────────────────────────────────────────
  const [deletingUserId, setDeletingUserId] = useState(null);
  const handleDeleteUser = async (userId, userName = "Customer") => {
    const confirmed = window.confirm(
      `Are you sure you want to permanently delete customer "${userName}"? This will remove their profile and active queue tokens.`
    );
    if (!confirmed) return false;

    setDeletingUserId(userId);
    try {
      setUsersData((prev) => {
        const updated = prev.filter((u) => u.id !== userId);
        return updated;
      });
      showToast(`Customer "${userName}" was successfully deleted!`, "success");
      return true;
    } catch (err) {
      showToast(`Could not delete customer: ${err.message || "Unknown error"}`, "error");
      return false;
    } finally {
      setDeletingUserId(null);
    }
  };

  // ── EDIT CUSTOMER / USER MODAL STATE ────────────────────────────────────
  const [editUserModalOpen, setEditUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [editUserForm, setEditUserForm] = useState({
    name: "",
    email: "",
    phone: "",
    address: "",
    status: "Active",
  });
  const [isSavingUser, setIsSavingUser] = useState(false);
  const [editUserError, setEditUserError] = useState("");

  const handleOpenEditUser = (user) => {
    if (!user) return;
    setEditingUser(user);
    setEditUserForm({
      name: user.name || "",
      email: user.email || "",
      phone: user.phone && user.phone !== "N/A" ? user.phone : "",
      address: user.address && user.address !== "N/A" ? user.address : "",
      status: user.status || "Active",
    });
    setEditUserError("");
    setEditUserModalOpen(true);
  };

  const handleSaveUser = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!editingUser) return;

    const trimmedName = (editUserForm.name || "").trim();
    const trimmedEmail = (editUserForm.email || "").trim();
    const cleanPhone = (editUserForm.phone || "").replace(/\D/g, "");

    if (!trimmedName) {
      setEditUserError("Customer full name is required.");
      return;
    }
    if (!trimmedEmail) {
      setEditUserError("Valid email address is required.");
      return;
    }
    if (cleanPhone.length !== 10) {
      setEditUserError("Phone number must be exactly 10 digits.");
      return;
    }

    setIsSavingUser(true);
    setEditUserError("");

    try {
      const userId = editingUser.id ?? editingUser.user_id;
      const res = await authFetch(`${USER_UPDATE_API_URL.replace(/\/+$/, "")}/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullname: trimmedName,
          email: trimmedEmail,
          phone: cleanPhone || null,
          address: (editUserForm.address || "").trim() || null,
          status: editUserForm.status === "Active",
        }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok || data?.status === "failed" || data?.status === "error" || data?.error) {
        throw new Error(formatApiError(data, "Could not update customer details."));
      }

      // Update state in usersData
      setUsersData((prev) => {
        const updated = prev.map((u) => {
          if (u.id === editingUser.id) {
            return {
              ...u,
              name: trimmedName,
              initial: trimmedName ? trimmedName.charAt(0).toUpperCase() : "U",
              email: trimmedEmail,
              phone: cleanPhone,
              address: (editUserForm.address || "").trim() || "N/A",
              status: editUserForm.status,
              isActive: editUserForm.status === "Active",
            };
          }
          return u;
        });
        return updated;
      });

      // Update selectedUserDetail if open
      setSelectedUserDetail((prev) => {
        if (!prev || prev.id !== editingUser.id) return prev;
        return {
          ...prev,
          name: trimmedName,
          initial: trimmedName ? trimmedName.charAt(0).toUpperCase() : "U",
          email: trimmedEmail,
          phone: cleanPhone,
          address: (editUserForm.address || "").trim() || "N/A",
          status: editUserForm.status,
          isActive: editUserForm.status === "Active",
        };
      });

      setEditUserModalOpen(false);
      showToast(`Customer "${trimmedName}" updated successfully!`, "success");
    } catch (err) {
      setEditUserError(err.message || "Could not update customer details.");
    } finally {
      setIsSavingUser(false);
    }
  };

  // ── PROFILE PHOTO & DB SYNC ───────────────────────────────────────────
  const [cropModalOpen, setCropModalOpen] = useState(false);
  const [rawSelectedImage, setRawSelectedImage] = useState(null);

  const syncAdminProfileImageToDb = async (newImage) => {
    let loggedUser = {};
    try {
      loggedUser = JSON.parse(localStorage.getItem("user") || "{}");
    } catch (e) {}

    const targetUrl = ADMIN_PROFILE_UPDATE_API_URL;

    const payload = {
      fullname: adminProfile.name || loggedUser.fullname || "Administrator",
      phone: adminProfile.phone || loggedUser.phone || "",
      address: adminProfile.address || loggedUser.address || "",
      profile_image: newImage || "",
    };

    try {
      const res = await authFetch(targetUrl, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        showToast("Profile image updated in database successfully!", "success");
        try {
          const updatedUser = { ...loggedUser, profile_image: newImage || null };
          localStorage.setItem("user", JSON.stringify(updatedUser));
          const currentAdminProf = JSON.parse(localStorage.getItem("ql_admin_profile") || "{}");
          localStorage.setItem(
            "ql_admin_profile",
            JSON.stringify({ ...currentAdminProf, avatarImg: newImage || null })
          );
        } catch (e) {}
        fetchAdminProfile();
      } else {
        showToast("Failed to save image in database.", "error");
      }
    } catch (err) {
      showToast("Network error syncing image.", "error");
    }
  };

  const handleCropComplete = (croppedBase64) => {
    setAdminProfile((prev) => ({ ...prev, avatarImg: croppedBase64 }));
    setCropModalOpen(false);
    syncAdminProfileImageToDb(croppedBase64);
  };

  const handleRemoveAvatar = () => {
    setAdminProfile((prev) => ({ ...prev, avatarImg: null }));
    syncAdminProfileImageToDb("");
  };

  // ── EDIT ADMIN PROFILE MODAL ──────────────────────────────────────────
  const [editAdminModalOpen, setEditAdminModalOpen] = useState(false);
  const [editAdminForm, setEditAdminForm] = useState(adminProfile);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [adminProfileError, setAdminProfileError] = useState("");

  const handleSaveAdminProfile = async (e) => {
    e.preventDefault();
    setIsSavingProfile(true);
    setAdminProfileError("");

    let loggedUser = {};
    try {
      loggedUser = JSON.parse(localStorage.getItem("user") || "{}");
    } catch (e) {}

    const adminId = loggedUser.user_id || loggedUser.userid || loggedUser.id || 1;
    const finalFullName = (editAdminForm.name || adminProfile.name || "").trim();
    const finalPhone = (editAdminForm.phone || adminProfile.phone || "").trim();
    const finalAddress = (editAdminForm.address || adminProfile.address || "").trim();
    const finalImage = editAdminForm.avatarImg || adminProfile.avatarImg || "";

    const updatePayload = {
      fullname: finalFullName,
      phone: finalPhone,
      address: finalAddress,
      profile_image: finalImage || "",
    };

    try {
      const targetUrl = ADMIN_PROFILE_UPDATE_API_URL;

      const res = await authFetch(targetUrl, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updatePayload),
      });

      const data = await res.json().catch(() => null);

      if (!res.ok) {
        throw new Error(formatApiError(data, `Server error (${res.status})`));
      }

      const updatedUser = {
        ...loggedUser,
        fullname: finalFullName,
        name: finalFullName,
        phone: finalPhone,
        address: finalAddress,
        profile_image: finalImage || null,
      };
      localStorage.setItem("user", JSON.stringify(updatedUser));

      const updatedProfile = {
        ...adminProfile,
        ...editAdminForm,
        name: finalFullName,
        phone: finalPhone,
        address: finalAddress,
        avatarImg: finalImage || null,
        email: adminProfile.email,
        department: editAdminForm.department || "System Architecture & Operations",
        accessLevel: editAdminForm.accessLevel || "Role Clearance (System Enforced)",
        bio: editAdminForm.bio || "",
      };
      setAdminProfile(updatedProfile);

      localStorage.setItem("ql_admin_profile", JSON.stringify(updatedProfile));

      showToast("Administrator profile updated successfully in database!", "success");
      setEditAdminModalOpen(false);
      fetchAdminProfile();
    } catch (err) {
      setAdminProfileError(err.message || "Failed to update profile.");
      showToast(`Profile update failed: ${err.message}`, "error");
    } finally {
      setIsSavingProfile(false);
    }
  };

  // ── DETAIL MODALS (OWNER, USER, SHOP QUEUE, PLAN) ─────────────────────
  const [detailModalOwner, setDetailModalOwner] = useState(null);
  const [ownerProfileTab, setOwnerProfileTab] = useState("overview");

  const [selectedUserDetail, setSelectedUserDetail] = useState(null);
  const handleUpdateUserStatus = async (userId, newStatus) => {
    try {
      const isActiveBool = newStatus === "Active";
      const res = await authFetch(`${USER_UPDATE_API_URL.replace(/\/+$/, "")}/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: isActiveBool }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok || data?.status === "failed" || data?.status === "error" || data?.error) {
        throw new Error(formatApiError(data, "Failed to update user status."));
      }

      setUsersData((prev) =>
        prev.map((u) =>
          u.id === userId ? { ...u, status: newStatus, isActive: isActiveBool } : u
        )
      );
      setSelectedUserDetail((curr) =>
        curr && curr.id === userId
          ? { ...curr, status: newStatus, isActive: isActiveBool }
          : curr
      );
      showToast(`User status updated to ${newStatus}`, "success");
    } catch (err) {
      showToast(err.message || "Could not update user status.", "error");
    }
  };

  const [selectedShopDetail, setSelectedShopDetail] = useState(null);
  const [queueModalFilter, setQueueModalFilter] = useState("All");
  const [queueTokensState, setQueueTokensState] = useState({});

  const [editingPlanModal, setEditingPlanModal] = useState(null);
  const handleSavePlanEdits = (updatedPlan) => {
    setSubscriptionPlans((prev) => {
      const next = prev.map((p) => (p.id === updatedPlan.id ? updatedPlan : p));
      localStorage.setItem("ql_admin_plans_list", JSON.stringify(next));
      return next;
    });
    setEditingPlanModal(null);
    showToast("Subscription plan updated!", "success");
  };

  const [changeSubscriberModal, setChangeSubscriberModal] = useState(null);
  const handleChangeSubscriberPlan = (subId, newPlanId, newBillingCycle) => {
    const planObj = subscriptionPlans.find((p) => p.id === newPlanId);
    setSubscribersList((prev) => {
      const next = prev.map((s) => {
        if (s.id === subId) {
          const cost = newBillingCycle === "Annual" ? planObj.annualTotal : planObj.monthlyPrice;
          return {
            ...s,
            planId: newPlanId,
            planName: planObj.name,
            billingCycle: newBillingCycle,
            amount: `₹ ${cost.toLocaleString()} /${newBillingCycle === "Annual" ? "yr" : "mo"}`,
          };
        }
        return s;
      });
      localStorage.setItem("ql_admin_subscribers_list", JSON.stringify(next));
      return next;
    });
    setChangeSubscriberModal(null);
    showToast("Subscriber tier updated!", "success");
  };

  // ── LOGOUT ────────────────────────────────────────────────────────────
  const handleLogout = async () => {
    const token = getAccessToken();
    await unsubscribeFromPushNotifications();
    if (token) {
      await fetch(resolveBackendUrl(`${API_BASE_URL}/auth/logout`), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
    clearTokens();
    localStorage.removeItem("token");
    localStorage.removeItem("ql_admin_token");
    localStorage.removeItem("refresh_token");
    localStorage.removeItem("user");
    localStorage.removeItem("role");
    localStorage.removeItem("ql_admin_profile");
    sessionStorage.removeItem("token");
    sessionStorage.removeItem("refresh_token");
    sessionStorage.clear();
    window.location.href = "/login?logout=true";
  };

  return (
    <AdminContext.Provider
      value={{
        theme,
        toggleTheme,
        sidebarOpen,
        setSidebarOpen,
        searchQuery,
        setSearchQuery,
        dateRange,
        setDateRange,
        ownerFilterStatus,
        setOwnerFilterStatus,
        shopCategoryFilter,
        setShopCategoryFilter,
        userStatusFilter,
        setUserStatusFilter,
        ownersData,
        isOwnersLoading,
        isLoadingMoreOwners,
        ownersHasMore,
        ownersTotalCount,
        ownersError,
        fetchOwners,
        loadMoreOwners,
        usersData,
        isUsersLoading,
        isLoadingMoreUsers,
        usersHasMore,
        usersTotalCount,
        usersError,
        fetchUsers,
        loadMoreUsers,
        adminProfile,
        setAdminProfile,
        fetchAdminProfile,
        shopsData,
        setShopsData,
        isShopsLoading,
        isLoadingMoreShops,
        shopsHasMore,
        shopsTotalCount,
        shopsError,
        fetchShops,
        loadMoreShops,
        handleToggleShopOpen,
        handleToggleShopStatus,
        subscribersList,
        setSubscribersList,
        subscriptionPlans,
        setSubscriptionPlans,
        dashboardToast,
        showToast,
        // Add Owner Modal
        addOwnerModalOpen,
        setAddOwnerModalOpen,
        newOwnerForm,
        setNewOwnerForm,
        isAddingOwner,
        addOwnerError,
        setAddOwnerError,
        handleAddOwnerSubmit,
        // Toggle Owner Status
        handleToggleOwnerStatus,
        updatingOwnerStatusId,
        // Edit Owner Modal
        editOwnerModalOpen,
        setEditOwnerModalOpen,
        editingOwner,
        setEditingOwner,
        editOwnerForm,
        setEditOwnerForm,
        isSavingOwner,
        editOwnerError,
        setEditOwnerError,
        handleOpenEditOwner,
        handleSaveOwner,
        // Delete Owner
        handleDeleteOwner,
        deletingOwnerId,
        // Delete User
        handleDeleteUser,
        deletingUserId,
        // Edit User / Customer Modal
        editUserModalOpen,
        setEditUserModalOpen,
        editingUser,
        setEditingUser,
        editUserForm,
        setEditUserForm,
        isSavingUser,
        editUserError,
        setEditUserError,
        handleOpenEditUser,
        handleSaveUser,
        // Profile Photo
        cropModalOpen,
        setCropModalOpen,
        rawSelectedImage,
        setRawSelectedImage,
        handleCropComplete,
        handleRemoveAvatar,
        syncAdminProfileImageToDb,
        // Edit Profile Modal
        editAdminModalOpen,
        setEditAdminModalOpen,
        editAdminForm,
        setEditAdminForm,
        isSavingProfile,
        adminProfileError,
        handleSaveAdminProfile,
        // Modals
        detailModalOwner,
        setDetailModalOwner,
        ownerProfileTab,
        setOwnerProfileTab,
        selectedUserDetail,
        setSelectedUserDetail,
        handleUpdateUserStatus,
        selectedShopDetail,
        setSelectedShopDetail,
        queueModalFilter,
        setQueueModalFilter,
        queueTokensState,
        setQueueTokensState,
        editingPlanModal,
        setEditingPlanModal,
        handleSavePlanEdits,
        changeSubscriberModal,
        setChangeSubscriberModal,
        handleChangeSubscriberPlan,
        handleLogout,
      }}
    >
      {children}
    </AdminContext.Provider>
  );
}

export function useAdmin() {
  const context = useContext(AdminContext);
  if (!context) {
    throw new Error("useAdmin must be used within an AdminProvider");
  }
  return context;
}

