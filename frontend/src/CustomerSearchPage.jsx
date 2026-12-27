import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { formatName } from "./authRole";
import { ShopAvatar } from "./ShopAvatar";
import { QueueLessLoader } from "./components/QueueLessLoader";
import {
  loadCachedCustomerShops,
  fetchCustomerShops,
  fetchNearbyShops,
  searchCustomerShops,
  getShopCityLabel,
  getPreloadedCustomerShops,
  buildShopSearchSuggestions,
} from "./shopUtils";
import {
  safeCacheJson,
  hasCustomerSession,
  clearCustomerSession,
} from "./apiClient";
import { unsubscribeFromPushNotifications } from "./pushNotifications";
import { NotificationBell } from "./components/NotificationBell";
import { CustomerThemeToggle } from "./components/CustomerThemeToggle";
import { loadCustomerAccountBookings } from "./customer/customerApi";
import { CustomerShopsMap } from "./customer/components/CustomerShopsMap";
import { LocationPermissionModal } from "./customer/components/LocationPermissionModal";
import { TokenQrCode } from "./customer/components/TokenQrCode";
import { useCustomerLocation } from "./customer/useCustomerLocation";
import { getShopDistanceKm, formatDistanceLabel } from "./locationUtils";
import {
  InfiniteScrollSentinel,
  InfiniteScrollFooter,
} from "./admin/components/InfiniteScrollTrigger";
import "./CustomerHome.css";
import "./CustomerSearchPage.css";
import "./customer/components/ShopSearchSuggestions.css";

const QUICK_SEARCH_TAGS = ["Clinic", "Salon", "Bank", "Cafe", "Hospital", "Dental"];
const SCROLL_BATCH_SIZE = 10;

function parseWaitMinutes(estWait) {
  const num = Number(String(estWait || "").replace(/\D+/g, ""));
  return Number.isFinite(num) && num > 0 ? num : Number.MAX_SAFE_INTEGER;
}

