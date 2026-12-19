import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "./CustomerShopsMap.css";
import {
  searchPlaces,
  getShopDistanceKm,
  formatDistanceLabel,
  isValidLatLng,
} from "../../locationUtils";
import {
  MAP_STYLE_BUTTONS,
  attachTileLayerWithFallback,
  parseCoordinatesOrMapUrl,
  buildGoogleMapsDirectionsUrl,
} from "../../mapConfig";

const DEFAULT_CENTER = [22.5726, 88.3639];
const DEFAULT_ZOOM = 11;

function createUserLocationIcon() {
  return L.divIcon({
    className: "cst-map-pin-icon",
    iconSize: [24, 24],
    iconAnchor: [12, 12],
    html: `<div class="cst-user-pin-dot" title="Your location"></div>`,
  });
}

function createShopPinIcon(isOpen, isSelected = false) {
  const fill = isSelected ? "#1d4ed8" : isOpen ? "#059669" : "#64748b";
  const width = isSelected ? 36 : 30;
  const height = isSelected ? 45 : 38;
  return L.divIcon({
    className: `cst-map-pin-icon ${isSelected ? "is-selected" : ""}`,
    iconSize: [width, height],
    iconAnchor: [width / 2, height - 2],
    popupAnchor: [0, -(height - 4)],
    html: `
      <svg width="${width}" height="${height}" viewBox="0 0 32 40" fill="none" style="filter:drop-shadow(0 3px 6px rgba(15,23,42,0.38))">
        <path d="M16 0C7.163 0 0 7.163 0 16c0 11.045 14.2 22.8 14.805 23.295a1.9 1.9 0 0 0 2.39 0C17.8 38.8 32 27.045 32 16 32 7.163 24.837 0 16 0Z" fill="${fill}" stroke="#ffffff" stroke-width="1.5"/>
        <circle cx="16" cy="15" r="6" fill="#ffffff"/>
      </svg>
    `,
  });
}

function buildShopPopupNode(shop, distanceKm, onBook) {
  const wrap = document.createElement("div");
  wrap.className = "cst-popup-card";

  const title = document.createElement("h4");
  title.className = "cst-popup-title";
  title.textContent = shop.name || "Shop";
  wrap.appendChild(title);

  const sub = document.createElement("div");
  sub.className = "cst-popup-sub";
  sub.textContent = [shop.categoryLabel, shop.location].filter(Boolean).join(" • ");
  wrap.appendChild(sub);

  const meta = document.createElement("div");
  meta.className = "cst-popup-meta";

  const statusSpan = document.createElement("span");
  statusSpan.style.fontWeight = "700";
  statusSpan.style.color = shop.status === "open" ? "#059669" : "#64748b";
  statusSpan.textContent = shop.status === "open" ? "● Open" : "● Closed";
  meta.appendChild(statusSpan);

  const queueSpan = document.createElement("span");
  queueSpan.textContent = `In Line: ${shop.peopleInQueue ?? 0}`;
  meta.appendChild(queueSpan);

  const distLabel = formatDistanceLabel(distanceKm, { withAway: false });
  if (distLabel) {
    const distSpan = document.createElement("span");
    distSpan.style.fontWeight = "600";
    distSpan.style.color = "#1665d8";
    distSpan.textContent = distLabel;
    meta.appendChild(distSpan);
  }
  wrap.appendChild(meta);

  const actions = document.createElement("div");
  actions.className = "cst-popup-actions";

  if (onBook) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cst-popup-book-btn";
    btn.textContent = "Book Token →";
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      onBook(shop);
    });
    actions.appendChild(btn);
  }

  const dirUrl = buildGoogleMapsDirectionsUrl({
    latitude: shop.latitude,
    longitude: shop.longitude,
    address: shop.location,
    name: shop.name,
  });
  if (dirUrl) {
    const dirLink = document.createElement("a");
    dirLink.href = dirUrl;
    dirLink.target = "_blank";
    dirLink.rel = "noopener noreferrer";
    dirLink.className = "cst-popup-dir-btn";
    dirLink.textContent = "🧭 Directions";
    dirLink.addEventListener("click", (e) => e.stopPropagation());
    actions.appendChild(dirLink);
  }

  wrap.appendChild(actions);
  return wrap;
}

