import { useState, useRef, useEffect } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "./CustomerShopsMap.css";
import { searchPlaces, getShopDistanceKm, formatDistanceLabel } from "../../locationUtils";

const DEFAULT_CENTER = [22.5726, 88.3639];
const DEFAULT_ZOOM = 5;

const TILE_LAYERS = {
  street: {
    url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    options: { maxZoom: 19, attribution: "&copy; OpenStreetMap" },
  },
  satellite: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    options: { maxZoom: 19, attribution: "&copy; Esri" },
  },
};

function createUserLocationIcon() {
  return L.divIcon({
    className: "cst-map-pin-icon",
    iconSize: [24, 24],
    iconAnchor: [12, 12],
    html: `<div class="cst-user-pin-dot" title="Your location"></div>`,
  });
}

function createShopPinIcon(isOpen) {
  const fill = isOpen ? "#059669" : "#64748b";
  return L.divIcon({
    className: "cst-map-pin-icon",
    iconSize: [30, 38],
    iconAnchor: [15, 36],
    popupAnchor: [0, -34],
    html: `
      <svg width="30" height="38" viewBox="0 0 32 40" fill="none" style="filter:drop-shadow(0 3px 6px rgba(15,23,42,0.35))">
        <path d="M16 0C7.163 0 0 7.163 0 16c0 11.045 14.2 22.8 14.805 23.295a1.9 1.9 0 0 0 2.39 0C17.8 38.8 32 27.045 32 16 32 7.163 24.837 0 16 0Z" fill="${fill}"/>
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

  if (onBook) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cst-popup-book-btn";
    btn.textContent = "Book Token Online →";
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      onBook(shop);
    });
    wrap.appendChild(btn);
  }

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
  height = "380px",
}) {
  const mapElRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const tileLayerRef = useRef(null);
  const userMarkerRef = useRef(null);
  const shopsLayerRef = useRef(null);
  const searchWrapRef = useRef(null);
  const onSetCustomRef = useRef(onSetCustomLocation);
  const onBookRef = useRef(onBookShop);
  const lastCenteredUserRef = useRef("");
  const hasFittedInitialBoundsRef = useRef(false);

  const [mapStyle, setMapStyle] = useState("street");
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

  const mappableShops = (shops || []).filter((s) => {
    const lat = Number(s?.latitude);
    const lng = Number(s?.longitude);
    return (
      s &&
      s.latitude !== null &&
      s.longitude !== null &&
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      (lat !== 0 || lng !== 0)
    );
  });

  // Initialize Leaflet map when modal opens
  useEffect(() => {
    if (!isOpen) return;
    const container = mapElRef.current;
    if (!container || mapInstanceRef.current) return;

    const map = L.map(container, {
      center: userLocation ? [userLocation.lat, userLocation.lng] : DEFAULT_CENTER,
      zoom: userLocation ? 13 : DEFAULT_ZOOM,
      zoomControl: true,
      scrollWheelZoom: true,
    });

    tileLayerRef.current = L.tileLayer(
      TILE_LAYERS.street.url,
      TILE_LAYERS.street.options
    ).addTo(map);
    shopsLayerRef.current = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;

    map.on("click", (ev) => {
      const nextLat = Number(ev.latlng.lat.toFixed(6));
      const nextLng = Number(ev.latlng.lng.toFixed(6));
      onSetCustomRef.current?.(nextLat, nextLng);
    });

    const timer = setTimeout(() => map.invalidateSize(), 150);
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
      shopsLayerRef.current = null;
      hasFittedInitialBoundsRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  // Switch Street / Satellite layer
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const cfg = TILE_LAYERS[mapStyle] || TILE_LAYERS.street;
    tileLayerRef.current = L.tileLayer(cfg.url, cfg.options).addTo(map);
  }, [mapStyle]);

  // Sync user pin marker
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (!userLocation) {
      if (userMarkerRef.current) {
        map.removeLayer(userMarkerRef.current);
        userMarkerRef.current = null;
      }
      lastCenteredUserRef.current = "";
      return;
    }

    const coords = [userLocation.lat, userLocation.lng];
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

    const key = `${userLocation.lat},${userLocation.lng}`;
    if (key !== lastCenteredUserRef.current) {
      lastCenteredUserRef.current = key;
      map.flyTo(coords, Math.max(map.getZoom(), 13), { duration: 0.65 });
    }
  }, [userLocation]);

  // Render shop pins
  useEffect(() => {
    if (!isOpen) return;
    const map = mapInstanceRef.current;
    const group = shopsLayerRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const bounds = [];

    mappableShops.forEach((shop) => {
      const lat = Number(shop.latitude);
      const lng = Number(shop.longitude);
      bounds.push([lat, lng]);

      const dist = getShopDistanceKm(userLocation, shop);

      const marker = L.marker([lat, lng], {
        icon: createShopPinIcon(shop.status === "open"),
      }).addTo(group);

      marker.bindTooltip(shop.name || "Shop", { direction: "top", offset: [0, -28] });
      marker.bindPopup(() =>
        buildShopPopupNode(shop, dist, (selected) => {
          onClose?.();
          onBookRef.current?.(selected);
        })
      );
    });

    if (!userLocation && bounds.length > 0 && !hasFittedInitialBoundsRef.current) {
      hasFittedInitialBoundsRef.current = true;
      if (bounds.length === 1) {
        map.setView(bounds[0], 14);
      } else {
        map.fitBounds(bounds, { padding: [36, 36], maxZoom: 14 });
      }
    }
  }, [isOpen, mappableShops, userLocation, onClose]);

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

  const handleSearchPlace = async () => {
    const q = searchText.trim();
    if (!q) return;

    setIsSearching(true);
    setSearchError("");
    try {
      const list = await searchPlaces(q);
      if (list.length === 0) {
        setSearchError("No matching area found. Try another city, street, or pincode.");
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
  };

  const handleSelectSearchResult = (item) => {
    const nextLat = Number(Number(item.lat).toFixed(6));
    const nextLng = Number(Number(item.lon).toFixed(6));
    if (!Number.isFinite(nextLat) || !Number.isFinite(nextLng)) return;

    setSearchResults([]);
    setSearchError("");
    setSearchText(item.display_name || "");
    onSetCustomLocation?.(nextLat, nextLng);
  };

  const handleCenterOnUser = () => {
    const map = mapInstanceRef.current;
    if (!map || !userLocation) return;
    map.flyTo([userLocation.lat, userLocation.lng], 14, { duration: 0.5 });
  };

  if (!isOpen) return null;

  return (
    <div className="cst-map-modal-backdrop" onClick={() => onClose?.()}>
      <div className="cst-map-modal-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="cst-map-modal-header">
          <div>
            <h3 className="cst-map-modal-title">Explore Shops on Map</h3>
            <p className="cst-map-modal-sub">
              Detect your location, search an area, or click a shop pin to book a token.
            </p>
          </div>
          <button
            type="button"
            className="cst-map-modal-close"
            onClick={() => onClose?.()}
            aria-label="Close map"
          >
            ✕
          </button>
        </div>

        <div className="cst-map-card">
          <div className="cst-map-toolbar">
            <div className="cst-map-search-wrap" ref={searchWrapRef}>
              <div className="cst-map-search-row">
                <input
                  type="text"
                  className="cst-map-search-input"
                  placeholder="Search area, street, city or pincode..."
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      e.stopPropagation();
                      handleSearchPlace();
                    }
                  }}
                />
                <button
                  type="button"
                  className="cst-map-btn"
                  onClick={handleSearchPlace}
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

          <div className="cst-map-stage" style={{ height }}>
            <div ref={mapElRef} className="cst-leaflet-map" />

            <div className="cst-map-overlay-top">
              <div className="cst-map-pill-group">
                <button
                  type="button"
                  className={`cst-map-pill-btn ${mapStyle === "street" ? "active" : ""}`}
                  onClick={() => setMapStyle("street")}
                >
                  Map
                </button>
                <button
                  type="button"
                  className={`cst-map-pill-btn ${mapStyle === "satellite" ? "active" : ""}`}
                  onClick={() => setMapStyle("satellite")}
                >
                  Satellite
                </button>
              </div>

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

            <div className="cst-map-status-bar">
              {isLocating
                ? "Detecting your current location..."
                : userLocation
                ? `📍 ${userLocation.label || `${userLocation.lat}, ${userLocation.lng}`} • ${mappableShops.length} shop${mappableShops.length === 1 ? "" : "s"} pinned`
                : `${mappableShops.length} shop${mappableShops.length === 1 ? "" : "s"} on map • Click map to drop your pin`}
            </div>
          </div>

          {locationNotice && <div className="cst-loc-notice">{locationNotice}</div>}
          {locationError && <div className="cst-loc-error">{locationError}</div>}
        </div>
      </div>
    </div>
  );
}
