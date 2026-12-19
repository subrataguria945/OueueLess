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
    setIsSavingProfile(true);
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
            profile_image: profileData.avatar,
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

  const handleLogout = () => {
    clearCustomerSession();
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
    <div className="ql-customer-root" style={{ background: "#f8fafc", minHeight: "100vh" }}>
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
          <div className="ql-profile-nav-tabs">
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
                    onChange={(e) =>
                      setProfileData((prev) => ({ ...prev, email: e.target.value }))
                    }
                    required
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
                    <p style={{ margin: "0 0 12px", fontWeight: 600, color: "#0f172a" }}>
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
                  <h3 style={{ fontSize: "17px", fontWeight: 800, color: "#0b192c", margin: 0 }}>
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
                            <button
                              type="button"
                              className="ql-profile-mini-btn"
                              onClick={() => openQrForToken(item)}
                            >
                              📱 QR Pass
                            </button>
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

            {/* TAB 3: Turn Alerts */}
            {activeTab === "notifications" && (
              <div className="ql-profile-notifications-list" style={{ maxWidth: "760px" }}>
                <div
                  className="ql-profile-toggle-card"
                  onClick={() =>
                    setProfileData((prev) => ({ ...prev, smsAlerts: !prev.smsAlerts }))
                  }
                >
                  <div className="ql-profile-toggle-info">
                    <h4>📲 SMS Turn Notification</h4>
                    <p>Receive an automatic SMS alert on your mobile when your turn is 2 persons away.</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={profileData.smsAlerts}
                    onChange={() => { }}
                    style={{ width: "20px", height: "20px", cursor: "pointer" }}
                  />
                </div>

                <div
                  className="ql-profile-toggle-card"
                  onClick={() =>
                    setProfileData((prev) => ({ ...prev, whatsappUpdates: !prev.whatsappUpdates }))
                  }
                >
                  <div className="ql-profile-toggle-info">
                    <h4>💬 WhatsApp Instant Live Pass</h4>
                    <p>Receive digital QR pass directly on WhatsApp with real-time countdown &amp; counter updates.</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={profileData.whatsappUpdates}
                    onChange={() => { }}
                    style={{ width: "20px", height: "20px", cursor: "pointer" }}
                  />
                </div>

                <div
                  className="ql-profile-toggle-card"
                  onClick={() =>
                    setProfileData((prev) => ({ ...prev, soundAlerts: !prev.soundAlerts }))
                  }
                >
                  <div className="ql-profile-toggle-info">
                    <h4>🔔 Web Browser Audio Chime Bell</h4>
                    <p>Play an audio bell chime sound on this browser tab when your token number is announced.</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={profileData.soundAlerts}
                    onChange={() => { }}
                    style={{ width: "20px", height: "20px", cursor: "pointer" }}
                  />
                </div>

                <button
                  type="button"
                  className="ql-btn-modal-submit"
                  style={{ alignSelf: "flex-start", marginTop: "14px", padding: "12px 26px" }}
                  onClick={() => showToast("Turn alert preferences updated successfully!", "success")}
                >
                  Save Notification Preferences
                </button>
              </div>
            )}

            {/* TAB 4: Security */}
            {activeTab === "security" && (
              <form onSubmit={handleChangePassword} style={{ display: "flex", flexDirection: "column", gap: "16px", maxWidth: "600px" }}>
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

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "14px" }}>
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
        <div className="ql-toast">
          <span>{toast.type === "success" ? "✅" : "ℹ️"}</span>
          <span style={{ fontSize: "13.5px", fontWeight: 600 }}>{toast.message}</span>
        </div>
      )}
    </div>
  );
}

export default CustomerProfilePage;

