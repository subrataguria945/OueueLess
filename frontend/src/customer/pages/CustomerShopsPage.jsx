import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useNavigate } from "react-router";
import { useCustomer } from "../CustomerContext";
import { fetchActiveShopsByPincode, buildShopSearchSuggestions } from "../../shopUtils";
import { ShopAvatar } from "../../ShopAvatar";
import { CustomerShopsMap } from "../components/CustomerShopsMap";
import { LocationPermissionModal } from "../components/LocationPermissionModal";
import {
  InfiniteScrollSentinel,
  InfiniteScrollFooter,
} from "../../admin/components/InfiniteScrollTrigger";
import { useCustomerLocation } from "../useCustomerLocation";
import { getShopDistanceKm, formatDistanceLabel } from "../../locationUtils";
import "../components/ShopSearchSuggestions.css";

const PORTAL_SHOPS_BATCH_SIZE = 6;

export function CustomerShopsPage() {
  const navigate = useNavigate();
  const { shops, openBookModal, toggleFavoriteShop, favoriteShopIds } = useCustomer();

  const [activeCategory, setActiveCategory] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PORTAL_SHOPS_BATCH_SIZE);
  const [pincodeShopsResult, setPincodeShopsResult] = useState(null);
  const [showMap, setShowMap] = useState(false);
  const searchWrapRef = useRef(null);

  useEffect(() => {
    if (!suggestionsOpen) return undefined;
    const handleOutside = (e) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target)) {
        setSuggestionsOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === "Escape") setSuggestionsOpen(false);
    };
    document.addEventListener("click", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("click", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [suggestionsOpen]);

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
  } = useCustomerLocation({ autoDetect: true, watchPosition: true });

  const categories = [
    { id: "all", label: "All Categories" },
    { id: "health", label: "🏥 Clinics & Health" },
    { id: "salon", label: "💈 Salons & Spas" },
    { id: "dining", label: "🍽️ Cafés & Dining" },
    { id: "retail", label: "🛍️ Retail & Supermarkets" },
    { id: "bank", label: "🏦 Banking & Services" },
  ];

  useEffect(() => {
    const cleanPin = String(searchTerm || "").trim();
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
  }, [searchTerm]);

  const trimmedTerm = searchTerm.trim();
  const baseList =
    /^\d{6}$/.test(trimmedTerm) && pincodeShopsResult?.pincode === trimmedTerm
      ? pincodeShopsResult.shops
      : shops;

  const filteredShops = sortShopsByDistance(
    baseList.filter((shop) => {
      const q = trimmedTerm.toLowerCase();
      const matchesCat = activeCategory === "all" || shop.category === activeCategory;
      const matchesSearch =
        q === "" ||
        shop.name.toLowerCase().includes(q) ||
        shop.categoryLabel.toLowerCase().includes(q) ||
        shop.location.toLowerCase().includes(q) ||
        String(shop.pincode || "").toLowerCase().includes(q);
      return matchesCat && matchesSearch;
    })
  );

  const visibleShops = useMemo(
    () => filteredShops.slice(0, visibleCount),
    [filteredShops, visibleCount]
  );
  const hasMoreShops = visibleCount < filteredShops.length;

  const handleLoadMoreShops = useCallback(() => {
    setVisibleCount((prev) => Math.min(prev + PORTAL_SHOPS_BATCH_SIZE, filteredShops.length));
  }, [filteredShops.length]);

  const searchSuggestions = useMemo(
    () => buildShopSearchSuggestions(shops, searchTerm, 6, 4),
    [shops, searchTerm]
  );

  return (
    <div className="cst-content-body">
      <div
        style={{
          marginBottom: "20px",
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: "12px",
          flexWrap: "wrap",
        }}
      >
        <div>
          <h1 style={{ fontSize: "24px", fontWeight: 800, margin: "0 0 4px" }}>
            Explore Shops &amp; Book Tokens
          </h1>
          <p style={{ margin: 0, color: "var(--cst-text-muted)", fontSize: "14px" }}>
            Browse nearby locations on the map, view live queue counters, and secure your token in seconds.
          </p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          {userLocation && (
            <span className="cst-loc-chip">
              <span>📍 {userLocation.city || userLocation.label}</span>
              <button
                type="button"
                className="cst-loc-chip-clear"
                onClick={handleClearLocation}
                title="Clear location filter"
              >
                ✕
              </button>
            </span>
          )}
          <button
            type="button"
            className="cst-map-btn"
            onClick={handleDetectCurrentLocation}
            disabled={isLocating}
          >
            {isLocating ? "Detecting..." : "📍 Use Current Location"}
          </button>
          <button
            type="button"
            className="cst-map-btn cst-map-btn-primary"
            onClick={() => setShowMap(true)}
          >
            🗺️ View on Map
          </button>
        </div>
      </div>

      {locationError && (
        <div
          className="cst-loc-error"
          style={{
            marginBottom: "14px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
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
        onAllow={() => handleDetectCurrentLocation()}
        onUseApproximate={() => handleUseApproximateLocation()}
        onOpenMap={() => {
          dismissLocationModal();
          setShowMap(true);
        }}
        onClose={dismissLocationModal}
      />

      {/* Interactive Nearby Shops Map Modal */}
      <CustomerShopsMap
        isOpen={showMap}
        onClose={() => setShowMap(false)}
        shops={filteredShops}
        userLocation={userLocation}
        onDetectCurrentLocation={handleDetectCurrentLocation}
        onSetCustomLocation={handleSetCustomLocation}
        onClearLocation={handleClearLocation}
        onBookShop={(shop) => openBookModal(shop)}
        isLocating={isLocating}
        locationNotice={locationNotice}
        locationError={locationError}
      />

      {/* Search Input */}
      <div ref={searchWrapRef} className="cst-suggest-wrap" style={{ marginBottom: "16px", position: "relative" }}>
        <input
          type="text"
          placeholder="Search by shop name, service, or locality..."
          className="cst-shop-select-box"
          style={{ padding: "12px 16px", fontSize: "14px", borderRadius: "var(--cst-radius-lg)", width: "100%", boxSizing: "border-box" }}
          value={searchTerm}
          onClick={() => setSuggestionsOpen(true)}
          onChange={(e) => {
            setSearchTerm(e.target.value);
            setVisibleCount(PORTAL_SHOPS_BATCH_SIZE);
            setSuggestionsOpen(true);
          }}
        />

        {suggestionsOpen && (
          <div className="ql-suggest-dropdown" role="listbox" aria-label="Shop suggestions">
            {searchSuggestions.keywords.length > 0 && (
              <div className="ql-suggest-section">
                <div className="ql-suggest-section-title">Matching Services &amp; Areas</div>
                <div className="ql-suggest-keywords">
                  {searchSuggestions.keywords.map((kw) => (
                    <button
                      key={`${kw.kind}-${kw.label}`}
                      type="button"
                      className="ql-suggest-kw-chip"
                      onClick={() => {
                        setSearchTerm(kw.label);
                        setVisibleCount(PORTAL_SHOPS_BATCH_SIZE);
                        setSuggestionsOpen(false);
                      }}
                    >
                      <span>{kw.kind === "location" ? "📍" : kw.kind === "category" ? "🏷️" : "🔍"}</span>
                      <span>{kw.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="ql-suggest-section">
              <div className="ql-suggest-section-title">
                {searchTerm.trim() ? "Suggested Shops" : "Popular & Open Shops"}
              </div>
              {searchSuggestions.shops.length === 0 ? (
                <div className="ql-suggest-empty">
                  No matching shops found for &ldquo;{searchTerm.trim()}&rdquo;.
                </div>
              ) : (
                <div className="ql-suggest-list">
                  {searchSuggestions.shops.map((shop) => {
                    const distLabel = formatDistanceLabel(getShopDistanceKm(userLocation, shop));
                    const isOpen = shop.status === "open";
                    return (
                      <div
                        key={shop.id}
                        role="option"
                        className="ql-suggest-item"
                        onClick={() => {
                          setSuggestionsOpen(false);
                          navigate(`/shop/${shop.id}`, { state: { shop } });
                        }}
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

      {/* Category Filter Chips */}
      <div className="cst-category-chips">
        {categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            className={`cst-cat-chip ${activeCategory === cat.id ? "active" : ""}`}
            onClick={() => {
              setActiveCategory(cat.id);
              setVisibleCount(PORTAL_SHOPS_BATCH_SIZE);
            }}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {/* Shops Grid */}
      <div className="cst-shops-grid">
        {visibleShops.map((shop) => {
          const distKm = getShopDistanceKm(userLocation, shop);
          const distLabel = formatDistanceLabel(distKm);
          return (
          <div
            key={shop.id}
            className="cst-shop-card"
            style={{ cursor: "pointer" }}
            onClick={() => navigate(`/shop/${shop.id}`, { state: { shop } })}
          >
            <div className="cst-shop-card-head">
              <div className="cst-shop-badge-and-name">
                <ShopAvatar shop={shop} className="cst-shop-avatar-icon" />
                <div>
                  <h3 className="cst-shop-name">{shop.name}</h3>
                  <span className="cst-shop-category">{shop.categoryLabel}</span>
                </div>
              </div>
              <button
                type="button"
                className={`cst-btn-favorite ${favoriteShopIds.includes(shop.id) ? "active" : ""}`}
                onClick={(e) => {
                  e.stopPropagation();
                  toggleFavoriteShop(shop.id);
                }}
                title="Toggle Favorite"
              >
                ♥
              </button>
            </div>

            <div className="cst-shop-card-body">
              <div className="cst-shop-location">
                <span>📍</span>
                <span>{shop.location}</span>
                {distLabel && (
                  <span
                    style={{
                      marginLeft: "auto",
                      fontSize: "11.5px",
                      fontWeight: 700,
                      color: "var(--cst-primary)",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {distLabel}
                  </span>
                )}
              </div>

              {/* Live Queue Status Box */}
              <div className="cst-shop-queue-stats">
                <div>
                  <div className="cst-q-stat-label">Now Serving</div>
                  <div className="cst-q-stat-val" style={{ color: "var(--cst-primary)" }}>
                    {shop.currentServing}
                  </div>
                </div>
                <div>
                  <div className="cst-q-stat-label">In Line</div>
                  <div className="cst-q-stat-val">{shop.peopleInQueue}</div>
                </div>
                <div>
                  <div className="cst-q-stat-label">Est. Wait</div>
                  <div className="cst-q-stat-val" style={{ color: "var(--cst-green-text)" }}>
                    {shop.estWait}
                  </div>
                </div>
              </div>

              {/* Counters Info */}
              <div style={{ fontSize: "12px", color: "var(--cst-text-muted)" }}>
                Active Counters: <strong>{shop.counters?.length || 1}</strong>{shop.rating ? ` • Rating: ⭐ ${shop.rating}` : ""}
              </div>
            </div>

            <div className="cst-shop-card-footer">
              <button
                type="button"
                className="cst-btn-card-book"
                onClick={(e) => {
                  e.stopPropagation();
                  openBookModal(shop);
                }}
              >
                <span>Book Token Online</span>
                <span>→</span>
              </button>
            </div>
          </div>
          );
        })}
      </div>

      {filteredShops.length > 0 && (
        <>
          <InfiniteScrollSentinel
            hasMore={hasMoreShops}
            isLoadingMore={false}
            onLoadMore={handleLoadMoreShops}
            loadedCount={visibleShops.length}
            batchSize={PORTAL_SHOPS_BATCH_SIZE}
          />
          <InfiniteScrollFooter
            loadedCount={visibleShops.length}
            totalCount={filteredShops.length}
            hasMore={hasMoreShops}
            isLoadingMore={false}
            onLoadMore={handleLoadMoreShops}
            itemLabel="shops"
            batchSize={PORTAL_SHOPS_BATCH_SIZE}
          />
        </>
      )}

      {filteredShops.length === 0 && (
        <div
          style={{
            textAlign: "center",
            padding: "48px 20px",
            background: "var(--cst-surface)",
            borderRadius: "var(--cst-radius-xl)",
            border: "1px dashed var(--cst-border)",
            color: "var(--cst-text-muted)",
          }}
        >
          <h3>No shops matched your search</h3>
          <p>Try searching for a different keyword or select "All Categories".</p>
        </div>
      )}
    </div>
  );
}

