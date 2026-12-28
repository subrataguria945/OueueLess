import { useState, useRef, useEffect, useMemo } from "react";
import { useNavigate, useLocation } from "react-router";
import { AdminImageCropModal } from "./AdminImageCropModal";
import { checkIsAdmin, checkIsOwner, formatMemberSince, formatName } from "./authRole";
import {
  EMPTY_CUSTOMER_PROFILE,
  hasCustomerSession,
  clearCustomerSession,
} from "./apiClient";
import {
  getNotificationPermission,
  isPushSupported,
  subscribeToPushNotifications,
  unsubscribeFromPushNotifications,
} from "./pushNotifications";
import { NotificationBell } from "./components/NotificationBell";
import { CustomerThemeToggle } from "./components/CustomerThemeToggle";
import { PayTokenButton } from "./payments/PayTokenButton";
import { fetchMyPayments } from "./payments/razorpayApi";
import {
  fetchCustomerProfileFromApi,
  fetchCustomerBookingsFromApi,
  updateCustomerProfileInApi,
  changeCustomerPasswordInApi,
  cancelCustomerTokenInApi,
  isActiveTokenStatus,
  persistUpdatedCustomerUser,
  loadCustomerAccountBookings,
  saveCustomerAccountBookings,
} from "./customer/customerApi";
import { TokenQrCode } from "./customer/components/TokenQrCode";
import "./CustomerHome.css";

