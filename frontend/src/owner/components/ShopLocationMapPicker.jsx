import { useState, useRef, useEffect, useCallback } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { searchPlaces } from "../../locationUtils";
import {
  MAP_STYLE_BUTTONS,
  attachTileLayerWithFallback,
  parseCoordinatesOrMapUrl,
} from "../../mapConfig";

const DEFAULT_CENTER = [22.5726, 88.3639];
const DEFAULT_ZOOM = 11;
const PIN_ZOOM = 17;

function parseCoord(val) {
  if (val === "" || val === null || val === undefined) return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function createPinIcon() {
  return L.divIcon({
    className: "own-pin-wrapper",
    iconSize: [36, 44],
    iconAnchor: [18, 42],
    html: `
      <div class="own-pin-pulse">
        <span class="own-pin-ring"></span>
        <svg width="32" height="40" viewBox="0 0 32 40" fill="none" style="position:relative;z-index:2;filter:drop-shadow(0 3px 6px rgba(15,23,42,0.4))">
          <path d="M16 0C7.163 0 0 7.163 0 16c0 11.045 14.2 22.8 14.805 23.295a1.9 1.9 0 0 0 2.39 0C17.8 38.8 32 27.045 32 16 32 7.163 24.837 0 16 0Z" fill="#dc2626"/>
          <circle cx="16" cy="15" r="6" fill="#ffffff"/>
        </svg>
      </div>
    `,
  });
}

export function ShopLocationMapPicker({
  latitude,
  longitude,
  onSelectLocation,
  onDetectLocation,
  isBusy = false,
}) {
  const pinLat = parseCoord(latitude);
  const pinLng = parseCoord(longitude);
  const hasPin = pinLat !== null && pinLng !== null;

  const mapElRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markerRef = useRef(null);
  const tileLayerRef = useRef(null);
  const searchWrapRef = useRef(null);
  const onSelectRef = useRef(onSelectLocation);
  const lastExternalCoordsRef = useRef(hasPin ? `${pinLat},${pinLng}` : "");
  const skipNextAutocompleteRef = useRef(false);

  const [mapStyle, setMapStyle] = useState("streets");
  const [isExpanded, setIsExpanded] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState([]);
  const [searchError, setSearchError] = useState("");

  useEffect(() => {
    onSelectRef.current = onSelectLocation;
  }, [onSelectLocation]);

  const placeOrMoveMarker = useCallback((map, lat, lng) => {
    if (!map) return;
    if (markerRef.current) {
      markerRef.current.setLatLng([lat, lng]);
      return;
    }

    const marker = L.marker([lat, lng], {
      draggable: true,
      icon: createPinIcon(),
      autoPan: true,
    }).addTo(map);

    marker.on("dragend", () => {
      const pos = marker.getLatLng();
      const nextLat = Number(pos.lat.toFixed(6));
      const nextLng = Number(pos.lng.toFixed(6));
      lastExternalCoordsRef.current = `${nextLat},${nextLng}`;
      onSelectRef.current?.(nextLat, nextLng);
    });

    markerRef.current = marker;
  }, []);

  // Initialize Leaflet map once
  useEffect(() => {
    const container = mapElRef.current;
    if (!container || mapInstanceRef.current) return;

    const initialCenter = hasPin ? [pinLat, pinLng] : DEFAULT_CENTER;
    const initialZoom = hasPin ? PIN_ZOOM : DEFAULT_ZOOM;

    const map = L.map(container, {
      center: initialCenter,
      zoom: initialZoom,
      zoomControl: true,
      scrollWheelZoom: true,
      maxZoom: 20,
    });

    attachTileLayerWithFallback(L, map, tileLayerRef, "streets", (fallbackKey) => {
      setMapStyle(fallbackKey);
    });
    L.control.scale({ imperial: false, position: "bottomright" }).addTo(map);
    mapInstanceRef.current = map;

    if (hasPin) {
      placeOrMoveMarker(map, pinLat, pinLng);
    }

    map.on("click", (ev) => {
      const nextLat = Number(ev.latlng.lat.toFixed(6));
      const nextLng = Number(ev.latlng.lng.toFixed(6));
      lastExternalCoordsRef.current = `${nextLat},${nextLng}`;
      placeOrMoveMarker(map, nextLat, nextLng);
      onSelectRef.current?.(nextLat, nextLng);
    });

    const invalidateTimer = setTimeout(() => {
      map.invalidateSize();
    }, 160);

    let resizeObserver = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => {
        map.invalidateSize();
      });
      resizeObserver.observe(container);
    }

    return () => {
      clearTimeout(invalidateTimer);
      resizeObserver?.disconnect();
      map.remove();
      mapInstanceRef.current = null;
      markerRef.current = null;
      tileLayerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch tile layer
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    attachTileLayerWithFallback(L, map, tileLayerRef, mapStyle, (fallbackKey) => {
      setMapStyle(fallbackKey);
    });
  }, [mapStyle]);

  // Refit map dimensions when toggling fullscreen expand
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const timer = setTimeout(() => {
      map.invalidateSize();
    }, 120);
    return () => clearTimeout(timer);
  }, [isExpanded]);

  // Close fullscreen with Escape without closing parent modal
  useEffect(() => {
    if (!isExpanded) return;
    const handleEsc = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setIsExpanded(false);
      }
    };
    window.addEventListener("keydown", handleEsc, true);
    return () => window.removeEventListener("keydown", handleEsc, true);
  }, [isExpanded]);

  // Sync map & marker when coordinates update externally (Current Location / manual input)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (!hasPin) {
      if (markerRef.current) {
        map.removeLayer(markerRef.current);
        markerRef.current = null;
      }
      lastExternalCoordsRef.current = "";
      return;
    }

    const key = `${pinLat},${pinLng}`;
    placeOrMoveMarker(map, pinLat, pinLng);

    if (key !== lastExternalCoordsRef.current) {
      lastExternalCoordsRef.current = key;
      const targetZoom = Math.max(map.getZoom(), PIN_ZOOM);
      map.flyTo([pinLat, pinLng], targetZoom, { duration: 0.6 });
    }
  }, [hasPin, pinLat, pinLng, placeOrMoveMarker]);

  // Close search dropdown when clicking outside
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
    async (rawQuery, { allowDirectPin = false } = {}) => {
      const q = String(rawQuery || "").trim();
      if (!q) return;

      const parsedCoords = parseCoordinatesOrMapUrl(q);
      if (parsedCoords) {
        if (allowDirectPin) {
          setSearchResults([]);
          setSearchError("");
          lastExternalCoordsRef.current = `${parsedCoords.lat},${parsedCoords.lng}`;
          const map = mapInstanceRef.current;
          if (map) {
            placeOrMoveMarker(map, parsedCoords.lat, parsedCoords.lng);
            map.flyTo([parsedCoords.lat, parsedCoords.lng], 18, { duration: 0.65 });
          }
          onSelectRef.current?.(parsedCoords.lat, parsedCoords.lng);
        }
        return;
      }

      setIsSearching(true);
      setSearchError("");
      try {
        const bias = hasPin ? { lat: pinLat, lng: pinLng } : null;
        const list = await searchPlaces(q, bias);
        if (list.length === 0) {
          setSearchError("No matching places found. Try a street, landmark, area, or paste lat, lng.");
          setSearchResults([]);
        } else {
          setSearchResults(list);
        }
      } catch {
        setSearchError("Unable to search places right now. You can click/drag directly on the map.");
        setSearchResults([]);
      } finally {
        setIsSearching(false);
      }
    },
    [hasPin, pinLat, pinLng, placeOrMoveMarker]
  );

  // Debounced live autocomplete as owner types
  useEffect(() => {
    if (skipNextAutocompleteRef.current) {
      skipNextAutocompleteRef.current = false;
      return;
    }
    const q = searchText.trim();
    if (q.length < 3 || parseCoordinatesOrMapUrl(q)) {
      return;
    }
    const timer = setTimeout(() => {
      runPlaceSearch(q, { allowDirectPin: false });
    }, 380);
    return () => clearTimeout(timer);
  }, [searchText, runPlaceSearch]);

  const handleSelectSearchResult = (item) => {
    const nextLat = Number(Number(item.lat).toFixed(6));
    const nextLng = Number(Number(item.lon).toFixed(6));
    if (!Number.isFinite(nextLat) || !Number.isFinite(nextLng)) return;

    skipNextAutocompleteRef.current = true;
    setSearchResults([]);
    setSearchError("");
    setSearchText(item.display_name || "");
    lastExternalCoordsRef.current = `${nextLat},${nextLng}`;

    const map = mapInstanceRef.current;
    if (map) {
      placeOrMoveMarker(map, nextLat, nextLng);
      map.flyTo([nextLat, nextLng], 17, { duration: 0.7 });
    }
    onSelectLocation?.(nextLat, nextLng);
  };

  const handlePinCenter = () => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const center = map.getCenter();
    const nextLat = Number(center.lat.toFixed(6));
    const nextLng = Number(center.lng.toFixed(6));
    lastExternalCoordsRef.current = `${nextLat},${nextLng}`;
    placeOrMoveMarker(map, nextLat, nextLng);
    onSelectRef.current?.(nextLat, nextLng);
  };

  const handleCenterOnPin = () => {
    const map = mapInstanceRef.current;
    if (!map || !hasPin) return;
    map.flyTo([pinLat, pinLng], Math.max(map.getZoom(), PIN_ZOOM), { duration: 0.5 });
  };

  return (
    <div className={`own-map-wrap ${isExpanded ? "is-expanded" : ""}`}>
      {isExpanded && (
        <div className="own-map-expanded-head">
          <div>
            <strong>Pin Exact Shop Location</strong>
            <span>Pan, search an area, or drag the red marker onto your storefront</span>
          </div>
          <button
            type="button"
            className="adm-btn adm-btn-sm adm-btn-secondary"
            onClick={() => setIsExpanded(false)}
          >
            ✕ Done Mapping
          </button>
        </div>
      )}

      {/* Place Search Bar */}
      <div className="own-map-search-wrap" ref={searchWrapRef}>
        <div className="own-map-search-row">
          <input
            type="text"
            className="own-map-search-input"
            placeholder="Search street, landmark, city, pincode, or paste Google Maps link / lat, lng..."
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
                runPlaceSearch(searchText, { allowDirectPin: true });
              }
            }}
          />
          {searchText && (
            <button
              type="button"
              className="adm-btn adm-btn-sm adm-btn-secondary"
              onClick={() => {
                setSearchText("");
                setSearchResults([]);
                setSearchError("");
              }}
              style={{ height: "36px", padding: "0 10px" }}
              title="Clear search"
            >
              ✕
            </button>
          )}
          <button
            type="button"
            className="adm-btn adm-btn-sm adm-btn-secondary"
            onClick={() => runPlaceSearch(searchText, { allowDirectPin: true })}
            disabled={isSearching || !searchText.trim()}
            style={{ height: "36px", whiteSpace: "nowrap" }}
          >
            {isSearching ? "Finding..." : "Find on Map"}
          </button>
        </div>

        {searchError && (
          <div style={{ marginTop: "4px", fontSize: "11.5px", color: "#dc2626" }}>
            {searchError}
          </div>
        )}

        {searchResults.length > 0 && (
          <div className="own-map-suggestions">
            {searchResults.map((item) => (
              <button
                key={item.place_id}
                type="button"
                className="own-map-suggestion-item"
                onClick={() => handleSelectSearchResult(item)}
              >
                <span style={{ flexShrink: 0 }}>📍</span>
                <span>{item.display_name}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Interactive Map Viewport */}
      <div className="own-map-stage">
        <div ref={mapElRef} className="own-leaflet-map" />

        {/* Subtle Center Crosshair for Precision Mapping */}
        <div className="own-map-crosshair" aria-hidden="true">
          <span />
        </div>

        {/* Layer Switcher & Precision Controls */}
        <div className="own-map-overlay-top">
          <div className="own-map-pill-group">
            {MAP_STYLE_BUTTONS.map((btn) => (
              <button
                key={btn.key}
                type="button"
                className={`own-map-pill-btn ${mapStyle === btn.key ? "active" : ""}`}
                onClick={() => setMapStyle(btn.key)}
              >
                {btn.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="own-map-center-btn own-map-pin-center-btn"
            onClick={handlePinCenter}
            title="Drop pin at map center crosshair"
          >
            📌 Pin Center
          </button>

          {onDetectLocation && (
            <button
              type="button"
              className="own-map-center-btn"
              onClick={onDetectLocation}
              disabled={isBusy}
              title="Move map to current GPS location"
            >
              {isBusy ? "Locating..." : "📍 GPS"}
            </button>
          )}

          {hasPin && (
            <button
              type="button"
              className="own-map-center-btn"
              onClick={handleCenterOnPin}
              title="Center map on shop pin"
            >
              ◎ Pin
            </button>
          )}

          <button
            type="button"
            className="own-map-center-btn"
            onClick={() => setIsExpanded((prev) => !prev)}
            title={isExpanded ? "Exit fullscreen map" : "Expand map fullscreen"}
          >
            {isExpanded ? "⤡ Shrink" : "⛶ Full Map"}
          </button>
        </div>

        {/* Status Pill */}
        <div className="own-map-status-bar">
          {isBusy
            ? "Detecting location & street address..."
            : hasPin
            ? `📍 ${pinLat}, ${pinLng} — Drag pin, click map, or use Pin Center`
            : "Click anywhere, drag under +, or search above to pin your shop"}
        </div>
      </div>
    </div>
  );
}
