import { useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router";
import { AdminImageCropModal } from "./AdminImageCropModal";
import { checkIsAdmin, checkIsOwner, formatMemberSince, formatName } from "./authRole";
import { ShopAvatar } from "./ShopAvatar";
import { loadCachedCustomerShops, fetchCustomerShops, fetchActiveShopsByPincode } from "./shopUtils";
import {
  safeCacheJson,
  EMPTY_CUSTOMER_PROFILE,
  hasCustomerSession,
  clearCustomerSession,
} from "./apiClient";
import {
  fetchCustomerProfileFromApi,
  fetchCustomerBookingsFromApi,
  updateCustomerProfileInApi,
  changeCustomerPasswordInApi,
  bookCustomerTokenInApi,
  cancelCustomerTokenInApi,
  fetchShopServiceDetails,
  isActiveTokenStatus,
  persistUpdatedCustomerUser,
  loadCustomerAccountBookings,
  saveCustomerAccountBookings,
} from "./customer/customerApi";
import { CustomerShopsMap } from "./customer/components/CustomerShopsMap";
import { LocationPermissionModal } from "./customer/components/LocationPermissionModal";
import { ShopDetailsModal } from "./customer/components/ShopDetailsModal";
import { TokenQrCode } from "./customer/components/TokenQrCode";
import { useCustomerLocation } from "./customer/useCustomerLocation";
import { getShopDistanceKm, formatDistanceLabel } from "./locationUtils";
import "./CustomerHome.css";

export function CustomerHome() {
  const navigate = useNavigate();
  const searchInputRef = useRef(null);
  const shopsSectionRef = useRef(null);
  const howItWorksRef = useRef(null);
  const fileInputRef = useRef(null);
  const profileMenuRef = useRef(null);

  const [activeTab, setActiveTab] = useState("home");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [locationDropdownOpen, setLocationDropdownOpen] = useState(false);
  const [selectedLocation, setSelectedLocation] = useState("Select Location");
  const [searchKeyword, setSearchKeyword] = useState("");
  const [pincodeShopsResult, setPincodeShopsResult] = useState(null);
  const [activeCategory, setActiveCategory] = useState("all");
  const [showShopsMap, setShowShopsMap] = useState(false);

  // Read current user from localStorage / sessionStorage
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const token = localStorage.getItem("token") || sessionStorage.getItem("token");
      const userStr = localStorage.getItem("user") || sessionStorage.getItem("user");
      if (token && userStr) {
        return JSON.parse(userStr);
      }
    } catch { }
    return null;
  });

  const {
    userLocation,
    isLocating,
    locationNotice,
    locationError,
    permissionStatus,
    locationModalOpen,
    setLocationModalOpen,
    dismissLocationModal,
    handleDetectCurrentLocation,
    handleUseApproximateLocation,
    handleSetCustomLocation,
    handleClearLocation,
    sortShopsByDistance,
  } = useCustomerLocation({
    autoDetect: Boolean(currentUser),
    watchPosition: Boolean(currentUser),
  });

  // Profile Dropdown state
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target)) {
        setProfileDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  // Profile & History State
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [profileActiveTab, setProfileActiveTab] = useState("details"); // 'details' | 'tokens' | 'notifications' | 'security'
  const [cropModalOpen, setCropModalOpen] = useState(false);
  const [cropImageSrc, setCropImageSrc] = useState(null);

  const [profileData, setProfileData] = useState(() => {
    if (!hasCustomerSession()) {
      return { ...EMPTY_CUSTOMER_PROFILE };
    }
    let name = "";
    let email = "";
    let phone = "";
    let location = "";
    let avatar = null;
    let joined = null;
    let role = "Customer";
    let userId = null;

    try {
      const userStr = localStorage.getItem("user") || sessionStorage.getItem("user");
      if (userStr) {
        const u = JSON.parse(userStr);
        name = u.fullname || u.name || "";
        email = u.email || "";
        phone = u.phone || "";
        location = u.address || u.location || "";
        avatar =
          u.profile_image ||
          u.avatar ||
          u.avatarImg ||
          localStorage.getItem("customerAvatar") ||
          null;
        joined = u.joined_date || null;
        role = u.user_role || u.role || "Customer";
        userId = u.user_id || u.id || null;
      }
    } catch { }

    return {
      ...EMPTY_CUSTOMER_PROFILE,
      userId,
      name,
      fullname: name,
      email,
      phone,
      location,
      address: location,
      avatar,
      role: role === "Customer" || role === "CUSTOMER" ? "Customer" : role,
      joined_date: joined,
      memberSince: joined ? formatMemberSince(joined) : "Recently",
    };
  });

  const [passwordForm, setPasswordForm] = useState({
    current: "",
    newPass: "",
    confirmPass: "",
  });

  // User booking tokens - purely from authenticated session activity, zero stale data
  const [tokenHistory, setTokenHistory] = useState(() => {
    if (!hasCustomerSession()) return [];
    try {
      const saved = localStorage.getItem("customer_token_history");
      const parsed = saved ? JSON.parse(saved) : [];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch { }
    return loadCustomerAccountBookings().history;
  });

  // Active Token live turn state (only loaded for authenticated sessions)
  const [activeToken, setActiveToken] = useState(() => {
    if (!hasCustomerSession()) return null;
    try {
      const saved = localStorage.getItem("activeToken");
      const parsed = saved ? JSON.parse(saved) : null;
      if (parsed && typeof parsed === "object") return parsed;
    } catch { }
    return loadCustomerAccountBookings().activeToken;
  });

  useEffect(() => {
    if (currentUser && activeToken) {
      localStorage.setItem("activeToken", JSON.stringify(activeToken));
    } else {
      localStorage.removeItem("activeToken");
    }
    if (currentUser && hasCustomerSession()) {
      saveCustomerAccountBookings({ activeToken, history: tokenHistory });
    }
  }, [activeToken, tokenHistory, currentUser]);

  useEffect(() => {
    if (currentUser) {
      localStorage.setItem("customer_token_history", JSON.stringify(tokenHistory));
    } else {
      localStorage.removeItem("customer_token_history");
    }
  }, [tokenHistory, currentUser]);

  // Real Live Shops State (zero demo data, zero guessed coordinates)
  const [shops, setShops] = useState(() => loadCachedCustomerShops());
  const [isShopsLoading, setIsShopsLoading] = useState(false);

  useEffect(() => {
    let isMounted = true;
    try {
      localStorage.removeItem("ql_shop_coords_cache");
    } catch {
      // Ignore storage errors
    }

    const loadShops = async (silent = false) => {
      if (!silent) setIsShopsLoading(true);
      try {
        const cleanList = await fetchCustomerShops();
        if (isMounted && Array.isArray(cleanList) && cleanList.length > 0) {
          setShops(cleanList);
          safeCacheJson("ql_shops", cleanList);
        }
      } catch (err) {
        if (!silent) console.warn("Could not load shops from backend API:", err);
      } finally {
        if (isMounted && !silent) setIsShopsLoading(false);
      }
    };

    loadShops(false);
    const syncShops = () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      loadShops(true);
    };
    const timerId = setInterval(syncShops, 15000);
    window.addEventListener("focus", syncShops);
    document.addEventListener("visibilitychange", syncShops);
    return () => {
      isMounted = false;
      clearInterval(timerId);
      window.removeEventListener("focus", syncShops);
      document.removeEventListener("visibilitychange", syncShops);
    };
  }, []);

  // Modals State
  const [bookModalOpen, setBookModalOpen] = useState(false);
  const [modalShop, setModalShop] = useState(null);
  const [modalService, setModalService] = useState("");
  const [modalServiceId, setModalServiceId] = useState(null);
  const [modalServicesList, setModalServicesList] = useState([]);
  const [modalCounter, setModalCounter] = useState("");
  const [modalQueueInfo, setModalQueueInfo] = useState(null);
  const [isBookingSubmitting, setIsBookingSubmitting] = useState(false);

  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelTargetToken, setCancelTargetToken] = useState(null);
  const [isCancellingToken, setIsCancellingToken] = useState(false);
  const [detailShop, setDetailShop] = useState(null);

  const handleLogout = () => {
    clearCustomerSession();
    handleClearLocation();
    setCurrentUser(null);
    setProfileData({ ...EMPTY_CUSTOMER_PROFILE });
    setActiveToken(null);
    setTokenHistory([]);
    setPasswordForm({ current: "", newPass: "", confirmPass: "" });
    setSelectedLocation("Select Location");
    setProfileDropdownOpen(false);
    setProfileModalOpen(false);
    setBookModalOpen(false);
    setQrModalOpen(false);
    setCancelModalOpen(false);
    setCropModalOpen(false);
    navigate("/");
  };

  // Redirect Admin / Owner to their own portals if they open a customer landing URL directly
  useEffect(() => {
    const token =
      localStorage.getItem("token") ||
      localStorage.getItem("ql_admin_token") ||
      sessionStorage.getItem("token");
    const userStr = localStorage.getItem("user") || sessionStorage.getItem("user");
    const role = localStorage.getItem("role") || sessionStorage.getItem("role");
    if (token) {
      try {
        const u = userStr ? JSON.parse(userStr) : null;
        if (checkIsAdmin({ user: u, role, token, email: u?.email })) {
          navigate("/admin", { replace: true });
          return;
        }
        if (checkIsOwner({ user: u, role, token, email: u?.email })) {
          navigate("/owner", { replace: true });
        }
      } catch {
        // Ignore malformed stored user
      }
    }
  }, [navigate]);

  // Toast State
  const [toast, setToast] = useState({ message: "", type: "success", visible: false });

  const showToast = (message, type = "success") => {
    setToast({ message, type, visible: true });
    setTimeout(() => {
      setToast((prev) => ({ ...prev, visible: false }));
    }, 3500);
  };

  useEffect(() => {
    let active = true;
    if (!hasCustomerSession()) {
      clearCustomerSession();
      return () => {
        active = false;
      };
    }

    const syncFromDatabase = async () => {
      const [profileRes, bookingsRes] = await Promise.all([
        fetchCustomerProfileFromApi(),
        fetchCustomerBookingsFromApi(),
      ]);
      if (!active) return;

      if (profileRes.supported && profileRes.profile) {
        setProfileData((prev) => ({
          ...prev,
          ...profileRes.profile,
        }));
      }

      if (bookingsRes.supported) {
        setTokenHistory(bookingsRes.history);
        setActiveToken(bookingsRes.activeToken);
        localStorage.setItem("customer_token_history", JSON.stringify(bookingsRes.history));
      }
    };

    syncFromDatabase();
    const syncVisible = () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      syncFromDatabase();
    };
    const timerId = setInterval(syncVisible, 10000);
    window.addEventListener("focus", syncVisible);
    document.addEventListener("visibilitychange", syncVisible);
    return () => {
      active = false;
      clearInterval(timerId);
      window.removeEventListener("focus", syncVisible);
      document.removeEventListener("visibilitychange", syncVisible);
    };
  }, []);

  const handlePhotoSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      showToast("Please choose an image file (JPG, PNG, WebP).", "error");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setCropImageSrc(reader.result);
      setCropModalOpen(true);
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleCropComplete = async (croppedDataUrl) => {
    setProfileData((prev) => ({ ...prev, avatar: croppedDataUrl }));
    localStorage.setItem("customerAvatar", croppedDataUrl);
    persistUpdatedCustomerUser({ avatar: croppedDataUrl, profile_image: croppedDataUrl });
    setCropModalOpen(false);
    try {
      await updateCustomerProfileInApi({ profile_image: croppedDataUrl });
      showToast("Profile photo updated successfully!", "success");
    } catch (err) {
      showToast(err.message || "Saved locally, but could not sync photo to server.", "error");
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    try {
      await updateCustomerProfileInApi({
        fullname: profileData.name,
        phone: profileData.phone,
        address: profileData.location,
        profile_image: profileData.avatar,
      });
      setCurrentUser((prev) =>
        prev
          ? {
            ...prev,
            fullname: profileData.name,
            name: profileData.name,
            phone: profileData.phone,
            address: profileData.location,
            location: profileData.location,
            avatar: profileData.avatar,
          }
          : prev
      );
      showToast("Profile details saved to your account!", "success");
    } catch (err) {
      showToast(err.message || "Failed to update profile details.", "error");
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (!passwordForm.current || !passwordForm.newPass || !passwordForm.confirmPass) {
      showToast("Please fill current password, new password, and confirmation.", "error");
      return;
    }
    if (passwordForm.newPass.length < 6) {
      showToast("Password must be at least 6 characters long.", "error");
      return;
    }
    if (passwordForm.newPass !== passwordForm.confirmPass) {
      showToast("New passwords do not match.", "error");
      return;
    }
    try {
      await changeCustomerPasswordInApi({
        email: customerEmail,
        oldpassword: passwordForm.current,
        newpassword: passwordForm.newPass,
      });
      setPasswordForm({ current: "", newPass: "", confirmPass: "" });
      showToast("Password changed successfully!", "success");
    } catch (err) {
      showToast(err.message || "Could not change password.", "error");
    }
  };

  const getShopCity = (s) => {
    const direct = String(s?.city || s?.rawShop?.city || "").trim();
    if (direct && direct !== "N/A") return direct;
    const parts = String(s?.location || "")
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length >= 2) return parts[parts.length - 2];
    return parts[0] || "";
  };

  // City names dynamically derived from real shops (unique, clean city-only list)
  const uniqueCitiesMap = new Map();
  shops.forEach((s) => {
    const city = getShopCity(s);
    if (city && !uniqueCitiesMap.has(city.toLowerCase())) {
      uniqueCitiesMap.set(city.toLowerCase(), city);
    }
  });
  const locationsList = [
    "All Locations",
    ...Array.from(uniqueCitiesMap.values()).sort((a, b) => a.localeCompare(b)),
  ];

  // Categories dynamically derived from real shops (case-insensitive unique keys)
  const uniqueCategoriesMap = new Map();
  shops.forEach((s) => {
    const rawCat = String(s?.categoryLabel || s?.category || "").trim();
    if (rawCat && !uniqueCategoriesMap.has(rawCat.toLowerCase())) {
      uniqueCategoriesMap.set(rawCat.toLowerCase(), rawCat);
    }
  });
  const categories = [
    { id: "all", label: "All Categories" },
    ...Array.from(uniqueCategoriesMap.entries()).map(([id, label]) => ({
      id,
      label,
    })),
  ];

  // Close location dropdown on outside click
  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (!e.target.closest(".ql-search-location-box")) {
        setLocationDropdownOpen(false);
      }
    };
    document.addEventListener("click", handleOutsideClick);
    return () => document.removeEventListener("click", handleOutsideClick);
  }, []);

  const handleSelectLocation = async (loc) => {
    setLocationDropdownOpen(false);
    if (loc === "__CURRENT__") {
      const detected = await handleDetectCurrentLocation();
      if (detected) {
        setSelectedLocation(detected.city ? `Near ${detected.city}` : "Near Me");
        scrollToShops();
      }
      return;
    }
    if (loc === "__OPEN_MAP__") {
      setShowShopsMap(true);
      return;
    }
    setSelectedLocation(loc === "All Locations" ? "Select Location" : loc);
  };

  const scrollToSearch = () => {
    if (searchInputRef.current) {
      searchInputRef.current.focus();
      searchInputRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

  const scrollToHowItWorks = () => {
    setActiveTab("how-it-works");
    if (howItWorksRef.current) {
      howItWorksRef.current.scrollIntoView({ behavior: "smooth" });
    }
  };

  const scrollToShops = () => {
    setActiveTab("find-shop");
    if (shopsSectionRef.current) {
      shopsSectionRef.current.scrollIntoView({ behavior: "smooth" });
    }
  };

  const openBookModalForShop = (shop) => {
    if (!currentUser) {
      showToast("Please log in first to book a token.", "info");
      navigate("/login");
      return;
    }
    const target = shop || shops[0];
    if (!target) {
      showToast("No shop available to book.", "error");
      return;
    }
    setModalShop(target);
    setModalService(target.services?.[0] || "General Service");
    setModalServiceId(target.serviceId ?? null);
    setModalServicesList([]);
    setModalCounter(target.counters?.[0] || "Counter #01");
    setModalQueueInfo({
      waitingCount: Number(target.waitingCount ?? 0),
      currentServing: target.currentToken || "--",
      estWaitMins: Number(String(target.avgWaitTime || "").replace(/\D+/g, "")) || null,
    });
    setBookModalOpen(true);
  };

  useEffect(() => {
    if (!bookModalOpen || !modalShop?.id) return;
    let active = true;
    fetchShopServiceDetails(modalShop.id, { fresh: true }).then((detail) => {
      if (!active || !detail) return;
      if (detail.queue) {
        setModalQueueInfo(detail.queue);
      }
      if (Array.isArray(detail.services) && detail.services.length > 0) {
        setModalServicesList(detail.services);
        setModalService(detail.services[0].name);
        setModalServiceId(detail.services[0].id);
      } else if (detail.serviceId !== null) {
        setModalServiceId(detail.serviceId);
      }
    });
    return () => {
      active = false;
    };
  }, [bookModalOpen, modalShop?.id]);

  const handleConfirmBookingSubmit = async (e) => {
    e.preventDefault();
    const targetShop = modalShop || shops[0];
    if (!targetShop) {
      showToast("Cannot book token without an active shop.", "error");
      return;
    }

    setIsBookingSubmitting(true);
    try {
      const result = await bookCustomerTokenInApi({
        shop: targetShop,
        serviceId: modalServiceId,
        service: modalService || targetShop.services?.[0] || "General Service",
      });

      if (!result.supported) {
        setBookModalOpen(false);
        showToast("Online booking API is not enabled on the server for this shop yet.", "info");
        return;
      }

      if (result.token) {
        const aheadFallback = Number(modalQueueInfo?.waitingCount ?? targetShop.waitingCount ?? 0);
        const booked = {
          ...result.token,
          shopAddress: targetShop.location || result.token.shopAddress,
          counter: modalCounter || result.token.counter,
          peopleAhead:
            result.token.peopleAhead && result.token.peopleAhead > 0
              ? result.token.peopleAhead
              : aheadFallback,
          currentServing:
            result.token.currentServing && result.token.currentServing !== "--"
              ? result.token.currentServing
              : modalQueueInfo?.currentServing || targetShop.currentToken || "--",
          estWaitMins:
            result.token.estWaitMins ?? modalQueueInfo?.estWaitMins ?? null,
        };
        setActiveToken(booked);
        setTokenHistory((prev) => [booked, ...prev]);
        setQrModalOpen(true);
      }

      setBookModalOpen(false);
      showToast(
        `Token ${result.token?.tokenNumber || ""} booked successfully!`,
        "success"
      );

      // Refresh full bookings list from DB if GET /users/tokens is ready
      const refreshed = await fetchCustomerBookingsFromApi();
      if (refreshed.supported) {
        setTokenHistory(refreshed.history);
        if (refreshed.activeToken) {
          setActiveToken(refreshed.activeToken);
        }
        localStorage.setItem("customer_token_history", JSON.stringify(refreshed.history));
      }
    } catch (err) {
      showToast(err.message || "Could not book token.", "error");
    } finally {
      setIsBookingSubmitting(false);
    }
  };

<<<<<<< Updated upstream
  const filteredShops = shops.filter((shop) => {
    const matchesCat = activeCategory === "all" || shop.category === activeCategory;
    const matchesSearch =
      searchKeyword.trim() === "" ||
      shop.name.toLowerCase().includes(searchKeyword.toLowerCase()) ||
      shop.categoryLabel.toLowerCase().includes(searchKeyword.toLowerCase()) ||
      shop.location.toLowerCase().includes(searchKeyword.toLowerCase());
    const matchesLoc =
      selectedLocation === "Select Location" ||
      selectedLocation === "All Locations" ||
      shop.location.toLowerCase().includes(selectedLocation.split(",")[0].toLowerCase());
    return matchesCat && matchesSearch && matchesLoc;
  });

  const rawName =
    currentUser?.fullname ||
    currentUser?.name ||
=======
  const openCancelModalFor = (targetTok = activeToken) => {
    if (!targetTok) return;
    setCancelTargetToken(targetTok);
    setCancelModalOpen(true);
  };

  const handleCancelActiveToken = async () => {
    const targetToken = cancelTargetToken || activeToken;
    if (!targetToken || isCancellingToken) return;

    setIsCancellingToken(true);
    try {
      await cancelCustomerTokenInApi(targetToken.id);
    } catch (err) {
      setIsCancellingToken(false);
      showToast(err.message || "Could not cancel token.", "error");
      return;
    }

    const updatedHistory = (tokenHistory || []).map((t) =>
      String(t.id) === String(targetToken.id)
        ? { ...t, status: "CANCELLED", estWait: "Cancelled" }
        : t
    );
    setTokenHistory(updatedHistory);

    if (activeToken && String(activeToken.id) === String(targetToken.id)) {
      const nextActive = updatedHistory.find((t) => isActiveTokenStatus(t?.status)) || null;
      setActiveToken(nextActive);
    }

    setCancelModalOpen(false);
    setCancelTargetToken(null);
    setIsCancellingToken(false);
    showToast(`Token ${targetToken.tokenNumber || ""} cancelled.`, "info");

    try {
      const refreshed = await fetchCustomerBookingsFromApi();
      if (refreshed.supported) {
        setTokenHistory(refreshed.history);
        setActiveToken(refreshed.activeToken || null);
      }
    } catch {
      // Keep local optimistic update if refresh fails
    }
  };

  useEffect(() => {
    const cleanPin = String(searchKeyword || "").trim();
    if (!/^\d{6}$/.test(cleanPin)) {
      return undefined;
    }
    let active = true;
    fetchActiveShopsByPincode(cleanPin).then((res) => {
      if (active && Array.isArray(res)) {
        setPincodeShopsResult({ pincode: cleanPin, shops: res });
      }
    });
    return () => {
      active = false;
    };
  }, [searchKeyword]);

  const trimmedKeyword = (searchKeyword || "").trim();
  const baseShopsForFilter =
    /^\d{6}$/.test(trimmedKeyword) && pincodeShopsResult?.pincode === trimmedKeyword
      ? pincodeShopsResult.shops
      : shops || [];

  const filteredShops = sortShopsByDistance(
    baseShopsForFilter.filter((shop) => {
      if (!shop) return false;
      const sName = String(shop.name || "").toLowerCase();
      const sCat = String(shop.category || "").toLowerCase();
      const sCatLabel = String(shop.categoryLabel || shop.category || "").toLowerCase();
      const sLoc = String(shop.location || shop.address || "").toLowerCase();
      const sPin = String(shop.pincode || "").toLowerCase();
      const q = trimmedKeyword.toLowerCase();

      const matchesCat = activeCategory === "all" || sCat === activeCategory;
      const matchesSearch =
        q === "" ||
        sName.includes(q) ||
        sCatLabel.includes(q) ||
        sLoc.includes(q) ||
        sPin.includes(q);

      const locFilter = String(selectedLocation || "").split(",")[0].toLowerCase().trim();
      const sCity = getShopCity(shop).toLowerCase();
      const matchesLoc =
        selectedLocation === "Select Location" ||
        selectedLocation === "All Locations" ||
        selectedLocation === "Near Me" ||
        selectedLocation.startsWith("Near ") ||
        sCity === locFilter ||
        sLoc.includes(locFilter);

      return matchesCat && matchesSearch && matchesLoc;
    })
  );

  const rawName = currentUser
    ? currentUser.fullname ||
    currentUser.full_name ||
    currentUser.name ||
>>>>>>> Stashed changes
    profileData.fullname ||
    profileData.name ||
<<<<<<< Updated upstream
    (currentUser?.email ? currentUser.email.split("@")[0] : "Customer");
=======
    (currentUser.email ? currentUser.email.split("@")[0] : "") ||
    "Customer"
    : "Customer";
>>>>>>> Stashed changes

  const customerFullName = currentUser ? formatName(rawName) : "Customer";
  const customerEmail = currentUser ? currentUser.email || profileData.email || "" : "";
  const customerInitial = (customerFullName || "Customer").charAt(0).toUpperCase();

  return (
    <div className="ql-customer-root">
      {/* ── 1. NAVBAR / HEADER ────────────────────────────────────────── */}
      <header className="ql-nav-header">
        <div className="ql-nav-container">
          {/* Brand Logo */}
          <div
            className="ql-nav-brand"
            onClick={() => {
              setActiveTab("home");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            <svg
              className="ql-logo-svg"
              viewBox="0 0 40 40"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <circle cx="20" cy="20" r="18" fill="#1665D8" />
              <circle cx="20" cy="20" r="8.5" fill="#FFFFFF" />
              <path
                d="M26 26 L36 36"
                stroke="#1665D8"
                strokeWidth="6"
                strokeLinecap="round"
              />
            </svg>
            <span className="ql-brand-title">
              Queue<span className="ql-accent">Less</span>
            </span>
          </div>

          {/* Navigation Links */}
          <nav>
            <ul className="ql-nav-links">
              <li>
                <button
                  type="button"
                  className={`ql-nav-link ${activeTab === "home" ? "active" : ""}`}
                  onClick={() => {
                    setActiveTab("home");
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                >
                  Home
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className={`ql-nav-link ${activeTab === "find-shop" ? "active" : ""}`}
                  onClick={scrollToShops}
                >
                  Find Shop
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className={`ql-nav-link ${activeTab === "how-it-works" ? "active" : ""}`}
                  onClick={scrollToHowItWorks}
                >
                  How It Works
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className={`ql-nav-link ${activeTab === "about" ? "active" : ""}`}
                  onClick={() => {
                    setActiveTab("about");
                    alert("QueueLess is an intelligent digital queuing and token booking platform.");
                  }}
                >
                  About Us
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className={`ql-nav-link ${activeTab === "contact" ? "active" : ""}`}
                  onClick={() => {
                    setActiveTab("contact");
                    alert("Need help? Reach out to support@queueless.com");
                  }}
                >
                  Contact
                </button>
              </li>
            </ul>
          </nav>

          {/* Action Buttons: Logged In Customer Pill (media_1795365502142_ab2f7431.png) or Login & Sign Up */}
          <div className="ql-nav-actions">
            {currentUser ? (
              <div className="ql-nav-user-cluster">
                {activeToken && (
                  <button
                    type="button"
                    className="ql-nav-token-btn"
                    onClick={() => setQrModalOpen(true)}
                    title="View Active Token Pass"
                  >
                    <span className="ql-nav-token-dot" />
                    <span className="ql-nav-token-text">Token {activeToken.tokenNumber} (Active)</span>
                    <span className="ql-nav-token-text-mobile">#{activeToken.tokenNumber}</span>
                  </button>
                )}

                {/* Customer Pill with User Name & SVG Chevron Icon */}
                <div className="ql-customer-pill-wrap" ref={profileMenuRef}>
                  <button
                    type="button"
                    className={`ql-customer-pill ${profileDropdownOpen ? "active" : ""}`}
                    onClick={() => setProfileDropdownOpen((prev) => !prev)}
                    aria-expanded={profileDropdownOpen}
                    title="Customer Account Menu"
                  >
                    <div
                      className="ql-customer-pill-avatar"
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate("/profile");
                      }}
                      title="View Customer Profile Details"
                    >
                      {profileData.avatar ? (
                        <img src={profileData.avatar} alt={customerFullName} />
                      ) : (
                        customerInitial
                      )}
                    </div>
                    <span
                      className="ql-customer-pill-name"
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate("/profile");
                      }}
                      title="View Customer Profile Details"
                    >
                      {customerFullName}
                    </span>
                    <svg
                      className="ql-customer-pill-caret"
                      width="12"
                      height="12"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </button>

                  {profileDropdownOpen && (
                    <div className="ql-customer-dropdown-menu">
                      <div className="ql-customer-dropdown-header">
                        <div className="ql-customer-dropdown-user-row">
                          <div className="ql-customer-dropdown-avatar-sm">
                            {profileData.avatar ? (
                              <img src={profileData.avatar} alt={customerFullName} />
                            ) : (
                              customerInitial
                            )}
                          </div>
                          <div className="ql-customer-dropdown-meta">
                            <div className="ql-customer-dropdown-name">{customerFullName}</div>
                            <div className="ql-customer-dropdown-email">{customerEmail}</div>
                          </div>
                        </div>
                        <div className="ql-customer-dropdown-badge">
                          <span className="ql-customer-dropdown-badge-dot" />
                          <span>Verified Customer</span>
                        </div>
                      </div>

                      <div className="ql-customer-dropdown-divider" />

                      <button
                        type="button"
                        className="ql-customer-dropdown-item"
                        onClick={() => {
                          setProfileDropdownOpen(false);
                          navigate("/profile");
                        }}
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
                          <circle cx="12" cy="7" r="4" />
                        </svg>
                        <span>My Profile &amp; Details</span>
                      </button>

                      <button
                        type="button"
                        className="ql-customer-dropdown-item"
                        onClick={() => {
                          setProfileDropdownOpen(false);
                          navigate("/profile?tab=tokens");
                        }}
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" />
                          <path d="M13 5v2" />
                          <path d="M13 17v2" />
                          <path d="M13 11v2" />
                        </svg>
                        <span>My Bookings &amp; Passes</span>
                      </button>

                      <button
                        type="button"
                        className="ql-customer-dropdown-item"
                        onClick={() => {
                          setProfileDropdownOpen(false);
                          navigate("/profile?tab=notifications");
                        }}
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                        </svg>
                        <span>Turn Alerts &amp; Updates</span>
                      </button>

                      <button
                        type="button"
                        className="ql-customer-dropdown-item"
                        onClick={() => {
                          setProfileDropdownOpen(false);
                          navigate("/profile?tab=security");
                        }}
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
                          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                        </svg>
                        <span>Security &amp; Password</span>
                      </button>

                      <div className="ql-customer-dropdown-divider" />

                      <button
                        type="button"
                        className="ql-customer-dropdown-item ql-customer-dropdown-danger"
                        onClick={() => {
                          setProfileDropdownOpen(false);
                          handleLogout();
                        }}
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                          <polyline points="16 17 21 12 16 7" />
                          <line x1="21" y1="12" x2="9" y2="12" />
                        </svg>
                        <span>Sign Out</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  className="ql-btn-login"
                  onClick={() => navigate("/login")}
                >
                  Login
                </button>
                <button
                  type="button"
                  className="ql-btn-signup"
                  onClick={() => navigate("/register")}
                >
                  Sign Up
                </button>
              </>
            )}

            {/* Mobile Hamburger Button */}
            <button
              type="button"
              className="ql-mobile-toggle"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label="Toggle Navigation Menu"
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                {mobileMenuOpen ? (
                  <>
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </>
                ) : (
                  <>
                    <line x1="3" y1="12" x2="21" y2="12" />
                    <line x1="3" y1="6" x2="21" y2="6" />
                    <line x1="3" y1="18" x2="21" y2="18" />
                  </>
                )}
              </svg>
            </button>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="ql-mobile-menu">
            <a
              className="ql-mobile-link"
              onClick={() => {
                setActiveTab("home");
                setMobileMenuOpen(false);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            >
              Home
            </a>
            <a
              className="ql-mobile-link"
              onClick={() => {
                scrollToShops();
                setMobileMenuOpen(false);
              }}
            >
              Find Shop
            </a>
            <a
              className="ql-mobile-link"
              onClick={() => {
                scrollToHowItWorks();
                setMobileMenuOpen(false);
              }}
            >
              How It Works
            </a>
            {currentUser && (
              <a
                className="ql-mobile-link"
                onClick={() => {
                  setMobileMenuOpen(false);
                  navigate("/profile");
                }}
              >
                👤 Customer Profile Details
              </a>
            )}
            <div className="ql-mobile-actions">
              {currentUser ? (
                <button
                  type="button"
                  className="ql-btn-logout"
                  style={{ width: "100%", padding: "10px", borderRadius: "8px" }}
                  onClick={() => {
                    handleLogout();
                    setMobileMenuOpen(false);
                  }}
                >
                  Logout ({customerFullName})
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="ql-btn-login"
                    onClick={() => {
                      navigate("/login");
                      setMobileMenuOpen(false);
                    }}
                  >
                    Login
                  </button>
                  <button
                    type="button"
                    className="ql-btn-signup"
                    onClick={() => {
                      navigate("/register");
                      setMobileMenuOpen(false);
                    }}
                  >
                    Sign Up
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      {/* ── 2. HERO SECTION ───────────────────────────────────────────── */}
      <section className="ql-hero-section">
        <div className="ql-hero-container">
          {/* Left Column: Heading, Subtitle & Buttons */}
          <div className="ql-hero-left">
            <h1 className="ql-hero-title">
              Book Your Token<br />
              Online &amp; Skip<br />
              the Queue.
            </h1>
            <p className="ql-hero-subtitle">
              Find your favorite shop, book a token in seconds,<br />
              and track your turn in real time.
            </p>

            <div className="ql-hero-btn-group">
              <button
                type="button"
                className="ql-hero-btn-primary"
                onClick={() => (shops.length > 0 ? openBookModalForShop(shops[0]) : scrollToShops())}
              >
                <span>Book Token</span>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="5" y1="12" x2="19" y2="12" />
                  <polyline points="12 5 19 12 12 19" />
                </svg>
              </button>

              <button
                type="button"
                className="ql-hero-btn-outline"
                onClick={scrollToShops}
              >
                Find Shop
              </button>
            </div>
          </div>

          {/* Right Column: Hero Person Image seamlessly blended into background */}
          <div className="ql-hero-right">
            <img
              src="/customer-hero-person-perfect.png?v=2"
              alt="QueueLess Smart Customer Booking"
              className="ql-hero-person-img"
              onError={(e) => {
                e.target.onerror = null;
                e.target.src = "/customer-hero-clean.png";
              }}
            />
          </div>
        </div>
      </section>

      {/* ── 3. FLOATING SEARCH CARD ───────────────────────────────────── */}
      <div className="ql-search-wrapper">
        <div className="ql-search-card">
          {/* Location Selector */}
          <div
            className="ql-search-location-box"
            onClick={() => setLocationDropdownOpen(!locationDropdownOpen)}
          >
            <svg
              className="ql-search-icon-pin"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
              <circle cx="12" cy="10" r="3" />
            </svg>
            <span className="ql-search-location-text">
              {selectedLocation === "Select Location" && userLocation
                ? userLocation.city
                  ? `Near ${userLocation.city}`
                  : "Near Me"
                : selectedLocation}
            </span>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#64748b" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="6 9 12 15 18 9" />
            </svg>

            {locationDropdownOpen && (
              <ul className="ql-search-location-dropdown">
                <li
                  key="__CURRENT__"
                  className={`ql-search-location-option ${selectedLocation.startsWith("Near ") ? "selected" : ""}`}
                  style={{ fontWeight: 700, color: "#1665d8", borderBottom: "1px solid #f1f5f9" }}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSelectLocation("__CURRENT__");
                  }}
                >
                  {isLocating ? (
                    <span key="locating">Detecting location...</span>
                  ) : (
                    <span key="idle">📍 Use Current Location</span>
                  )}
                </li>
                <li
                  key="__OPEN_MAP__"
                  className="ql-search-location-option"
                  style={{ fontWeight: 600, color: "#0f172a", borderBottom: "1px solid #e2e8f0" }}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSelectLocation("__OPEN_MAP__");
                  }}
                >
                  🗺️ Pick Location on Map
                </li>
                {locationsList.map((loc) => (
                  <li
                    key={loc}
                    className={`ql-search-location-option ${selectedLocation === loc || (selectedLocation === "Select Location" && loc === "All Locations")
                      ? "selected"
                      : ""
                      }`}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSelectLocation(loc);
                    }}
                  >
                    {loc}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Divider Line */}
          <div className="ql-search-divider" />

          {/* Search Input Box */}
          <div className="ql-search-input-box">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#64748b" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7" />
              <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
              <path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4" />
              <path d="M2 7h20" />
            </svg>
            <input
              ref={searchInputRef}
              type="text"
              className="ql-search-input-field"
              placeholder="Search shop, service or category (e.g., Salon, Clinic, Bank)"
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
            />
            {searchKeyword && (
              <button
                type="button"
                className="ql-search-clear-btn"
                onClick={() => setSearchKeyword("")}
                title="Clear search"
              >
                ✕
              </button>
            )}
          </div>

          {/* Search CTA Button */}
          <button
            type="button"
            className="ql-search-btn"
            onClick={scrollToShops}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <span>Search</span>
          </button>
        </div>
      </div>

      {/* ── 4. ACTIVE TOKEN LIVE TURN TRACKER (IF AUTHENTICATED & ACTIVE) ──── */}
      {currentUser && activeToken && (
        <div className="ql-active-token-wrapper">
          <div className="ql-live-banner">
            <div className="ql-live-banner-content">
              <div>
                <div className="ql-live-status-pill">
                  <span className="ql-live-pulse-dot" />
                  <span>Your Turn is Active</span>
                </div>
                <h2 className="ql-live-shop-name">{activeToken.shopName}</h2>
                <div className="ql-live-shop-info">
                  📍 {activeToken.location} • 🪑 {activeToken.counter} ({activeToken.service})
                </div>

                <div className="ql-live-metrics-row">
                  <div className="ql-live-metric-box">
                    <div className="ql-live-metric-label">Your Token</div>
                    <div className="ql-live-metric-val highlight">{activeToken.tokenNumber}</div>
                  </div>
                  <div className="ql-live-metric-box">
                    <div className="ql-live-metric-label">Now Serving</div>
                    <div className="ql-live-metric-val">{activeToken.currentServing}</div>
                  </div>
                  <div className="ql-live-metric-box">
                    <div className="ql-live-metric-label">People Ahead</div>
                    <div className="ql-live-metric-val">{activeToken.peopleAhead}</div>
                  </div>
                  <div className="ql-live-metric-box">
                    <div className="ql-live-metric-label">Est. Wait</div>
                    <div className="ql-live-metric-val">
                      {activeToken.estWaitMins ? `~${activeToken.estWaitMins}m` : "--"}
                    </div>
                  </div>
                </div>

                <div className="ql-live-progress-wrap">
                  <div className="ql-live-progress-labels">
                    <span>Queue Progress</span>
                    <span>{activeToken.progressPct}% Completed</span>
                  </div>
                  <div className="ql-live-progress-bar">
                    <div
                      className="ql-live-progress-fill"
                      style={{ width: `${activeToken.progressPct}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="ql-live-banner-actions">
                <button
                  type="button"
                  className="ql-btn-view-qr"
                  onClick={() => setQrModalOpen(true)}
                >
                  <span>📱 View QR Token Pass</span>
                </button>
                <button
                  type="button"
                  className="ql-btn-cancel-token"
                  onClick={() => openCancelModalFor(activeToken)}
                >
                  Cancel Token
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

<<<<<<< Updated upstream
      {/* ── 5. QUEUE & SLOT AVAILABILITY CALENDAR SECTION ────────────── */}
      <section className="ql-calendar-section" ref={calendarSectionRef} id="calendar-section">
        <div className="ql-calendar-card">
          <div className="ql-calendar-top-bar">
            <div className="ql-calendar-title-wrap">
              <h2>📅 Check Slot &amp; Queue Availability Calendar</h2>
              <p>Pick any date to see live open slots, token capacity, and reserve your turn in advance.</p>
            </div>

            <div className="ql-calendar-month-nav">
              <button
                type="button"
                className="ql-btn-today"
                onClick={handleGoToday}
              >
                Today
              </button>
              <button
                type="button"
                className="ql-month-btn"
                onClick={handlePrevMonth}
                title="Previous Month"
              >
                ❮
              </button>
              <span className="ql-current-month-label">
                {monthNames[calendarMonth]} {calendarYear}
              </span>
              <button
                type="button"
                className="ql-month-btn"
                onClick={handleNextMonth}
                title="Next Month"
              >
                ❯
              </button>
            </div>
          </div>

          <div className="ql-calendar-legend">
            <span style={{ fontSize: "12.5px", fontWeight: 700, color: "#0f172a" }}>
              Availability Status:
            </span>
            <div className="ql-legend-item">
              <span className="ql-legend-dot available" />
              <span>Available (Slots Open)</span>
            </div>
            <div className="ql-legend-item">
              <span className="ql-legend-dot limited" />
              <span>Filling Fast</span>
            </div>
            <div className="ql-legend-item">
              <span className="ql-legend-dot full" />
              <span>Full / Sold Out</span>
            </div>
            <div className="ql-legend-item">
              <span className="ql-legend-dot closed" />
              <span>Closed / Holiday</span>
            </div>
          </div>

          <div className="ql-calendar-layout">
            {/* Calendar Grid */}
            <div className="ql-calendar-grid-wrap">
              <div className="ql-calendar-weekdays">
                <span className="ql-calendar-weekday">Sun</span>
                <span className="ql-calendar-weekday">Mon</span>
                <span className="ql-calendar-weekday">Tue</span>
                <span className="ql-calendar-weekday">Wed</span>
                <span className="ql-calendar-weekday">Thu</span>
                <span className="ql-calendar-weekday">Fri</span>
                <span className="ql-calendar-weekday">Sat</span>
              </div>

              <div className="ql-calendar-days-grid">
                {calendarCells.map((cell, idx) => (
                  <div
                    key={idx}
                    className={`ql-calendar-day ${!cell.isCurrentMonth ? "other-month" : ""} ${
                      cell.isToday ? "today" : ""
                    } ${cell.isSelected ? "selected" : ""}`}
                    onClick={() => {
                      if (cell.isCurrentMonth && cell.dateStr) {
                        setSelectedCalendarDate(cell.dateStr);
                      }
                    }}
                  >
                    <div className="ql-day-header">
                      <span className="ql-day-number">{cell.dayNum}</span>
                      {cell.isToday && (
                        <span style={{ fontSize: "9px", fontWeight: 800, color: "#1665d8", textTransform: "uppercase" }}>
                          Today
                        </span>
                      )}
                    </div>

                    {cell.isCurrentMonth && (
                      <div>
                        <span className={`ql-day-status-pill ${cell.availability.status}`}>
                          ● {cell.availability.label}
                        </span>
                        {cell.availability.slotsCount > 0 && (
                          <span className="ql-day-token-count">
                            {cell.availability.slotsCount} tokens left
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Selected Date Detail Panel */}
            <div className="ql-day-detail-panel">
              <div className="ql-day-detail-header">
                <span className="ql-selected-date-badge">🗓️ Selected Date</span>
                <h3 className="ql-selected-date-title">{getSelectedDateDisplay()}</h3>
              </div>

              <div>
                <label className="ql-panel-section-title">Select Shop / Destination</label>
                <select
                  className="ql-shop-select-box"
                  value={calendarShopId || ""}
                  onChange={(e) => setCalendarShopId(Number(e.target.value))}
                  disabled={shops.length === 0}
                >
                  {shops.length === 0 ? (
                    <option value="">No registered shops available</option>
                  ) : (
                    shops.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.icon} {s.name} ({s.categoryLabel})
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                  <span className="ql-panel-section-title" style={{ margin: 0 }}>
                    Available Time Slots
                  </span>
                  <span style={{ fontSize: "12px", color: selectedCalendarShop?.status === "closed" ? "#dc2626" : "#059669", fontWeight: 700 }}>
                    ● {selectedCalendarShop?.status === "closed" ? "Shop Closed" : shops.length === 0 ? "No Active Queue" : "Slots Open"}
                  </span>
                </div>

                <div className="ql-slots-grid">
                  {availableTimeSlots.map((slot) => (
                    <div
                      key={slot.time}
                      className={`ql-slot-chip ${selectedSlotTime === slot.time ? "selected" : ""} ${
                        !slot.available ? "disabled" : ""
                      }`}
                      onClick={() => {
                        if (slot.available) setSelectedSlotTime(slot.time);
                      }}
                    >
                      <span className="ql-slot-time">{slot.time}</span>
                      <span
                        className={`ql-slot-availability ${
                          !slot.available ? "red" : slot.count <= 2 ? "amber" : "green"
                        }`}
                      >
                        ● {slot.available ? `${slot.count} tokens left` : "Full / Closed"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div
                style={{
                  padding: "12px",
                  borderRadius: "10px",
                  background: "#f8fafc",
                  fontSize: "12.5px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "4px",
                }}
              >
                <div style={{ color: "#64748b" }}>
                  Destination: <strong style={{ color: "#0f172a" }}>{selectedCalendarShop.name}</strong>
                </div>
                <div style={{ color: "#64748b" }}>
                  Selected Slot: <strong style={{ color: "#1665d8" }}>{selectedSlotTime}</strong>
                </div>
              </div>

              <button
                type="button"
                className="ql-btn-book-slot"
                onClick={handleBookFromCalendar}
              >
                <span>Book Token for this Date &amp; Time</span>
                <span>→</span>
              </button>
            </div>
          </div>
        </div>
      </section>

=======
>>>>>>> Stashed changes
      {/* ── 6. HOW IT WORKS SECTION ───────────────────────────────────── */}
      <section className="ql-how-section" ref={howItWorksRef}>
        <div className="ql-how-container">
          <div className="ql-section-header-center">
            <h2 className="ql-section-title">How It Works?</h2>
            <p className="ql-section-subtitle">
              Book, track, and get served — all in a few simple steps.
            </p>
          </div>

          <div className="ql-steps-grid">
            {/* Step 1 */}
            <div className="ql-step-card">
              <div className="ql-step-icon-wrapper">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#1665D8" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" />
                  <path d="M13 5v2" />
                  <path d="M13 17v2" />
                  <path d="M13 11v2" />
                </svg>
              </div>
              <h3 className="ql-step-title">Book Token</h3>
              <p className="ql-step-desc">
                Choose a shop and book your token online instantly.
              </p>
            </div>

            {/* Connecting Arrow 1 */}
            <div className="ql-step-arrow" aria-hidden="true">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#1665D8" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <line x1="5" y1="12" x2="19" y2="12" />
                <polyline points="12 5 19 12 12 19" />
              </svg>
            </div>

            {/* Step 2 */}
            <div className="ql-step-card">
              <div className="ql-step-icon-wrapper">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#1665D8" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
              </div>
              <h3 className="ql-step-title">Track Turn</h3>
              <p className="ql-step-desc">
                Get real-time updates and notifications on your queue.
              </p>
            </div>

            {/* Connecting Arrow 2 */}
            <div className="ql-step-arrow" aria-hidden="true">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#1665D8" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <line x1="5" y1="12" x2="19" y2="12" />
                <polyline points="12 5 19 12 12 19" />
              </svg>
            </div>

            {/* Step 3 */}
            <div className="ql-step-card">
              <div className="ql-step-icon-wrapper">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#1665D8" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="16 12 12 8 8 12" />
                  <line x1="12" y1="16" x2="12" y2="8" />
                </svg>
              </div>
              <h3 className="ql-step-title">Get Served</h3>
              <p className="ql-step-desc">
                Visit the shop right at your turn and get served quickly.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ── 7. POPULAR SHOPS & LIVE QUEUES SECTION ────────────────────── */}
      <section className="ql-shops-section" ref={shopsSectionRef} id="shops-section">
        <div className="ql-shops-container">
          <div className="ql-section-header-center">
            <h2 className="ql-section-title">Popular Shops &amp; Live Queues</h2>
            <p className="ql-section-subtitle">
              Check real-time counter status and reserve your spot before stepping out.
            </p>
          </div>

          {/* Category Filter Chips */}
          <div className="ql-category-chips">
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className={`ql-cat-chip ${activeCategory === cat.id ? "active" : ""}`}
                onClick={() => setActiveCategory(cat.id)}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {/* Subtle Location & Map Action Row */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "10px",
              flexWrap: "wrap",
              marginBottom: "22px",
            }}
          >
            {userLocation && (
              <span className="cst-loc-chip">
                <span>📍 {userLocation.city || userLocation.label}</span>
                <button
                  type="button"
                  className="cst-loc-chip-clear"
                  onClick={() => {
                    handleClearLocation();
                    if (selectedLocation === "Near Me" || selectedLocation.startsWith("Near ")) {
                      setSelectedLocation("Select Location");
                    }
                  }}
                  title="Clear location"
                >
                  ✕
                </button>
              </span>
            )}
            <button
              type="button"
              className="cst-map-btn"
              style={{ height: "34px", fontSize: "12.5px", borderRadius: "999px" }}
              onClick={() => {
                handleDetectCurrentLocation().then((detected) => {
                  if (detected) {
                    setSelectedLocation(detected.city ? `Near ${detected.city}` : "Near Me");
                  }
                });
              }}
              disabled={isLocating}
            >
              {isLocating ? (
                <span key="locating">Detecting...</span>
              ) : (
                <span key="idle">📍 Use Current Location</span>
              )}
            </button>
            <button
              type="button"
              className="cst-map-btn"
              style={{ height: "34px", fontSize: "12.5px", borderRadius: "999px" }}
              onClick={() => setShowShopsMap(true)}
            >
              🗺️ View Shops on Map
            </button>
          </div>

          {locationError && (
            <div
              className="cst-loc-error"
              style={{
                maxWidth: "560px",
                margin: "0 auto 18px",
                textAlign: "center",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "10px",
                flexWrap: "wrap",
              }}
            >
              <span>{locationError}</span>
              <button
                type="button"
                onClick={() => setLocationModalOpen(true)}
                style={{
                  background: "#ffffff",
                  border: "1px solid #fca5a5",
                  color: "#b91c1c",
                  borderRadius: "999px",
                  padding: "4px 12px",
                  fontSize: "12px",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                Allow / Fix
              </button>
            </div>
          )}

          <LocationPermissionModal
            isOpen={locationModalOpen}
            permissionStatus={permissionStatus}
            isLocating={isLocating}
            errorMessage={locationError}
            onAllow={() => {
              handleDetectCurrentLocation().then((detected) => {
                if (detected) {
                  setSelectedLocation(detected.city ? `Near ${detected.city}` : "Near Me");
                }
              });
            }}
            onUseApproximate={() => {
              handleUseApproximateLocation().then((detected) => {
                if (detected) {
                  setSelectedLocation(detected.city ? `Near ${detected.city}` : "Near Me");
                }
              });
            }}
            onOpenMap={() => {
              dismissLocationModal();
              setShowShopsMap(true);
            }}
            onClose={dismissLocationModal}
          />

          <CustomerShopsMap
            isOpen={showShopsMap}
            onClose={() => setShowShopsMap(false)}
            shops={filteredShops}
            userLocation={userLocation}
            onDetectCurrentLocation={() =>
              handleDetectCurrentLocation().then((detected) => {
                if (detected) {
                  setSelectedLocation(detected.city ? `Near ${detected.city}` : "Near Me");
                }
              })
            }
            onSetCustomLocation={(lat, lng) => {
              handleSetCustomLocation(lat, lng);
              setSelectedLocation("Near Me");
            }}
            onClearLocation={() => {
              handleClearLocation();
              if (selectedLocation === "Near Me" || selectedLocation.startsWith("Near ")) {
                setSelectedLocation("Select Location");
              }
            }}
            onBookShop={(shop) => openBookModalForShop(shop)}
            isLocating={isLocating}
            locationNotice={locationNotice}
            locationError={locationError}
          />

          {/* Shops Grid or Clean Empty State (Zero Demo Data) */}
          {isShopsLoading ? (
            <div key="shops-loading" style={{ textAlign: "center", padding: "50px 20px", color: "#64748b", fontSize: "14px" }}>
              <span>Loading registered queues...</span>
            </div>
          ) : filteredShops.length === 0 ? (
            <div
              key="shops-empty"
              style={{
                textAlign: "center",
                padding: "50px 20px",
                background: "#f8fafc",
                borderRadius: "20px",
                border: "1.5px dashed #cbd5e1",
                color: "#64748b",
              }}
            >
              <div style={{ fontSize: "36px", marginBottom: "10px" }}>🏪</div>
              <h3 style={{ margin: "0 0 6px", fontSize: "17px", fontWeight: 800, color: "#0f172a" }}>
                No Active Queues Found
              </h3>
              <p style={{ fontSize: "13.5px", maxWidth: "460px", margin: "0 auto" }}>
                There are no live registered shops available in this category or location right now. Real store queues will appear here once registered.
              </p>
            </div>
          ) : (
            <div key="shops-grid" className="ql-shops-grid">
              {filteredShops.map((shop, idx) => {
                const distKm = getShopDistanceKm(userLocation, shop);
                const distLabel = formatDistanceLabel(distKm);
                return (
                  <div
                    key={shop.id ?? `shop-${idx}`}
                    className="ql-shop-card"
                    style={{ cursor: "pointer" }}
                    onClick={() => setDetailShop(shop)}
                  >
                    <div className="ql-shop-card-head">
                      <div className="ql-shop-badge-and-name">
                        <ShopAvatar shop={shop} className="ql-shop-avatar-icon" />
                        <div>
                          <h3 className="ql-shop-name">{shop.name}</h3>
                          <span className="ql-shop-category">{shop.categoryLabel}</span>
                        </div>
                      </div>
                      <span className={`ql-shop-status-badge ${shop.status}`}>
                        <span>●</span> <span>{shop.statusLabel}</span>
                      </span>
                    </div>

                    <div className="ql-shop-card-body">
                      <div className="ql-shop-location">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#64748b" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                          <circle cx="12" cy="10" r="3" />
                        </svg>
                        <span>{shop.location}</span>
                        {distLabel && (
                          <span
                            style={{
                              marginLeft: "auto",
                              fontSize: "11.5px",
                              fontWeight: 700,
                              color: "#1665d8",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {distLabel}
                          </span>
                        )}
                      </div>

                      <div className="ql-shop-queue-metrics">
                        <div className="ql-metric-box">
                          <span className="ql-metric-label">Now Serving</span>
                          <span className="ql-metric-value" style={{ color: "#1665d8" }}>
                            {shop.currentServing}
                          </span>
                        </div>
                        <div className="ql-metric-box">
                          <span className="ql-metric-label">In Line</span>
                          <span className="ql-metric-value">{shop.peopleInQueue}</span>
                        </div>
                        <div className="ql-metric-box">
                          <span className="ql-metric-label">Est. Wait</span>
                          <span className="ql-metric-value" style={{ color: "#059669" }}>
                            {shop.estWait}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="ql-shop-card-footer">
                      <button
                        type="button"
                        className="ql-btn-book-token"
                        onClick={(e) => {
                          e.stopPropagation();
                          openBookModalForShop(shop);
                        }}
                      >
                        <span>Book Token</span>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          <line x1="5" y1="12" x2="19" y2="12" />
                          <polyline points="12 5 19 12 12 19" />
                        </svg>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* ── 8. FOOTER ─────────────────────────────────────────────────── */}
      <footer className="ql-customer-footer">
        <div className="ql-footer-container">
          <div className="ql-footer-top">
            <div className="ql-footer-brand">
              <svg width="32" height="32" viewBox="0 0 40 40" fill="none">
                <circle cx="20" cy="20" r="18" fill="#1665D8" />
                <circle cx="20" cy="20" r="8.5" fill="#FFFFFF" />
                <path d="M26 26 L36 36" stroke="#1665D8" strokeWidth="6" strokeLinecap="round" />
              </svg>
              <span className="ql-footer-brand-title">QueueLess</span>
            </div>

            <div className="ql-footer-links">
              <span onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>Home</span>
              <span onClick={scrollToShops}>Find Shop</span>
              <span onClick={scrollToHowItWorks}>How It Works</span>
              <span onClick={() => alert("Privacy policy: your data is encrypted and secure.")}>Privacy</span>
              <span onClick={() => alert("Terms of service: QueueLess terms 2026.")}>Terms</span>
            </div>
          </div>

          <div className="ql-footer-bottom">
            <p>&copy; {new Date().getFullYear()} QueueLess Inc. All rights reserved.</p>
            <p>Skip the wait, save your time.</p>
          </div>
        </div>
      </footer>

      {/* ── MODALS (BOOK TOKEN, QR PASS, CANCEL) ──────────────────────── */}
      {bookModalOpen && (
        <div className="ql-modal-backdrop" onClick={() => setBookModalOpen(false)}>
          <div className="ql-modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="ql-modal-header">
              <h3 className="ql-modal-title">Book Queue Token</h3>
              <button
                type="button"
                className="ql-modal-close-btn"
                onClick={() => setBookModalOpen(false)}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleConfirmBookingSubmit}>
              <div className="ql-modal-body">
                <div>
                  <label className="ql-panel-section-title">Selected Shop</label>
                  <select
                    className="ql-shop-select-box"
                    value={modalShop?.id || ""}
                    onChange={(e) => {
                      const sh = shops.find((item) => item.id === Number(e.target.value));
                      if (sh) {
                        setModalShop(sh);
                        setModalService(sh.services?.[0] || "General Service");
                        setModalServiceId(sh.serviceId ?? null);
                        setModalServicesList([]);
                        setModalCounter(sh.counters?.[0] || "Counter #01");
                      }
                    }}
                  >
                    {shops.map((s, idx) => (
                      <option key={s.id ?? `shop-opt-${idx}`} value={s.id}>
                        {s.icon} {s.name} ({s.categoryLabel})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Live Queue Snapshot (No Time Slots — Instant Live Token) */}
                <div
                  style={{
                    background: "#eff6ff",
                    border: "1px solid #bfdbfe",
                    borderRadius: "10px",
                    padding: "12px 14px",
                  }}
                >
                  <div style={{ fontSize: "11.5px", fontWeight: 700, color: "#1d4ed8", textTransform: "uppercase", marginBottom: "8px" }}>
                    Live Queue Status (Instant Token)
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "8px", textAlign: "center" }}>
                    <div style={{ background: "#ffffff", borderRadius: "8px", padding: "8px" }}>
                      <div style={{ fontSize: "11px", color: "#64748b" }}>Now Serving</div>
                      <div style={{ fontSize: "16px", fontWeight: 800, color: "#0f172a" }}>
                        {modalQueueInfo?.currentServing || "--"}
                      </div>
                    </div>
                    <div style={{ background: "#ffffff", borderRadius: "8px", padding: "8px" }}>
                      <div style={{ fontSize: "11px", color: "#64748b" }}>People Ahead</div>
                      <div style={{ fontSize: "16px", fontWeight: 800, color: "#2563eb" }}>
                        {modalQueueInfo?.waitingCount ?? modalShop?.waitingCount ?? 0}
                      </div>
                    </div>
                    <div style={{ background: "#ffffff", borderRadius: "8px", padding: "8px" }}>
                      <div style={{ fontSize: "11px", color: "#64748b" }}>Est. Wait</div>
                      <div style={{ fontSize: "16px", fontWeight: 800, color: "#059669" }}>
                        {modalQueueInfo?.estWaitMins ? `~${modalQueueInfo.estWaitMins}m` : modalShop?.avgWaitTime || "--"}
                      </div>
                    </div>
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                  <div>
                    <label className="ql-panel-section-title">Service Type</label>
                    <select
                      className="ql-shop-select-box"
                      value={modalService}
                      onChange={(e) => {
                        const nextName = e.target.value;
                        setModalService(nextName);
                        const found = modalServicesList.find((s) => s.name === nextName);
                        setModalServiceId(found ? found.id : modalShop?.serviceId ?? null);
                      }}
                    >
                      {(modalServicesList.length > 0
                        ? modalServicesList.map((s) => s.name)
                        : modalShop?.services || ["General Service"]
                      ).map((srv) => (
                        <option key={srv} value={srv}>{srv}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="ql-panel-section-title">Counter</label>
                    <select
                      className="ql-shop-select-box"
                      value={modalCounter}
                      onChange={(e) => setModalCounter(e.target.value)}
                    >
                      {modalShop?.counters?.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="ql-modal-footer">
                <button
                  type="button"
                  className="ql-btn-modal-cancel"
                  onClick={() => setBookModalOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="ql-btn-modal-submit" disabled={isBookingSubmitting}>
                  {isBookingSubmitting ? "Generating Token..." : "Confirm & Generate Token"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* QR Pass Modal */}
      {qrModalOpen && activeToken && (
        <div className="ql-modal-backdrop" onClick={() => setQrModalOpen(false)}>
          <div className="ql-modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="ql-modal-header">
              <h3 className="ql-modal-title">Digital Queue Token Pass</h3>
              <button
                type="button"
                className="ql-modal-close-btn"
                onClick={() => setQrModalOpen(false)}
              >
                ✕
              </button>
            </div>

            <div className="ql-modal-body">
              <div className="ql-qr-pass-container">
                <h1 className="ql-qr-token-number">{activeToken.tokenNumber}</h1>
                <h4 className="ql-qr-shop-name">{activeToken.shopName}</h4>

                <div className="ql-qr-box">
                  <TokenQrCode token={activeToken} customer={profileData} />
                </div>

                <div
                  style={{
                    width: "100%",
                    background: "#f8fafc",
                    borderRadius: "10px",
                    padding: "12px",
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: "8px",
                    textAlign: "left",
                    fontSize: "12.5px",
                    marginBottom: "14px",
                  }}
                >
                  <div>
                    <span style={{ color: "#64748b" }}>Your Token:</span>
                    <div style={{ fontWeight: 800, color: "#1665d8" }}>
                      {activeToken.tokenNumber}
                    </div>
                  </div>
                  <div>
                    <span style={{ color: "#64748b" }}>Now Serving:</span>
                    <div style={{ fontWeight: 700, color: "#0f172a" }}>
                      {activeToken.currentServing || "--"}
                    </div>
                  </div>
                  <div>
                    <span style={{ color: "#64748b" }}>People Ahead:</span>
                    <div style={{ fontWeight: 800, color: "#2563eb" }}>
                      {activeToken.peopleAhead ?? 0} ahead
                    </div>
                  </div>
                  <div>
                    <span style={{ color: "#64748b" }}>Est. Wait:</span>
                    <div style={{ fontWeight: 700, color: "#059669" }}>
                      {activeToken.estWait && activeToken.estWait !== "--"
                        ? activeToken.estWait
                        : activeToken.estWaitMins
                        ? `~${activeToken.estWaitMins} mins`
                        : "--"}
                    </div>
                  </div>
                  <div>
                    <span style={{ color: "#64748b" }}>Service:</span>
                    <div style={{ fontWeight: 700, color: "#0f172a" }}>
                      {activeToken.service || "General Service"}
                    </div>
                  </div>
                  <div>
                    <span style={{ color: "#64748b" }}>Status:</span>
                    <div style={{ fontWeight: 700, color: "#1665d8" }}>
                      {activeToken.status || "Waiting"}
                    </div>
                  </div>
                </div>

                <p className="ql-qr-instructions">
                  Please show this QR code at the service counter when your token number is announced.
                </p>
              </div>
            </div>

            <div className="ql-modal-footer">
              <button
                type="button"
                className="ql-btn-modal-cancel"
                onClick={() => window.print()}
              >
                🖨️ Print Pass
              </button>
              <button
                type="button"
                className="ql-btn-modal-submit"
                onClick={() => setQrModalOpen(false)}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Confirmation Modal */}
      {cancelModalOpen && (cancelTargetToken || activeToken) && (() => {
        const targetTok = cancelTargetToken || activeToken;
        return (
        <div className="ql-modal-backdrop" onClick={() => !isCancellingToken && setCancelModalOpen(false)}>
          <div className="ql-modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="ql-modal-header">
              <h3 className="ql-modal-title">Cancel Queue Token</h3>
              <button
                type="button"
                className="ql-modal-close-btn"
                disabled={isCancellingToken}
                onClick={() => setCancelModalOpen(false)}
              >
                ✕
              </button>
            </div>

            <div className="ql-modal-body">
              <p style={{ margin: "0 0 12px", fontSize: "14px", color: "#0f172a" }}>
                Are you sure you want to cancel token <strong>{targetTok.tokenNumber}</strong> for{" "}
                <strong>{targetTok.shopName}</strong>?
              </p>
              <div
                style={{
                  padding: "12px",
                  borderRadius: "10px",
                  background: "#fef2f2",
                  border: "1px solid #fecaca",
                  fontSize: "12.5px",
                  color: "#dc2626",
                }}
              >
                ⚠️ Your spot in the live queue will be forfeited and assigned to the next customer.
              </div>
            </div>

            <div className="ql-modal-footer">
              <button
                type="button"
                className="ql-btn-modal-cancel"
                disabled={isCancellingToken}
                onClick={() => setCancelModalOpen(false)}
              >
                Keep Token
              </button>
              <button
                type="button"
                className="ql-btn-modal-submit"
                style={{ background: "#ef4444" }}
                disabled={isCancellingToken}
                onClick={handleCancelActiveToken}
              >
                {isCancellingToken ? "Cancelling..." : "Yes, Cancel Token"}
              </button>
            </div>
          </div>
        </div>
        );
      })()}

      {/* ── CUSTOMER PROFILE & ACCOUNT SETTINGS MODAL ────────────────── */}
      {profileModalOpen && (
        <div className="ql-modal-backdrop" onClick={() => setProfileModalOpen(false)}>
          <div className="ql-profile-modal-dialog" onClick={(e) => e.stopPropagation()}>
            {/* Header Banner with Profile Avatar */}
            <div className="ql-profile-header-banner">
              <div className="ql-profile-header-banner-content">
                <div className="ql-profile-avatar-box">
                  {profileData.avatar ? (
                    <img
                      src={profileData.avatar}
                      alt={profileData.name}
                      className="ql-profile-avatar-img"
                    />
                  ) : (
                    <span>{String(profileData.name || customerFullName || "C").charAt(0).toUpperCase()}</span>
                  )}
                  <button
                    type="button"
                    className="ql-profile-avatar-edit-btn"
                    onClick={() => fileInputRef.current?.click()}
                    title="Change profile picture"
                  >
                    📷
                  </button>
                </div>
                <div className="ql-profile-user-info">
                  <h3 className="ql-profile-name">{profileData.name}</h3>
                  <p className="ql-profile-email">{profileData.email}</p>
                  <div className="ql-profile-meta-row">
                    <span className="ql-profile-verified-badge">
                      <span>●</span> <span>{currentUser ? "Verified Customer" : "Guest Customer"}</span>
                    </span>
                    <span className="ql-profile-member-date">
                      Member since {profileData.memberSince}
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                className="ql-profile-close-btn"
                onClick={() => setProfileModalOpen(false)}
                title="Close"
              >
                ✕
              </button>
            </div>

            {/* Profile Navigation Tabs */}
            <div className="ql-profile-nav-tabs">
              <button
                type="button"
                className={`ql-profile-tab-button ${profileActiveTab === "details" ? "active" : ""}`}
                onClick={() => setProfileActiveTab("details")}
              >
                <span>👤 Personal Details</span>
              </button>
              <button
                type="button"
                className={`ql-profile-tab-button ${profileActiveTab === "tokens" ? "active" : ""}`}
                onClick={() => setProfileActiveTab("tokens")}
              >
                <span>🎟️ My Bookings ({(Array.isArray(tokenHistory) ? tokenHistory.length : 0) + (activeToken ? 1 : 0)})</span>
              </button>
              <button
                type="button"
                className={`ql-profile-tab-button ${profileActiveTab === "notifications" ? "active" : ""}`}
                onClick={() => setProfileActiveTab("notifications")}
              >
                <span>🔔 Turn Alerts</span>
              </button>
              <button
                type="button"
                className={`ql-profile-tab-button ${profileActiveTab === "security" ? "active" : ""}`}
                onClick={() => setProfileActiveTab("security")}
              >
                <span>🔒 Security</span>
              </button>
            </div>

            {/* Tab Body */}
            <div className="ql-profile-tab-body">
              {/* If not logged in, show Guest Notice */}
              {!currentUser && (
                <div className="ql-profile-guest-card">
                  <p className="ql-profile-guest-text">
                    💡 <strong>You are browsing as Guest.</strong> Log in to sync your bookings across devices and receive live WhatsApp alerts.
                  </p>
                  <div className="ql-profile-guest-actions">
                    <button
                      type="button"
                      className="ql-btn-login"
                      style={{ padding: "6px 16px", fontSize: "13px" }}
                      onClick={() => {
                        setProfileModalOpen(false);
                        navigate("/login");
                      }}
                    >
                      Login
                    </button>
                    <button
                      type="button"
                      className="ql-btn-signup"
                      style={{ padding: "6px 16px", fontSize: "13px" }}
                      onClick={() => {
                        setProfileModalOpen(false);
                        navigate("/register");
                      }}
                    >
                      Sign Up
                    </button>
                  </div>
                </div>
              )}

              {/* TAB 1: Personal Details */}
              {profileActiveTab === "details" && (
                <form onSubmit={handleSaveProfile} className="ql-profile-form-grid">
                  <div>
                    <label className="ql-profile-field-label">Full Name</label>
                    <input
                      type="text"
                      className="ql-profile-input"
                      value={profileData.name}
                      onChange={(e) =>
                        setProfileData((prev) => ({ ...prev, name: e.target.value }))
                      }
                      required
                    />
                  </div>

                  <div>
                    <label className="ql-profile-field-label">Phone Number</label>
                    <input
                      type="tel"
                      className="ql-profile-input"
                      value={profileData.phone}
                      onChange={(e) =>
                        setProfileData((prev) => ({ ...prev, phone: e.target.value }))
                      }
                      placeholder="Enter phone number"
                      required
                    />
                  </div>

                  <div>
                    <label className="ql-profile-field-label">Email Address</label>
                    <input
                      type="email"
                      className="ql-profile-input"
                      value={profileData.email}
                      onChange={(e) =>
                        setProfileData((prev) => ({ ...prev, email: e.target.value }))
                      }
                      required
                    />
                  </div>

                  <div>
                    <label className="ql-profile-field-label">Preferred Location / City</label>
                    <select
                      className="ql-profile-input"
                      value={profileData.location}
                      onChange={(e) =>
                        setProfileData((prev) => ({ ...prev, location: e.target.value }))
                      }
                    >
                      {locationsList.map((loc) => (
                        <option key={loc} value={loc}>
                          {loc}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="ql-profile-field-full" style={{ marginTop: "10px" }}>
                    <button
                      type="submit"
                      className="ql-btn-modal-submit"
                      style={{ padding: "11px 24px" }}
                    >
                      Save Profile Changes
                    </button>
                  </div>
                </form>
              )}

              {/* TAB 2: My Bookings & History */}
              {profileActiveTab === "tokens" && (
                <div className="ql-profile-bookings-list">
                  {/* Active Booking Card (if active) */}
                  {activeToken ? (
                    <div className="ql-profile-active-booking-card">
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span className="ql-booking-status-badge active">
                          ● Live Active Token
                        </span>
                        <span style={{ fontSize: "13px", fontWeight: 700, color: "#1665d8" }}>
                          Est. Wait: {activeToken.estWaitMins ? `~${activeToken.estWaitMins} mins` : "--"}
                        </span>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
                        <div className="ql-profile-token-pill" style={{ background: "#ffffff", borderColor: "#1665d8" }}>
                          {activeToken.tokenNumber}
                        </div>
                        <div>
                          <h4 style={{ margin: "0 0 2px", fontSize: "16px", fontWeight: 800, color: "#0f172a" }}>
                            {activeToken.shopName}
                          </h4>
                          <p style={{ margin: 0, fontSize: "12.5px", color: "#64748b" }}>
                            {activeToken.counter} • Serving: <strong>{activeToken.currentServing}</strong>
                          </p>
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: "10px", marginTop: "4px" }}>
                        <button
                          type="button"
                          className="ql-btn-view-qr"
                          style={{ padding: "8px 18px", fontSize: "13px" }}
                          onClick={() => {
                            setProfileModalOpen(false);
                            setQrModalOpen(true);
                          }}
                        >
                          📱 View QR Pass
                        </button>
                        <button
                          type="button"
                          className="ql-btn-cancel-token"
                          style={{ borderColor: "#cbd5e1", color: "#dc2626", padding: "8px 16px", fontSize: "13px" }}
                          onClick={() => {
                            setProfileModalOpen(false);
                            openCancelModalFor(activeToken);
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      style={{
                        padding: "16px",
                        borderRadius: "12px",
                        background: "#f8fafc",
                        border: "1px dashed #cbd5e1",
                        textAlign: "center",
                        fontSize: "13px",
                        color: "#64748b",
                      }}
                    >
                      No active token at the moment. Pick a shop or slot below to book!
                    </div>
                  )}

                  <h4 style={{ fontSize: "14px", fontWeight: 700, color: "#0b192c", margin: "14px 0 6px" }}>
                    Past Bookings &amp; Visits
                  </h4>

                  {tokenHistory && tokenHistory.length > 0 ? (
                    tokenHistory.map((item) => {
                      const itemActive = isActiveTokenStatus(item.status);
                      const itemCancellable = itemActive && String(item.status || "").toUpperCase() !== "SERVING";
                      return (
                      <div key={item.id} className="ql-profile-booking-card">
                        <div className="ql-profile-booking-left">
                          <div className="ql-profile-token-pill">{item.tokenNumber}</div>
                          <div className="ql-profile-booking-details">
                            <h4>{item.shopName}</h4>
                            <p>
                              {item.service} • {item.date}
                            </p>
                          </div>
                        </div>
                        <div className="ql-profile-booking-right">
                          <span
                            className={`ql-booking-status-badge ${item.status === "COMPLETED"
                              ? "completed"
                              : itemActive
                                ? "active"
                                : "cancelled"
                              }`}
                          >
                            ● {item.status}
                          </span>
                          {itemCancellable ? (
                            <button
                              type="button"
                              className="ql-btn-cancel-token"
                              style={{ borderColor: "#fecaca", color: "#dc2626", padding: "4px 10px", fontSize: "11.5px" }}
                              onClick={() => {
                                setProfileModalOpen(false);
                                openCancelModalFor(item);
                              }}
                            >
                              Cancel
                            </button>
                          ) : (
                            <span style={{ fontSize: "11px", color: "#94a3b8" }}>{item.id}</span>
                          )}
                        </div>
                      </div>
                      );
                    })
                  ) : (
                    <div
                      style={{
                        padding: "16px",
                        borderRadius: "12px",
                        background: "#f8fafc",
                        textAlign: "center",
                        fontSize: "13px",
                        color: "#64748b",
                      }}
                    >
                      No past bookings found.
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: Turn Alerts */}
              {profileActiveTab === "notifications" && (
                <div className="ql-profile-notifications-list">
                  <div
                    className="ql-profile-toggle-card"
                    onClick={() =>
                      setProfileData((prev) => ({ ...prev, smsAlerts: !prev.smsAlerts }))
                    }
                  >
                    <div className="ql-profile-toggle-info">
                      <h4>📲 SMS Turn Alert</h4>
                      <p>Send an SMS notification to your mobile when your turn is 2 persons away.</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={profileData.smsAlerts}
                      onChange={() => { }}
                      style={{ width: "18px", height: "18px", cursor: "pointer" }}
                    />
                  </div>

                  <div
                    className="ql-profile-toggle-card"
                    onClick={() =>
                      setProfileData((prev) => ({ ...prev, whatsappUpdates: !prev.whatsappUpdates }))
                    }
                  >
                    <div className="ql-profile-toggle-info">
                      <h4>💬 WhatsApp Live Pass</h4>
                      <p>Receive digital QR pass directly on WhatsApp with real-time queue position updates.</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={profileData.whatsappUpdates}
                      onChange={() => { }}
                      style={{ width: "18px", height: "18px", cursor: "pointer" }}
                    />
                  </div>

                  <div
                    className="ql-profile-toggle-card"
                    onClick={() =>
                      setProfileData((prev) => ({ ...prev, soundAlerts: !prev.soundAlerts }))
                    }
                  >
                    <div className="ql-profile-toggle-info">
                      <h4>🔔 Web Browser Audio Chime</h4>
                      <p>Play an audio bell chime on this device when your token number is announced.</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={profileData.soundAlerts}
                      onChange={() => { }}
                      style={{ width: "18px", height: "18px", cursor: "pointer" }}
                    />
                  </div>

                  <button
                    type="button"
                    className="ql-btn-modal-submit"
                    style={{ alignSelf: "flex-start", marginTop: "10px" }}
                    onClick={() => showToast("Turn alert preferences updated!", "success")}
                  >
                    Save Alert Preferences
                  </button>
                </div>
              )}

              {/* TAB 4: Security & Logout */}
              {profileActiveTab === "security" && (
                <form onSubmit={handleChangePassword} style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                  <div>
                    <label className="ql-profile-field-label">Current Password</label>
                    <input
                      type="password"
                      className="ql-profile-input"
                      placeholder="••••••••"
                      value={passwordForm.current}
                      onChange={(e) => setPasswordForm((p) => ({ ...p, current: e.target.value }))}
                      required
                    />
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px" }}>
                    <div>
                      <label className="ql-profile-field-label">New Password</label>
                      <input
                        type="password"
                        className="ql-profile-input"
                        placeholder="At least 6 characters"
                        value={passwordForm.newPass}
                        onChange={(e) => setPasswordForm((p) => ({ ...p, newPass: e.target.value }))}
                        required
                      />
                    </div>
                    <div>
                      <label className="ql-profile-field-label">Confirm New Password</label>
                      <input
                        type="password"
                        className="ql-profile-input"
                        placeholder="Repeat new password"
                        value={passwordForm.confirmPass}
                        onChange={(e) => setPasswordForm((p) => ({ ...p, confirmPass: e.target.value }))}
                        required
                      />
                    </div>
                  </div>

                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "12px" }}>
                    <button type="submit" className="ql-btn-modal-submit">
                      Update Password
                    </button>

                    {currentUser && (
                      <button
                        type="button"
                        className="ql-btn-cancel-token"
                        style={{ borderColor: "#ef4444", color: "#dc2626", padding: "8px 18px" }}
                        onClick={() => {
                          setProfileModalOpen(false);
                          handleLogout();
                        }}
                      >
                        Sign Out of Account
                      </button>
                    )}
                  </div>
                </form>
              )}
            </div>

            {/* Modal Bottom Footer */}
            <div className="ql-profile-footer">
              <span style={{ fontSize: "12px", color: "#64748b" }}>
                QueueLess Customer Portal • Account &amp; Privacy Protected
              </span>
              <button
                type="button"
                className="ql-btn-modal-cancel"
                onClick={() => setProfileModalOpen(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hidden File Picker for Customer Profile Photo */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handlePhotoSelect}
        accept="image/*"
        style={{ display: "none" }}
      />

      {/* Admin Image Crop Modal for Avatar Cropping */}
      {cropModalOpen && (
        <AdminImageCropModal
          isOpen={cropModalOpen}
          imageSrc={cropImageSrc}
          onClose={() => setCropModalOpen(false)}
          onCropComplete={handleCropComplete}
          userName={profileData.name}
        />
      )}

      <ShopDetailsModal
        isOpen={Boolean(detailShop)}
        shop={detailShop}
        userLocation={userLocation}
        onClose={() => setDetailShop(null)}
        onBookToken={(shop) => openBookModalForShop(shop)}
      />

      {/* Toast Notification */}
      {toast.visible && (
        <div className="ql-toast">
          <span>{toast.type === "success" ? "✅" : "ℹ️"}</span>
          <span style={{ fontSize: "13.5px", fontWeight: 600 }}>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