export function CustomerProfilePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const fileInputRef = useRef(null);

  // Tab State (defaults to 'details', or reads from query param ?tab=tokens)
  const queryParams = new URLSearchParams(location.search);
  const initialTab = queryParams.get("tab") || "details";
  const [activeTab, setActiveTab] = useState(initialTab);

  // Profile Dropdown state
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const profileMenuRef = useRef(null);

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target)) {
        setProfileDropdownOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") setProfileDropdownOpen(false);
    };
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const [currentUser, setCurrentUser] = useState(() => {
    if (!hasCustomerSession()) return null;
    try {
      const userStr = localStorage.getItem("user") || sessionStorage.getItem("user");
      if (userStr) {
        return JSON.parse(userStr);
      }
    } catch {
      // Ignore malformed stored user
    }
    return null;
  });
  const [cropModalOpen, setCropModalOpen] = useState(false);
  const [cropImageSrc, setCropImageSrc] = useState(null);

  // Profile Data - purely from real logged-in customer data, ZERO stale/demo data
  const [profileData, setProfileData] = useState(() => {
    if (!hasCustomerSession()) {
      return { ...EMPTY_CUSTOMER_PROFILE };
    }
    let name = "";
    let email = "";
    let phone = "";
    let loc = "";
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
        loc = u.address || u.location || "";
        avatar =
          u.profile_image ||
          u.avatar ||
          u.avatarImg ||
          localStorage.getItem("customerAvatar") ||
          (() => {
            try {
              const adm = JSON.parse(localStorage.getItem("ql_admin_profile") || "{}");
              return adm.avatarImg || null;
            } catch {
              return null;
            }
          })() ||
          null;
        joined = u.joined_date || null;
        role = u.user_role || u.role || "Customer";
        userId = u.user_id || u.id || null;
      }
    } catch {
      // Ignore malformed stored user
    }

    return {
      ...EMPTY_CUSTOMER_PROFILE,
      userId,
      name,
      fullname: name,
      email,
      phone,
      location: loc,
      address: loc,
      avatar,
      role: role === "Customer" || role === "CUSTOMER" ? "Customer" : role,
      joined_date: joined,
      memberSince: joined ? formatMemberSince(joined) : "Recently",
    };
  });

  // Active Token
  const [activeToken, setActiveToken] = useState(() => {
    if (!hasCustomerSession()) return null;
    try {
      const saved = localStorage.getItem("activeToken");
      const parsed = saved ? JSON.parse(saved) : null;
      if (parsed && typeof parsed === "object") return parsed;
    } catch {
      // Ignore malformed activeToken
    }
    return loadCustomerAccountBookings().activeToken;
  });

  // Token Booking History - purely from real customer activity, zero demo data
  const [tokenHistory, setTokenHistory] = useState(() => {
    if (!hasCustomerSession()) return [];
    try {
      const saved = localStorage.getItem("customer_token_history");
      const parsed = saved ? JSON.parse(saved) : [];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch {
      // Ignore malformed booking history
    }
    return loadCustomerAccountBookings().history;
  });

  // Payment History (live from GET /payments/my)
  const [paymentHistory, setPaymentHistory] = useState([]);
  const [isPaymentsLoading, setIsPaymentsLoading] = useState(false);
  const [paymentsError, setPaymentsError] = useState("");
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [selectedPaymentReceipt, setSelectedPaymentReceipt] = useState(null);

  const loadPaymentHistory = ({ silent = false } = {}) => {
    if (!hasCustomerSession()) return;
    if (!silent) {
      setIsPaymentsLoading(true);
      setPaymentsError("");
    }
    fetchMyPayments({ limit: 20, offset: 0 })
      .then((res) => {
        setPaymentHistory(Array.isArray(res?.payments) ? res.payments : []);
      })
      .catch((err) => {
        if (!silent) {
          setPaymentsError(err?.message || "Could not load payment history.");
        }
      })
      .finally(() => {
        if (!silent) setIsPaymentsLoading(false);
      });
  };

  useEffect(() => {
    if (activeTab !== "payments" || !hasCustomerSession()) return undefined;
    loadPaymentHistory({ silent: paymentHistory.length > 0 });
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        loadPaymentHistory({ silent: true });
      }
    }, 12000);
    const onFocus = () => loadPaymentHistory({ silent: true });
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [activeTab]);

  useEffect(() => {
    if (hasCustomerSession() && currentUser) {
      localStorage.setItem("customer_token_history", JSON.stringify(tokenHistory));
      if (activeToken) {
        localStorage.setItem("activeToken", JSON.stringify(activeToken));
      } else {
        localStorage.removeItem("activeToken");
      }
      saveCustomerAccountBookings({ activeToken, history: tokenHistory });
    }
  }, [activeToken, tokenHistory, currentUser]);

  // Security Form
  const [passwordForm, setPasswordForm] = useState({
    current: "",
    newPass: "",
    confirmPass: "",
  });
  const [showPass, setShowPass] = useState({
    current: false,
    newPass: false,
    confirmPass: false,
  });

  // Modals & Bookings Controls
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrTargetToken, setQrTargetToken] = useState(null);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelTargetToken, setCancelTargetToken] = useState(null);
  const [isCancellingToken, setIsCancellingToken] = useState(false);
  const [bookingFilter, setBookingFilter] = useState("all");
  const [bookingSearch, setBookingSearch] = useState("");
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Toast
  const [toast, setToast] = useState({ message: "", type: "success", visible: false });

  const showToast = (message, type = "success") => {
    setToast({ message, type, visible: true });
    setTimeout(() => {
      setToast((prev) => ({ ...prev, visible: false }));
    }, 3500);
  };

  useEffect(() => {
    let active = true;
    const token = localStorage.getItem("token") || sessionStorage.getItem("token");
    const userStr = localStorage.getItem("user") || sessionStorage.getItem("user");

    if (!token || !userStr) {
      clearCustomerSession();
      navigate("/", { replace: true });
      return () => {
        active = false;
      };
    }

    try {
      const u = JSON.parse(userStr);
      const role = localStorage.getItem("role") || sessionStorage.getItem("role") || u?.role;
      if (checkIsAdmin({ user: u, role, token, email: u?.email })) {
        navigate("/admin", { replace: true });
        return () => {
          active = false;
        };
      }
      if (checkIsOwner({ user: u, role, token, email: u?.email })) {
        navigate("/owner", { replace: true });
        return () => {
          active = false;
        };
      }
    } catch {
      // Ignore malformed stored user
    }

    const syncCustomerDetails = async () => {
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

    syncCustomerDetails();
    const syncVisible = () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      syncCustomerDetails();
    };
    const timerId = setInterval(syncVisible, 8000);
    window.addEventListener("focus", syncVisible);
    document.addEventListener("visibilitychange", syncVisible);
    return () => {
      active = false;
      clearInterval(timerId);
      window.removeEventListener("focus", syncVisible);
      document.removeEventListener("visibilitychange", syncVisible);
    };
  }, [navigate]);

  const handlePhotoSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      showToast("Please select a valid image file (PNG, JPG, WebP).", "error");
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
    try {
      const result = await updateCustomerProfileInApi({ profile_image: croppedDataUrl });
      if (!result?.ok) {
        throw new Error(
          result?.supported === false
            ? "Profile photo update API is currently unavailable."
            : "Could not sync profile photo to server."
        );
      }
      setProfileData((prev) => ({ ...prev, avatar: croppedDataUrl }));
      localStorage.setItem("customerAvatar", croppedDataUrl);
      persistUpdatedCustomerUser({ avatar: croppedDataUrl, profile_image: croppedDataUrl });
      setCropModalOpen(false);
      showToast("Profile photo updated successfully!", "success");
    } catch (err) {
      showToast(err.message || "Could not update profile photo.", "error");
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setIsSavingProfile(true);
    try {
      const nextName = (profileData.name || "").trim();
      const nextPhone = (profileData.phone || "").trim();
      const nextAddress = (profileData.address || profileData.location || "").trim();

      const updatePayload = {
        fullname: nextName,
        phone: nextPhone,
        address: nextAddress,
      };

      const result = await updateCustomerProfileInApi(updatePayload);
      if (!result?.ok) {
        throw new Error(
          result?.supported === false
            ? "Profile update API is currently unavailable."
            : "Failed to save profile details."
        );
      }

      setProfileData((prev) => ({
        ...prev,
        name: nextName,
        fullname: nextName,
        phone: nextPhone,
        address: nextAddress,
        location: nextAddress,
      }));
      setCurrentUser((prev) =>
        prev
          ? {
            ...prev,
            fullname: nextName,
            name: nextName,
            phone: nextPhone,
            address: nextAddress,
            location: nextAddress,
          }
          : prev
      );
      showToast("Profile details saved to your account!", "success");
    } catch (err) {
      showToast(err.message || "Failed to save profile details.", "error");
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleSelectTab = (nextTab) => {
    setActiveTab(nextTab);
    navigate(`/profile?tab=${encodeURIComponent(nextTab)}`, { replace: true });
  };

  const openQrForToken = (tok) => {
    setQrTargetToken(tok || activeToken);
    setQrModalOpen(true);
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
        email: currentUser?.email || profileData.email,
        oldpassword: passwordForm.current,
        newpassword: passwordForm.newPass,
      });
      setPasswordForm({ current: "", newPass: "", confirmPass: "" });
      showToast("Password changed successfully!", "success");
    } catch (err) {
      showToast(err.message || "Could not change password.", "error");
    }
  };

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
      if (nextActive) {
        localStorage.setItem("activeToken", JSON.stringify(nextActive));
      } else {
        localStorage.removeItem("activeToken");
      }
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
      // Keep local optimistic state if refresh fails
    }
  };

  const [isEnablingPush, setIsEnablingPush] = useState(false);
  const [pushStatus, setPushStatus] = useState(() => getNotificationPermission());
  const [isPushSubscribed, setIsPushSubscribed] = useState(false);

  useEffect(() => {
    if (!isPushSupported()) return undefined;
    let permObj = null;
    let mounted = true;

    const syncPushPermission = () => {
      if (!mounted) return;
      const next = getNotificationPermission();
      setPushStatus((prev) => {
        if (prev === "granted" && next !== "granted") {
          setIsPushSubscribed(false);
          unsubscribeFromPushNotifications().catch(() => {});
        }
        return next;
      });
      if (next === "granted" && navigator.serviceWorker?.getRegistration) {
        navigator.serviceWorker
          .getRegistration("/sw.js")
          .then((reg) => reg?.pushManager?.getSubscription?.())
          .then((sub) => {
            if (mounted) setIsPushSubscribed(Boolean(sub));
          })
          .catch(() => {});
      } else {
        setIsPushSubscribed(false);
      }
    };

    syncPushPermission();

    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: "notifications" })
        .then((status) => {
          if (!mounted) return;
          permObj = status;
          syncPushPermission();
          status.onchange = syncPushPermission;
        })
        .catch(() => {});
    }

    window.addEventListener("focus", syncPushPermission);
    document.addEventListener("visibilitychange", syncPushPermission);

    return () => {
      mounted = false;
      if (permObj) permObj.onchange = null;
      window.removeEventListener("focus", syncPushPermission);
      document.removeEventListener("visibilitychange", syncPushPermission);
    };
  }, []);

  const handleAllowNotifications = async () => {
    if (getNotificationPermission() === "denied") {
      showToast(
        "Notifications are blocked in your browser. Click the site settings icon in the address bar → Notifications → Allow.",
        "error"
      );
      return;
    }
    setIsEnablingPush(true);
    try {
      const result = await subscribeToPushNotifications({ requestPermission: true });
      const nextPerm = getNotificationPermission();
      setPushStatus(nextPerm);
      if (result?.ok) {
        setIsPushSubscribed(true);
        showToast("Browser notifications allowed!", "success");
      } else {
        setIsPushSubscribed(false);
        showToast(result?.message || "Could not enable notifications.", "error");
      }
    } catch (err) {
      setPushStatus(getNotificationPermission());
      setIsPushSubscribed(false);
      showToast(err.message || "Could not enable notifications.", "error");
    } finally {
      setIsEnablingPush(false);
    }
  };

  const handleLogout = async () => {
    await unsubscribeFromPushNotifications();
    clearCustomerSession();
    try {
      sessionStorage.setItem("ql_intro_shown", "1");
    } catch {
      // Ignore storage errors
    }
    setCurrentUser(null);
    setProfileData({ ...EMPTY_CUSTOMER_PROFILE });
    setActiveToken(null);
    setTokenHistory([]);
    showToast("Signed out successfully.", "info");
    navigate("/", { replace: true });
  };

  // Deduplicate activeToken + tokenHistory so counts & history stay accurate
  const allBookings = useMemo(() => {
    const merged = [];
    const seenKeys = new Set();
    const pushUnique = (item) => {
      if (!item || typeof item !== "object") return;
      const key =
        item.id !== undefined && item.id !== null
          ? `id:${item.id}`
          : `tok:${item.tokenNumber}-${item.shopName}-${item.date}`;
      if (seenKeys.has(key)) return;
      seenKeys.add(key);
      merged.push(item);
    };
    if (activeToken) pushUnique(activeToken);
    (Array.isArray(tokenHistory) ? tokenHistory : []).forEach(pushUnique);
    return merged;
  }, [activeToken, tokenHistory]);

  const activeBookingsCount = useMemo(
    () => allBookings.filter((t) => isActiveTokenStatus(t.status)).length,
    [allBookings]
  );
  const completedBookingsCount = useMemo(
    () => allBookings.filter((t) => String(t.status || "").toUpperCase() === "COMPLETED").length,
    [allBookings]
  );
  const cancelledBookingsCount = useMemo(
    () =>
      allBookings.filter((t) =>
        ["CANCELLED", "CANCELED"].includes(String(t.status || "").toUpperCase())
      ).length,
    [allBookings]
  );

  const filteredBookings = useMemo(() => {
    const q = bookingSearch.trim().toLowerCase();
    return allBookings.filter((t) => {
      const upper = String(t.status || "").toUpperCase();
      if (bookingFilter === "active" && !isActiveTokenStatus(t.status)) return false;
      if (bookingFilter === "completed" && upper !== "COMPLETED") return false;
      if (bookingFilter === "cancelled" && !["CANCELLED", "CANCELED"].includes(upper)) {
        return false;
      }
      if (!q) return true;
      return (
        String(t.shopName || "").toLowerCase().includes(q) ||
        String(t.service || "").toLowerCase().includes(q) ||
        String(t.tokenNumber || "").toLowerCase().includes(q) ||
        String(t.counter || "").toLowerCase().includes(q)
      );
    });
  }, [allBookings, bookingFilter, bookingSearch]);

  const savedFavoritesCount = useMemo(() => {
    try {
      const favs = JSON.parse(localStorage.getItem("customer_favorite_shops") || "[]");
      return Array.isArray(favs) ? favs.length : 0;
    } catch {
      return 0;
    }
  }, []);

  if (!currentUser) {
    return null;
  }

  const customerFullName = formatName(
    currentUser?.fullname ||
    currentUser?.name ||
    profileData.fullname ||
    profileData.name ||
    (currentUser?.email ? currentUser.email.split("@")[0] : "Customer")
  );
  const customerEmail =
    currentUser?.email || profileData.email || "";
  const customerInitial = (customerFullName || "Customer").charAt(0).toUpperCase();

  const activeQrToken = qrTargetToken || activeToken;

  return (
    <div className="ql-customer-root" style={{ minHeight: "100vh" }}>
      {/* ── TOP NAVBAR HEADER ─────────────────────────────────────────── */}
      <header className="ql-nav-header">
        <div className="ql-nav-container">
          {/* Brand Logo */}
          <div className="ql-nav-brand" onClick={() => navigate("/")} title="QueueLess Home">
            <svg
              className="ql-logo-svg"
              viewBox="0 0 40 40"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <rect width="40" height="40" rx="12" fill="#1665D8" />
              <path
                d="M20 10C14.4772 10 10 14.4772 10 20C10 25.5228 14.4772 30 20 30C22.3869 30 24.5867 29.1636 26.3111 27.7667L28.2929 29.7485C28.6834 30.1391 29.3166 30.1391 29.7071 29.7485C30.0976 29.358 30.0976 28.7248 29.7071 28.3343L27.7667 26.3111C29.1636 24.5867 30 22.3869 30 20C30 14.4772 25.5228 10 20 10ZM14 20C14 16.6863 16.6863 14 20 14C23.3137 14 26 16.6863 26 20C26 23.3137 23.3137 26 20 26C16.6863 26 14 23.3137 14 20Z"
                fill="white"
              />
            </svg>
            <span className="ql-brand-title">
              Queue<span className="ql-accent">Less</span>
            </span>
          </div>

          {/* Center Navigation Links */}
          <nav>
            <ul className="ql-nav-links">
              <li>
                <button type="button" className="ql-nav-link" onClick={() => navigate("/")}>
                  ← Back to Home
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className={`ql-nav-link ${activeTab === "details" ? "active" : ""}`}
                  onClick={() => setActiveTab("details")}
                >
                  Personal Details
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className={`ql-nav-link ${activeTab === "tokens" ? "active" : ""}`}
                  onClick={() => setActiveTab("tokens")}
                >
                  My Bookings
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className={`ql-nav-link ${activeTab === "notifications" ? "active" : ""}`}
                  onClick={() => setActiveTab("notifications")}
                >
                  Turn Alerts
                </button>
              </li>
            </ul>
          </nav>

          {/* Right Action: Pill with Customer Name & SVG Chevron */}
          <div className="ql-nav-actions">
            <CustomerThemeToggle />
            <NotificationBell />
            <div className="ql-customer-pill-wrap" ref={profileMenuRef}>
              <button
                type="button"
                className={`ql-customer-pill ${profileDropdownOpen ? "active" : ""}`}
                onClick={() => setProfileDropdownOpen((prev) => !prev)}
                aria-expanded={profileDropdownOpen}
                title="Customer Account Menu"
              >
                <div className="ql-customer-pill-avatar">
                  {profileData.avatar ? (
                    <img src={profileData.avatar} alt={customerFullName} />
                  ) : (
                    customerInitial
                  )}
                </div>
                <span className="ql-customer-pill-name">{customerFullName}</span>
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
                      setActiveTab("details");
                    }}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
                      <circle cx="12" cy="7" r="4" />
                    </svg>
                    <span>Personal Details</span>
                  </button>

                  <button
                    type="button"
                    className="ql-customer-dropdown-item"
                    onClick={() => {
                      setProfileDropdownOpen(false);
                      setActiveTab("tokens");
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
                      setActiveTab("notifications");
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
                      setActiveTab("security");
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
        </div>
      </header>

      {/* ── PROFILE MAIN CONTENT CONTAINER ───────────────────────────── */}
      <main className="ql-profile-page-main">
        {/* Page Heading & Back Bar */}
        <div className="ql-profile-page-header">
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
              <button
                type="button"
                onClick={() => navigate("/")}
                style={{
                  background: "transparent",
                  border: "none",
                  color: "#1665d8",
                  fontSize: "13.5px",
                  fontWeight: 600,
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                  padding: 0,
                }}
              >
                ← Back to Home
              </button>
            </div>
            <h1 className="ql-profile-heading-title">
              Customer Profile &amp; Account Details
            </h1>
            <p className="ql-profile-heading-sub">
              Manage your personal information, view active &amp; past queue tokens, and configure turn notifications.
            </p>
          </div>

          <button
            type="button"
            className="ql-btn-login"
            onClick={handleLogout}
            style={{ color: "#dc2626", borderColor: "#fecaca" }}
          >
            Sign Out
          </button>
        </div>

        {/* Profile Card Container */}
        <div className="ql-profile-page-card">
          {/* Top Hero Banner */}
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
                  title="Upload &amp; Crop Profile Photo"
                >
                  📷
                </button>
              </div>

              <div className="ql-profile-user-info">
                <h2 className="ql-profile-name">{profileData.name || customerFullName}</h2>
                <p className="ql-profile-email">
                  {[profileData.email, profileData.phone].filter(Boolean).join(" • ")}
                </p>
                <div className="ql-profile-meta-row">
                  <span className="ql-profile-verified-badge">
                    ● {currentUser ? "Verified Customer" : "Guest Profile"}
                  </span>
                  <span className="ql-profile-member-date">
                    Member since {profileData.memberSince}
                  </span>
                  {profileData.userId && (
                    <span style={{ fontSize: "12px", color: "rgba(255, 255, 255, 0.75)" }}>
                      • ID: #{profileData.userId}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Profile Quick Stats Strip */}
          <div className="ql-profile-stats-strip">
            <button
              type="button"
              className="ql-profile-stat-card"
              onClick={() => handleSelectTab("tokens")}
            >
              <span>Total Bookings</span>
              <strong>{allBookings.length}</strong>
            </button>
            <button
              type="button"
              className="ql-profile-stat-card"
              onClick={() => {
                setBookingFilter("active");
                handleSelectTab("tokens");
              }}
            >
              <span>Active in Queue</span>
              <strong style={{ color: "#1665d8" }}>{activeBookingsCount}</strong>
            </button>
            <button
              type="button"
              className="ql-profile-stat-card"
              onClick={() => {
                setBookingFilter("completed");
                handleSelectTab("tokens");
              }}
            >
              <span>Completed Visits</span>
              <strong style={{ color: "#059669" }}>{completedBookingsCount}</strong>
            </button>
            <div className="ql-profile-stat-card">
              <span>Saved Shops</span>
              <strong>{savedFavoritesCount}</strong>
            </div>
          </div>

          {/* Profile Navigation Tabs */}
          <div
            className="ql-profile-nav-tabs"
            onWheel={(e) => {
              if (e.deltaY !== 0 && e.currentTarget.scrollWidth > e.currentTarget.clientWidth) {
                e.currentTarget.scrollLeft += e.deltaY;
              }
            }}
            onMouseDown={(e) => {
              const el = e.currentTarget;
              if (e.button !== 0 || el.scrollWidth <= el.clientWidth) return;
              const startX = e.pageX;
              const startScroll = el.scrollLeft;
              let moved = false;
              const onMove = (ev) => {
                const dx = ev.pageX - startX;
                if (Math.abs(dx) > 5) moved = true;
                if (moved) el.scrollLeft = startScroll - dx;
              };
              const onUp = () => {
                window.removeEventListener("mousemove", onMove);
                window.removeEventListener("mouseup", onUp);
              };
              window.addEventListener("mousemove", onMove);
              window.addEventListener("mouseup", onUp);
            }}
          >
            <button
              type="button"
              className={`ql-profile-tab-button ${activeTab === "details" ? "active" : ""}`}
              onClick={() => handleSelectTab("details")}
            >
              <span>👤 Personal Details</span>
            </button>
            <button
              type="button"
              className={`ql-profile-tab-button ${activeTab === "tokens" ? "active" : ""}`}
              onClick={() => handleSelectTab("tokens")}
            >
              <span>🎟️ My Bookings &amp; Queue ({allBookings.length})</span>
            </button>
            <button
              type="button"
              className={`ql-profile-tab-button ${activeTab === "payments" ? "active" : ""}`}
              onClick={() => handleSelectTab("payments")}
            >
              <span>💳 Payments</span>
            </button>
            <button
              type="button"
              className={`ql-profile-tab-button ${activeTab === "notifications" ? "active" : ""}`}
              onClick={() => handleSelectTab("notifications")}
            >
              <span>🔔 Turn Alerts</span>
            </button>
            <button
              type="button"
              className={`ql-profile-tab-button ${activeTab === "security" ? "active" : ""}`}
              onClick={() => handleSelectTab("security")}
            >
              <span>🔒 Security &amp; Settings</span>
            </button>
          </div>

          {/* Tab Body */}
          <div className="ql-profile-tab-content-wrap">
            {/* TAB 1: Personal Details */}
            {activeTab === "details" && (
              <form onSubmit={handleSaveProfile} className="ql-profile-form-grid" style={{ maxWidth: "800px" }}>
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
                    disabled
                    style={{ background: "#f8fafc", color: "#64748b", cursor: "not-allowed" }}
                    title="Email address cannot be changed here."
                  />
                </div>

                <div>
                  <label className="ql-profile-field-label">Address / Location</label>
                  <input
                    type="text"
                    className="ql-profile-input"
                    value={profileData.address || profileData.location}
                    onChange={(e) =>
                      setProfileData((prev) => ({
                        ...prev,
                        location: e.target.value,
                        address: e.target.value,
                      }))
                    }
                    placeholder="Enter your address (e.g. Kolkata, West Bengal)"
                  />
                </div>

                <div>
                  <label className="ql-profile-field-label">Customer ID</label>
                  <input
                    type="text"
                    className="ql-profile-input"
                    value={profileData.userId ? `#${profileData.userId}` : "Assigned"}
                    disabled
                    style={{ background: "#f8fafc", color: "#64748b", cursor: "not-allowed" }}
                  />
                </div>

                <div>
                  <label className="ql-profile-field-label">Account Role</label>
                  <input
                    type="text"
                    className="ql-profile-input"
                    value={profileData.role || "Customer"}
                    disabled
                    style={{ background: "#f8fafc", color: "#64748b", cursor: "not-allowed" }}
                  />
                </div>

                <div>
                  <label className="ql-profile-field-label">Member Since</label>
                  <input
                    type="text"
                    className="ql-profile-input"
                    value={profileData.memberSince || "Recently"}
                    disabled
                    style={{ background: "#f8fafc", color: "#64748b", cursor: "not-allowed" }}
                  />
                </div>

                <div className="ql-profile-field-full" style={{ marginTop: "14px" }}>
                  <button
                    type="submit"
                    className="ql-btn-modal-submit"
                    style={{ padding: "12px 28px", fontSize: "14px" }}
                    disabled={isSavingProfile}
                  >
                    {isSavingProfile ? "Saving Changes..." : "Save Profile Changes"}
                  </button>
                </div>
              </form>
            )}

            {/* TAB 2: My Bookings & Queue */}
            {activeTab === "tokens" && (
              <div className="ql-profile-bookings-list" style={{ maxWidth: "920px" }}>
                {activeToken ? (
                  <div className="ql-profile-active-booking-card">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                      <span className="ql-booking-status-badge active">
                        ● Live Active Token ({activeToken.status || "Waiting"})
                      </span>
                      <span style={{ fontSize: "13.5px", fontWeight: 700, color: "#1665d8" }}>
                        Est. Wait:{" "}
                        {activeToken.estWait && activeToken.estWait !== "--"
                          ? activeToken.estWait
                          : activeToken.estWaitMins
                          ? `~${activeToken.estWaitMins} mins`
                          : "--"}
                      </span>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: "16px", flexWrap: "wrap" }}>
                      <div className="ql-profile-token-pill" style={{ background: "#ffffff", borderColor: "#1665d8", width: "68px", height: "68px", fontSize: "19px" }}>
                        {activeToken.tokenNumber}
                      </div>
                      <div style={{ flex: 1, minWidth: "220px" }}>
                        <h3 style={{ margin: "0 0 4px", fontSize: "19px", fontWeight: 800, color: "#0f172a" }}>
                          {activeToken.shopName}
                        </h3>
                        <p style={{ margin: 0, fontSize: "13px", color: "#475569" }}>
                          📍 {activeToken.location} • {activeToken.service}
                        </p>
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                            gap: "8px 14px",
                            marginTop: "10px",
                            padding: "10px 12px",
                            borderRadius: "10px",
                            background: "rgba(255, 255, 255, 0.78)",
                            border: "1px solid #dbeafe",
                            fontSize: "12.5px",
                          }}
                        >
                          <div>
                            <span style={{ color: "#64748b", display: "block", fontSize: "11px" }}>Staff / Specialist</span>
                            <strong style={{ color: "#0f172a" }}>
                              👤 {activeToken.staffName || "Any Available Staff"}
                            </strong>
                          </div>
                          <div>
                            <span style={{ color: "#64748b", display: "block", fontSize: "11px" }}>Counter</span>
                            <strong style={{ color: "#0f172a" }}>
                              🪑 {activeToken.counter || "Auto-allocates with staff"}
                            </strong>
                          </div>
                          <div>
                            <span style={{ color: "#64748b", display: "block", fontSize: "11px" }}>Date &amp; Time</span>
                            <strong style={{ color: "#0f172a" }}>
                              📅 {activeToken.date || "Today"}
                              {activeToken.timeSlot ? ` • 🕒 ${activeToken.timeSlot}` : ""}
                            </strong>
                          </div>
                          <div>
                            <span style={{ color: "#64748b", display: "block", fontSize: "11px" }}>Queue Status</span>
                            <strong style={{ color: "#1665d8" }}>
                              Serving: {activeToken.currentServing || "--"} • {activeToken.peopleAhead ?? 0} ahead
                            </strong>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="ql-profile-progress-wrap">
                      <div className="ql-profile-progress-track">
                        <div
                          className="ql-profile-progress-fill"
                          style={{ width: `${Math.min(100, Math.max(10, Number(activeToken.progressPct || 25)))}%` }}
                        />
                      </div>
                    </div>

                    <div className="ql-profile-active-actions">
                      <button
                        type="button"
                        className="ql-btn-view-qr"
                        onClick={() => openQrForToken(activeToken)}
                      >
                        📱 View Digital QR Pass
                      </button>
                      {activeToken.shopId && (
                        <button
                          type="button"
                          className="ql-profile-secondary-btn"
                          onClick={() => navigate(`/shop/${activeToken.shopId}`)}
                        >
                          🏪 Open Shop Page
                        </button>
                      )}
                      <button
                        type="button"
                        className="ql-btn-cancel-token"
                        style={{
                          background: "#fef2f2",
                          color: "#dc2626",
                          border: "1.5px solid #fecaca",
                        }}
                        onClick={() => openCancelModalFor(activeToken)}
                      >
                        Cancel Token
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    className="ql-profile-empty-token-box"
                    style={{
                      padding: "24px",
                      borderRadius: "14px",
                      background: "#f8fafc",
                      border: "1.5px dashed #cbd5e1",
                      textAlign: "center",
                      color: "#64748b",
                      fontSize: "14px",
                    }}
                  >
                    <p className="ql-profile-empty-token-title" style={{ margin: "0 0 12px", fontWeight: 600, color: "#0f172a" }}>
                      You don&apos;t have any active queue token right now.
                    </p>
                    <button
                      type="button"
                      className="ql-btn-book-slot"
                      style={{ maxWidth: "240px", margin: "0 auto" }}
                      onClick={() => navigate("/search")}
                    >
                      Find Shop &amp; Book Token →
                    </button>
                  </div>
                )}

                {/* History Toolbar: Filters + Search */}
                <div className="ql-profile-bookings-head">
                  <h3 className="ql-profile-bookings-title" style={{ fontSize: "17px", fontWeight: 800, color: "#0b192c", margin: 0 }}>
                    All Bookings &amp; History ({allBookings.length})
                  </h3>
                  <span style={{ fontSize: "12px", color: "#059669", fontWeight: 600 }}>
                    ● Auto-updating live
                  </span>
                </div>

                <div className="ql-profile-bookings-toolbar">
                  <div className="ql-profile-filter-pills">
                    {[
                      { id: "all", label: `All (${allBookings.length})` },
                      { id: "active", label: `Active (${activeBookingsCount})` },
                      { id: "completed", label: `Completed (${completedBookingsCount})` },
                      { id: "cancelled", label: `Cancelled (${cancelledBookingsCount})` },
                    ].map((pill) => (
                      <button
                        key={pill.id}
                        type="button"
                        className={`ql-profile-filter-pill ${bookingFilter === pill.id ? "active" : ""}`}
                        onClick={() => setBookingFilter(pill.id)}
                      >
                        {pill.label}
                      </button>
                    ))}
                  </div>

                  <div className="ql-profile-search-box">
                    <span aria-hidden="true">🔍</span>
                    <input
                      type="text"
                      placeholder="Search shop, service, or token #..."
                      value={bookingSearch}
                      onChange={(e) => setBookingSearch(e.target.value)}
                    />
                    {bookingSearch && (
                      <button type="button" onClick={() => setBookingSearch("")} aria-label="Clear search">
                        ✕
                      </button>
                    )}
                  </div>
                </div>

                {filteredBookings.length > 0 ? (
                  filteredBookings.map((item, idx) => {
                    const upper = String(item.status || "").toUpperCase();
                    const itemActive = isActiveTokenStatus(item.status);
                    const itemCancellable = itemActive && upper !== "SERVING";
                    const itemCompleted = upper === "COMPLETED";
                    return (
                      <div key={item.id ?? `${item.tokenNumber}-${idx}`} className="ql-profile-booking-card">
                        <div className="ql-profile-booking-left">
                          <div className="ql-profile-token-pill">{item.tokenNumber}</div>
                          <div className="ql-profile-booking-details">
                            <h4>{item.shopName}</h4>
                            <p>
                              <strong>{item.service}</strong>
                              {item.counter ? ` • 🪑 ${item.counter}` : ""}
                              {` • 👤 ${item.staffName || "Any Staff"}`}
                            </p>
                            <p style={{ marginTop: "3px" }}>
                              📅 {item.date || "Today"}
                              {item.timeSlot ? ` • 🕒 ${item.timeSlot}` : ""}
                              {item.location ? ` • 📍 ${item.location}` : ""}
                              {item.servicePrice !== null && item.servicePrice !== undefined
                                ? ` • Fee: ₹${Number(item.servicePrice).toLocaleString("en-IN")}`
                                : ""}
                            </p>
                          </div>
                        </div>

                        <div className="ql-profile-booking-right">
                          <span
                            className={`ql-booking-status-badge ${
                              itemCompleted ? "completed" : itemActive ? "active" : "cancelled"
                            }`}
                          >
                            ● {item.status}
                          </span>

                          <div className="ql-profile-card-actions">
                            {!String(item.status || "").toLowerCase().includes("cancel") &&
                              Number(item.servicePrice) > 0 && (
                                <PayTokenButton
                                  tokenId={item.id}
                                  amount={Math.round(Number(item.servicePrice) * 0.2 * 100) / 100}
                                  compact
                                  initialIsPaid={Boolean(item.isPaid || item.is_paid)}
                                  prefill={{
                                    name: profileData.name || customerFullName || "",
                                    email: profileData.email || customerEmail || "",
                                    phone: profileData.phone || "",
                                  }}
                                  onPaid={() => {
                                    setTokenHistory((prev) =>
                                      prev.map((t) =>
                                        String(t.id) === String(item.id)
                                          ? { ...t, isPaid: true, is_paid: true }
                                          : t
                                      )
                                    );
                                    if (activeToken && String(activeToken.id) === String(item.id)) {
                                      setActiveToken((prev) =>
                                        prev ? { ...prev, isPaid: true, is_paid: true } : prev
                                      );
                                    }
                                    showToast("Payment successful! Token marked as Paid.", "success");
                                    if (activeTab === "payments") loadPaymentHistory();
                                  }}
                                  onError={(msg) => showToast(msg, "error")}
                                />
                              )}
                            {!String(item.status || "").toLowerCase().includes("cancel") && (
                              <button
                                type="button"
                                className="ql-profile-mini-btn"
                                onClick={() => openQrForToken(item)}
                              >
                                📱 QR Pass
                              </button>
                            )}
                            {item.shopId && (
                              <button
                                type="button"
                                className="ql-profile-mini-btn"
                                onClick={() => navigate(`/shop/${item.shopId}`)}
                              >
                                {itemActive ? "🏪 Shop" : "↻ Book Again"}
                              </button>
                            )}
                            {itemCancellable && (
                              <button
                                type="button"
                                className="ql-profile-mini-btn danger"
                                onClick={() => openCancelModalFor(item)}
                              >
                                Cancel
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div
                    style={{
                      padding: "36px 20px",
                      borderRadius: "14px",
                      background: "#f8fafc",
                      border: "1px dashed #cbd5e1",
                      textAlign: "center",
                      color: "#64748b",
                    }}
                  >
                    <div style={{ fontSize: "28px", marginBottom: "8px" }}>🎟️</div>
                    <p style={{ margin: "0 0 6px", fontWeight: 700, color: "#0f172a", fontSize: "15px" }}>
                      {allBookings.length === 0 ? "No Bookings Yet" : "No Matching Bookings"}
                    </p>
                    <p style={{ margin: "0 0 14px", fontSize: "13px" }}>
                      {allBookings.length === 0
                        ? "Book a token at any nearby shop and track it here anytime."
                        : "Try clearing your search text or switching the filter tab."}
                    </p>
                    {allBookings.length === 0 && (
                      <button
                        type="button"
                        className="ql-btn-signup"
                        onClick={() => navigate("/search")}
                      >
                        Explore Shops →
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* TAB: Payments History */}
            {activeTab === "payments" && (() => {
              const formatMoney = (val) => {
                const n = Number(val);
                if (!Number.isFinite(n) || n <= 0) return "₹0";
                const isWhole = Math.abs(n - Math.round(n)) < 0.001;
                return `₹${n.toLocaleString("en-IN", {
                  minimumFractionDigits: isWhole ? 0 : 2,
                  maximumFractionDigits: isWhole ? 0 : 2,
                })}`;
              };

              const normalizedPayments = paymentHistory.map((p, idx) => {
                const rawStatus = String(p.status || p.payment_status || "PENDING").toUpperCase();
                const normTokenStr = String(p.token_str || "").trim().toUpperCase();
                const matchedBooking = allBookings.find((b) => {
                  const bId = b.id ?? b.token_id ?? b.rawToken?.token_id ?? b.rawToken?.id;
                  const bStr = String(b.tokenNumber || b.token_str || "").trim().toUpperCase();
                  if (p.token_id != null && bId != null && String(bId) === String(p.token_id)) return true;
                  if (normTokenStr && bStr && bStr === normTokenStr) {
                    if (!p.shop_name || !b.shopName) return true;
                    return String(b.shopName).trim().toLowerCase() === String(p.shop_name).trim().toLowerCase();
                  }
                  return false;
                });
                const bookingStatusUpper = String(matchedBooking?.status || "").toUpperCase();
                const bookingCancelled = Boolean(matchedBooking && bookingStatusUpper.includes("CANCEL"));
                const bookingInactive = Boolean(
                  matchedBooking && !isActiveTokenStatus(matchedBooking.status)
                );
                const createdMs = p.created_at ? new Date(p.created_at).getTime() : NaN;
                const isExpiredUnpaid =
                  Number.isFinite(createdMs) && Date.now() - createdMs > 15 * 60 * 1000;

                const isPaid = rawStatus === "PAID" || rawStatus === "CAPTURED" || rawStatus === "SUCCESS";
                const isCancelled =
                  !isPaid &&
                  (bookingCancelled ||
                    bookingInactive ||
                    isExpiredUnpaid ||
                    !p.razorpay_payment_id && (rawStatus === "FAILED" || rawStatus === "EXPIRED") ||
                    rawStatus.includes("CANCEL") ||
                    rawStatus === "FAILED" ||
                    rawStatus === "ERROR" ||
                    rawStatus === "EXPIRED");
                const isPending = !isPaid && !isCancelled;

                const statusLabel = isPaid ? "SUCCESS" : isCancelled ? "CANCELLED" : "PENDING";
                const amountInr =
                  p.amount_inr != null
                    ? Number(p.amount_inr)
                    : p.amount != null
                    ? Number(p.amount) / 100
                    : 0;
                const serviceFee = (() => {
                  const fromPay = Number(p.service_price ?? p.total_amount ?? p.total_fee);
                  if (Number.isFinite(fromPay) && fromPay > 0) return fromPay;
                  const fromBooking = Number(matchedBooking?.servicePrice);
                  if (Number.isFinite(fromBooking) && fromBooking > 0) return fromBooking;
                  return null;
                })();
                const dateLabel = p.created_at
                  ? new Date(p.created_at).toLocaleString("en-IN", {
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })
                  : "";
                return {
                  key: p.payment_id ?? p.id ?? p.order_id ?? idx,
                  raw: p,
                  rawStatus,
                  statusLabel,
                  isPaid,
                  isFailed: isCancelled,
                  isPending,
                  amountInr: Number.isFinite(amountInr) ? amountInr : 0,
                  serviceFee,
                  currency: p.currency || "INR",
                  shopName: p.shop_name || matchedBooking?.shopName || "QueueLess Booking",
                  itemName: p.item_name || matchedBooking?.service || "Queue Service",
                  tokenStr: p.token_str || matchedBooking?.tokenNumber || (p.token_id ? `#${p.token_id}` : ""),
                  paymentId: p.razorpay_payment_id || "",
                  orderId: p.order_id || "",
                  dateLabel,
                };
              });

              const paidRows = normalizedPayments.filter((x) => x.isPaid);
              const pendingRows = normalizedPayments.filter((x) => x.isPending);
              const cancelledRows = normalizedPayments.filter((x) => x.isFailed);
              const totalPaidInr = paidRows.reduce((sum, x) => sum + x.amountInr, 0);

              const visiblePayments = normalizedPayments.filter((x) => {
                if (paymentFilter === "paid") return x.isPaid;
                if (paymentFilter === "pending") return x.isPending;
                if (paymentFilter === "failed") return x.isFailed;
                return true;
              });

              const copyText = (val, label) => {
                if (!val) return;
                navigator.clipboard?.writeText(String(val)).then(
                  () => showToast(`${label} copied!`, "success"),
                  () => {}
                );
              };

              return (
              <div style={{ maxWidth: "920px" }}>
                <div className="ql-profile-bookings-head" style={{ marginBottom: "14px" }}>
                  <div>
                    <h3 className="ql-profile-bookings-title" style={{ fontSize: "17px", fontWeight: 800, color: "#0b192c", margin: 0 }}>
                      Payment History ({normalizedPayments.length})
                    </h3>
                    <div style={{ fontSize: "12px", color: "#64748b", marginTop: "2px" }}>
                      Verified Razorpay receipts &amp; 20% non-refundable advance records
                    </div>
                  </div>
                  <span style={{ fontSize: "12px", color: "#059669", fontWeight: 600 }}>
                    ● Auto-updating live
                  </span>
                </div>

                {/* Mini Summary Strip */}
                {normalizedPayments.length > 0 && (
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
                      gap: "12px",
                      marginBottom: "16px",
                    }}
                  >
                    <div className="ql-profile-stat-card" style={{ padding: "14px 16px" }}>
                      <span>Total Paid Online</span>
                      <strong style={{ color: "#16a34a" }}>{formatMoney(totalPaidInr)}</strong>
                    </div>
                    <div className="ql-profile-stat-card" style={{ padding: "14px 16px" }}>
                      <span>Success</span>
                      <strong style={{ color: "#16a34a" }}>{paidRows.length}</strong>
                    </div>
                    <div className="ql-profile-stat-card" style={{ padding: "14px 16px" }}>
                      <span>Pending</span>
                      <strong style={{ color: pendingRows.length > 0 ? "#d97706" : undefined }}>
                        {pendingRows.length}
                      </strong>
                    </div>
                    <div className="ql-profile-stat-card" style={{ padding: "14px 16px" }}>
                      <span>Cancelled</span>
                      <strong style={{ color: cancelledRows.length > 0 ? "#dc2626" : undefined }}>
                        {cancelledRows.length}
                      </strong>
                    </div>
                  </div>
                )}

                {/* Filter Pills */}
                <div className="ql-profile-filter-pills" style={{ marginBottom: "14px" }}>
                  {[
                    { id: "all", label: `All (${normalizedPayments.length})` },
                    { id: "paid", label: `Success (${paidRows.length})` },
                    { id: "pending", label: `Pending (${pendingRows.length})` },
                    { id: "failed", label: `Cancelled (${cancelledRows.length})` },
                  ].map((pill) => (
                    <button
                      key={pill.id}
                      type="button"
                      className={`ql-profile-filter-pill ${paymentFilter === pill.id ? "active" : ""}`}
                      onClick={() => setPaymentFilter(pill.id)}
                    >
                      {pill.label}
                    </button>
                  ))}
                </div>

                {paymentsError && (
                  <div
                    style={{
                      marginBottom: "14px",
                      padding: "12px 14px",
                      borderRadius: "10px",
                      background: "rgba(239, 68, 68, 0.1)",
                      border: "1px solid rgba(239, 68, 68, 0.3)",
                      color: "#dc2626",
                      fontSize: "13px",
                      fontWeight: 600,
                    }}
                  >
                    {paymentsError}
                  </div>
                )}

                {isPaymentsLoading && normalizedPayments.length === 0 ? (
                  <div className="ql-profile-empty-token-box" style={{ padding: "28px", borderRadius: "14px", background: "#f8fafc", border: "1px dashed #cbd5e1", textAlign: "center", color: "#64748b", fontSize: "14px" }}>
                    Loading payment history...
                  </div>
                ) : visiblePayments.length === 0 ? (
                  <div className="ql-profile-empty-token-box" style={{ padding: "32px 20px", borderRadius: "14px", background: "#f8fafc", border: "1px dashed #cbd5e1", textAlign: "center", color: "#64748b", fontSize: "14px" }}>
                    <p className="ql-profile-empty-token-title" style={{ margin: "0 0 8px", fontWeight: 600, color: "#0f172a" }}>
                      {normalizedPayments.length === 0 ? "No payments yet." : "No matching payments found."}
                    </p>
                    <p style={{ margin: 0, fontSize: "13px" }}>
                      {normalizedPayments.length === 0
                        ? "Paid queue bookings will appear here with your full Razorpay receipt details."
                        : "Try switching the filter pill above to see other payments."}
                    </p>
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                    {visiblePayments.map((item) => (
                      <div key={item.key} className="ql-profile-booking-card">
                        <div className="ql-profile-booking-left">
                          <div className="ql-profile-token-pill" style={{ minWidth: "70px", fontSize: "13.5px" }}>
                            {formatMoney(item.amountInr)}
                          </div>
                          <div className="ql-profile-booking-details">
                            <h4>{item.shopName}</h4>
                            <p>
                              <strong>{item.itemName}</strong>
                              {item.tokenStr ? ` • Token ${item.tokenStr}` : ""}
                              {item.serviceFee != null ? ` • Service Fee: ${formatMoney(item.serviceFee)}` : ""}
                            </p>
                            <p style={{ marginTop: "4px", fontSize: "12px", display: "flex", flexWrap: "wrap", gap: "8px" }}>
                              <span>Order Amount: <strong>{formatMoney(item.amountInr)}</strong></span>
                              {item.paymentId && <span>Payment ID: <code>{item.paymentId}</code></span>}
                              {!item.paymentId && item.orderId && <span>Order ID: <code>{item.orderId}</code></span>}
                              {item.dateLabel && <span>📅 {item.dateLabel}</span>}
                            </p>
                            <p style={{ marginTop: "3px", fontSize: "11.5px", color: "#d97706" }}>
                              20% non-refundable booking advance
                            </p>
                          </div>
                        </div>

                        <div className="ql-profile-booking-right">
                          <span
                            className={`ql-booking-status-badge ${
                              item.isPaid ? "completed" : item.isFailed ? "cancelled" : "pending"
                            }`}
                            style={
                              item.isPending
                                ? {
                                    background: "rgba(245, 158, 11, 0.14)",
                                    color: "#b45309",
                                    border: "1px solid rgba(245, 158, 11, 0.35)",
                                  }
                                : undefined
                            }
                          >
                            ● {item.statusLabel}
                          </span>
                          <div className="ql-profile-card-actions">
                            <button
                              type="button"
                              className="ql-profile-mini-btn"
                              onClick={() => setSelectedPaymentReceipt(item)}
                            >
                              Receipt Details
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Receipt Details Modal */}
                {selectedPaymentReceipt && (
                  <div
                    className="ql-modal-backdrop"
                    onClick={() => setSelectedPaymentReceipt(null)}
                    style={{
                      position: "fixed",
                      inset: 0,
                      zIndex: 1200,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      padding: "16px",
                      background: "rgba(2, 6, 23, 0.6)",
                    }}
                  >
                    <div
                      className="ql-modal-card"
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        width: "100%",
                        maxWidth: "460px",
                        borderRadius: "16px",
                        padding: "22px",
                        background: "#ffffff",
                        border: "1px solid #e2e8f0",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
                        <h3 className="ql-modal-title" style={{ margin: 0, fontSize: "17px", fontWeight: 800 }}>
                          Payment Receipt
                        </h3>
                        <button
                          type="button"
                          className="ql-profile-mini-btn"
                          onClick={() => setSelectedPaymentReceipt(null)}
                        >
                          Close
                        </button>
                      </div>

                      <div style={{ display: "flex", flexDirection: "column", gap: "10px", fontSize: "13px" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", gap: "10px" }}>
                          <span style={{ color: "#64748b" }}>Status</span>
                          <span
                            className={`ql-booking-status-badge ${selectedPaymentReceipt.isPaid ? "completed" : selectedPaymentReceipt.isFailed ? "cancelled" : "pending"}`}
                            style={
                              selectedPaymentReceipt.isPending
                                ? {
                                    background: "rgba(245, 158, 11, 0.14)",
                                    color: "#b45309",
                                    border: "1px solid rgba(245, 158, 11, 0.35)",
                                  }
                                : undefined
                            }
                          >
                            ● {selectedPaymentReceipt.statusLabel}
                          </span>
                        </div>
                        {selectedPaymentReceipt.serviceFee != null && (
                          <div style={{ display: "flex", justifyContent: "space-between", gap: "10px" }}>
                            <span style={{ color: "#64748b" }}>Total Service Fee</span>
                            <strong>{formatMoney(selectedPaymentReceipt.serviceFee)}</strong>
                          </div>
                        )}
                        <div style={{ display: "flex", justifyContent: "space-between", gap: "10px" }}>
                          <span style={{ color: "#64748b" }}>
                            {selectedPaymentReceipt.isPaid ? "Amount Paid (Advance)" : "Order Amount (Advance)"}
                          </span>
                          <strong>{formatMoney(selectedPaymentReceipt.amountInr)} ({selectedPaymentReceipt.currency})</strong>
                        </div>
                        <div style={{ display: "flex", justifyContent: "space-between", gap: "10px" }}>
                          <span style={{ color: "#64748b" }}>Shop</span>
                          <strong style={{ textAlign: "right" }}>{selectedPaymentReceipt.shopName}</strong>
                        </div>
                        <div style={{ display: "flex", justifyContent: "space-between", gap: "10px" }}>
                          <span style={{ color: "#64748b" }}>Service</span>
                          <strong style={{ textAlign: "right" }}>{selectedPaymentReceipt.itemName}</strong>
                        </div>
                        {selectedPaymentReceipt.tokenStr && (
                          <div style={{ display: "flex", justifyContent: "space-between", gap: "10px" }}>
                            <span style={{ color: "#64748b" }}>Token</span>
                            <strong>{selectedPaymentReceipt.tokenStr}</strong>
                          </div>
                        )}
                        {selectedPaymentReceipt.dateLabel && (
                          <div style={{ display: "flex", justifyContent: "space-between", gap: "10px" }}>
                            <span style={{ color: "#64748b" }}>Date &amp; Time</span>
                            <strong>{selectedPaymentReceipt.dateLabel}</strong>
                          </div>
                        )}
                        {selectedPaymentReceipt.paymentId && (
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", paddingTop: "8px", borderTop: "1px dashed #cbd5e1" }}>
                            <div>
                              <div style={{ fontSize: "11px", color: "#64748b" }}>Razorpay Payment ID</div>
                              <code style={{ fontSize: "12px" }}>{selectedPaymentReceipt.paymentId}</code>
                            </div>
                            <button
                              type="button"
                              className="ql-profile-mini-btn"
                              onClick={() => copyText(selectedPaymentReceipt.paymentId, "Payment ID")}
                            >
                              Copy
                            </button>
                          </div>
                        )}
                        {selectedPaymentReceipt.orderId && (
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                            <div>
                              <div style={{ fontSize: "11px", color: "#64748b" }}>Razorpay Order ID</div>
                              <code style={{ fontSize: "12px" }}>{selectedPaymentReceipt.orderId}</code>
                            </div>
                            <button
                              type="button"
                              className="ql-profile-mini-btn"
                              onClick={() => copyText(selectedPaymentReceipt.orderId, "Order ID")}
                            >
                              Copy
                            </button>
                          </div>
                        )}
                        <div style={{ marginTop: "6px", padding: "10px 12px", borderRadius: "10px", fontSize: "12px", background: "rgba(245, 158, 11, 0.12)", border: "1px solid rgba(251, 191, 36, 0.35)", color: "#b45309" }}>
                          Note: This 20% booking advance is non-refundable. Remaining 80% is paid at the shop counter.
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
              );
            })()}

            {/* TAB 3: Turn Alerts */}
            {activeTab === "notifications" && (
              <div className="ql-profile-notifications-list" style={{ maxWidth: "760px" }}>
                {(() => {
                  const isAllowedActive = pushStatus === "granted" && isPushSubscribed;
                  const isBlockedActive = pushStatus === "denied" || (pushStatus === "granted" && !isPushSubscribed);
                  return (
                    <div
                      className={`ql-profile-toggle-card ql-push-pref-card ${
                        isAllowedActive ? "is-allowed" : isBlockedActive ? "is-blocked" : "is-default"
                      }`}
                      style={{
                        cursor: "default",
                        gap: "14px",
                        flexWrap: "wrap",
                        borderColor: isAllowedActive ? "#bbf7d0" : isBlockedActive ? "#fecaca" : "#dbeafe",
                        background: isAllowedActive ? "#f0fdf4" : isBlockedActive ? "#fef2f2" : "#f8fbff",
                      }}
                    >
                      <div className="ql-profile-toggle-info" style={{ flex: 1, minWidth: "220px" }}>
                        <h4>🔔 Browser Push Notifications</h4>
                        <p>
                          {!isPushSupported()
                            ? "Your browser does not support Web Push notifications."
                            : isAllowedActive
                            ? "Push alerts are active for this device. You will get notified when your turn is near."
                            : pushStatus === "denied"
                            ? "Blocked in browser settings. Click Allow for instructions or keep it blocked."
                            : "Notifications are currently turned off for this device."}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={!isPushSupported() || isEnablingPush || isAllowedActive}
                        onClick={handleAllowNotifications}
                        style={{
                          height: "36px",
                          padding: "0 16px",
                          borderRadius: "9px",
                          fontSize: "13px",
                          fontWeight: 600,
                          cursor: !isPushSupported() || isEnablingPush || isAllowedActive ? "default" : "pointer",
                          whiteSpace: "nowrap",
                          flexShrink: 0,
                          border: isAllowedActive ? "1px solid #16a34a" : "1px solid #1665d8",
                          background: isAllowedActive ? "#16a34a" : "#1665d8",
                          color: "#ffffff",
                        }}
                      >
                        {isEnablingPush
                          ? "Enabling..."
                          : isAllowedActive
                          ? "✓ Allowed"
                          : "Allow Notifications"}
                      </button>
                    </div>
                  );
                })()}
              </div>
            )}

            {/* TAB 4: Security */}
            {activeTab === "security" && (
              <form onSubmit={handleChangePassword} style={{ display: "flex", flexDirection: "column", gap: "16px", maxWidth: "600px" }}>
                <div>
                  <label className="ql-profile-field-label">Current Password</label>
                  <div style={{ position: "relative" }}>
                    <input
                      type={showPass.current ? "text" : "password"}
                      className="ql-profile-input"
                      style={{ paddingRight: "42px" }}
                      placeholder="Enter current password"
                      value={passwordForm.current}
                      onChange={(e) => setPasswordForm((p) => ({ ...p, current: e.target.value }))}
                      required
                    />
                    <button
                      type="button"
                      aria-label={showPass.current ? "Hide current password" : "Show current password"}
                      onClick={() => setShowPass((s) => ({ ...s, current: !s.current }))}
                      style={{
                        position: "absolute",
                        right: "10px",
                        top: "50%",
                        transform: "translateY(-50%)",
                        border: "none",
                        background: "transparent",
                        color: "#64748b",
                        cursor: "pointer",
                        padding: "4px",
                        display: "inline-flex",
                      }}
                    >
                      {showPass.current ? (
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                          <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                          <line x1="1" y1="1" x2="23" y2="23" />
                        </svg>
                      ) : (
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                      )}
                    </button>
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "14px" }}>
                  <div>
                    <label className="ql-profile-field-label">New Password</label>
                    <div style={{ position: "relative" }}>
                      <input
                        type={showPass.newPass ? "text" : "password"}
                        className="ql-profile-input"
                        style={{ paddingRight: "42px" }}
                        placeholder="At least 6 characters"
                        value={passwordForm.newPass}
                        onChange={(e) => setPasswordForm((p) => ({ ...p, newPass: e.target.value }))}
                        required
                      />
                      <button
                        type="button"
                        aria-label={showPass.newPass ? "Hide new password" : "Show new password"}
                        onClick={() => setShowPass((s) => ({ ...s, newPass: !s.newPass }))}
                        style={{
                          position: "absolute",
                          right: "10px",
                          top: "50%",
                          transform: "translateY(-50%)",
                          border: "none",
                          background: "transparent",
                          color: "#64748b",
                          cursor: "pointer",
                          padding: "4px",
                          display: "inline-flex",
                        }}
                      >
                        {showPass.newPass ? (
                          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                            <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                            <line x1="1" y1="1" x2="23" y2="23" />
                          </svg>
                        ) : (
                          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                            <circle cx="12" cy="12" r="3" />
                          </svg>
                        )}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="ql-profile-field-label">Confirm New Password</label>
                    <div style={{ position: "relative" }}>
                      <input
                        type={showPass.confirmPass ? "text" : "password"}
                        className="ql-profile-input"
                        style={{ paddingRight: "42px" }}
                        placeholder="Repeat new password"
                        value={passwordForm.confirmPass}
                        onChange={(e) => setPasswordForm((p) => ({ ...p, confirmPass: e.target.value }))}
                        required
                      />
                      <button
                        type="button"
                        aria-label={showPass.confirmPass ? "Hide confirm password" : "Show confirm password"}
                        onClick={() => setShowPass((s) => ({ ...s, confirmPass: !s.confirmPass }))}
                        style={{
                          position: "absolute",
                          right: "10px",
                          top: "50%",
                          transform: "translateY(-50%)",
                          border: "none",
                          background: "transparent",
                          color: "#64748b",
                          cursor: "pointer",
                          padding: "4px",
                          display: "inline-flex",
                        }}
                      >
                        {showPass.confirmPass ? (
                          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                            <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                            <line x1="1" y1="1" x2="23" y2="23" />
                          </svg>
                        ) : (
                          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                            <circle cx="12" cy="12" r="3" />
                          </svg>
                        )}
                      </button>
                    </div>
                    {passwordForm.confirmPass.length > 0 && (
                      <div
                        style={{
                          marginTop: "6px",
                          fontSize: "12px",
                          fontWeight: 600,
                          color: passwordForm.newPass === passwordForm.confirmPass ? "#16a34a" : "#dc2626",
                        }}
                      >
                        {passwordForm.newPass === passwordForm.confirmPass
                          ? "✓ Passwords match"
                          : "Passwords do not match"}
                      </div>
                    )}
                  </div>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginTop: "14px" }}>
                  <button type="submit" className="ql-btn-modal-submit" style={{ padding: "11px 26px" }}>
                    Update Password
                  </button>

                  <button
                    type="button"
                    className="ql-btn-cancel-token"
                    style={{ borderColor: "#ef4444", color: "#dc2626", padding: "9px 20px" }}
                    onClick={handleLogout}
                  >
                    Sign Out of Account
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </main>

      {/* Hidden File Picker */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handlePhotoSelect}
        accept="image/*"
        style={{ display: "none" }}
      />

      {/* Image Crop Modal */}
      {cropModalOpen && (
        <AdminImageCropModal
          isOpen={cropModalOpen}
          imageSrc={cropImageSrc}
          onClose={() => setCropModalOpen(false)}
          onCropComplete={handleCropComplete}
          userName={profileData.name}
        />
      )}

      {/* QR Pass Modal */}
      {qrModalOpen && activeQrToken && (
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
                <h1 className="ql-qr-token-number">{activeQrToken.tokenNumber}</h1>
                <h4 className="ql-qr-shop-name">{activeQrToken.shopName}</h4>

                <div className="ql-qr-box">
                  <TokenQrCode token={activeQrToken} customer={profileData} />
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
                    <div style={{ fontWeight: 700, color: "#1665d8" }}>
                      {activeQrToken.tokenNumber}
                    </div>
                  </div>
                  <div>
                    <span style={{ color: "#64748b" }}>Now Serving:</span>
                    <div style={{ fontWeight: 700, color: "#0f172a" }}>
                      {activeQrToken.currentServing || "--"}
                    </div>
                  </div>
                  <div>
                    <span style={{ color: "#64748b" }}>People Ahead:</span>
                    <div style={{ fontWeight: 700, color: "#0f172a" }}>
                      {activeQrToken.peopleAhead ?? 0} ahead
                    </div>
                  </div>
                  <div>
                    <span style={{ color: "#64748b" }}>Est. Wait:</span>
                    <div style={{ fontWeight: 700, color: "#059669" }}>
                      {activeQrToken.estWait && activeQrToken.estWait !== "--"
                        ? activeQrToken.estWait
                        : activeQrToken.estWaitMins
                        ? `~${activeQrToken.estWaitMins} mins`
                        : "--"}
                    </div>
                  </div>
                  <div>
                    <span style={{ color: "#64748b" }}>Service:</span>
                    <div style={{ fontWeight: 700, color: "#0f172a" }}>
                      {activeQrToken.service || "General Service"}
                    </div>
                  </div>
                  <div>
                    <span style={{ color: "#64748b" }}>Counter:</span>
                    <div style={{ fontWeight: 700, color: "#0f172a" }}>
                      {activeQrToken.counter || "Counter #01"}
                    </div>
                  </div>
                  <div>
                    <span style={{ color: "#64748b" }}>Status:</span>
                    <div style={{ fontWeight: 700, color: "#1665d8" }}>
                      {activeQrToken.status || "Waiting"}
                    </div>
                  </div>
                  {activeQrToken.staffName && (
                    <div>
                      <span style={{ color: "#64748b" }}>Staff:</span>
                      <div style={{ fontWeight: 700, color: "#0f172a" }}>
                        {activeQrToken.staffName}
                      </div>
                    </div>
                  )}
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

      {/* Toast */}
      {toast.visible && (
        <div
          className="ql-toast"
          style={toast.type === "error" ? { borderLeftColor: "#dc2626" } : undefined}
        >
          <span>{toast.type === "success" ? "✅" : toast.type === "error" ? "❌" : "ℹ️"}</span>
          <span style={{ fontSize: "13.5px", fontWeight: 600 }}>{toast.message}</span>
        </div>
      )}
    </div>
  );
}

export default CustomerProfilePage;

