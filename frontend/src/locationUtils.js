export function getBrowserPosition(options) {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

export async function fetchJsonWithTimeout(url, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function reverseGeocodeCoords(lat, lng) {
  let city = "";
  let state = "";
  let pincode = "";
  let address = "";

  const nomData = await fetchJsonWithTimeout(
    `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&addressdetails=1&accept-language=en`
  );
  if (nomData?.address) {
    const addr = nomData.address;
    city =
      addr.city ||
      addr.town ||
      addr.village ||
      addr.municipality ||
      addr.county ||
      addr.state_district ||
      "";
    state = addr.state || "";
    pincode = addr.postcode || "";

    const parts = [
      addr.house_number,
      addr.road || addr.pedestrian,
      addr.neighbourhood || addr.suburb || addr.quarter || addr.residential,
      city,
    ].filter(Boolean);

    address =
      parts.join(", ") ||
      (nomData.display_name
        ? nomData.display_name
            .split(",")
            .slice(0, 3)
            .map((s) => s.trim())
            .filter(Boolean)
            .join(", ")
        : "");
  }

  if (!city || !state || !pincode) {
    const bdcData = await fetchJsonWithTimeout(
      `https://api-bdc.io/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=en`
    );
    if (bdcData) {
      city = city || bdcData.city || bdcData.locality || "";
      state = state || bdcData.principalSubdivision || "";
      pincode = pincode || bdcData.postcode || "";
      address =
        address ||
        [bdcData.locality, bdcData.city, bdcData.principalSubdivision]
          .filter(Boolean)
          .join(", ");
    }
  }

  return { city, state, pincode, address };
}

export async function searchPlaces(query, biasCenter = null) {
  const q = String(query || "").trim();
  if (!q) return [];

  const biasLat = Number(biasCenter?.lat);
  const biasLng = Number(biasCenter?.lng);
  const hasBias = Number.isFinite(biasLat) && Number.isFinite(biasLng);

  const photonParams = new URLSearchParams({
    q,
    limit: "6",
    lang: "en",
  });
  if (hasBias) {
    photonParams.set("lat", String(biasLat));
    photonParams.set("lon", String(biasLng));
  }

  const nominatimUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&addressdetails=1&accept-language=en&q=${encodeURIComponent(q)}`;
  const photonUrl = `https://photon.komoot.io/api/?${photonParams.toString()}`;

  const [photonRes, nomRes] = await Promise.allSettled([
    fetchJsonWithTimeout(photonUrl, 6500),
    fetchJsonWithTimeout(nominatimUrl, 7500),
  ]);

  const combined = [];
  const seen = new Set();

  const addCandidate = (item) => {
    const latNum = Number(item.lat);
    const lonNum = Number(item.lon);
    if (!Number.isFinite(latNum) || !Number.isFinite(lonNum)) return;
    const key = `${latNum.toFixed(4)}_${lonNum.toFixed(4)}_${String(item.display_name || "").slice(0, 24).toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    combined.push({
      ...item,
      lat: latNum,
      lon: lonNum,
    });
  };

  if (photonRes.status === "fulfilled" && Array.isArray(photonRes.value?.features)) {
    photonRes.value.features.forEach((feat, idx) => {
      const coords = feat?.geometry?.coordinates;
      const props = feat?.properties || {};
      if (!Array.isArray(coords) || coords.length < 2) return;
      const parts = [
        props.name,
        props.street,
        props.locality || props.district,
        props.city || props.town || props.county,
        props.state,
        props.postcode,
        props.country,
      ].filter(Boolean);
      const uniqueParts = [...new Set(parts.map((p) => String(p).trim()))];
      const display = uniqueParts.join(", ");
      if (!display) return;
      addCandidate({
        place_id: `photon-${props.osm_id || idx}-${coords[1]}-${coords[0]}`,
        display_name: display,
        lat: coords[1],
        lon: coords[0],
      });
    });
  }

  if (nomRes.status === "fulfilled" && Array.isArray(nomRes.value)) {
    nomRes.value.forEach((item, idx) => {
      addCandidate({
        place_id: item.place_id || `nom-${idx}`,
        display_name: item.display_name,
        lat: item.lat,
        lon: item.lon,
      });
    });
  }

  return combined.slice(0, 8);
}

/**
 * Detects approximate city/coordinates via public IP lookup when browser GPS is unavailable or denied.
 */
export async function detectApproximateLocation() {
  const ipData = await fetchJsonWithTimeout("https://ipwho.is/", 8000);
  if (ipData?.success && ipData.latitude != null && ipData.longitude != null) {
    const lat = Number(Number(ipData.latitude).toFixed(6));
    const lng = Number(Number(ipData.longitude).toFixed(6));
    const geo = await reverseGeocodeCoords(lat, lng);
    return {
      lat,
      lng,
      isApproximate: true,
      city: geo.city || ipData.city || "",
      state: geo.state || ipData.region || "",
      pincode: geo.pincode || ipData.postal || "",
      address:
        geo.address ||
        [ipData.city, ipData.region].filter(Boolean).join(", "),
    };
  }

  const ipApiData = await fetchJsonWithTimeout("https://ipapi.co/json/", 8000);
  if (ipApiData && ipApiData.latitude != null && ipApiData.longitude != null) {
    const lat = Number(Number(ipApiData.latitude).toFixed(6));
    const lng = Number(Number(ipApiData.longitude).toFixed(6));
    const geo = await reverseGeocodeCoords(lat, lng);
    return {
      lat,
      lng,
      isApproximate: true,
      city: geo.city || ipApiData.city || "",
      state: geo.state || ipApiData.region || "",
      pincode: geo.pincode || ipApiData.postal || "",
      address:
        geo.address ||
        [ipApiData.city, ipApiData.region].filter(Boolean).join(", "),
    };
  }

  return null;
}

export async function detectCurrentLocation() {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    throw new Error(
      "Geolocation is not supported in this browser. Please pick your location on the map."
    );
  }

  try {
    const pos = await getBrowserPosition({
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 0,
    });
    const lat = Number(pos.coords.latitude.toFixed(6));
    const lng = Number(pos.coords.longitude.toFixed(6));
    const accuracy = Number.isFinite(pos.coords.accuracy)
      ? Math.round(pos.coords.accuracy)
      : null;
    const geo = await reverseGeocodeCoords(lat, lng);
    return { lat, lng, accuracy, isApproximate: false, ...geo };
  } catch (highAccErr) {
    if (highAccErr?.code === 1) {
      if (typeof window !== "undefined" && window.isSecureContext === false) {
        throw new Error(
          "Location access requires HTTPS or localhost. Please open the site over HTTPS/localhost or select a location on the map.",
          { cause: highAccErr }
        );
      }
      throw new Error(
        "Location permission was denied. Please allow location access in your browser site settings and try again.",
        { cause: highAccErr }
      );
    }

    try {
      const pos = await getBrowserPosition({
        enableHighAccuracy: false,
        timeout: 15000,
        maximumAge: 15000,
      });
      const lat = Number(pos.coords.latitude.toFixed(6));
      const lng = Number(pos.coords.longitude.toFixed(6));
      const accuracy = Number.isFinite(pos.coords.accuracy)
        ? Math.round(pos.coords.accuracy)
        : null;
      const geo = await reverseGeocodeCoords(lat, lng);
      return { lat, lng, accuracy, isApproximate: false, ...geo };
    } catch (lowAccErr) {
      if (lowAccErr?.code === 1) {
        throw new Error(
          "Location permission was denied. Please allow location access in your browser settings.",
          { cause: lowAccErr }
        );
      }
      throw new Error(
        "Could not get an accurate GPS location. Turn on device Location/GPS or pick your exact spot on the map.",
        { cause: lowAccErr }
      );
    }
  }
}

export function isValidLatLng(lat, lng) {
  if (lat === null || lat === undefined || lng === null || lng === undefined) {
    return false;
  }
  if (String(lat).trim() === "" || String(lng).trim() === "") {
    return false;
  }
  const nLat = Number(lat);
  const nLng = Number(lng);
  if (!Number.isFinite(nLat) || !Number.isFinite(nLng)) {
    return false;
  }
  if (nLat < -90 || nLat > 90 || nLng < -180 || nLng > 180) {
    return false;
  }
  if (nLat === 0 && nLng === 0) {
    return false;
  }
  return true;
}

export function calculateDistanceKm(lat1, lng1, lat2, lng2) {
  if (!isValidLatLng(lat1, lng1) || !isValidLatLng(lat2, lng2)) {
    return null;
  }
  const aLat = Number(lat1);
  const aLng = Number(lng1);
  const bLat = Number(lat2);
  const bLng = Number(lng2);

  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(aLat)) *
      Math.cos(toRad(bLat)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(2));
}

/**
 * Returns real distance in km ONLY when the API provides distance_km or both
 * userLocation and shop have valid coordinates. Never guesses coordinates.
 */
export function getShopDistanceKm(userLocation, shop) {
  if (!shop) return null;

  const rawApiDist =
    shop.distanceKm ?? shop.rawShop?.distance_km ?? shop.rawShop?.distance;
  if (
    rawApiDist !== null &&
    rawApiDist !== undefined &&
    String(rawApiDist).trim() !== ""
  ) {
    const parsed = Number(rawApiDist);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return Number(parsed.toFixed(2));
    }
  }

  if (!userLocation || !isValidLatLng(userLocation.lat, userLocation.lng)) {
    return null;
  }

  return calculateDistanceKm(
    userLocation.lat,
    userLocation.lng,
    shop.latitude,
    shop.longitude
  );
}

/**
 * Formats a real distance in km cleanly (e.g. "450 m away" or "2.4 km away").
 */
export function formatDistanceLabel(distKm, { withAway = true } = {}) {
  if (distKm === null || distKm === undefined || !Number.isFinite(Number(distKm))) {
    return null;
  }
  const km = Number(distKm);
  const suffix = withAway ? " away" : "";
  if (km < 1) {
    return `${Math.round(km * 1000)} m${suffix}`;
  }
  return `${km.toFixed(1)} km${suffix}`;
}

/**
 * Computes locality match rank (pincode > city > state) when coordinates are unavailable.
 */
export function getLocationMatchScore(userLocation, shop) {
  if (!userLocation || !shop) return 0;
  const uPin = String(userLocation.pincode || "").trim();
  const sPin = String(shop.pincode || shop.rawShop?.pincode || "").trim();
  if (uPin && sPin && uPin === sPin) return 3;

  const uCity = String(userLocation.city || "").trim().toLowerCase();
  const sCity = String(shop.city || shop.rawShop?.city || "").trim().toLowerCase();
  const sLoc = String(shop.location || "").toLowerCase();
  if (uCity && ((sCity && (sCity.includes(uCity) || uCity.includes(sCity))) || sLoc.includes(uCity))) {
    return 2;
  }

  const uState = String(userLocation.state || "").trim().toLowerCase();
  const sState = String(shop.state || shop.rawShop?.state || "").trim().toLowerCase();
  if (uState && ((sState && sState === uState) || sLoc.includes(uState))) {
    return 1;
  }
  return 0;
}

/**
 * Formats coordinates as PostGIS WKT 'POINT(longitude latitude)'.
 */
export function formatWktPoint(lng, lat) {
  if (lng === "" || lng === null || lng === undefined || lat === "" || lat === null || lat === undefined) {
    return null;
  }
  const lngNum = Number(lng);
  const latNum = Number(lat);
  if (!Number.isFinite(lngNum) || !Number.isFinite(latNum)) {
    return null;
  }
  return `POINT(${lngNum} ${latNum})`;
}

/**
 * Parses a PostGIS WKT 'POINT(longitude latitude)' string into { longitude, latitude }.
 */
export function parseWktPoint(value) {
  if (!value || typeof value !== "string") return null;
  const match = value
    .trim()
    .match(/^POINT\s*\(\s*([-+]?\d+(?:\.\d+)?)\s+([-+]?\d+(?:\.\d+)?)\s*\)$/i);
  if (!match) return null;
  const longitude = Number(match[1]);
  const latitude = Number(match[2]);
  if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) return null;
  return { longitude, latitude };
}
