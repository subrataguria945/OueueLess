import { useState, useEffect, useCallback, useMemo } from "react";
import { useNavigate, useLocation } from "react-router";
import "../admin/admin.css";
import "../owner/owner.css";
import { API_BASE_URL, authFetch, clearTokens, formatApiError } from "../apiClient";
import { unsubscribeFromPushNotifications } from "../pushNotifications";
import { runThemeTransition } from "../themeTransition";
import { checkIsStaff, decodeJwt, formatName } from "../authRole";
import { ShopImage } from "../ShopAvatar";
import { InfiniteScrollSentinel, InfiniteScrollFooter } from "../admin/components/InfiniteScrollTrigger";
import { StaffProfilePanel } from "./StaffProfilePanel";
import {
  fetchShopCountersFromApi,
  updateShopCounterInApi,
  fetchShopTokensFromApi,
  callNextTokenInApi,
  issueWalkinTokenInApi,
  manageShopTokenInApi,
  normalizeShopServicesList,
  normalizeShopToken,
  fetchCustomerShops,
  getQueueDefaultFromDate,
  getQueueDefaultToDate,
} from "../shopUtils";

const STAFF_ACTION_NEXT_STATUS = {
  COMPLETE: "Completed",
  SERVE: "Serving",
  RECALL: "Serving",
  HOLD: "On Hold",
  SKIP: "Cancelled",
  CANCEL: "Cancelled",
};