export function CustomerSearchPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const searchInputRef = useRef(null);
  const searchSuggestWrapRef = useRef(null);

  const initialQuery = searchParams.get("q") || "";
  const initialLocation = searchParams.get("location") || "Select Location";
  const initialCategory = searchParams.get("category") || "all";
  const initialOpenOnly = searchParams.get("open") === "1";
  const initialSort = searchParams.get("sort") || "recommended";

  const [searchInput, setSearchInput] = useState(initialQuery);
  const [committedQuery, setCommittedQuery] = useState(initialQuery);
  const [selectedLocation, setSelectedLocation] = useState(initialLocation);
  const [activeCategory, setActiveCategory] = useState(initialCategory);
  const [openOnly, setOpenOnly] = useState(initialOpenOnly);
  const [sortBy, setSortBy] = useState(initialSort);
  const [visibleCount, setVisibleCount] = useState(SCROLL_BATCH_SIZE);
  const [locationDropdownOpen, setLocationDropdownOpen] = useState(false);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [activeSuggestionIdx, setActiveSuggestionIdx] = useState(-1);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showShopsMap, setShowShopsMap] = useState(false);

  const [currentUser, setCurrentUser] = useState(() => {
    if (!hasCustomerSession()) return null;
    try {
      const userStr = localStorage.getItem("user") || sessionStorage.getItem("user");
      return userStr ? JSON.parse(userStr) : null;
    } catch {
      return null;
    }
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
    autoDetect: true,
    watchPosition: Boolean(currentUser),
  });

  const [allShops, setAllShops] = useState(
    () => getPreloadedCustomerShops() || loadCachedCustomerShops()
  );
  const [searchResults, setSearchResults] = useState(null);
  const [isLoading, setIsLoading] = useState(false);

  // QR Modal State
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [activeToken] = useState(() => {
    if (!hasCustomerSession()) return null;
    try {
      const saved = localStorage.getItem("activeToken");
      return saved ? JSON.parse(saved) : loadCustomerAccountBookings().activeToken;
    } catch {
      return null;
    }
  });

  // Load baseline / nearby shops on mount & whenever customer lat/lng updates
  useEffect(() => {
    let active = true;
    const lat = userLocation?.lat;
    const lng = userLocation?.lng;
    const hasCoords = Number.isFinite(Number(lat)) && Number.isFinite(Number(lng));

    Promise.resolve().then(async () => {
      if (!active) return;
      if (allShops.length === 0) setIsLoading(true);
      try {
        const list = hasCoords
          ? (await fetchNearbyShops({ latitude: lat, longitude: lng, limit: 50 })) ||
          (await fetchCustomerShops())
          : await fetchCustomerShops();
        if (active && Array.isArray(list)) {
          setAllShops(list);
          if (list.length > 0) safeCacheJson("ql_shops", list);
        }
      } catch {
        // Keep cached shops on transient failure
      } finally {
        if (active) setIsLoading(false);
      }
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userLocation?.lat, userLocation?.lng]);

  // Live debounced search-as-you-type
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === committedQuery.trim()) return;
    const timer = setTimeout(() => {
      setCommittedQuery(trimmed);
    }, 280);
    return () => clearTimeout(timer);
  }, [searchInput, committedQuery]);

  // Sync URL query params whenever committed filters change
  useEffect(() => {
    const next = new URLSearchParams();
    if (committedQuery.trim()) next.set("q", committedQuery.trim());
    if (
      selectedLocation &&
      selectedLocation !== "Select Location" &&
      selectedLocation !== "All Locations"
    ) {
      next.set("location", selectedLocation);
    }
    if (activeCategory !== "all") next.set("category", activeCategory);
    if (openOnly) next.set("open", "1");
    if (sortBy !== "recommended") next.set("sort", sortBy);
    setSearchParams(next, { replace: true });
  }, [committedQuery, selectedLocation, activeCategory, openOnly, sortBy, setSearchParams]);

  // Execute live backend search when query or location filter changes
  useEffect(() => {
    const q = committedQuery.trim();
    const loc =
      selectedLocation === "Select Location" ||
        selectedLocation === "All Locations" ||
        selectedLocation === "Near Me" ||
        selectedLocation.startsWith("Near ")
        ? ""
        : selectedLocation.trim();

    let active = true;
    Promise.resolve().then(async () => {
      if (!active) return;
      if (!q && !loc) {
        setSearchResults(null);
        return;
      }

      setIsLoading(true);
      try {
        const isPincode = /^\d{6}$/.test(q);
        // Official GET /shops/search?location=...&search=... route
        let apiRes = await searchCustomerShops({
          location: isPincode ? q : loc,
          search: isPincode ? "" : q,
        });

        // If user typed a city/area in the search box without picking a location, retry with it as `location`
        if (active && Array.isArray(apiRes) && apiRes.length === 0 && q && !loc && !isPincode) {
          const locFallback = await searchCustomerShops({ location: q, search: "" });
          if (Array.isArray(locFallback) && locFallback.length > 0) {
            apiRes = locFallback;
          }
        }

        if (active && Array.isArray(apiRes)) {
          setSearchResults({ query: q, location: loc, list: apiRes });
        } else if (active) {
          setSearchResults(null);
        }
      } catch {
        if (active) setSearchResults(null);
      } finally {
        if (active) setIsLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [committedQuery, selectedLocation]);

  // Close location & suggestion dropdowns on outside click / Escape
  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (!e.target.closest(".ql-search-location-box")) {
        setLocationDropdownOpen(false);
      }
      if (searchSuggestWrapRef.current && !searchSuggestWrapRef.current.contains(e.target)) {
        setSuggestionsOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === "Escape") {
        setLocationDropdownOpen(false);
        setSuggestionsOpen(false);
      }
    };
    document.addEventListener("click", handleOutsideClick);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("click", handleOutsideClick);
      document.removeEventListener("keydown", handleEsc);
    };
  }, []);

  const locationsList = useMemo(() => {
    const cityMap = new Map();
    allShops.forEach((s) => {
      const city = getShopCityLabel(s);
      if (city && !cityMap.has(city.toLowerCase())) {
        cityMap.set(city.toLowerCase(), city);
      }
    });
    return [
      "All Locations",
      ...Array.from(cityMap.values()).sort((a, b) => a.localeCompare(b)),
    ];
  }, [allShops]);

  const categories = useMemo(() => {
    const catMap = new Map();
    allShops.forEach((s) => {
      const rawCat = String(s?.categoryLabel || s?.category || "").trim();
      if (rawCat && !catMap.has(rawCat.toLowerCase())) {
        catMap.set(rawCat.toLowerCase(), rawCat);
      }
    });
    return [
      { id: "all", label: "All Categories" },
      ...Array.from(catMap.entries()).map(([id, label]) => ({ id, label })),
    ];
  }, [allShops]);

  const filteredShops = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    const currentLoc =
      selectedLocation === "Select Location" ||
        selectedLocation === "All Locations" ||
        selectedLocation === "Near Me" ||
        selectedLocation.startsWith("Near ")
        ? ""
        : selectedLocation.trim();
    const useServerResults =
      searchResults &&
      Array.isArray(searchResults.list) &&
      searchResults.query.toLowerCase() === q &&
      searchResults.location === currentLoc;
    const baseList = useServerResults ? searchResults.list : allShops;
    const locFilter = String(selectedLocation || "").split(",")[0].toLowerCase().trim();

    const filtered = (baseList || []).filter((shop) => {
      if (!shop) return false;
      const sName = String(shop.name || "").toLowerCase();
      const sDesc = String(shop.description || shop.rawShop?.description || "").toLowerCase();
      const sCat = String(shop.category || "").toLowerCase();
      const sCatLabel = String(shop.categoryLabel || shop.category || "").toLowerCase();
      const sLoc = String(shop.location || shop.address || "").toLowerCase();
      const sPin = String(shop.pincode || shop.rawShop?.pincode || "").toLowerCase();
      const sServices = Array.isArray(shop.services)
        ? shop.services.join(" ").toLowerCase()
        : "";

      const matchesCat =
        activeCategory === "all" ||
        sCat === activeCategory ||
        sCatLabel === activeCategory;

      const matchesOpen = !openOnly || shop.status === "open";

      const matchesQuery =
        useServerResults ||
        !q ||
        sName.includes(q) ||
        sDesc.includes(q) ||
        sCatLabel.includes(q) ||
        sLoc.includes(q) ||
        sPin.includes(q) ||
        sServices.includes(q);

      const matchesLoc =
        selectedLocation === "Select Location" ||
        selectedLocation === "All Locations" ||
        selectedLocation === "Near Me" ||
        selectedLocation.startsWith("Near ") ||
        sLoc.includes(locFilter);

      return matchesCat && matchesOpen && matchesQuery && matchesLoc;
    });

    if (sortBy === "wait") {
      return [...filtered].sort(
        (a, b) => parseWaitMinutes(a.estWait) - parseWaitMinutes(b.estWait)
      );
    }
    if (sortBy === "line") {
      return [...filtered].sort(
        (a, b) => Number(a.peopleInQueue ?? 0) - Number(b.peopleInQueue ?? 0)
      );
    }
    if (sortBy === "name") {
      return [...filtered].sort((a, b) =>
        String(a.name || "").localeCompare(String(b.name || ""))
      );
    }
    return sortShopsByDistance(filtered);
  }, [
    searchResults,
    allShops,
    searchInput,
    selectedLocation,
    activeCategory,
    openOnly,
    sortBy,
    sortShopsByDistance,
  ]);

  const totalShopsCount = filteredShops.length;
  const visibleShops = useMemo(
    () => filteredShops.slice(0, visibleCount),
    [filteredShops, visibleCount]
  );
  const hasMore = visibleCount < totalShopsCount;

  const handleLoadMore = useCallback(() => {
    setVisibleCount((prev) => Math.min(prev + SCROLL_BATCH_SIZE, totalShopsCount));
  }, [totalShopsCount]);

  // Sync URL query params whenever committed filters change
  useEffect(() => {
    const next = new URLSearchParams();
    if (committedQuery.trim()) next.set("q", committedQuery.trim());
    if (
      selectedLocation &&
      selectedLocation !== "Select Location" &&
      selectedLocation !== "All Locations"
    ) {
      next.set("location", selectedLocation);
    }
    if (activeCategory !== "all") next.set("category", activeCategory);
    if (openOnly) next.set("open", "1");
    if (sortBy !== "recommended") next.set("sort", sortBy);
    setSearchParams(next, { replace: true });
  }, [committedQuery, selectedLocation, activeCategory, openOnly, sortBy, setSearchParams]);

  const searchSuggestions = useMemo(() => {
    const mergedMap = new Map();
    const serverList = Array.isArray(searchResults?.list) ? searchResults.list : [];
    [...serverList, ...allShops].forEach((s) => {
      if (!s) return;
      const key = String(s.id ?? s.name);
      if (!mergedMap.has(key)) mergedMap.set(key, s);
    });
    return buildShopSearchSuggestions(Array.from(mergedMap.values()), searchInput, 6, 4);
  }, [searchResults, allShops, searchInput]);

  const flatSuggestionEntries = useMemo(() => {
    const entries = [];
    searchSuggestions.keywords.forEach((kw) => entries.push({ type: "keyword", kw }));
    searchSuggestions.shops.forEach((shop) => entries.push({ type: "shop", shop }));
    return entries;
  }, [searchSuggestions]);

  const handleSelectKeywordSuggestion = (kwLabel) => {
    setVisibleCount(SCROLL_BATCH_SIZE);
    setSearchInput(kwLabel);
    setCommittedQuery(kwLabel);
    setSuggestionsOpen(false);
    setActiveSuggestionIdx(-1);
  };

  const handleSelectShopSuggestion = (shop) => {
    setSuggestionsOpen(false);
    setActiveSuggestionIdx(-1);
    navigate(`/shop/${shop.id}`, { state: { shop } });
  };

  const handleSearchSubmit = (e) => {
    if (e) e.preventDefault();
    setVisibleCount(SCROLL_BATCH_SIZE);
    setCommittedQuery(searchInput.trim());
    setSuggestionsOpen(false);
  };

  const handleSelectLocation = async (loc) => {
    setLocationDropdownOpen(false);
    setVisibleCount(SCROLL_BATCH_SIZE);
    if (loc === "__CURRENT__") {
      const detected = await handleDetectCurrentLocation();
      if (detected) {
        setSelectedLocation(detected.city ? `Near ${detected.city}` : "Near Me");
      }
      return;
    }
    if (loc === "__OPEN_MAP__") {
      setShowShopsMap(true);
      return;
    }
    if (loc === "All Locations") {
      handleClearLocation();
      setSelectedLocation("All Locations");
      return;
    }
    setSelectedLocation(loc);
  };

  const handleClearAllFilters = () => {
    setSearchInput("");
    setCommittedQuery("");
    setSelectedLocation("Select Location");
    setActiveCategory("all");
    setOpenOnly(false);
    setSortBy("recommended");
    setVisibleCount(SCROLL_BATCH_SIZE);
    setSearchResults(null);
    handleClearLocation();
  };

  const openBookModalForShop = (shop) => {
    const target = shop || filteredShops[0];
    if (!target) return;
    navigate(`/shop/${target.id}`, { state: { shop: target, scrollToBook: true } });
  };

  const customerName = currentUser
    ? formatName(currentUser.fullname || currentUser.name || currentUser.email?.split("@")[0] || "Customer")
    : "";
  const customerAvatar = currentUser
    ? currentUser.profile_image || currentUser.avatar || localStorage.getItem("customerAvatar") || null
    : null;

  const hasActiveFilters = Boolean(
    searchInput.trim() ||
    committedQuery.trim() ||
    (selectedLocation &&
      selectedLocation !== "Select Location" &&
      selectedLocation !== "All Locations") ||
    activeCategory !== "all" ||
    openOnly ||
    userLocation
  );

  return (
    <div className="ql-customer-root ql-sp-root">
      {/* Header */}
      <header className="ql-nav-header">
        <div className="ql-nav-container">
          <div className="ql-nav-brand" onClick={() => navigate("/")}>
            <svg className="ql-logo-svg" viewBox="0 0 40 40" fill="none">
              <circle cx="20" cy="20" r="18" fill="#1665D8" />
              <circle cx="20" cy="20" r="8.5" fill="#FFFFFF" />
              <path d="M26 26 L36 36" stroke="#1665D8" strokeWidth="6" strokeLinecap="round" />
            </svg>
            <span className="ql-brand-title">
              Queue<span className="ql-accent">Less</span>
            </span>
          </div>

          <nav>
            <ul className="ql-nav-links">
              <li>
                <button type="button" className="ql-nav-link" onClick={() => navigate("/")}>
                  Home
                </button>
              </li>
              <li>
                <button type="button" className="ql-nav-link active">
                  Find Shop
                </button>
              </li>
              {currentUser && (
                <li>
                  <button
                    type="button"
                    className="ql-nav-link"
                    onClick={() => navigate("/profile")}
                  >
                    My Profile
                  </button>
                </li>
              )}
            </ul>
          </nav>

          <div className="ql-nav-actions">
            <CustomerThemeToggle />
            {currentUser ? (
              <div className="ql-nav-user-cluster">
                <NotificationBell />
                {activeToken && (
                  <button
                    type="button"
                    className="ql-nav-token-btn"
                    onClick={() => setQrModalOpen(true)}
                  >
                    <span className="ql-nav-token-dot" />
                    <span className="ql-nav-token-text">Token {activeToken.tokenNumber}</span>
                    <span className="ql-nav-token-text-mobile">#{activeToken.tokenNumber}</span>
                  </button>
                )}
                <button
                  type="button"
                  className="ql-customer-pill"
                  onClick={() => navigate("/profile")}
                >
                  <div className="ql-customer-pill-avatar">
                    {customerAvatar ? (
                      <img src={customerAvatar} alt={customerName} />
                    ) : (
                      customerName.charAt(0).toUpperCase()
                    )}
                  </div>
                  <span className="ql-customer-pill-name">{customerName}</span>
                </button>
                <button
                  type="button"
                  className="ql-btn-login"
                  onClick={async () => {
                    await unsubscribeFromPushNotifications();
                    clearCustomerSession();
                    try {
                      sessionStorage.setItem("ql_intro_shown", "1");
                    } catch {
                      // Ignore storage errors
                    }
                    setCurrentUser(null);
                    navigate("/");
                  }}
                >
                  Logout
                </button>
              </div>
            ) : (
              <>
                <button type="button" className="ql-btn-login" onClick={() => navigate("/login")}>
                  Login
                </button>
                <button type="button" className="ql-btn-signup" onClick={() => navigate("/register")}>
                  Sign Up
                </button>
              </>
            )}

            <button
              type="button"
              className="ql-mobile-toggle"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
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

        {mobileMenuOpen && (
          <div className="ql-mobile-menu ql-sp-mobile-menu">
            <button
              type="button"
              className="ql-sp-mobile-item"
              onClick={() => {
                setMobileMenuOpen(false);
                navigate("/");
              }}
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                <polyline points="9 22 9 12 15 12 15 22" />
              </svg>
              <span>Home</span>
            </button>
            <button
              type="button"
              className="ql-sp-mobile-item active"
              onClick={() => setMobileMenuOpen(false)}
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <span>Find Shops</span>
            </button>
            {currentUser && (
              <button
                type="button"
                className="ql-sp-mobile-item"
                onClick={() => {
                  setMobileMenuOpen(false);
                  navigate("/profile");
                }}
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
                <span>My Profile</span>
              </button>
            )}
            <div className="ql-sp-mobile-footer">
              {currentUser ? (
                <button
                  type="button"
                  className="ql-sp-mobile-logout"
                  onClick={async () => {
                    await unsubscribeFromPushNotifications();
                    clearCustomerSession();
                    try {
                      sessionStorage.setItem("ql_intro_shown", "1");
                    } catch {
                      // Ignore storage errors
                    }
                    setCurrentUser(null);
                    setMobileMenuOpen(false);
                    navigate("/");
                  }}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                    <polyline points="16 17 21 12 16 7" />
                    <line x1="21" y1="12" x2="9" y2="12" />
                  </svg>
                  <span>Logout</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="ql-btn-login"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      navigate("/login");
                    }}
                  >
                    Login
                  </button>
                  <button
                    type="button"
                    className="ql-btn-signup"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      navigate("/register");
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

      {/* Dedicated Search Banner */}
      <section className="ql-sp-hero">
        <div className="ql-sp-container">
          <div className="ql-sp-top-row">
            <div className="ql-sp-breadcrumb">
              <button type="button" className="ql-sp-breadcrumb-link" onClick={() => navigate("/")}>
                Home
              </button>
              <span>/</span>
              <span>Search Shops</span>
            </div>

            <div className="ql-sp-action-pills">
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
                {isLocating ? "Detecting..." : "📍 Use Current Location"}
              </button>
              <button
                type="button"
                className="cst-map-btn cst-map-btn-primary"
                style={{ height: "34px", fontSize: "12.5px", borderRadius: "999px" }}
                onClick={() => setShowShopsMap(true)}
              >
                🗺️ View on Map
              </button>
            </div>
          </div>

          <h1 className="ql-sp-title">Search Shops &amp; Live Queues</h1>
          <p className="ql-sp-subtitle">
            Find clinics, salons, banks, and stores by name, service, city, or 6-digit pincode.
          </p>

          <form onSubmit={handleSearchSubmit} className="ql-search-card ql-sp-search-card">
            <div
              className="ql-search-location-box"
              onClick={() => setLocationDropdownOpen(!locationDropdownOpen)}
            >
              <svg className="ql-search-icon-pin" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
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
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#64748b" strokeWidth="2.4">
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
                    {isLocating ? "Detecting location..." : "📍 Use Current Location"}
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
                      className={`ql-search-location-option ${selectedLocation === loc || (selectedLocation === "Select Location" && loc === "All Locations") ? "selected" : ""}`}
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

            <div className="ql-search-divider" />

            <div
              ref={searchSuggestWrapRef}
              className="ql-search-input-box ql-sp-suggest-wrap"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#64748b" strokeWidth="2.2">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                ref={searchInputRef}
                type="text"
                autoFocus
                className="ql-search-input-field"
                placeholder="Search shop, service, or pincode..."
                value={searchInput}
                onClick={() => {
                  setLocationDropdownOpen(false);
                  setSuggestionsOpen(true);
                }}
                onChange={(e) => {
                  setVisibleCount(SCROLL_BATCH_SIZE);
                  setSearchInput(e.target.value);
                  setSuggestionsOpen(true);
                  setActiveSuggestionIdx(-1);
                }}
                onKeyDown={(e) => {
                  if (!suggestionsOpen || flatSuggestionEntries.length === 0) return;
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setActiveSuggestionIdx((prev) =>
                      prev < flatSuggestionEntries.length - 1 ? prev + 1 : 0
                    );
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setActiveSuggestionIdx((prev) =>
                      prev > 0 ? prev - 1 : flatSuggestionEntries.length - 1
                    );
                  } else if (e.key === "Enter" && activeSuggestionIdx >= 0) {
                    e.preventDefault();
                    const picked = flatSuggestionEntries[activeSuggestionIdx];
                    if (picked?.type === "keyword") {
                      handleSelectKeywordSuggestion(picked.kw.label);
                    } else if (picked?.type === "shop") {
                      handleSelectShopSuggestion(picked.shop);
                    }
                  }
                }}
              />
              {searchInput && (
                <button
                  type="button"
                  className="ql-search-clear-btn"
                  onClick={() => {
                    setVisibleCount(SCROLL_BATCH_SIZE);
                    setSearchInput("");
                    setCommittedQuery("");
                    setSuggestionsOpen(true);
                    searchInputRef.current?.focus();
                  }}
                  title="Clear search"
                >
                  ✕
                </button>
              )}

              {suggestionsOpen && (
                <div className="ql-suggest-dropdown" role="listbox" aria-label="Shop suggestions">
                  {searchSuggestions.keywords.length > 0 && (
                    <div className="ql-suggest-section">
                      <div className="ql-suggest-section-title">Matching Services &amp; Areas</div>
                      <div className="ql-suggest-keywords">
                        {searchSuggestions.keywords.map((kw, kIdx) => {
                          const isActive = activeSuggestionIdx === kIdx;
                          return (
                            <button
                              key={`${kw.kind}-${kw.label}`}
                              type="button"
                              className={`ql-suggest-kw-chip ${isActive ? "active" : ""}`}
                              onClick={() => handleSelectKeywordSuggestion(kw.label)}
                            >
                              <span>
                                {kw.kind === "location" ? "📍" : kw.kind === "category" ? "🏷️" : "🔍"}
                              </span>
                              <span>{kw.label}</span>
                              <span className="ql-suggest-kw-kind">{kw.kind}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="ql-suggest-section">
                    <div className="ql-suggest-section-title">
                      {searchInput.trim() ? "Suggested Shops" : "Popular & Open Shops"}
                    </div>

                    {searchSuggestions.shops.length === 0 ? (
                      <div className="ql-suggest-empty">
                        No matching shops found for &ldquo;{searchInput.trim()}&rdquo;.
                      </div>
                    ) : (
                      <div className="ql-suggest-list">
                        {searchSuggestions.shops.map((shop, sIdx) => {
                          const flatIdx = searchSuggestions.keywords.length + sIdx;
                          const isHighlighted = activeSuggestionIdx === flatIdx;
                          const distLabel = formatDistanceLabel(
                            shop.distanceKm ?? getShopDistanceKm(userLocation, shop)
                          );
                          const isOpen = shop.status === "open";
                          return (
                            <div
                              key={shop.id ?? `sug-${sIdx}`}
                              role="option"
                              aria-selected={isHighlighted}
                              className={`ql-suggest-item ${isHighlighted ? "highlighted" : ""}`}
                              onClick={() => handleSelectShopSuggestion(shop)}
                            >
                              <ShopAvatar shop={shop} className="ql-suggest-avatar" />
                              <div className="ql-suggest-info">
                                <div className="ql-suggest-name-row">
                                  <strong>{shop.name}</strong>
                                  <span className={`ql-suggest-status ${isOpen ? "open" : "closed"}`}>
                                    ● {isOpen ? "Open" : "Closed"}
                                  </span>
                                </div>
                                <div className="ql-suggest-sub">
                                  <span>{shop.location || shop.categoryLabel}</span>
                                  {shop._matchedHint && (
                                    <span className="ql-suggest-hint">• {shop._matchedHint}</span>
                                  )}
                                  {distLabel && <span className="ql-suggest-dist">• {distLabel}</span>}
                                </div>
                              </div>
                              <span className="ql-suggest-arrow" aria-hidden="true">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                  <polyline points="9 18 15 12 9 6" />
                                </svg>
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <button type="submit" className="ql-search-btn">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <span>Search</span>
            </button>
          </form>

          <div className="ql-sp-quick-row">
            <span className="ql-sp-quick-label">Popular:</span>
            {QUICK_SEARCH_TAGS.map((tag) => {
              const isTagActive = searchInput.trim().toLowerCase() === tag.toLowerCase();
              return (
                <button
                  key={tag}
                  type="button"
                  className={`ql-sp-quick-chip ${isTagActive ? "active" : ""}`}
                  onClick={() => {
                    const nextVal = isTagActive ? "" : tag;
                    setVisibleCount(SCROLL_BATCH_SIZE);
                    setSearchInput(nextVal);
                    setCommittedQuery(nextVal);
                  }}
                >
                  {tag}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Main Search Results Body */}
      <main className="ql-sp-container ql-sp-body">
        <div className="ql-sp-controls-bar">
          <div className="ql-sp-filter-left">
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className={`ql-cat-chip ${activeCategory === cat.id ? "active" : ""}`}
                onClick={() => {
                  setVisibleCount(SCROLL_BATCH_SIZE);
                  setActiveCategory(cat.id);
                }}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="ql-sp-filter-right">
            <button
              type="button"
              className={`ql-sp-toggle-chip ${openOnly ? "active" : ""}`}
              onClick={() => {
                setVisibleCount(SCROLL_BATCH_SIZE);
                setOpenOnly((prev) => !prev);
              }}
            >
              <span>{openOnly ? "● Open Now" : "○ Open Only"}</span>
            </button>

            <select
              className="ql-sp-sort-select"
              value={sortBy}
              onChange={(e) => {
                setVisibleCount(SCROLL_BATCH_SIZE);
                setSortBy(e.target.value);
              }}
              aria-label="Sort shops"
            >
              <option value="recommended">
                {userLocation ? "Sort: Nearest First" : "Sort: Recommended"}
              </option>
              <option value="wait">Sort: Shortest Wait</option>
              <option value="line">Sort: Least in Line</option>
              <option value="name">Sort: Name (A–Z)</option>
            </select>
          </div>
        </div>

        {/* Results Count + Active Filter Chips */}
        <div className="ql-sp-results-meta">
          <div>
            <span>
              {totalShopsCount > 0 ? (
                <>
                  Showing <strong>{visibleShops.length}</strong> of{" "}
                  <strong>{totalShopsCount}</strong>{" "}
                  {totalShopsCount === 1 ? "shop" : "shops"}
                </>
              ) : (
                <>
                  Showing <strong>0</strong> shops
                </>
              )}
            </span>
            {isLoading && <span className="ql-sp-sync-pill">Updating...</span>}
          </div>

          {hasActiveFilters && (
            <div className="ql-sp-active-chips">
              {searchInput.trim() && (
                <span className="ql-sp-active-chip">
                  <span>Query: {searchInput.trim()}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setVisibleCount(SCROLL_BATCH_SIZE);
                      setSearchInput("");
                      setCommittedQuery("");
                    }}
                  >
                    ✕
                  </button>
                </span>
              )}
              {selectedLocation !== "Select Location" && selectedLocation !== "All Locations" && (
                <span className="ql-sp-active-chip">
                  <span>📍 {selectedLocation}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setVisibleCount(SCROLL_BATCH_SIZE);
                      setSelectedLocation("Select Location");
                      handleClearLocation();
                    }}
                  >
                    ✕
                  </button>
                </span>
              )}
              {activeCategory !== "all" && (
                <span className="ql-sp-active-chip">
                  <span>{activeCategory}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setVisibleCount(SCROLL_BATCH_SIZE);
                      setActiveCategory("all");
                    }}
                  >
                    ✕
                  </button>
                </span>
              )}
              {openOnly && (
                <span className="ql-sp-active-chip">
                  <span>Open Only</span>
                  <button
                    type="button"
                    onClick={() => {
                      setVisibleCount(SCROLL_BATCH_SIZE);
                      setOpenOnly(false);
                    }}
                  >
                    ✕
                  </button>
                </span>
              )}
              <button type="button" className="ql-sp-clear-all" onClick={handleClearAllFilters}>
                Clear all
              </button>
            </div>
          )}
        </div>

        {locationError && (
          <div className="cst-loc-error" style={{ marginBottom: "16px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", flexWrap: "wrap" }}>
            <span>{locationError}</span>
            <button
              type="button"
              className="cst-map-btn"
              style={{ height: "30px", fontSize: "12px" }}
              onClick={() => setLocationModalOpen(true)}
            >
              Allow / Fix
            </button>
          </div>
        )}

        {/* Results Grid */}
        {isLoading && filteredShops.length === 0 ? (
          <QueueLessLoader
            title="Searching registered shops..."
            subtitle="Finding nearby clinics, salons, and service counters."
          />
        ) : filteredShops.length === 0 ? (
          <div
            style={{
              textAlign: "center",
              padding: "56px 20px",
              background: "#ffffff",
              borderRadius: "20px",
              border: "1.5px dashed #cbd5e1",
              color: "#64748b",
            }}
          >
            <div style={{ fontSize: "38px", marginBottom: "10px" }}>🔍</div>
            <h3 style={{ margin: "0 0 6px", fontSize: "18px", fontWeight: 800, color: "#0f172a" }}>
              No Matching Shops Found
            </h3>
            <p style={{ fontSize: "13.5px", maxWidth: "460px", margin: "0 auto 18px" }}>
              Try a different keyword, pincode, or clear your active location and category filters.
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                className="cst-map-btn cst-map-btn-primary"
                onClick={handleClearAllFilters}
              >
                Reset Search &amp; Filters
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="ql-shops-grid">
              {visibleShops.map((shop, idx) => {
                const distLabel = formatDistanceLabel(
                  shop.distanceKm ?? getShopDistanceKm(userLocation, shop)
                );
                return (
                  <div
                    key={shop.id ?? `sp-shop-${idx}`}
                    className="ql-shop-card"
                    style={{ cursor: "pointer" }}
                    onClick={() => navigate(`/shop/${shop.id}`, { state: { shop } })}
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
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#64748b" strokeWidth="2.2">
                          <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                          <circle cx="12" cy="10" r="3" />
                        </svg>
                        <span>{shop.location}</span>
                        {distLabel && (
                          <span style={{ marginLeft: "auto", fontSize: "11.5px", fontWeight: 700, color: "#1665d8", whiteSpace: "nowrap" }}>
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

                    <div className="ql-shop-card-footer ql-sp-card-actions">
                      <button
                        type="button"
                        className="ql-sp-btn-details"
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate(`/shop/${shop.id}`, { state: { shop } });
                        }}
                      >
                        Details
                      </button>
                      <button
                        type="button"
                        className="ql-btn-book-token"
                        onClick={(e) => {
                          e.stopPropagation();
                          openBookModalForShop(shop);
                        }}
                      >
                        <span>Book Token</span>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                          <line x1="5" y1="12" x2="19" y2="12" />
                          <polyline points="12 5 19 12 12 19" />
                        </svg>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <InfiniteScrollSentinel
              hasMore={hasMore}
              isLoadingMore={false}
              onLoadMore={handleLoadMore}
              loadedCount={visibleShops.length}
            />

            <InfiniteScrollFooter
              loadedCount={visibleShops.length}
              totalCount={totalShopsCount}
              hasMore={hasMore}
              isLoadingMore={false}
              onLoadMore={handleLoadMore}
              itemLabel="shops"
              className="ql-sp-infinite-footer"
            />
          </>
        )}
      </main>

      {/* Footer */}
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
              <span onClick={() => navigate("/")}>Home</span>
              <span onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>Top</span>
            </div>
          </div>
          <div className="ql-footer-bottom">
            <p>&copy; {new Date().getFullYear()} QueueLess Inc. All rights reserved.</p>
            <p>Skip the wait, save your time.</p>
          </div>
        </div>
      </footer>

      {/* Modals */}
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

      {qrModalOpen && activeToken && (
        <div className="ql-modal-backdrop" onClick={() => setQrModalOpen(false)}>
          <div className="ql-modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="ql-modal-header">
              <h3 className="ql-modal-title">Digital Queue Token Pass</h3>
              <button type="button" className="ql-modal-close-btn" onClick={() => setQrModalOpen(false)}>
                ✕
              </button>
            </div>
            <div className="ql-modal-body" style={{ alignItems: "center", textAlign: "center" }}>
              <TokenQrCode token={activeToken} />
              <div style={{ fontWeight: 800, fontSize: "20px", color: "#0f172a" }}>
                {activeToken.tokenNumber} — {activeToken.shopName}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default CustomerSearchPage;