export function CustomerShopsMap({
  isOpen = false,
  onClose,
  shops = [],
  userLocation = null,
  onDetectCurrentLocation,
  onSetCustomLocation,
  onClearLocation,
  onBookShop,
  isLocating = false,
  locationNotice = "",
  locationError = "",
  height = "500px",
}) {
  const mapElRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const tileLayerRef = useRef(null);
  const userMarkerRef = useRef(null);
  const userRadiusRef = useRef(null);
  const shopsLayerRef = useRef(null);
  const markersByIdRef = useRef(new Map());
  const searchWrapRef = useRef(null);
  const onSetCustomRef = useRef(onSetCustomLocation);
  const onBookRef = useRef(onBookShop);
  const lastCenteredUserRef = useRef("");
  const hasFittedInitialBoundsRef = useRef(false);
  const skipNextAutocompleteRef = useRef(false);

  const [mapStyle, setMapStyle] = useState("streets");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [sidebarFilter, setSidebarFilter] = useState("all");
  const [selectedShopId, setSelectedShopId] = useState(null);
  const [searchText, setSearchText] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState([]);
  const [searchError, setSearchError] = useState("");

  useEffect(() => {
    onSetCustomRef.current = onSetCustomLocation;
  }, [onSetCustomLocation]);

  useEffect(() => {
    onBookRef.current = onBookShop;
  }, [onBookShop]);

  const mappableShops = useMemo(
    () =>
      (shops || []).filter((s) => s && isValidLatLng(s.latitude, s.longitude)),
    [shops]
  );

  const openShopsCount = useMemo(
    () => (shops || []).filter((s) => s?.status === "open").length,
    [shops]
  );

  const sidebarShops = useMemo(() => {
    if (sidebarFilter === "open") {
      return (shops || []).filter((s) => s?.status === "open");
    }
    if (sidebarFilter === "pinned") {
      return mappableShops;
    }
    return shops || [];
  }, [shops, mappableShops, sidebarFilter]);

  const selectedShop = useMemo(
    () => (shops || []).find((s) => s?.id === selectedShopId) || null,
    [shops, selectedShopId]
  );

  // Initialize Leaflet map when modal opens
  useEffect(() => {
    if (!isOpen) return;
    const container = mapElRef.current;
    if (!container || mapInstanceRef.current) return;
    const markersMap = markersByIdRef.current;

    const hasUserCoords = isValidLatLng(userLocation?.lat, userLocation?.lng);
    const map = L.map(container, {
      center: hasUserCoords ? [userLocation.lat, userLocation.lng] : DEFAULT_CENTER,
      zoom: hasUserCoords ? 14 : DEFAULT_ZOOM,
      zoomControl: true,
      scrollWheelZoom: true,
      maxZoom: 20,
    });

    attachTileLayerWithFallback(L, map, tileLayerRef, "streets", (fallbackKey) => {
      setMapStyle(fallbackKey);
    });
    L.control.scale({ imperial: false, position: "bottomright" }).addTo(map);
    shopsLayerRef.current = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;

    map.on("click", (ev) => {
      const nextLat = Number(ev.latlng.lat.toFixed(6));
      const nextLng = Number(ev.latlng.lng.toFixed(6));
      onSetCustomRef.current?.(nextLat, nextLng);
    });

    const timer = setTimeout(() => map.invalidateSize(), 160);
    let resizeObserver = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => map.invalidateSize());
      resizeObserver.observe(container);
    }

    return () => {
      clearTimeout(timer);
      resizeObserver?.disconnect();
      map.remove();
      mapInstanceRef.current = null;
      tileLayerRef.current = null;
      userMarkerRef.current = null;
      userRadiusRef.current = null;
      shopsLayerRef.current = null;
      markersMap.clear();
      hasFittedInitialBoundsRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Escape exits fullscreen first, then closes modal
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        if (isFullscreen) {
          setIsFullscreen(false);
        } else {
          onClose?.();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, isFullscreen, onClose]);

  // Recalculate map size on fullscreen toggle
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const timer = setTimeout(() => map.invalidateSize(), 140);
    return () => clearTimeout(timer);
  }, [isFullscreen]);

  // Switch tile provider
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    attachTileLayerWithFallback(L, map, tileLayerRef, mapStyle, (fallbackKey) => {
      setMapStyle(fallbackKey);
    });
  }, [mapStyle]);

  // Sync user pin marker & radius halo
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (!isValidLatLng(userLocation?.lat, userLocation?.lng)) {
      if (userMarkerRef.current) {
        map.removeLayer(userMarkerRef.current);
        userMarkerRef.current = null;
      }
      if (userRadiusRef.current) {
        map.removeLayer(userRadiusRef.current);
        userRadiusRef.current = null;
      }
      lastCenteredUserRef.current = "";
      return;
    }

    const coords = [Number(userLocation.lat), Number(userLocation.lng)];
    if (userMarkerRef.current) {
      userMarkerRef.current.setLatLng(coords);
    } else {
      const marker = L.marker(coords, {
        draggable: true,
        icon: createUserLocationIcon(),
        zIndexOffset: 500,
      }).addTo(map);
      marker.bindTooltip("Your location (drag to move)", { direction: "top" });
      marker.on("dragend", () => {
        const pos = marker.getLatLng();
        const nextLat = Number(pos.lat.toFixed(6));
        const nextLng = Number(pos.lng.toFixed(6));
        lastCenteredUserRef.current = `${nextLat},${nextLng}`;
        onSetCustomRef.current?.(nextLat, nextLng);
      });
      userMarkerRef.current = marker;
    }

    if (userRadiusRef.current) {
      userRadiusRef.current.setLatLng(coords);
    } else {
      userRadiusRef.current = L.circle(coords, {
        radius: 1500,
        color: "#2563eb",
        weight: 1.2,
        opacity: 0.45,
        fillColor: "#3b82f6",
        fillOpacity: 0.08,
        interactive: false,
      }).addTo(map);
    }

    const key = `${userLocation.lat},${userLocation.lng}`;
    if (key !== lastCenteredUserRef.current) {
      lastCenteredUserRef.current = key;
      map.flyTo(coords, Math.max(map.getZoom(), 14), { duration: 0.65 });
    }
  }, [userLocation]);

  // Render shop pins cleanly without thrashing markers on selection change
  useEffect(() => {
    if (!isOpen) return;
    const map = mapInstanceRef.current;
    const group = shopsLayerRef.current;
    if (!map || !group) return;

    group.clearLayers();
    markersByIdRef.current.clear();
    const bounds = [];

    mappableShops.forEach((shop) => {
      const lat = Number(shop.latitude);
      const lng = Number(shop.longitude);
      bounds.push([lat, lng]);

      const dist = getShopDistanceKm(userLocation, shop);
      const marker = L.marker([lat, lng], {
        icon: createShopPinIcon(shop.status === "open", false),
      }).addTo(group);

      marker.bindTooltip(shop.name || "Shop", { direction: "top", offset: [0, -28] });
      marker.bindPopup(() =>
        buildShopPopupNode(shop, dist, (selected) => {
          onClose?.();
          onBookRef.current?.(selected);
        })
      );
      marker.on("click", () => {
        setSelectedShopId(shop.id);
      });

      markersByIdRef.current.set(shop.id, { marker, shop });
    });

    if (!userLocation && bounds.length > 0 && !hasFittedInitialBoundsRef.current) {
      hasFittedInitialBoundsRef.current = true;
      if (bounds.length === 1) {
        map.setView(bounds[0], 15);
      } else {
        map.fitBounds(bounds, { padding: [44, 44], maxZoom: 15 });
      }
    }
  }, [isOpen, mappableShops, userLocation, onClose]);

  // Highlight active shop marker icon in-place
  useEffect(() => {
    markersByIdRef.current.forEach(({ marker, shop }, id) => {
      const isSelected = id === selectedShopId;
      marker.setIcon(createShopPinIcon(shop.status === "open", isSelected));
      marker.setZIndexOffset(isSelected ? 400 : 0);
    });
  }, [selectedShopId]);

  // Close search dropdown on outside click
  useEffect(() => {
    if (searchResults.length === 0) return;
    const handleOutside = (e) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target)) {
        setSearchResults([]);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [searchResults.length]);

  const runPlaceSearch = useCallback(
    async (rawQuery, { allowDirectJump = false } = {}) => {
      const q = String(rawQuery || "").trim();
      if (!q) return;

      const parsedCoords = parseCoordinatesOrMapUrl(q);
      if (parsedCoords) {
        if (allowDirectJump) {
          setSearchResults([]);
          setSearchError("");
          onSetCustomRef.current?.(parsedCoords.lat, parsedCoords.lng);
          mapInstanceRef.current?.flyTo([parsedCoords.lat, parsedCoords.lng], 15, { duration: 0.65 });
        }
        return;
      }

      setIsSearching(true);
      setSearchError("");
      try {
        const list = await searchPlaces(q, userLocation);
        if (list.length === 0) {
          setSearchError("No matching place found. Try street, landmark, city, pincode, or lat, lng.");
          setSearchResults([]);
        } else {
          setSearchResults(list);
        }
      } catch {
        setSearchError("Unable to search location right now.");
        setSearchResults([]);
      } finally {
        setIsSearching(false);
      }
    },
    [userLocation]
  );

  // Debounced live autocomplete while typing
  useEffect(() => {
    if (!isOpen) return;
    if (skipNextAutocompleteRef.current) {
      skipNextAutocompleteRef.current = false;
      return;
    }
    const q = searchText.trim();
    if (q.length < 3 || parseCoordinatesOrMapUrl(q)) {
      return;
    }
    const timer = setTimeout(() => {
      runPlaceSearch(q, { allowDirectJump: false });
    }, 380);
    return () => clearTimeout(timer);
  }, [isOpen, searchText, runPlaceSearch]);

  const handleSelectSearchResult = (item) => {
    const nextLat = Number(Number(item.lat).toFixed(6));
    const nextLng = Number(Number(item.lon).toFixed(6));
    if (!Number.isFinite(nextLat) || !Number.isFinite(nextLng)) return;

    skipNextAutocompleteRef.current = true;
    setSearchResults([]);
    setSearchError("");
    setSearchText(item.display_name || "");
    onSetCustomLocation?.(nextLat, nextLng);
  };

  const handleFocusShop = (shop) => {
    if (!shop) return;
    setSelectedShopId(shop.id);
    const entry = markersByIdRef.current.get(shop.id);
    const map = mapInstanceRef.current;
    if (entry && map) {
      const lat = Number(shop.latitude);
      const lng = Number(shop.longitude);
      map.flyTo([lat, lng], Math.max(map.getZoom(), 16), { duration: 0.6 });
      setTimeout(() => {
        entry.marker.openPopup();
      }, 280);
    }
  };

  const handleFitAllPins = () => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const pts = mappableShops.map((s) => [Number(s.latitude), Number(s.longitude)]);
    if (isValidLatLng(userLocation?.lat, userLocation?.lng)) {
      pts.push([Number(userLocation.lat), Number(userLocation.lng)]);
    }
    if (pts.length === 0) return;
    if (pts.length === 1) {
      map.flyTo(pts[0], 15, { duration: 0.5 });
    } else {
      map.fitBounds(pts, { padding: [46, 46], maxZoom: 15 });
    }
  };

  const handleCenterOnUser = () => {
    const map = mapInstanceRef.current;
    if (!map || !userLocation) return;
    map.flyTo([userLocation.lat, userLocation.lng], 15, { duration: 0.5 });
  };

  if (!isOpen) return null;

  const selectedShopDist = selectedShop
    ? formatDistanceLabel(getShopDistanceKm(userLocation, selectedShop))
    : null;
  const selectedDirectionsUrl = selectedShop
    ? buildGoogleMapsDirectionsUrl({
        latitude: selectedShop.latitude,
        longitude: selectedShop.longitude,
        address: selectedShop.location,
        name: selectedShop.name,
      })
    : "";

  return (
    <div className="cst-map-modal-backdrop" onClick={() => onClose?.()}>
      <div
        className={`cst-map-modal-dialog ${isFullscreen ? "is-expanded" : ""}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="cst-map-modal-header">
          <div>
            <h3 className="cst-map-modal-title">Explore Shops on Interactive Map</h3>
            <p className="cst-map-modal-sub">
              Search any locality or pincode, drag your blue pin, or click any green shop pin to book or navigate.
            </p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <button
              type="button"
              className="cst-map-btn"
              style={{ height: "34px", fontSize: "12px", padding: "0 11px" }}
              onClick={() => setIsFullscreen((prev) => !prev)}
            >
              {isFullscreen ? "⤡ Exit Fullscreen" : "⛶ Fullscreen Map"}
            </button>
            <button
              type="button"
              className="cst-map-modal-close"
              onClick={() => onClose?.()}
              aria-label="Close map"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="cst-map-card">
          <div className="cst-map-toolbar">
            <div className="cst-map-search-wrap" ref={searchWrapRef}>
              <div className="cst-map-search-row">
                <input
                  type="text"
                  className="cst-map-search-input"
                  placeholder="Search street, landmark, city, pincode, or paste lat, lng..."
                  value={searchText}
                  onChange={(e) => {
                    setSearchText(e.target.value);
                    if (!e.target.value.trim()) {
                      setSearchResults([]);
                      setSearchError("");
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      e.stopPropagation();
                      runPlaceSearch(searchText, { allowDirectJump: true });
                    }
                  }}
                />
                {searchText && (
                  <button
                    type="button"
                    className="cst-map-btn"
                    style={{ padding: "0 10px" }}
                    onClick={() => {
                      setSearchText("");
                      setSearchResults([]);
                      setSearchError("");
                    }}
                    title="Clear search"
                  >
                    ✕
                  </button>
                )}
                <button
                  type="button"
                  className="cst-map-btn"
                  onClick={() => runPlaceSearch(searchText, { allowDirectJump: true })}
                  disabled={isSearching || !searchText.trim()}
                >
                  {isSearching ? "Searching..." : "Search"}
                </button>
              </div>

              {searchError && (
                <div className="cst-loc-error" style={{ marginTop: "6px" }}>
                  {searchError}
                </div>
              )}

              {searchResults.length > 0 && (
                <div className="cst-map-suggestions">
                  {searchResults.map((item) => (
                    <button
                      key={item.place_id}
                      type="button"
                      className="cst-map-suggestion-item"
                      onClick={() => handleSelectSearchResult(item)}
                    >
                      <span>📍</span>
                      <span>{item.display_name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <button
                type="button"
                className="cst-map-btn cst-map-btn-primary"
                onClick={onDetectCurrentLocation}
                disabled={isLocating}
              >
                {isLocating ? "Detecting..." : "📍 Use Current Location"}
              </button>

              {userLocation && onClearLocation && (
                <button
                  type="button"
                  className="cst-map-btn"
                  onClick={onClearLocation}
                  title="Clear pinned location"
                >
                  Clear Pin
                </button>
              )}
            </div>
          </div>

          <div className="cst-map-explorer-layout">
            {/* Left Shop Directory Sidebar */}
            <aside className="cst-map-sidebar">
              <div className="cst-map-sidebar-tabs">
                <button
                  type="button"
                  className={`cst-map-tab-btn ${sidebarFilter === "all" ? "active" : ""}`}
                  onClick={() => setSidebarFilter("all")}
                >
                  All ({shops.length})
                </button>
                <button
                  type="button"
                  className={`cst-map-tab-btn ${sidebarFilter === "open" ? "active" : ""}`}
                  onClick={() => setSidebarFilter("open")}
                >
                  Open ({openShopsCount})
                </button>
                <button
                  type="button"
                  className={`cst-map-tab-btn ${sidebarFilter === "pinned" ? "active" : ""}`}
                  onClick={() => setSidebarFilter("pinned")}
                >
                  Pinned ({mappableShops.length})
                </button>
              </div>

              <div className="cst-map-sidebar-list">
                {sidebarShops.length === 0 ? (
                  <div className="cst-map-sidebar-empty">
                    No shops match this filter.
                  </div>
                ) : (
                  sidebarShops.map((shop) => {
                    const isPinned = isValidLatLng(shop.latitude, shop.longitude);
                    const distLabel = formatDistanceLabel(
                      getShopDistanceKm(userLocation, shop),
                      { withAway: false }
                    );
                    const isSelected = shop.id === selectedShopId;
                    return (
                      <button
                        key={shop.id}
                        type="button"
                        className={`cst-map-shop-item ${isSelected ? "selected" : ""}`}
                        onClick={() => handleFocusShop(shop)}
                      >
                        <div className="cst-map-shop-item-top">
                          <span className="cst-map-shop-item-name">{shop.name}</span>
                          <span
                            className={`cst-map-shop-dot ${
                              shop.status === "open" ? "open" : "closed"
                            }`}
                          >
                            {shop.status === "open" ? "Open" : "Closed"}
                          </span>
                        </div>
                        <div className="cst-map-shop-item-sub">
                          {[shop.categoryLabel, shop.location].filter(Boolean).join(" • ")}
                        </div>
                        <div className="cst-map-shop-item-meta">
                          <span>In Line: {shop.peopleInQueue ?? 0}</span>
                          {distLabel && <span>{distLabel}</span>}
                          {!isPinned && <span className="cst-map-unpinned-tag">No GPS pin</span>}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </aside>

            {/* Interactive Map Viewport */}
            <div
              className="cst-map-stage"
              style={isFullscreen ? undefined : { height }}
            >
              <div ref={mapElRef} className="cst-leaflet-map" />

              <div className="cst-map-overlay-top">
                <div className="cst-map-pill-group">
                  {MAP_STYLE_BUTTONS.map((btn) => (
                    <button
                      key={btn.key}
                      type="button"
                      className={`cst-map-pill-btn ${mapStyle === btn.key ? "active" : ""}`}
                      onClick={() => setMapStyle(btn.key)}
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>

                {mappableShops.length > 0 && (
                  <button
                    type="button"
                    className="cst-map-center-btn"
                    onClick={handleFitAllPins}
                    title="Zoom to fit all pinned shops"
                  >
                    ⊞ Show All
                  </button>
                )}

                {userLocation && (
                  <button
                    type="button"
                    className="cst-map-center-btn"
                    onClick={handleCenterOnUser}
                    title="Center on your location"
                  >
                    ◎ My Pin
                  </button>
                )}
              </div>

              {selectedShop ? (
                <div className="cst-map-selected-bar">
                  <div className="cst-map-selected-info">
                    <strong>{selectedShop.name}</strong>
                    <span>
                      {selectedShop.status === "open" ? "● Open" : "● Closed"} • In Line:{" "}
                      {selectedShop.peopleInQueue ?? 0}
                      {selectedShopDist ? ` • ${selectedShopDist}` : ""}
                      {!isValidLatLng(selectedShop.latitude, selectedShop.longitude)
                        ? " • Map pin not added by owner yet"
                        : ""}
                    </span>
                  </div>
                  <div className="cst-map-selected-actions">
                    {selectedDirectionsUrl && (
                      <a
                        href={selectedDirectionsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="cst-map-btn"
                        style={{ height: "32px", fontSize: "12px", textDecoration: "none" }}
                      >
                        🧭 Directions
                      </a>
                    )}
                    <button
                      type="button"
                      className="cst-map-btn cst-map-btn-primary"
                      style={{ height: "32px", fontSize: "12px" }}
                      onClick={() => {
                        onClose?.();
                        onBookShop?.(selectedShop);
                      }}
                    >
                      Book Token →
                    </button>
                  </div>
                </div>
              ) : (
                <div className="cst-map-status-bar">
                  {isLocating
                    ? "Detecting your current location..."
                    : userLocation
                    ? `📍 ${userLocation.label || `${userLocation.lat}, ${userLocation.lng}`} • ${mappableShops.length} shop${mappableShops.length === 1 ? "" : "s"} pinned`
                    : `${mappableShops.length} shop${mappableShops.length === 1 ? "" : "s"} pinned • Click map to drop your location pin`}
                </div>
              )}
            </div>
          </div>

          {locationNotice && <div className="cst-loc-notice">{locationNotice}</div>}
          {locationError && <div className="cst-loc-error">{locationError}</div>}
        </div>
      </div>
    </div>
  );
}