function getStoredStaffUser() {
  try {
    const raw = localStorage.getItem("user") || sessionStorage.getItem("user");
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function StaffDashboard() {
  const navigate = useNavigate();
  const location = useLocation();
  const isProfileView = location.pathname.replace(/\/+$/, "").endsWith("/profile");

  const token =
    localStorage.getItem("token") ||
    sessionStorage.getItem("token") ||
    localStorage.getItem("access_token") ||
    sessionStorage.getItem("access_token");

  const storedUser = useMemo(() => getStoredStaffUser(), []);
  const jwtPayload = useMemo(() => (token ? decodeJwt(token) : null), [token]);
  const storedRole = localStorage.getItem("role") || sessionStorage.getItem("role") || storedUser?.role;
  const isStaff = checkIsStaff({ user: storedUser, role: storedRole, token });

  const [meStaffInfo, setMeStaffInfo] = useState(storedUser?.staff_info || null);
  const assignedShopId =
    meStaffInfo?.shop_id ??
    storedUser?.staff_info?.shop_id ??
    storedUser?.shop_id ??
    storedUser?.shopid ??
    storedUser?.assigned_shop_id ??
    storedUser?.shop?.shop_id ??
    storedUser?.staff?.shop_id ??
    jwtPayload?.shop_id ??
    jwtPayload?.shopid ??
    "";
  const isAssignedShopLocked = Boolean(assignedShopId);
  const initialShopId = assignedShopId || localStorage.getItem("ql_staff_shop_id") || "";

  const currentUserId = Number(storedUser?.user_id ?? storedUser?.id ?? jwtPayload?.user_id ?? 0) || null;
  const currentStaffId =
    Number(
      meStaffInfo?.staff_id ??
      storedUser?.staff_info?.staff_id ??
      storedUser?.staff_id ??
      storedUser?.staffid ??
      storedUser?.staff?.staff_id ??
      jwtPayload?.staff_id ??
      0
    ) || null;
  const currentEmail = String(storedUser?.email || jwtPayload?.email || "").trim().toLowerCase();
  const [staffProfile, setStaffProfile] = useState(() => ({
    name: formatName(storedUser?.fullname || storedUser?.name || "Counter Staff"),
    email: currentEmail,
    phone: storedUser?.phone || "",
    address: storedUser?.address || "",
    avatarImg: storedUser?.profile_image || storedUser?.profileimage || storedUser?.avatar || "",
    joinedDate: storedUser?.joined_date || storedUser?.createdat || "",
  }));
  const staffDisplayName = formatName(staffProfile.name || storedUser?.fullname || storedUser?.name || "Counter Staff");

  const [theme, setTheme] = useState(() => localStorage.getItem("ql_staff_theme") || "light");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);

  const [shopId, setShopId] = useState(initialShopId ? String(initialShopId) : "");
  const [manualShopIdInput, setManualShopIdInput] = useState("");
  const [shopSearch, setShopSearch] = useState("");
  const [shopStatusFilter, setShopStatusFilter] = useState("All");
  const [shopCityFilter, setShopCityFilter] = useState("All");
  const [shopVisibleLimit, setShopVisibleLimit] = useState(10);
  const [availableShops, setAvailableShops] = useState([]);
  const [isLoadingShops, setIsLoadingShops] = useState(false);
  const [shopDetail, setShopDetail] = useState(null);
  const [shopServices, setShopServices] = useState([]);
  const [queueSummary, setQueueSummary] = useState(null);
  const [capacitySummary, setCapacitySummary] = useState(null);

  const [counters, setCounters] = useState([]);
  const [isCountersLoading, setIsCountersLoading] = useState(false);
  const [countersError, setCountersError] = useState(null);
  const [counterSearch, setCounterSearch] = useState("");
  const [counterStatusFilter, setCounterStatusFilter] = useState("All");
  const [selectedCounterId, setSelectedCounterId] = useState("");
  const [joinedCounterIdState, setJoinedCounterIdState] = useState(() =>
    storedUser?.staff_info?.current_counter_id || storedUser?.counter_id || jwtPayload?.counter_id
      ? String(
        storedUser?.staff_info?.current_counter_id ||
        storedUser?.counter_id ||
        jwtPayload?.counter_id
      )
      : ""
  );
  const [counterActionBusy, setCounterActionBusy] = useState(false);

  const [tokens, setTokens] = useState([]);
  const [sessionTokens, setSessionTokens] = useState([]);
  const [isTokensLoading, setIsTokensLoading] = useState(false);
  const [tokensError, setTokensError] = useState(null);
  const [tokensForbidden, setTokensForbidden] = useState(false);
  const [fromDate, setFromDate] = useState(() => getQueueDefaultFromDate());
  const [toDate, setToDate] = useState(() => getQueueDefaultToDate(7));
  const [statusFilter, setStatusFilter] = useState("All");
  const [tokenCounterFilter, setTokenCounterFilter] = useState("All");
  const [tokenSearch, setTokenSearch] = useState("");
  const [tokenVisibleLimit, setTokenVisibleLimit] = useState(10);
  const [isCallingNext, setIsCallingNext] = useState(false);
  const [busyTokenId, setBusyTokenId] = useState(null);
  const [walkinName, setWalkinName] = useState("");
  const [walkinPhone, setWalkinPhone] = useState("");
  const [walkinServiceId, setWalkinServiceId] = useState("");
  const [walkinPriority, setWalkinPriority] = useState(false);
  const [isIssuingWalkin, setIsIssuingWalkin] = useState(false);
  const [showWalkinModal, setShowWalkinModal] = useState(false);
  const [toast, setToast] = useState(null);

  const toggleTheme = (event) => {
    runThemeTransition(event, () => {
      setTheme((prev) => {
        const next = prev === "dark" ? "light" : "dark";
        try {
          localStorage.setItem("ql_staff_theme", next);
        } catch {
          // Ignore storage error
        }
        return next;
      });
    });
  };

  const showToast = useCallback((message, type = "info") => {
    setToast({ message, type });
    setTimeout(() => {
      setToast((curr) => (curr?.message === message ? null : curr));
    }, 3500);
  }, []);

  useEffect(() => {
    if (!token || !isStaff) {
      navigate("/login", { replace: true });
      return;
    }
    let active = true;
    authFetch(`${API_BASE_URL}/users/me`, { method: "GET" })
      .then((res) => (res.ok ? res.json().catch(() => null) : null))
      .then((data) => {
        const u = data?.data || data?.user || data;
        if (!active || !u || typeof u !== "object") return;
        setStaffProfile((prev) => ({
          name: formatName(u.fullname || u.full_name || u.name || prev.name) || prev.name,
          email: u.email || prev.email,
          phone: u.phone ?? prev.phone,
          address: u.address ?? prev.address,
          avatarImg: u.profile_image ?? u.profileimage ?? prev.avatarImg,
          joinedDate: u.joined_date ?? u.createdat ?? prev.joinedDate,
        }));
        const info = u?.staff_info;
        if (!info || typeof info !== "object") return;
        setMeStaffInfo(info);
        if (info.shop_id) {
          const sid = String(info.shop_id);
          localStorage.setItem("ql_staff_shop_id", sid);
          setShopId(sid);
        }
        if (info.current_counter_id) {
          setJoinedCounterIdState(String(info.current_counter_id));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [token, isStaff, navigate]);

  // If staff login payload didn't include a shop_id, fetch shops list so they can select their shop cleanly
  // If staff login payload didn't include an assigned shop_id, fetch shops list as fallback
  useEffect(() => {
    if (!token || !isStaff || shopId || isAssignedShopLocked) return;
    let active = true;
    Promise.resolve().then(() => {
      if (active) setIsLoadingShops(true);
    });
    fetchCustomerShops()
      .then((list) => {
        if (active && Array.isArray(list)) {
          setAvailableShops(list);
        }
      })
      .catch(() => { })
      .finally(() => {
        if (active) setIsLoadingShops(false);
      });
    return () => {
      active = false;
    };
  }, [token, isStaff, shopId, isAssignedShopLocked]);

const applyShopOverviewPayload = useCallback((data) => {
  if (!data || typeof data !== "object") return;
  const container = data?.data && typeof data.data === "object" ? data.data : data;
  const shopObj =
    container?.shop ||
    data?.shop ||
    (container?.shopId || container?.shop_id || container?.shop_name || container?.name
      ? container
      : null);
  if (shopObj && typeof shopObj === "object") {
    setShopDetail(shopObj);
  }
  const qObj = container?.queue || data?.queue || null;
  if (qObj && typeof qObj === "object") {
    setQueueSummary(qObj);
  }
  const capObj = container?.capacity || data?.capacity || null;
  if (capObj && typeof capObj === "object") {
    setCapacitySummary(capObj);
  }
  const servicesList = normalizeShopServicesList(data);
  if (servicesList.length > 0) {
    setShopServices(servicesList);
  }
}, []);

const loadCountersAndTokens = useCallback(
  async ({ silent = false } = {}) => {
    if (!shopId) return;
    if (!silent) {
      setIsCountersLoading(true);
      setIsTokensLoading(true);
      setCountersError(null);
      setTokensError(null);
      setTokensForbidden(false);
    }

    const [shopRes, cRes, tRes] = await Promise.all([
      authFetch(`${API_BASE_URL}/shops/${shopId}`, { method: "GET" })
        .then((res) => (res.ok ? res.json().catch(() => null) : null))
        .catch(() => null),
      fetchShopCountersFromApi(shopId),
      fetchShopTokensFromApi(shopId, { fromDate, toDate }),
    ]);

    if (shopRes) {
      applyShopOverviewPayload(shopRes);
    }

    if (cRes.ok) {
      setCounters(cRes.counters);
      setCountersError(null);
    } else if (!silent) {
      setCountersError(cRes.error || "Unable to load counters.");
    }

    if (tRes.ok) {
      setTokens(tRes.tokens);
      setTokensError(null);
      setTokensForbidden(false);
    } else if (tRes.status === 403) {
      setTokens([]);
      setTokensForbidden(true);
      setTokensError(
        tRes.error || "Backend GET /shops/{shop_id}/tokens currently restricts detailed token list to Owner role."
      );
    } else if (tRes.status === 404) {
      setTokens([]);
      setTokensForbidden(false);
      if (!silent) setTokensError(null);
    } else if (!silent) {
      setTokensForbidden(false);
      setTokensError(tRes.error || "Unable to load shop queue.");
    }

    if (!silent) {
      setIsCountersLoading(false);
      setIsTokensLoading(false);
    }
  },
  [shopId, fromDate, toDate, applyShopOverviewPayload]
);

// Load shop details + initial counters & tokens, then auto-refresh every 5s when visible
useEffect(() => {
  if (!token || !isStaff || !shopId) return;
  let active = true;

  Promise.resolve().then(() => {
    if (active) loadCountersAndTokens({ silent: false });
  });

  const syncLive = () => {
    if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
    loadCountersAndTokens({ silent: true });
  };
  const timerId = setInterval(syncLive, 5000);
  window.addEventListener("focus", syncLive);
  document.addEventListener("visibilitychange", syncLive);

  return () => {
    active = false;
    clearInterval(timerId);
    window.removeEventListener("focus", syncLive);
    document.removeEventListener("visibilitychange", syncLive);
  };
}, [token, isStaff, shopId, loadCountersAndTokens]);

// Detect which counter (if any) this staff member is currently assigned/joined to
const joinedCounter = useMemo(() => {
  const byIdentity = counters.find(
    (c) =>
      (currentStaffId && c.staffId === currentStaffId) ||
      (currentUserId && (c.staffId === currentUserId || c.staffUserId === currentUserId)) ||
      (currentEmail && c.staffEmail && String(c.staffEmail).toLowerCase() === currentEmail)
  );
  if (byIdentity) return byIdentity;

  if (joinedCounterIdState) {
    const byJoinedId = counters.find(
      (c) => String(c.counterId) === String(joinedCounterIdState) && c.isOccupied
    );
    if (byJoinedId) return byJoinedId;
  }

  return null;
}, [counters, currentStaffId, currentUserId, currentEmail, joinedCounterIdState]);

const availableEmptyCounters = useMemo(
  () => counters.filter((c) => !c.isOccupied && c.isOpen),
  [counters]
);

const activeSelectedCounterId = useMemo(() => {
  if (
    selectedCounterId &&
    availableEmptyCounters.some((c) => String(c.counterId) === String(selectedCounterId))
  ) {
    return selectedCounterId;
  }
  return availableEmptyCounters[0] ? String(availableEmptyCounters[0].counterId) : "";
}, [selectedCounterId, availableEmptyCounters]);

const openShopById = (idVal, selectedShop = null) => {
  const cleaned = String(idVal || "").trim();
  if (!cleaned || Number(cleaned) <= 0) {
    showToast("Please select or enter a valid Shop ID.", "error");
    return;
  }
  localStorage.setItem("ql_staff_shop_id", cleaned);
  if (selectedShop && typeof selectedShop === "object") {
    setShopDetail(selectedShop);
  }
  setShopId(cleaned);
  setSidebarOpen(false);
};

const handleJoinCounterById = async (targetCounterId) => {
  if (!shopId || !targetCounterId) {
    showToast("Please select an available empty counter.", "error");
    return;
  }
  setCounterActionBusy(true);
  const res = await updateShopCounterInApi(shopId, targetCounterId, {
    action: "JOIN",
  });
  setCounterActionBusy(false);

  if (!res.ok) {
    showToast(formatApiError(res.error, "Could not join selected counter."), "error");
    return;
  }

  setJoinedCounterIdState(String(targetCounterId));
  showToast(res.message || "Assigned to counter! You can now call tokens.", "success");
  await loadCountersAndTokens({ silent: true });
};

const handleJoinCounter = async (e) => {
  e.preventDefault();
  await handleJoinCounterById(activeSelectedCounterId);
};

const handleLeaveCounter = async () => {
  if (!shopId || !joinedCounter) return;
  setCounterActionBusy(true);
  const res = await updateShopCounterInApi(shopId, joinedCounter.counterId, {
    action: "LEAVE",
  });
  setCounterActionBusy(false);

  if (!res.ok) {
    showToast(formatApiError(res.error, "Could not leave counter."), "error");
    return;
  }

  setJoinedCounterIdState("");
  showToast("Left counter cleanly.", "info");
  await loadCountersAndTokens({ silent: true });
};

const upsertSessionToken = useCallback((tok, forcedStatus = null) => {
  if (!tok || typeof tok !== "object" || tok.id === undefined || tok.id === null) return;
  const normalizedId = String(tok.id);
  const nextEntry = forcedStatus ? { ...tok, status: forcedStatus } : tok;
  setSessionTokens((prev) => {
    const idx = prev.findIndex((item) => String(item.id) === normalizedId);
    if (idx === -1) return [nextEntry, ...prev];
    const next = [...prev];
    next[idx] = { ...next[idx], ...nextEntry };
    return next;
  });
}, []);

const handleStaffCallNext = async () => {
  if (!shopId) return;
  if (!joinedCounter) {
    showToast("Please join an empty counter first before calling the next token.", "error");
    return;
  }
  setIsCallingNext(true);
  // Staff must NOT pass counter_id — backend resolves the joined counter automatically
  const res = await callNextTokenInApi(shopId, { isStaff: true });
  setIsCallingNext(false);

  if (!res.ok) {
    showToast(res.error || "Could not call next waiting token.", "error");
    return;
  }

  if (res.token?.id) {
    setSessionTokens((prev) =>
      prev.map((item) =>
        item.status === "Serving" && String(item.id) !== String(res.token.id)
          ? { ...item, status: "Completed" }
          : item
      )
    );
    upsertSessionToken(
      { ...res.token, counter: joinedCounter?.name || res.token.counter },
      "Serving"
    );
  }
  const calledLabel = res.token?.tokenNumber ? `Called ${res.token.tokenNumber}` : res.message;
  showToast(calledLabel, "success");
  await loadCountersAndTokens({ silent: true });
};

const handleStaffManageToken = async (targetTokenId, action) => {
  if (!shopId || !targetTokenId) return;
  setBusyTokenId(targetTokenId);
  const res = await manageShopTokenInApi(shopId, targetTokenId, {
    action,
    isStaff: true,
  });
  setBusyTokenId(null);

  if (!res.ok) {
    showToast(res.error || "Could not update token.", "error");
    return;
  }

  const nextStatus = STAFF_ACTION_NEXT_STATUS[String(action || "").trim().toUpperCase()] || null;
  if (nextStatus) {
    setTokens((prev) =>
      prev.map((item) =>
        String(item.id) === String(targetTokenId) ? { ...item, status: nextStatus } : item
      )
    );
    setSessionTokens((prev) => {
      const exists = prev.some((item) => String(item.id) === String(targetTokenId));
      if (exists) {
        return prev.map((item) =>
          String(item.id) === String(targetTokenId)
            ? { ...item, ...(res.token || {}), status: nextStatus }
            : item
        );
      }
      if (res.token?.id) {
        return [{ ...res.token, status: nextStatus }, ...prev];
      }
      return prev;
    });
  }

  showToast(res.message || `Token updated (${action}).`, "success");
  await loadCountersAndTokens({ silent: true });
};

const resolvedWalkinServiceId =
  walkinServiceId && shopServices.some((s) => String(s.serviceId) === String(walkinServiceId))
    ? walkinServiceId
    : shopServices[0]?.serviceId
    ? String(shopServices[0].serviceId)
    : walkinServiceId;

const handleIssueWalkinSubmit = async (e) => {
  e.preventDefault();
  if (!shopId) return;
  setIsIssuingWalkin(true);
  const res = await issueWalkinTokenInApi(shopId, {
    serviceId: resolvedWalkinServiceId,
    guestName: walkinName,
    guestPhone: walkinPhone,
    isPriority: walkinPriority,
  });
  setIsIssuingWalkin(false);

  if (!res.ok) {
    showToast(res.error || "Could not issue walk-in token.", "error");
    return;
  }
  if (res.token?.id) {
    upsertSessionToken(res.token, res.token.status || "Waiting");
  }
  const label = res.token?.tokenNumber ? `Issued ${res.token.tokenNumber}` : res.message;
  showToast(label, "success");
  setWalkinName("");
  setWalkinPhone("");
  setWalkinPriority(false);
  setShowWalkinModal(false);
  await loadCountersAndTokens({ silent: true });
};

const handleSwitchShop = () => {
  if (isAssignedShopLocked) return;
  localStorage.removeItem("ql_staff_shop_id");
  setShopId("");
  setShopDetail(null);
  setQueueSummary(null);
  setCapacitySummary(null);
  setCounters([]);
  setTokens([]);
  setSessionTokens([]);
  setTokensError(null);
  setTokensForbidden(false);
  setJoinedCounterIdState("");
  setSidebarOpen(false);
};

const handleProfileUpdated = useCallback((patch) => {
  setStaffProfile((prev) => ({
    ...prev,
    name: patch.name ?? prev.name,
    phone: patch.phone ?? prev.phone,
    address: patch.address ?? prev.address,
    avatarImg: patch.avatarImg ?? prev.avatarImg,
  }));
  try {
    for (const store of [localStorage, sessionStorage]) {
      const raw = store.getItem("user");
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      store.setItem(
        "user",
        JSON.stringify({
          ...parsed,
          fullname: patch.fullname ?? patch.name ?? parsed.fullname,
          name: patch.name ?? parsed.name,
          phone: patch.phone ?? parsed.phone,
          address: patch.address ?? parsed.address,
          profile_image: patch.avatarImg ?? parsed.profile_image,
        })
      );
    }
  } catch {
    // Ignore storage update error
  }
}, []);

const handleLogout = async () => {
  await unsubscribeFromPushNotifications();
  try {
    await authFetch(`${API_BASE_URL}/auth/logout`, { method: "POST" });
  } catch {
    // Ignore logout network failures
  }
  clearTokens();
  localStorage.removeItem("ql_staff_shop_id");
  navigate("/login", { replace: true });
};

const servingTokens = tokens.filter((t) => t.status === "Serving");
const waitingList = tokens.filter((t) => t.status === "Waiting");
const completedCount = tokens.filter((t) => t.status === "Completed").length;
const summaryServingRows = useMemo(() => {
  const list = Array.isArray(queueSummary?.currentlyServing)
    ? queueSummary.currentlyServing
    : [];
  return list.map((item, idx) => ({
    id: item.tokenId ?? item.token_id ?? item.id ?? null,
    key: item.tokenId ?? item.token_id ?? item.id ?? `serving-${idx}`,
    tokenNumber: item.tokenNumber || item.token_number || (item.tokenId ? `#${item.tokenId}` : "--"),
    customerName: item.customerName || item.customer_name || item.guestName || item.guest_name || "Active Visitor",
    phone: item.phone || item.customer_phone || item.guest_phone || "—",
    service: item.serviceName || item.service_name || "Serving Now",
    counter: item.counterName || item.counter_name || "Active Counter",
    status: "Serving",
    issuedAt: "Live",
  }));
}, [queueSummary]);

const fallbackMergedTokens = useMemo(() => {
  const summaryExtraTokens = [
    ...(Array.isArray(queueSummary?.waitingTokens) ? queueSummary.waitingTokens : []),
    ...(Array.isArray(queueSummary?.onHoldTokens) ? queueSummary.onHoldTokens : []),
    ...(Array.isArray(queueSummary?.completedTokens) ? queueSummary.completedTokens : []),
    ...(Array.isArray(queueSummary?.tokens) ? queueSummary.tokens : []),
  ]
    .map(normalizeShopToken)
    .filter(Boolean);

  const activeServerServingIds = new Set(
    summaryServingRows
      .map((r) => String(r.id ?? ""))
      .filter(Boolean)
  );
  const byId = new Map();
  [...sessionTokens, ...summaryExtraTokens, ...summaryServingRows].forEach((row) => {
    const k = String(row.id ?? row.key ?? row.tokenNumber ?? "");
    if (!k) return;
    let normalizedRow = row;
    if (
      activeServerServingIds.size > 0 &&
      row.status === "Serving" &&
      !activeServerServingIds.has(k)
    ) {
      normalizedRow = { ...row, status: "Completed" };
    }
    const prev = byId.get(k);
    byId.set(k, prev ? { ...prev, ...normalizedRow } : normalizedRow);
  });
  return Array.from(byId.values());
}, [sessionTokens, queueSummary, summaryServingRows]);
const activeServingDisplay =
  servingTokens[0] ||
  fallbackMergedTokens.find((t) => t.status === "Serving") ||
  (summaryServingRows[0] || null);
const hasManageableServingToken = Boolean(
  activeServingDisplay?.id !== null &&
  activeServingDisplay?.id !== undefined &&
  Number.isFinite(Number(activeServingDisplay.id)) &&
  Number(activeServingDisplay.id) > 0
);
const effectiveWaitingCount =
  tokens.length > 0 || !tokensForbidden
    ? waitingList.length
    : Math.max(
        Number(queueSummary?.waitingCount ?? 0),
        fallbackMergedTokens.filter((t) => t.status === "Waiting").length
      );
const effectiveServingCount =
  tokens.length > 0 || !tokensForbidden
    ? servingTokens.length
    : Math.max(
        Number(queueSummary?.servingCount ?? 0),
        fallbackMergedTokens.filter((t) => t.status === "Serving").length
      );
const effectiveOnHoldCount =
  tokens.length > 0 || !tokensForbidden
    ? tokens.filter((t) => t.status === "On Hold").length
    : Math.max(
        Number(queueSummary?.onHoldCount ?? 0),
        fallbackMergedTokens.filter((t) => t.status === "On Hold").length
      );
const effectiveIssuedToday = Number(capacitySummary?.issuedToday ?? 0);
const effectiveCompletedCount =
  tokens.length > 0 || !tokensForbidden
    ? completedCount
    : Math.max(
        0,
        effectiveIssuedToday - effectiveWaitingCount - effectiveServingCount - effectiveOnHoldCount,
        fallbackMergedTokens.filter((t) => t.status === "Completed").length
      );
const effectiveTokensList =
  tokens.length > 0 ? tokens : tokensForbidden ? fallbackMergedTokens : [];
const hasAnyQueueWork =
  servingTokens.length > 0 ||
  waitingList.length > 0 ||
  effectiveWaitingCount > 0 ||
  effectiveServingCount > 0;
const matchedAvailableShop = availableShops.find((s) => String(s.id) === String(shopId)) || null;
const resolvedShop = shopDetail || matchedAvailableShop || {};
const shopName =
  resolvedShop?.shop_name ||
  resolvedShop?.name ||
  storedUser?.staff_info?.shop_name ||
  storedUser?.shop_name ||
  (shopId ? `Shop #${shopId}` : "Counter Desk");
const shopFullLocation =
  resolvedShop?.location ||
  [resolvedShop?.address, resolvedShop?.city, resolvedShop?.state, resolvedShop?.pincode]
    .filter(Boolean)
    .join(", ");
const shopQueueOpen =
  resolvedShop?.queueOpen !== undefined
    ? Boolean(resolvedShop.queueOpen)
    : resolvedShop?.is_queue_open !== undefined
      ? Boolean(resolvedShop.is_queue_open)
      : resolvedShop?.status
        ? resolvedShop.status !== "closed"
        : true;
const shopPhone = resolvedShop?.phone || "";
const shopEmail = resolvedShop?.email || "";
const shopCategory = resolvedShop?.category || "General";
const resolvedShopForAvatar = {
  ...resolvedShop,
  id: resolvedShop?.shopId ?? resolvedShop?.shop_id ?? resolvedShop?.id ?? shopId,
  name: shopName,
  image: resolvedShop?.image ?? resolvedShop?.shop_image ?? resolvedShop?.shopImage ?? null,
};

const uniqueShopCities = useMemo(() => {
  const set = new Set(
    availableShops
      .map((s) => String(s.city || "").trim())
      .filter((c) => c && c !== "N/A")
  );
  return ["All", ...Array.from(set).sort((a, b) => a.localeCompare(b))];
}, [availableShops]);

const openShopCount = availableShops.filter((s) => s.status !== "closed").length;
const closedShopCount = availableShops.length - openShopCount;

const filteredShops = availableShops.filter((s) => {
  const isOpen = s.status !== "closed";
  if (shopStatusFilter === "Open Now" && !isOpen) return false;
  if (shopStatusFilter === "Closed" && isOpen) return false;
  if (shopCityFilter !== "All" && String(s.city || "").trim() !== shopCityFilter) return false;

  const q = shopSearch.trim().toLowerCase();
  if (!q) return true;
  return (
    String(s.name || "").toLowerCase().includes(q) ||
    String(s.city || "").toLowerCase().includes(q) ||
    String(s.location || "").toLowerCase().includes(q) ||
    String(s.id || "").includes(q)
  );
});

const visibleShops = filteredShops.slice(0, shopVisibleLimit);
const shopsHasMore = visibleShops.length < filteredShops.length;
const loadMoreShops = useCallback(() => {
  setShopVisibleLimit((prev) => prev + 10);
}, []);

const availableCounterCount = counters.filter((c) => !c.isOccupied && c.isOpen).length;
const occupiedCounterCount = counters.filter((c) => c.isOccupied).length;
const closedCounterCount = counters.filter((c) => !c.isOpen).length;

const filteredCounters = counters.filter((c) => {
  if (counterStatusFilter === "Available" && (c.isOccupied || !c.isOpen)) return false;
  if (counterStatusFilter === "Occupied" && !c.isOccupied) return false;
  if (counterStatusFilter === "Closed" && c.isOpen) return false;

  const q = counterSearch.trim().toLowerCase();
  if (!q) return true;
  return (
    String(c.name || "").toLowerCase().includes(q) ||
    String(c.staffName || "").toLowerCase().includes(q) ||
    String(c.counterId || "").includes(q)
  );
});

const uniqueTokenCounters = useMemo(() => {
  const set = new Set(
    effectiveTokensList.map((t) => String(t.counter || "").trim()).filter(Boolean)
  );
  return ["All", ...Array.from(set)];
}, [effectiveTokensList]);

const filteredTokens = effectiveTokensList
  .filter((t) => {
    const matchStatus = statusFilter === "All" || t.status === statusFilter;
    if (!matchStatus) return false;
    if (tokenCounterFilter !== "All" && String(t.counter || "").trim() !== tokenCounterFilter) {
      return false;
    }

    const q = tokenSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      String(t.tokenNumber || "").toLowerCase().includes(q) ||
      String(t.customerName || "").toLowerCase().includes(q) ||
      String(t.phone || "").toLowerCase().includes(q) ||
      String(t.service || "").toLowerCase().includes(q) ||
      String(t.counter || "").toLowerCase().includes(q)
    );
  })
  .sort((a, b) => {
    const order = { Waiting: 0, Serving: 1, "On Hold": 2, Completed: 3, Cancelled: 4 };
    return (order[a.status] ?? 9) - (order[b.status] ?? 9);
  });

const visibleTokens = filteredTokens.slice(0, tokenVisibleLimit);
const tokensHasMore = visibleTokens.length < filteredTokens.length;
const loadMoreTokens = useCallback(() => {
  setTokenVisibleLimit((prev) => prev + 10);
}, []);

if (!token || !isStaff) {
  return null;
}

return (
  <div className={`adm-root ${theme === "dark" ? "adm-theme-dark" : "adm-theme-light"}`}>
    {toast && (
      <div className={`adm-toast ${toast.type === "error" ? "error" : "success"}`}>
        <span className="adm-toast-icon">{toast.type === "error" ? "⚠️" : "✓"}</span>
        <span className="adm-toast-text">{toast.message}</span>
      </div>
    )}

    {sidebarOpen && (
      <div
        className="adm-mobile-backdrop"
        onClick={() => setSidebarOpen(false)}
        aria-hidden="true"
      />
    )}

    {/* Sidebar matching Owner / Admin Portal */}
    <aside className={`adm-sidebar ${sidebarCollapsed ? "collapsed" : ""} ${sidebarOpen ? "open" : ""}`}>
      <div className="adm-sidebar-header">
        <div className="adm-brand" onClick={() => setSidebarOpen(false)}>
          <div className="adm-brand-logo">Q</div>
          <div className="adm-brand-text">
            <span className="adm-brand-title">QueueLess</span>
            <span className="adm-brand-badge">STAFF</span>
          </div>
        </div>
        <button
          type="button"
          className="adm-sidebar-toggle"
          onClick={() => setSidebarCollapsed((prev) => !prev)}
          title="Toggle sidebar"
        >
          {sidebarCollapsed ? "❯" : "❮"}
        </button>
      </div>

      <nav className="adm-sidebar-nav">
        <div className="adm-nav-group">
          <div className="adm-nav-group-title">Operations</div>
          <button
            type="button"
            className={`adm-nav-link ${!isProfileView && shopId ? "active" : ""}`}
            style={{ width: "100%", textAlign: "left", background: !isProfileView && shopId ? undefined : "transparent", border: "none" }}
            onClick={() => {
              navigate("/staff");
              setSidebarOpen(false);
            }}
          >
            <span className="adm-nav-icon">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" />
                <path d="M13 5v2" />
                <path d="M13 17v2" />
              </svg>
            </span>
            <span className="adm-nav-text">{shopId ? "Counter & Live Queue" : "Select Shop"}</span>
          </button>

            {shopId && !isAssignedShopLocked && (
              <button
                type="button"
                className="adm-nav-link"
                style={{ width: "100%", textAlign: "left", background: "transparent", border: "none" }}
                onClick={() => {
                  navigate("/staff");
                  handleSwitchShop();
                }}
              >
                <span className="adm-nav-icon">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                    <polyline points="9 22 9 12 15 12 15 22" />
                  </svg>
                </span>
                <span className="adm-nav-text">Switch Shop</span>
              </button>
            )}
        </div>

        <div className="adm-nav-group">
          <div className="adm-nav-group-title">Account</div>
          <button
            type="button"
            className={`adm-nav-link ${isProfileView ? "active" : ""}`}
            style={{ width: "100%", textAlign: "left", background: isProfileView ? undefined : "transparent", border: "none" }}
            onClick={() => {
              navigate("/staff/profile");
              setSidebarOpen(false);
            }}
          >
            <span className="adm-nav-icon">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
            </span>
            <span className="adm-nav-text">Staff Profile</span>
          </button>
        </div>
      </nav>

      <div className="adm-sidebar-footer">
        <div
          className="adm-sidebar-profile"
          title={`${staffDisplayName} — Open Profile`}
          style={{ cursor: "pointer" }}
          onClick={() => {
            navigate("/staff/profile");
            setSidebarOpen(false);
          }}
        >
          <div className="adm-avatar-small" style={{ overflow: "hidden" }}>
            {staffProfile.avatarImg ? (
              <img src={staffProfile.avatarImg} alt={staffDisplayName} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            ) : (
              String(staffDisplayName || "S").charAt(0).toUpperCase()
            )}
          </div>
          <div className="adm-sidebar-profile-info">
            <div className="adm-sidebar-profile-name">{staffDisplayName}</div>
            <div className="adm-sidebar-profile-role">
              {joinedCounter ? `At ${joinedCounter.name}` : "Counter Staff"}
            </div>
          </div>
        </div>
        <button
          type="button"
          className="adm-logout-btn"
          onClick={handleLogout}
          title="Log Out"
          aria-label="Log Out"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" y1="12" x2="9" y2="12" />
          </svg>
        </button>
      </div>
    </aside>

    <div className="adm-main-wrap">
      <header className="adm-topbar">
        <div className="adm-topbar-left">
          <button
            type="button"
            className="adm-mobile-menu-btn"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open menu"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="3" y1="12" x2="21" y2="12" />
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="3" y1="18" x2="21" y2="18" />
            </svg>
          </button>
          <div className="adm-breadcrumb">
            <span className="adm-breadcrumb-root">Staff</span>
            <span className="adm-breadcrumb-sep">/</span>
            <span className="adm-breadcrumb-curr">
              {isProfileView ? "Staff Profile" : shopId ? shopName : "Select Shop"}
            </span>
          </div>
        </div>

        <div className="adm-topbar-right">
          <span
            className="adm-badge adm-badge-success"
            style={{ fontSize: "11px", fontWeight: 600 }}
            title="Automatically refreshing counters and queue every 5 seconds"
          >
            ● Auto Live
          </span>
          <button
            type="button"
            className="adm-icon-btn"
            onClick={toggleTheme}
            title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
            aria-label="Toggle theme mode"
          >
            {theme === "dark" ? (
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2" />
                <path d="M12 20v2" />
                <path d="m4.93 4.93 1.41 1.41" />
                <path d="m17.66 17.66 1.41 1.41" />
                <path d="M2 12h2" />
                <path d="M20 12h2" />
                <path d="m6.34 17.66-1.41 1.41" />
                <path d="m19.07 4.93-1.41 1.41" />
              </svg>
            ) : (
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
              </svg>
            )}
          </button>
          <div className="adm-profile-menu-wrap">
            <button
              type="button"
              className={`adm-profile-trigger ${profileDropdownOpen ? "active" : ""}`}
              onClick={() => setProfileDropdownOpen((prev) => !prev)}
              aria-expanded={profileDropdownOpen}
            >
              <div className="adm-avatar-small" style={{ overflow: "hidden" }}>
                {staffProfile.avatarImg ? (
                  <img src={staffProfile.avatarImg} alt={staffDisplayName} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                ) : (
                  String(staffDisplayName || "S").charAt(0).toUpperCase()
                )}
              </div>
              <span className="adm-profile-trigger-name">{staffDisplayName}</span>
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{
                  transition: "transform 0.2s ease",
                  transform: profileDropdownOpen ? "rotate(180deg)" : "rotate(0deg)",
                  color: "var(--adm-text-muted)",
                  flexShrink: 0,
                }}
              >
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>

            {profileDropdownOpen && (
              <div
                className="adm-dropdown-menu"
                onClick={() => setProfileDropdownOpen(false)}
              >
                <div className="adm-dropdown-header">
                  <div className="adm-font-semibold">{staffDisplayName}</div>
                  <div className="adm-text-muted" style={{ fontSize: "12px" }}>
                    {staffProfile.email || currentEmail || "Counter Staff"}
                  </div>
                </div>
                <div className="adm-dropdown-divider" />
                <button
                  type="button"
                  className="adm-dropdown-item"
                  onClick={() => navigate("/staff/profile")}
                >
                  <span>👤</span>
                  <span>Staff Profile</span>
                </button>
                  {shopId && !isAssignedShopLocked && (
                    <>
                      <div className="adm-dropdown-divider" />
                      <button
                        type="button"
                        className="adm-dropdown-item"
                        onClick={() => {
                          navigate("/staff");
                          handleSwitchShop();
                        }}
                      >
                        <span>🏪</span>
                        <span>Switch Shop</span>
                      </button>
                    </>
                  )}
                <div className="adm-dropdown-divider" />
                <button
                  type="button"
                  className="adm-dropdown-item adm-dropdown-danger"
                  onClick={handleLogout}
                >
                  <span>🚪</span>
                  <span>Sign Out</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="adm-page-container">
        {isProfileView ? (
          <StaffProfilePanel
            staffProfile={staffProfile}
            staffId={currentStaffId}
            shopId={shopId}
            shopName={shopName}
            joinedCounter={joinedCounter}
            onProfileUpdated={handleProfileUpdated}
            onBackToDesk={() => navigate("/staff")}
            onLogout={handleLogout}
            showToast={showToast}
          />
        ) : !shopId ? (
          <div className="adm-page-body">
            <div
              className="adm-page-header"
              style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px", flexWrap: "wrap" }}
            >
              <div>
                <h1 className="adm-page-title">Welcome, {staffDisplayName}</h1>
                <p className="adm-page-desc">
                  Select your assigned shop outlet to view empty counters, check in, and start calling tokens.
                </p>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  openShopById(manualShopIdInput);
                }}
                style={{ display: "flex", gap: "8px", alignItems: "center" }}
              >
                <input
                  type="number"
                  min="1"
                  className="adm-input"
                  style={{ width: "145px", height: "36px" }}
                  placeholder="Enter Shop ID"
                  value={manualShopIdInput}
                  onChange={(e) => setManualShopIdInput(e.target.value)}
                />
                <button type="submit" className="adm-btn adm-btn-secondary adm-btn-sm">
                  Open ID
                </button>
              </form>
            </div>

            <div className="adm-card" style={{ padding: "18px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap", marginBottom: "14px" }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: "15.5px", color: "var(--adm-text)" }}>
                    Available Shop Outlets ({filteredShops.length})
                  </h2>
                  <p style={{ margin: "2px 0 0", fontSize: "12.5px", color: "var(--adm-text-muted)" }}>
                    Click any shop below to load its counters and check in.
                  </p>
                </div>
              </div>

              <div className="adm-shops-toolbar" style={{ marginBottom: "16px" }}>
                <div className="adm-shops-toolbar-row">
                  <div style={{ display: "flex", alignItems: "center", gap: "10px", flex: 1, minWidth: "260px", flexWrap: "wrap" }}>
                    <div className="adm-search-box" style={{ flex: 1, minWidth: "220px", maxWidth: "380px" }}>
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                        <circle cx="11" cy="11" r="8" />
                        <line x1="21" y1="21" x2="16.65" y2="16.65" />
                      </svg>
                      <input
                        type="text"
                        className="adm-search-input"
                        placeholder="Search shop by name, city or ID..."
                        value={shopSearch}
                        onChange={(e) => {
                          setShopSearch(e.target.value);
                          setShopVisibleLimit(10);
                        }}
                      />
                      {shopSearch && (
                        <button
                          type="button"
                          className="adm-search-clear"
                          onClick={() => {
                            setShopSearch("");
                            setShopVisibleLimit(10);
                          }}
                        >
                          ✕
                        </button>
                      )}
                    </div>

                    <select
                      className="adm-toolbar-select"
                      value={shopCityFilter}
                      onChange={(e) => {
                        setShopCityFilter(e.target.value);
                        setShopVisibleLimit(10);
                      }}
                      aria-label="Filter shops by city"
                    >
                      {uniqueShopCities.map((city) => (
                        <option key={city} value={city}>
                          {city === "All" ? "All Cities" : city}
                        </option>
                      ))}
                    </select>
                  </div>

                  <span className="adm-toolbar-meta">
                    Showing {visibleShops.length} of {filteredShops.length} shops
                  </span>
                </div>

                <div className="adm-shops-toolbar-row" style={{ marginTop: "10px" }}>
                  <div className="adm-pill-filters">
                    {[
                      { id: "All", label: `All (${availableShops.length})` },
                      { id: "Open Now", label: `Open Now (${openShopCount})` },
                      { id: "Closed", label: `Closed (${closedShopCount})` },
                    ].map((pill) => (
                      <button
                        key={pill.id}
                        type="button"
                        className={`adm-pill-btn ${shopStatusFilter === pill.id ? "active" : ""}`}
                        onClick={() => {
                          setShopStatusFilter(pill.id);
                          setShopVisibleLimit(10);
                        }}
                      >
                        {pill.label}
                      </button>
                    ))}
                  </div>

                  {(shopSearch || shopStatusFilter !== "All" || shopCityFilter !== "All") && (
                    <button
                      type="button"
                      className="adm-btn adm-btn-secondary adm-btn-sm"
                      onClick={() => {
                        setShopSearch("");
                        setShopStatusFilter("All");
                        setShopCityFilter("All");
                        setShopVisibleLimit(10);
                      }}
                    >
                      Reset Filters
                    </button>
                  )}
                </div>
              </div>

              {isLoadingShops && availableShops.length === 0 ? (
                <div style={{ textAlign: "center", padding: "48px 16px" }}>
                  <div className="adm-loading-spinner" />
                  <p style={{ marginTop: "12px", fontSize: "13px", color: "var(--adm-text-muted)" }}>
                    Loading registered shops...
                  </p>
                </div>
              ) : filteredShops.length === 0 ? (
                <div style={{ textAlign: "center", padding: "42px 16px" }}>
                  <div style={{ fontSize: "34px", marginBottom: "8px" }}>🏪</div>
                  <h3 style={{ margin: "0 0 6px", fontSize: "16px", color: "var(--adm-text)" }}>
                    No Matching Shops Found
                  </h3>
                  <p style={{ margin: "0 0 12px", fontSize: "13px", color: "var(--adm-text-muted)" }}>
                    Try clearing your filters or enter your Shop ID directly above.
                  </p>
                  {(shopSearch || shopStatusFilter !== "All" || shopCityFilter !== "All") && (
                    <button
                      type="button"
                      className="adm-btn adm-btn-secondary adm-btn-sm"
                      onClick={() => {
                        setShopSearch("");
                        setShopStatusFilter("All");
                        setShopCityFilter("All");
                        setShopVisibleLimit(10);
                      }}
                    >
                      Reset Shop Filters
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <div className="adm-shops-grid">
                    {visibleShops.map((s) => {
                      const isOpen = s.status !== "closed";
                      return (
                        <div
                          key={s.id}
                          className="adm-shop-card"
                          onClick={() => openShopById(s.id, s)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              openShopById(s.id, s);
                            }
                          }}
                        >
                          <div className="adm-shop-card-image-wrap">
                            <ShopImage
                              shop={s}
                              className="adm-shop-card-img"
                              fallback={
                                <div
                                  className="adm-shop-card-img"
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    fontSize: "38px",
                                    background: "var(--adm-surface-subtle)",
                                  }}
                                >
                                  🏪
                                </div>
                              }
                            />
                            <span className={`adm-badge adm-shop-status-badge ${isOpen ? "adm-badge-success" : "adm-badge-danger"}`}>
                              {isOpen ? "OPEN NOW" : "CLOSED"}
                            </span>
                          </div>

                          <div className="adm-shop-card-body">
                            <div className="adm-shop-cat-row">
                              <span className="adm-shop-cat-label">{s.category || "General"}</span>
                              <span className="adm-badge adm-badge-neutral">ID: #{s.id}</span>
                            </div>
                            <h3 className="adm-shop-title">{s.name}</h3>
                            <div className="adm-shop-sub">{s.location || s.city || "Location unavailable"}</div>
                            <div style={{ marginTop: "auto", paddingTop: "10px" }}>
                              <button
                                type="button"
                                className="adm-btn adm-btn-primary adm-btn-sm"
                                style={{ width: "100%", justifyContent: "center" }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openShopById(s.id, s);
                                }}
                              >
                                Select &amp; View Counters &rarr;
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <InfiniteScrollSentinel
                    hasMore={shopsHasMore}
                    isLoadingMore={false}
                    onLoadMore={loadMoreShops}
                    loadedCount={visibleShops.length}
                  />
                  <InfiniteScrollFooter
                    loadedCount={visibleShops.length}
                    totalCount={filteredShops.length}
                    hasMore={shopsHasMore}
                    isLoadingMore={false}
                    onLoadMore={loadMoreShops}
                    itemLabel="shops"
                    className="adm-grid-pagination-bar"
                  />
                </>
              )}
            </div>
          </div>
                ) : (
                <div className="adm-page-body">
                  {/* Clear Active Shop Identity Banner */}
                  <div className="adm-hero-card" style={{ marginBottom: "18px" }}>
                    <div className="adm-hero-left">
                      <div className="adm-hero-avatar" style={{ borderRadius: "12px", width: "58px", height: "58px", overflow: "hidden", flexShrink: 0 }}>
                        <ShopImage
                          shop={resolvedShopForAvatar}
                          style={{ width: "100%", height: "100%", objectFit: "cover" }}
                          fallback={
                            <span style={{ fontSize: "22px", fontWeight: 700 }}>
                              {String(shopName || "S").charAt(0).toUpperCase()}
                            </span>
                          }
                        />
                      </div>
                      <div className="adm-hero-meta">
                        <div className="adm-hero-title-row">
                          <h1 className="adm-hero-title" style={{ fontSize: "19px" }}>
                            {shopName}
                          </h1>
                          <span className="adm-badge adm-badge-neutral">Shop ID: #{shopId}</span>
                          <span className="adm-badge adm-badge-role-admin">{shopCategory}</span>
                          <span className={`adm-badge ${shopQueueOpen ? "adm-badge-success" : "adm-badge-danger"}`}>
                            {shopQueueOpen ? "Queue Open" : "Queue Closed"}
                          </span>
                          {joinedCounter && (
                            <span className="adm-badge adm-badge-success">
                              ✓ Seated: {joinedCounter.name}
                            </span>
                          )}
                        </div>
                        <p className="adm-hero-subtitle" style={{ marginTop: "4px", fontSize: "12.5px" }}>
                          {shopFullLocation ? (
                            <span>📍 {shopFullLocation}</span>
                          ) : (
                            <span>Staff Counter Desk — Active Shop #{shopId}</span>
                          )}
                          {shopPhone ? <span>• 📞 {shopPhone}</span> : null}
                          {shopEmail ? <span>• ✉️ {shopEmail}</span> : null}
                          {capacitySummary?.dailyMax ? (
                            <span>
                              • 🎫 Daily Cap: {effectiveIssuedToday}/{capacitySummary.dailyMax}
                            </span>
                          ) : null}
                        </p>
                      </div>
                    </div>

                    <div className="adm-hero-actions">
                      {!isAssignedShopLocked && (
                        <button
                          type="button"
                          className="adm-btn adm-btn-secondary adm-btn-sm"
                          onClick={handleSwitchShop}
                        >
                          Switch Shop
                        </button>
                      )}
                      {joinedCounter && (
                        <button
                          type="button"
                          className="adm-btn adm-btn-secondary adm-btn-sm"
                          style={{ color: "#dc2626" }}
                          disabled={counterActionBusy}
                          onClick={handleLeaveCounter}
                        >
                          {counterActionBusy ? "Leaving..." : `Leave ${joinedCounter.name}`}
                        </button>
                      )}
                    </div>
                  </div>

            {/* 4 Summary KPI Cards */}
            <div className="adm-stats-grid" style={{ marginBottom: "18px" }}>
              <div className="adm-stat-card">
                <div className="adm-stat-top">
                  <span className="adm-stat-label">Your Counter</span>
                  <span className="adm-stat-trend">{joinedCounter ? "Seated" : "Unassigned"}</span>
                </div>
                <div className="adm-stat-value" style={{ fontSize: "20px", color: joinedCounter ? "#059669" : "var(--adm-text-muted)" }}>
                  {joinedCounter ? joinedCounter.name : "None"}
                </div>
                <div className="adm-stat-context">
                  {joinedCounter ? "ready to call tokens" : "pick an empty open counter"}
                </div>
              </div>

              <div className="adm-stat-card">
                <div className="adm-stat-top">
                  <span className="adm-stat-label">Now Serving</span>
                  <span className="adm-stat-trend">Live</span>
                </div>
                <div className="adm-stat-value" style={{ color: "#2563eb" }}>
                  {activeServingDisplay?.tokenNumber || "--"}
                </div>
                <div className="adm-stat-context">
                  {activeServingDisplay ? activeServingDisplay.customerName : "no active token"}
                </div>
              </div>

              <div className="adm-stat-card">
                <div className="adm-stat-top">
                  <span className="adm-stat-label">Waiting Queue</span>
                  <span className="adm-stat-trend">In Line</span>
                </div>
                <div className="adm-stat-value">{effectiveWaitingCount}</div>
                <div className="adm-stat-context">customers waiting today</div>
              </div>

              <div className="adm-stat-card">
                <div className="adm-stat-top">
                  <span className="adm-stat-label">Served Today</span>
                  <span className="adm-stat-trend">Done</span>
                </div>
                <div className="adm-stat-value" style={{ color: "#059669" }}>{effectiveCompletedCount}</div>
                <div className="adm-stat-context">completed tokens</div>
              </div>
            </div>

            {/* Now Serving + Call Next Banner */}
            <div className="own-serving-banner" style={{ marginBottom: "18px" }}>
              <div>
                <div style={{ fontSize: "12px", fontWeight: 600, color: "var(--adm-text-muted)", textTransform: "uppercase" }}>
                  Now Serving — {joinedCounter ? `${shopName} • ${joinedCounter.name}` : shopName}
                </div>
                <div className="own-serving-token">
                  {activeServingDisplay?.tokenNumber || "--"}
                </div>
                <div style={{ fontSize: "13px", color: "var(--adm-text-secondary)", marginTop: "4px" }}>
                  {activeServingDisplay
                    ? `${activeServingDisplay.customerName} • ${activeServingDisplay.service}`
                    : `No active token serving • ${effectiveWaitingCount} waiting`}
                </div>
              </div>

              <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                {hasManageableServingToken && (
                  <>
                    <button
                      type="button"
                      className="adm-btn adm-btn-secondary adm-btn-sm"
                      disabled={busyTokenId === activeServingDisplay.id}
                      onClick={() => handleStaffManageToken(activeServingDisplay.id, "COMPLETE")}
                    >
                      ✓ Done
                    </button>
                    <button
                      type="button"
                      className="adm-btn adm-btn-secondary adm-btn-sm"
                      disabled={busyTokenId === activeServingDisplay.id}
                      onClick={() => handleStaffManageToken(activeServingDisplay.id, "RECALL")}
                    >
                      Recall
                    </button>
                    <button
                      type="button"
                      className="adm-btn adm-btn-secondary adm-btn-sm"
                      disabled={busyTokenId === activeServingDisplay.id}
                      onClick={() => handleStaffManageToken(activeServingDisplay.id, "HOLD")}
                    >
                      Hold
                    </button>
                    <button
                      type="button"
                      className="adm-btn adm-btn-secondary adm-btn-sm"
                      disabled={busyTokenId === activeServingDisplay.id}
                      onClick={() => handleStaffManageToken(activeServingDisplay.id, "SKIP")}
                    >
                      Skip
                    </button>
                    <button
                      type="button"
                      className="adm-btn adm-btn-secondary adm-btn-sm"
                      style={{ color: "#dc2626" }}
                      disabled={busyTokenId === activeServingDisplay.id}
                      onClick={() => handleStaffManageToken(activeServingDisplay.id, "CANCEL")}
                    >
                      Cancel
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="adm-btn adm-btn-secondary"
                  disabled={!shopQueueOpen}
                  onClick={() => setShowWalkinModal(true)}
                >
                  + Issue Walk-in
                </button>
                <button
                  type="button"
                  className="adm-btn adm-btn-primary"
                  disabled={!joinedCounter || isCallingNext || !hasAnyQueueWork}
                  onClick={handleStaffCallNext}
                >
                  {isCallingNext ? "Calling..." : "Call Next Token →"}
                </button>
              </div>
            </div>

            {/* Step 1: Counter Check-In Cards */}
            <div className="adm-card" style={{ padding: "20px", marginBottom: "18px" }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "12px",
                  flexWrap: "wrap",
                  marginBottom: "14px",
                }}
              >
                <div>
                  <h2 style={{ margin: 0, fontSize: "15.5px", color: "var(--adm-text)" }}>
                    Shop Counters &amp; Check-In ({counters.length})
                  </h2>
                  <p style={{ margin: "2px 0 0", fontSize: "12.5px", color: "var(--adm-text-muted)" }}>
                    {joinedCounter
                      ? `Checked in at ${joinedCounter.name}. You can call tokens directly using Call Next Token.`
                      : "Select any empty open counter below to assign yourself."}
                  </p>
                </div>

                {!joinedCounter && (
                  <form onSubmit={handleJoinCounter} style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "nowrap" }}>
                    <select
                      className="adm-select"
                      style={{ width: "auto", minWidth: "190px" }}
                      value={activeSelectedCounterId}
                      onChange={(e) => setSelectedCounterId(e.target.value)}
                      disabled={counterActionBusy || availableEmptyCounters.length === 0}
                    >
                      {availableEmptyCounters.length === 0 ? (
                        <option value="">No Empty Open Counters</option>
                      ) : (
                        availableEmptyCounters.map((c) => (
                          <option key={c.counterId} value={c.counterId}>
                            {c.name} (Available)
                          </option>
                        ))
                      )}
                    </select>
                    <button
                      type="submit"
                      className="adm-btn adm-btn-primary adm-btn-sm"
                      disabled={counterActionBusy || !activeSelectedCounterId}
                    >
                      {counterActionBusy ? "Joining..." : "Join Counter"}
                    </button>
                  </form>
                )}
              </div>

                    {countersError && (
                      <div className="adm-alert adm-alert-danger" style={{ marginBottom: "12px" }}>
                        <span>⚠️ {countersError}</span>
                      </div>
                    )}

                    {counters.length > 0 && (
                          <div className="adm-shops-toolbar" style={{ marginBottom: "14px" }}>
                            <div className="adm-shops-toolbar-row">
                              <div className="adm-search-box" style={{ flex: 1, minWidth: "220px", maxWidth: "340px" }}>
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                                  <circle cx="11" cy="11" r="8" />
                                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                                </svg>
                                <input
                                  type="text"
                                  className="adm-search-input"
                                  placeholder="Search counter or staff..."
                                  value={counterSearch}
                                  onChange={(e) => setCounterSearch(e.target.value)}
                                />
                                {counterSearch && (
                                  <button type="button" className="adm-search-clear" onClick={() => setCounterSearch("")}>
                                    ✕
                                  </button>
                                )}
                              </div>

                              <div className="adm-pill-filters">
                                {[
                                  { id: "All", label: `All (${counters.length})` },
                                  { id: "Available", label: `Available (${availableCounterCount})` },
                                  { id: "Occupied", label: `Occupied (${occupiedCounterCount})` },
                                  { id: "Closed", label: `Closed (${closedCounterCount})` },
                                ].map((pill) => (
                                  <button
                                    key={pill.id}
                                    type="button"
                                    className={`adm-pill-btn ${counterStatusFilter === pill.id ? "active" : ""}`}
                                    onClick={() => setCounterStatusFilter(pill.id)}
                                  >
                                    {pill.label}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>
                        )}

                        {isCountersLoading && counters.length === 0 ? (
                          <div style={{ textAlign: "center", padding: "28px 16px" }}>
                            <div className="adm-loading-spinner" />
                            <p style={{ marginTop: "10px", fontSize: "13px", color: "var(--adm-text-muted)" }}>
                              Loading shop counters...
                            </p>
                          </div>
                        ) : counters.length === 0 ? (
                          <p style={{ margin: 0, fontSize: "13px", color: "var(--adm-text-muted)" }}>
                            No counters configured for this shop yet.
                          </p>
                        ) : filteredCounters.length === 0 ? (
                          <p style={{ margin: 0, fontSize: "13px", color: "var(--adm-text-muted)" }}>
                            No counters match your filter.
                          </p>
                        ) : (
                          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: "12px" }}>
                            {filteredCounters.map((c) => {
                              const isMine = joinedCounter && c.counterId === joinedCounter.counterId;
                              const isSelectable = !joinedCounter && !c.isOccupied && c.isOpen;

                              return (
                                <div
                                  key={c.counterId}
                                  style={{
                                    padding: "14px",
                                    borderRadius: "12px",
                                    border: isMine
                                      ? "2px solid #16a34a"
                                      : isSelectable && String(activeSelectedCounterId) === String(c.counterId)
                                        ? "2px solid var(--adm-accent)"
                                        : "1px solid var(--adm-border)",
                                    background: isMine ? "rgba(16, 185, 129, 0.08)" : "var(--adm-surface-subtle)",
                                    display: "flex",
                                    flexDirection: "column",
                                    gap: "8px",
                                  }}
                                >
                                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                    <strong style={{ fontSize: "14px", color: "var(--adm-text)" }}>{c.name}</strong>
                                    <span className={`adm-badge ${c.isOpen ? "adm-badge-success" : "adm-badge-neutral"}`}>
                                      {c.status}
                                    </span>
                                  </div>

                                  <div
                                    style={{
                                      fontSize: "12.5px",
                                      fontWeight: 600,
                                      color: isMine ? "#059669" : c.isOccupied ? "#d97706" : "#2563eb",
                                    }}
                                  >
                                    {isMine
                                      ? "✓ Seated: You"
                                      : c.isOccupied
                                        ? `Occupied by ${c.staffName || `Staff #${c.staffId}`}`
                                        : c.isOpen
                                          ? "Empty — Available"
                                          : "Closed"}
                                  </div>

                                  {isSelectable && (
                                    <button
                                      type="button"
                                      className="adm-btn adm-btn-primary adm-btn-sm"
                                      style={{ marginTop: "auto", width: "100%", justifyContent: "center" }}
                                      disabled={counterActionBusy}
                                      onClick={() => handleJoinCounterById(c.counterId)}
                                    >
                                      Join {c.name}
                                    </button>
                                  )}

                                  {isMine && (
                                    <button
                                      type="button"
                                      className="adm-btn adm-btn-secondary adm-btn-sm"
                                      style={{ marginTop: "auto", width: "100%", justifyContent: "center", color: "#dc2626" }}
                                      disabled={counterActionBusy}
                                      onClick={handleLeaveCounter}
                                    >
                                      Leave Counter
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Step 2: Live Queue Registry */}
                      <div className="adm-card">
                        <div className="adm-card-header" style={{ flexWrap: "wrap", gap: "10px" }}>
                          <div>
                            <h3 className="adm-card-title">
                              Today&apos;s Live Tokens ({tokensForbidden ? effectiveWaitingCount + effectiveServingCount : filteredTokens.length})
                            </h3>
                            <p className="adm-card-desc">
                              {effectiveWaitingCount} waiting • {effectiveServingCount} serving • {effectiveCompletedCount} completed
                            </p>
                          </div>

                          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                            <label style={{ display: "inline-flex", alignItems: "center", gap: "5px", fontSize: "12px", color: "var(--adm-text-muted)" }}>
                              <span>From:</span>
                              <input
                                type="date"
                                className="adm-input"
                                style={{ height: "32px", padding: "2px 8px", fontSize: "12px", width: "auto" }}
                                value={fromDate}
                                onChange={(e) => {
                                  setFromDate(e.target.value || getQueueDefaultFromDate());
                                  setTokenVisibleLimit(10);
                                }}
                              />
                            </label>
                            <label style={{ display: "inline-flex", alignItems: "center", gap: "5px", fontSize: "12px", color: "var(--adm-text-muted)" }}>
                              <span>To:</span>
                              <input
                                type="date"
                                className="adm-input"
                                style={{ height: "32px", padding: "2px 8px", fontSize: "12px", width: "auto" }}
                                value={toDate}
                                min={fromDate}
                                onChange={(e) => {
                                  setToDate(e.target.value);
                                  setTokenVisibleLimit(10);
                                }}
                              />
                            </label>
                          </div>
                        </div>

                        <div className="adm-card-body">
                          <div className="adm-shops-toolbar" style={{ marginBottom: "14px" }}>
                            <div className="adm-shops-toolbar-row">
                              <div style={{ display: "flex", alignItems: "center", gap: "10px", flex: 1, minWidth: "260px", flexWrap: "wrap" }}>
                                <div className="adm-search-box" style={{ flex: 1, minWidth: "220px", maxWidth: "380px" }}>
                                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                                    <circle cx="11" cy="11" r="8" />
                                    <line x1="21" y1="21" x2="16.65" y2="16.65" />
                                  </svg>
                                  <input
                                    type="text"
                                    className="adm-search-input"
                                    placeholder="Search token #, customer, phone, service or counter..."
                                    value={tokenSearch}
                                    onChange={(e) => {
                                      setTokenSearch(e.target.value);
                                      setTokenVisibleLimit(10);
                                    }}
                                  />
                                  {tokenSearch && (
                                    <button
                                      type="button"
                                      className="adm-search-clear"
                                      onClick={() => {
                                        setTokenSearch("");
                                        setTokenVisibleLimit(10);
                                      }}
                                    >
                                      ✕
                                    </button>
                                  )}
                                </div>

                                {uniqueTokenCounters.length > 1 && (
                                  <select
                                    className="adm-toolbar-select"
                                    value={tokenCounterFilter}
                                    onChange={(e) => {
                                      setTokenCounterFilter(e.target.value);
                                      setTokenVisibleLimit(10);
                                    }}
                                    aria-label="Filter tokens by counter"
                                  >
                                    {uniqueTokenCounters.map((ctr) => (
                                      <option key={ctr} value={ctr}>
                                        {ctr === "All" ? "All Counters" : ctr}
                                      </option>
                                    ))}
                                  </select>
                                )}
                              </div>

                              <span className="adm-toolbar-meta">
                                Showing {visibleTokens.length} of {filteredTokens.length} tokens
                              </span>
                            </div>

                            <div className="adm-shops-toolbar-row" style={{ marginTop: "10px" }}>
                              <div className="adm-pill-filters">
                                {[
                                  { id: "All", label: `All (${tokensForbidden ? effectiveWaitingCount + effectiveServingCount + effectiveOnHoldCount + effectiveCompletedCount : tokens.length})` },
                                  { id: "Serving", label: `Serving (${effectiveServingCount})` },
                                  { id: "Waiting", label: `Waiting (${effectiveWaitingCount})` },
                                  { id: "On Hold", label: `On Hold (${effectiveOnHoldCount})` },
                                  { id: "Completed", label: `Completed (${effectiveCompletedCount})` },
                                  { id: "Cancelled", label: `Cancelled (${tokens.filter((t) => t.status === "Cancelled").length})` },
                                ].map((pill) => (
                                  <button
                                    key={pill.id}
                                    type="button"
                                    className={`adm-pill-btn ${statusFilter === pill.id ? "active" : ""}`}
                                    onClick={() => {
                                      setStatusFilter(pill.id);
                                      setTokenVisibleLimit(10);
                                    }}
                                  >
                                    {pill.label}
                                  </button>
                                ))}
                              </div>

                              {(tokenSearch || statusFilter !== "All" || tokenCounterFilter !== "All") && (
                                <button
                                  type="button"
                                  className="adm-btn adm-btn-secondary adm-btn-sm"
                                  onClick={() => {
                                    setTokenSearch("");
                                    setStatusFilter("All");
                                    setTokenCounterFilter("All");
                                    setTokenVisibleLimit(10);
                                  }}
                                >
                                  Reset Filters
                                </button>
                              )}
                            </div>
                          </div>

                          {tokensError && (
                            <div
                              className={`adm-alert ${tokensForbidden ? "" : "adm-alert-danger"}`}
                              style={{
                                marginBottom: "12px",
                                ...(tokensForbidden
                                  ? {
                                      background: "rgba(245, 158, 11, 0.1)",
                                      border: "1px solid rgba(245, 158, 11, 0.35)",
                                      color: "#b45309",
                                    }
                                  : {}),
                              }}
                            >
                              <span>
                                {tokensForbidden ? "ℹ️" : "⚠️"} {tokensError}
                                {tokensForbidden && effectiveWaitingCount > 0
                                  ? ` (${effectiveWaitingCount} waiting in live queue — join a counter to Call Next Token.)`
                                  : ""}
                              </span>
                            </div>
                          )}

                          <div className="adm-table-wrap">
                            <table className="adm-table">
                              <thead>
                                <tr>
                                  <th>Token</th>
                                  <th>Customer</th>
                                  <th>Service</th>
                                  <th>Counter</th>
                                  <th>Status</th>
                                  <th style={{ textAlign: "right" }}>Actions</th>
                                </tr>
                              </thead>
                              <tbody>
                                {isTokensLoading && tokens.length === 0 ? (
                                  <tr>
                                    <td colSpan="6" className="adm-table-empty">
                                      Loading live queue...
                                    </td>
                                  </tr>
                                ) : filteredTokens.length === 0 ? (
                                  <tr>
                                    <td colSpan="6" className="adm-table-empty">
                                      {tokensForbidden
                                        ? `Detailed token list is blocked by backend (403 Owner-only), but ${effectiveWaitingCount} waiting token(s) are live — check in to a counter to Call Next.`
                                        : "No tokens found matching your filters for this date range."}
                                    </td>
                                  </tr>
                                ) : (
                                  visibleTokens.map((t, idx) => {
                                    const canManageRow =
                                      t.id !== null &&
                                      t.id !== undefined &&
                                      Number.isFinite(Number(t.id)) &&
                                      Number(t.id) > 0;
                                    return (
                                    <tr key={t.key || t.id || `row-${idx}`}>
                                      <td>
                                        <strong>{t.tokenNumber}</strong>
                                        <div style={{ fontSize: "11px", color: "var(--adm-text-muted)" }}>{t.issuedAt}</div>
                                      </td>
                                      <td>
                                        <div style={{ fontWeight: 600 }}>{t.customerName}</div>
                                        <div style={{ fontSize: "12px", color: "var(--adm-text-muted)" }}>{t.phone}</div>
                                      </td>
                                      <td>{t.service}</td>
                                      <td>{t.counter}</td>
                                      <td>
                                        <span
                                          className={`adm-badge ${t.status === "Serving"
                                            ? "adm-badge-success"
                                            : t.status === "Waiting"
                                              ? "adm-badge-role-admin"
                                              : t.status === "On Hold"
                                                ? "adm-badge-warning"
                                                : t.status === "Cancelled"
                                                  ? "adm-badge-danger"
                                                  : "adm-badge-neutral"
                                            }`}
                                        >
                                          {t.status}
                                        </span>
                                      </td>
                                      <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                                        {canManageRow && t.status === "Serving" && (
                                          <div style={{ display: "inline-flex", gap: "6px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                                            <button
                                              type="button"
                                              className="adm-btn adm-btn-primary adm-btn-sm"
                                              disabled={busyTokenId === t.id}
                                              onClick={() => handleStaffManageToken(t.id, "COMPLETE")}
                                            >
                                              Done
                                            </button>
                                            <button
                                              type="button"
                                              className="adm-btn adm-btn-secondary adm-btn-sm"
                                              disabled={busyTokenId === t.id}
                                              onClick={() => handleStaffManageToken(t.id, "RECALL")}
                                            >
                                              Recall
                                            </button>
                                            <button
                                              type="button"
                                              className="adm-btn adm-btn-secondary adm-btn-sm"
                                              disabled={busyTokenId === t.id}
                                              onClick={() => handleStaffManageToken(t.id, "HOLD")}
                                            >
                                              Hold
                                            </button>
                                            <button
                                              type="button"
                                              className="adm-btn adm-btn-secondary adm-btn-sm"
                                              disabled={busyTokenId === t.id}
                                              onClick={() => handleStaffManageToken(t.id, "SKIP")}
                                            >
                                              Skip
                                            </button>
                                            <button
                                              type="button"
                                              className="adm-btn adm-btn-secondary adm-btn-sm"
                                              style={{ color: "#dc2626" }}
                                              disabled={busyTokenId === t.id}
                                              onClick={() => handleStaffManageToken(t.id, "CANCEL")}
                                            >
                                              Cancel
                                            </button>
                                          </div>
                                        )}
                                        {canManageRow && t.status === "Waiting" && (
                                          <div style={{ display: "inline-flex", gap: "6px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                                            <button
                                              type="button"
                                              className="adm-btn adm-btn-primary adm-btn-sm"
                                              disabled={busyTokenId === t.id}
                                              onClick={() => handleStaffManageToken(t.id, "SERVE")}
                                            >
                                              Serve
                                            </button>
                                            <button
                                              type="button"
                                              className="adm-btn adm-btn-secondary adm-btn-sm"
                                              disabled={busyTokenId === t.id}
                                              onClick={() => handleStaffManageToken(t.id, "HOLD")}
                                            >
                                              Hold
                                            </button>
                                            <button
                                              type="button"
                                              className="adm-btn adm-btn-secondary adm-btn-sm"
                                              disabled={busyTokenId === t.id}
                                              onClick={() => handleStaffManageToken(t.id, "SKIP")}
                                            >
                                              Skip
                                            </button>
                                            <button
                                              type="button"
                                              className="adm-btn adm-btn-secondary adm-btn-sm"
                                              style={{ color: "#dc2626" }}
                                              disabled={busyTokenId === t.id}
                                              onClick={() => handleStaffManageToken(t.id, "CANCEL")}
                                            >
                                              Cancel
                                            </button>
                                          </div>
                                        )}
                                        {canManageRow && t.status === "On Hold" && (
                                          <div style={{ display: "inline-flex", gap: "6px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                                            <button
                                              type="button"
                                              className="adm-btn adm-btn-primary adm-btn-sm"
                                              disabled={busyTokenId === t.id}
                                              onClick={() => handleStaffManageToken(t.id, "SERVE")}
                                            >
                                              Serve
                                            </button>
                                            <button
                                              type="button"
                                              className="adm-btn adm-btn-secondary adm-btn-sm"
                                              disabled={busyTokenId === t.id}
                                              onClick={() => handleStaffManageToken(t.id, "RECALL")}
                                            >
                                              Recall
                                            </button>
                                            <button
                                              type="button"
                                              className="adm-btn adm-btn-secondary adm-btn-sm"
                                              disabled={busyTokenId === t.id}
                                              onClick={() => handleStaffManageToken(t.id, "SKIP")}
                                            >
                                              Skip
                                            </button>
                                            <button
                                              type="button"
                                              className="adm-btn adm-btn-secondary adm-btn-sm"
                                              style={{ color: "#dc2626" }}
                                              disabled={busyTokenId === t.id}
                                              onClick={() => handleStaffManageToken(t.id, "CANCEL")}
                                            >
                                              Cancel
                                            </button>
                                          </div>
                                        )}
                                      </td>
                                    </tr>
                                    );
                                  })
                                )}
                                <InfiniteScrollSentinel
                                  hasMore={tokensHasMore}
                                  isLoadingMore={false}
                                  onLoadMore={loadMoreTokens}
                                  asTableRow
                                  colSpan={6}
                                  loadedCount={visibleTokens.length}
                                />
                              </tbody>
                            </table>
                          </div>

                          <InfiniteScrollFooter
                            loadedCount={visibleTokens.length}
                            totalCount={filteredTokens.length}
                            hasMore={tokensHasMore}
                            isLoadingMore={false}
                            onLoadMore={loadMoreTokens}
                            itemLabel="tokens"
                          />
                        </div>
                      </div>
                    </div>
              )}
                  </main>
                </div >

                {/* Issue Walk-in Token Popup Modal */}
                {showWalkinModal && (
                  <div
                    className="own-modal-backdrop"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="staff-walkin-modal-title"
                  >
                    <div className="own-modal-card" style={{ maxWidth: "520px" }}>
                      <div className="own-modal-head">
                        <div className="own-card-title-row">
                          <span className="own-step-badge">🎫</span>
                          <div>
                            <h2 id="staff-walkin-modal-title" className="own-section-title" style={{ fontSize: "16px", margin: 0 }}>
                              Issue Walk-in Token
                            </h2>
                            <p style={{ margin: "3px 0 0", fontSize: "12.5px", color: "var(--adm-text-muted)" }}>
                              Register a walk-in visitor directly into {shopName}&apos;s live queue.
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="own-modal-close"
                          aria-label="Close popup"
                          onClick={() => setShowWalkinModal(false)}
                        >
                          ✕
                        </button>
                      </div>

                      <form onSubmit={handleIssueWalkinSubmit}>
                        <div className="own-modal-body">
                          <div className="own-modal-grid">
                            <div className="adm-field">
                              <label className="adm-label">
                                Guest Name <span className="req">*</span>
                              </label>
                              <input
                                type="text"
                                className="adm-input"
                                placeholder="e.g. Rahul Mondal (min 2 chars)"
                                minLength={2}
                                maxLength={100}
                                required
                                value={walkinName}
                                onChange={(e) => setWalkinName(e.target.value)}
                              />
                            </div>

                            <div className="adm-field">
                              <label className="adm-label">Phone (Optional)</label>
                              <input
                                type="tel"
                                inputMode="numeric"
                                maxLength={10}
                                className="adm-input"
                                placeholder="10-digit mobile"
                                value={walkinPhone}
                                onChange={(e) => setWalkinPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                              />
                            </div>
                          </div>

                          <div className="adm-field">
                            <label className="adm-label">
                              Service <span className="req">*</span>
                            </label>
                            {shopServices.length > 0 ? (
                              <select
                                className="adm-select"
                                value={resolvedWalkinServiceId}
                                onChange={(e) => setWalkinServiceId(e.target.value)}
                                required
                              >
                                {shopServices.map((srv) => (
                                  <option key={srv.serviceId} value={srv.serviceId}>
                                    {srv.name}
                                    {srv.price ? ` (₹${srv.price})` : ""}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type="number"
                                min="1"
                                className="adm-input"
                                placeholder="Enter Service ID *"
                                value={resolvedWalkinServiceId}
                                onChange={(e) => setWalkinServiceId(e.target.value)}
                                required
                              />
                            )}
                          </div>

                          <label style={{ display: "inline-flex", alignItems: "center", gap: "8px", fontSize: "13px", color: "var(--adm-text-secondary)", cursor: "pointer" }}>
                            <input
                              type="checkbox"
                              checked={walkinPriority}
                              onChange={(e) => setWalkinPriority(e.target.checked)}
                            />
                            <span>Priority / Senior Citizen Token</span>
                          </label>
                        </div>

                        <div className="own-modal-footer">
                          <button
                            type="button"
                            className="adm-btn adm-btn-secondary"
                            onClick={() => setShowWalkinModal(false)}
                            disabled={isIssuingWalkin}
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            className="adm-btn adm-btn-primary"
                            disabled={!shopQueueOpen || isIssuingWalkin}
                          >
                            {!shopQueueOpen
                              ? "Queue Closed"
                              : isIssuingWalkin
                              ? "Issuing..."
                              : "+ Issue Walk-in Token"}
                          </button>
                        </div>
                      </form>
                    </div>
                  </div>
                )}
              </div >
              );
}

              export default StaffDashboard;
