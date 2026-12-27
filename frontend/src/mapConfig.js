export const MAP_TILE_PROVIDERS = {
  streets: {
    key: "streets",
    label: "Streets",
    url: "https://mt{s}.google.com/vt/lyrs=m&hl=en&x={x}&y={y}&z={z}",
    options: {
      subdomains: ["0", "1", "2", "3"],
      maxZoom: 20,
      attribution: "&copy; Google Maps",
    },
    fallback: "clean",
  },
  clean: {
    key: "clean",
    label: "Clean",
    url: "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png",
    options: {
      subdomains: "abcd",
      maxZoom: 20,
      attribution: "&copy; OpenStreetMap &copy; CARTO",
    },
    fallback: "osm",
  },
  hybrid: {
    key: "hybrid",
    label: "Satellite+",
    url: "https://mt{s}.google.com/vt/lyrs=y&hl=en&x={x}&y={y}&z={z}",
    options: {
      subdomains: ["0", "1", "2", "3"],
      maxZoom: 20,
      attribution: "&copy; Google Satellite",
    },
    fallback: "esriSatellite",
  },
  osm: {
    key: "osm",
    label: "OSM",
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    options: {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap",
    },
    fallback: "clean",
  },
  esriSatellite: {
    key: "esriSatellite",
    label: "Satellite",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    options: {
      maxZoom: 19,
      attribution: "&copy; Esri",
    },
    fallback: "osm",
  },
};

export const MAP_STYLE_BUTTONS = [
  { key: "streets", label: "Streets" },
  { key: "clean", label: "Clean" },
  { key: "hybrid", label: "Satellite" },
  { key: "osm", label: "OSM" },
];

/**
 * Attaches a Leaflet tile layer with automatic fallback if a tile provider fails to load.
 */
export function attachTileLayerWithFallback(
  L,
  map,
  currentLayerRef,
  styleKey,
  onFallbackStyle
) {
  if (!L || !map) return null;

  const visited = new Set();
  const mountLayer = (key) => {
    const cfg = MAP_TILE_PROVIDERS[key] || MAP_TILE_PROVIDERS.streets;
    visited.add(cfg.key);

    if (currentLayerRef.current && map.hasLayer(currentLayerRef.current)) {
      map.removeLayer(currentLayerRef.current);
    }

    let loadCount = 0;
    let errorCount = 0;
    let switched = false;

    const layer = L.tileLayer(cfg.url, cfg.options);

    layer.on("tileload", () => {
      loadCount += 1;
    });

    layer.on("tileerror", () => {
      errorCount += 1;
      if (!switched && loadCount === 0 && errorCount >= 6 && cfg.fallback && !visited.has(cfg.fallback)) {
        switched = true;
        const nextKey = cfg.fallback;
        mountLayer(nextKey);
        onFallbackStyle?.(nextKey);
      }
    });

    layer.addTo(map);
    currentLayerRef.current = layer;
    return layer;
  };

  return mountLayer(styleKey);
}

/**
 * Parses raw coordinates ("22.0667, 88.0698") or Google/OSM map URLs into { lat, lng }.
 */
export function parseCoordinatesOrMapUrl(rawInput) {
  const text = String(rawInput || "").trim();
  if (!text) return null;

  // Direct "lat, lng" or "lat lng"
  const directMatch = text.match(
    /^([-+]?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*([-+]?\d{1,3}(?:\.\d+)?)$/
  );
  if (directMatch) {
    const lat = Number(directMatch[1]);
    const lng = Number(directMatch[2]);
    if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
    }
  }

  // Google Maps "@lat,lng", "?q=lat,lng", "!3dlat!4dlng", or OSM "#map=z/lat/lng"
  const patterns = [
    /@([-+]?\d{1,2}\.\d+),\s*([-+]?\d{1,3}\.\d+)/,
    /[?&](?:q|ll|destination|center)=([-+]?\d{1,2}\.\d+)(?:,|%2C|\s)+([-+]?\d{1,3}\.\d+)/i,
    /!3d([-+]?\d{1,2}\.\d+)!4d([-+]?\d{1,3}\.\d+)/,
    /#map=\d+\/([-+]?\d{1,2}\.\d+)\/([-+]?\d{1,3}\.\d+)/,
  ];

  for (const re of patterns) {
    const m = text.match(re);
    if (m) {
      const lat = Number(m[1]);
      const lng = Number(m[2]);
      if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
        return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
      }
    }
  }

  return null;
}

/**
 * Builds an external Google Maps directions URL for a shop.
 */
export function buildGoogleMapsDirectionsUrl({ latitude, longitude, address, name, origin }) {
  const lat = Number(latitude);
  const lng = Number(longitude);
  const hasDestCoords = Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0);
  const query = [name, address].filter(Boolean).join(", ");

  const destination = hasDestCoords ? `${lat},${lng}` : query;
  if (!destination) return "";

  const params = new URLSearchParams({
    api: "1",
    destination,
    travelmode: "driving",
  });

  const oLat = Number(origin?.lat ?? origin?.latitude);
  const oLng = Number(origin?.lng ?? origin?.longitude);
  if (Number.isFinite(oLat) && Number.isFinite(oLng) && (oLat !== 0 || oLng !== 0)) {
    params.set("origin", `${oLat},${oLng}`);
  }

  return `https://www.google.com/maps/dir/?${params.toString()}`;
}
