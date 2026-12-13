import React, { createContext, useContext, useState, useEffect } from "react";
import { useNavigate } from "react-router";
import { loadCachedCustomerShops, fetchCustomerShops } from "../shopUtils";
import { safeCacheJson, hasCustomerSession, clearCustomerSession } from "../apiClient";
import {
  fetchCustomerProfileFromApi,
  fetchCustomerBookingsFromApi,
  updateCustomerProfileInApi,
  bookCustomerTokenInApi,
  cancelCustomerTokenInApi,
  isActiveTokenStatus,
  loadCustomerAccountBookings,
  saveCustomerAccountBookings,
} from "./customerApi";

const CustomerContext = createContext(null);

export const useCustomer = () => {
  const ctx = useContext(CustomerContext);
  if (!ctx) {
    throw new Error("useCustomer must be used within a CustomerProvider");
  }
  return ctx;
};

export function CustomerProvider({ children }) {
  const navigate = useNavigate();

  // ── 1. Theme State (Light / Dark) ──────────────────────────────────
  const [theme, setTheme] = useState(() => {
    return localStorage.getItem("ql_customer_theme") || "light";
  });

  const toggleTheme = () => {
    const nextTheme = theme === "dark" ? "light" : "dark";
    setTheme(nextTheme);
    localStorage.setItem("ql_customer_theme", nextTheme);
  };

  // ── 2. Sidebar Mobile Drawer State ────────────────────────────────
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // ── 3. Customer Profile (Real authenticated user only, zero demo data) ─
  const [customerProfile, setCustomerProfile] = useState(() => {
<<<<<<< Updated upstream
    try {
      const stored = localStorage.getItem("user") || sessionStorage.getItem("user");
      if (stored) {
        const parsed = JSON.parse(stored);
        return {
          id: parsed.id || parsed.user_id || 101,
          name: parsed.name || parsed.username || "Customer User",
          email: parsed.email || "customer@queueless.com",
          phone: parsed.phone || "+91 98301 23456",
          avatarImg: parsed.avatar || parsed.avatarImg || null,
          role: "Verified Customer",
          memberSince: "Nov 2026",
        };
      }
    } catch {}
    return {
      id: 101,
      name: "Sujit Kumar",
      email: "sujit@gmail.com",
      phone: "+91 98301 23456",
      avatarImg: null,
      role: "Verified Customer",
      memberSince: "Nov 2026",
    };
  });

  const updateProfile = (updatedFields) => {
    setCustomerProfile((prev) => {
      const next = { ...prev, ...updatedFields };
=======
    if (hasCustomerSession()) {
>>>>>>> Stashed changes
      try {
        const stored = localStorage.getItem("user") || sessionStorage.getItem("user");
        if (stored) {
          const parsed = JSON.parse(stored);
          let memberSince = "Recently";
          if (parsed.joined_date) {
            try {
              const d = new Date(parsed.joined_date);
              if (!isNaN(d.getTime())) {
                memberSince = d.toLocaleDateString("en-US", { month: "short", year: "numeric" });
              }
            } catch {}
          }
          return {
            id: parsed.user_id || parsed.id || null,
            name: parsed.fullname || parsed.full_name || parsed.name || parsed.username || "",
            email: parsed.email || "",
            phone: parsed.phone || "",
            avatarImg: parsed.profile_image || parsed.avatar || parsed.avatarImg || localStorage.getItem("customerAvatar") || null,
            role: parsed.user_role || parsed.role || "Customer",
            memberSince,
          };
        }
      } catch {}
    }
    return {
      id: null,
      name: "",
      email: "",
      phone: "",
      avatarImg: null,
      role: "Customer",
      memberSince: "Recently",
    };
  });

  const updateProfile = async (updatedFields) => {
    try {
      await updateCustomerProfileInApi({
        fullname: updatedFields.name ?? updatedFields.fullname,
        phone: updatedFields.phone,
        address: updatedFields.address ?? updatedFields.location,
        profile_image: updatedFields.avatarImg ?? updatedFields.profile_image,
      });
      setCustomerProfile((prev) => ({ ...prev, ...updatedFields }));
      showToast("Profile details updated successfully!", "success");
    } catch (err) {
      showToast(err.message || "Failed to update profile details.", "error");
    }
  };

  // ── 4. Shops Data (Real registered shops from backend API, zero guessed coords) ──
  const [shops, setShops] = useState(() => loadCachedCustomerShops());

  useEffect(() => {
    let isMounted = true;
    try {
      localStorage.removeItem("ql_shop_coords_cache");
    } catch {
      // Ignore storage errors
    }

    const loadShops = async () => {
      try {
        const cleanList = await fetchCustomerShops();
        if (isMounted && Array.isArray(cleanList) && cleanList.length > 0) {
          setShops(cleanList);
          safeCacheJson("ql_shops", cleanList);
        }
      } catch (err) {
        console.warn("Could not load shops from backend API:", err);
      }
    };
    loadShops();
    const syncShops = () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      loadShops();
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

  // ── 5. Active Live Token Tracker State (Real only) ──────────────────
  const [activeToken, setActiveToken] = useState(() => {
    if (!hasCustomerSession()) return null;
    try {
      const saved = localStorage.getItem("activeToken");
      const parsed = saved ? JSON.parse(saved) : null;
      if (parsed && typeof parsed === "object") return parsed;
    } catch {}
    return loadCustomerAccountBookings().activeToken;
  });

  useEffect(() => {
    if (hasCustomerSession() && activeToken) {
      localStorage.setItem("activeToken", JSON.stringify(activeToken));
    } else {
      localStorage.removeItem("activeToken");
    }
  }, [activeToken]);

  // ── 6. Tokens History (Real activity only) ──────────────────────────
  const [tokensHistory, setTokensHistory] = useState(() => {
    if (!hasCustomerSession()) return [];
    try {
      const saved = localStorage.getItem("customer_token_history");
      const parsed = saved ? JSON.parse(saved) : [];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch {}
    return loadCustomerAccountBookings().history;
  });

  useEffect(() => {
    if (hasCustomerSession()) {
      localStorage.setItem("customer_token_history", JSON.stringify(tokensHistory));
      saveCustomerAccountBookings({ activeToken, history: tokensHistory });
    } else {
      localStorage.removeItem("customer_token_history");
    }
  }, [activeToken, tokensHistory]);

  // Sync customer profile & bookings from backend DB if APIs are available
  useEffect(() => {
    let active = true;
    if (!hasCustomerSession()) {
      return () => {
        active = false;
      };
    }

    const syncAccountData = async () => {
      const [profileRes, bookingsRes] = await Promise.all([
        fetchCustomerProfileFromApi(),
        fetchCustomerBookingsFromApi(),
      ]);
      if (!active) return;

      if (profileRes.supported && profileRes.profile) {
        setCustomerProfile((prev) => ({
          ...prev,
          id: profileRes.profile.userId ?? prev.id,
          name: profileRes.profile.name || prev.name,
          email: profileRes.profile.email || prev.email,
          phone: profileRes.profile.phone || prev.phone,
          avatarImg: profileRes.profile.avatar || prev.avatarImg,
          role: profileRes.profile.role || prev.role,
          memberSince: profileRes.profile.memberSince || prev.memberSince,
        }));
      }

      if (bookingsRes.supported) {
        setTokensHistory(bookingsRes.history);
        setActiveToken(bookingsRes.activeToken);
      }
    };

    syncAccountData();
    const syncVisible = () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      syncAccountData();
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

  // ── 7. Favorite Shops (User saved only) ─────────────────────────────
  const [favoriteShopIds, setFavoriteShopIds] = useState(() => {
    if (!hasCustomerSession()) return [];
    try {
      const saved = localStorage.getItem("customer_favorite_shops");
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {}
    return [];
  });

  useEffect(() => {
    if (hasCustomerSession()) {
      localStorage.setItem("customer_favorite_shops", JSON.stringify(favoriteShopIds));
    } else {
      localStorage.removeItem("customer_favorite_shops");
    }
  }, [favoriteShopIds]);

  const toggleFavoriteShop = (shopId) => {
    setFavoriteShopIds((prev) => {
      if (prev.includes(shopId)) {
        showToast("Removed shop from favorites", "info");
        return prev.filter((id) => id !== shopId);
      } else {
        showToast("Added shop to favorites!", "success");
        return [...prev, shopId];
      }
    });
  };

  // ── 8. Notification Center (Real notifications only) ────────────────
  const [notifications, setNotifications] = useState(() => {
    if (!hasCustomerSession()) return [];
    try {
      const saved = localStorage.getItem("customer_notifications");
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {}
    return [];
  });

  useEffect(() => {
    if (hasCustomerSession()) {
      localStorage.setItem("customer_notifications", JSON.stringify(notifications));
    } else {
      localStorage.removeItem("customer_notifications");
    }
  }, [notifications]);

  const unreadNotificationsCount = notifications.filter((n) => !n.read).length;

  const markNotificationsAsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  // ── 9. Toast Notification System ──────────────────────────────────
  const [toast, setToast] = useState({ message: "", type: "info", visible: false });

  const showToast = (message, type = "info") => {
    setToast({ message, type, visible: true });
    setTimeout(() => {
      setToast((prev) => ({ ...prev, visible: false }));
    }, 3500);
  };

  // ── 10. Modals Management ─────────────────────────────────────────
  const [bookModalOpen, setBookModalOpen] = useState(false);
  const [selectedShopForBooking, setSelectedShopForBooking] = useState(null);
  const [selectedDateForBooking, setSelectedDateForBooking] = useState(null);

  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [selectedTokenForQr, setSelectedTokenForQr] = useState(null);

  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [selectedTokenForCancel, setSelectedTokenForCancel] = useState(null);
  const [isCancellingToken, setIsCancellingToken] = useState(false);

  const openBookModal = (shop = null, date = null) => {
    const target = shop || shops[0] || null;
    if (!target) {
      showToast("No registered shops available to book right now.", "error");
      return;
    }
    setSelectedShopForBooking(target);
    setSelectedDateForBooking(date || new Date().toISOString().split("T")[0]);
    setBookModalOpen(true);
  };

  const openQrModal = (token = null) => {
    setSelectedTokenForQr(token || activeToken);
    setQrModalOpen(true);
  };

  const openCancelModal = (token = null) => {
    const target = token && typeof token === "object" ? token : activeToken;
    if (!target) return;
    setSelectedTokenForCancel(target);
    setCancelModalOpen(true);
  };

  // ── 11. Book Token Action ─────────────────────────────────────────
  const handleConfirmBooking = async ({ shopId, serviceId, service, counter, queueInfo }) => {
    const targetShop = shops.find((s) => s.id === Number(shopId)) || shops[0];
    if (!targetShop) {
      showToast("No registered shop selected.", "error");
      return;
    }

    try {
      const result = await bookCustomerTokenInApi({
        shop: targetShop,
        serviceId,
        service: service || targetShop.services?.[0] || "General Service",
      });

      if (!result.supported) {
        setBookModalOpen(false);
        showToast("Online booking API is not enabled on the server for this shop yet.", "info");
        return;
      }

      if (result.token) {
        const aheadFallback = Number(queueInfo?.waitingCount ?? targetShop.waitingCount ?? 0);
        const booked = {
          ...result.token,
          shopAddress: targetShop.location || result.token.shopAddress,
          counter: counter || result.token.counter,
          peopleAhead:
            result.token.peopleAhead && result.token.peopleAhead > 0
              ? result.token.peopleAhead
              : aheadFallback,
          currentServing:
            result.token.currentServing && result.token.currentServing !== "--"
              ? result.token.currentServing
              : queueInfo?.currentServing || targetShop.currentToken || "--",
          estWaitMins:
            result.token.estWaitMins ?? queueInfo?.estWaitMins ?? null,
        };
        setActiveToken(booked);
        setTokensHistory((prev) => [booked, ...prev]);
        openQrModal(booked);

        setNotifications((prev) => [
          {
            id: Date.now(),
            title: "New Token Booked!",
            message: `Token ${booked.tokenNumber} for ${targetShop.name} is confirmed (${booked.peopleAhead} ahead).`,
            time: "Just now",
            read: false,
            type: "success",
          },
          ...prev,
        ]);
      }

      setBookModalOpen(false);
      showToast(`Token ${result.token?.tokenNumber || ""} booked successfully!`, "success");

      const refreshed = await fetchCustomerBookingsFromApi();
      if (refreshed.supported) {
        setTokensHistory(refreshed.history);
        if (refreshed.activeToken) {
          setActiveToken(refreshed.activeToken);
        }
      }
    } catch (err) {
      showToast(err.message || "Could not book token.", "error");
    }
  };

  // ── 12. Cancel Active / Selected Token Action ─────────────────────
  const handleCancelActiveToken = async () => {
    const targetToken = selectedTokenForCancel || activeToken;
    if (!targetToken || isCancellingToken) return;
    const cancelledTokenNum = targetToken.tokenNumber;

    setIsCancellingToken(true);
    try {
      await cancelCustomerTokenInApi(targetToken.id);
    } catch (err) {
      setIsCancellingToken(false);
      showToast(err.message || "Could not cancel token.", "error");
      return;
    }

    const updatedHistory = tokensHistory.map((t) =>
      String(t.id) === String(targetToken.id)
        ? { ...t, status: "CANCELLED", estWait: "Cancelled" }
        : t
    );
    setTokensHistory(updatedHistory);

    if (activeToken && String(activeToken.id) === String(targetToken.id)) {
      const nextActive = updatedHistory.find((t) => isActiveTokenStatus(t?.status)) || null;
      setActiveToken(nextActive);
    }

    setCancelModalOpen(false);
    setSelectedTokenForCancel(null);
    setIsCancellingToken(false);
    showToast(`Token ${cancelledTokenNum} cancelled.`, "info");

    try {
      const refreshed = await fetchCustomerBookingsFromApi();
      if (refreshed.supported) {
        setTokensHistory(refreshed.history);
        setActiveToken(refreshed.activeToken || null);
      }
    } catch {
      // Keep optimistic cancelled state if refresh fails
    }
  };

  // ── 13. Logout Handler ────────────────────────────────────────────
  const handleLogout = () => {
    clearCustomerSession();
    setCustomerProfile({
      id: null,
      name: "",
      email: "",
      phone: "",
      avatarImg: null,
      role: "Customer",
      memberSince: "Recently",
    });
    setActiveToken(null);
    setTokensHistory([]);
    setFavoriteShopIds([]);
    setNotifications([]);
    showToast("Signed out successfully.", "info");
    navigate("/", { replace: true });
  };

  return (
    <CustomerContext.Provider
      value={{
        theme,
        toggleTheme,
        sidebarOpen,
        setSidebarOpen,
        customerProfile,
        updateProfile,
        shops,
        activeToken,
        tokensHistory,
        favoriteShopIds,
        toggleFavoriteShop,
        notifications,
        unreadNotificationsCount,
        markNotificationsAsRead,
        toast,
        showToast,
        bookModalOpen,
        setBookModalOpen,
        selectedShopForBooking,
        selectedDateForBooking,
        openBookModal,
        qrModalOpen,
        setQrModalOpen,
        selectedTokenForQr,
        openQrModal,
        cancelModalOpen,
        setCancelModalOpen,
        selectedTokenForCancel,
        isCancellingToken,
        openCancelModal,
        handleConfirmBooking,
        handleCancelActiveToken,
        handleLogout,
      }}
    >
      {children}
    </CustomerContext.Provider>
  );
}

