import { useState, useCallback, useEffect, useRef } from "react";
import {
  detectCurrentLocation,
  detectApproximateLocation,
  reverseGeocodeCoords,
  calculateDistanceKm,
  getShopDistanceKm,
  getLocationMatchScore,
} from "../locationUtils";

const CUSTOMER_LOC_KEY = "ql_customer_location";
const PROMPT_DISMISSED_KEY = "ql_loc_prompt_dismissed";

function readCachedLocation() {
  try {
    const raw = localStorage.getItem(CUSTOMER_LOC_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && Number.isFinite(Number(parsed.lat)) && Number.isFinite(Number(parsed.lng))) {
      return parsed;
    }
  } catch {
    // Ignore malformed cached location
  }
  return null;
}

function saveCachedLocation(loc) {
  try {
    if (loc) {
      localStorage.setItem(CUSTOMER_LOC_KEY, JSON.stringify(loc));
    } else {
      localStorage.removeItem(CUSTOMER_LOC_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function useCustomerLocation({ autoDetect = false, watchPosition = false } = {}) {
  const [userLocation, setUserLocation] = useState(() => readCachedLocation());
  const [isLocating, setIsLocating] = useState(false);
  const [locationNotice, setLocationNotice] = useState("");
  const [locationError, setLocationError] = useState("");
  const [permissionStatus, setPermissionStatus] = useState("prompt");
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const autoDetectedRef = useRef(false);
  const lastWatchedRef = useRef(null);

  const handleDetectCurrentLocation = useCallback(
    async ({ silent = false, openModalOnDenied = true } = {}) => {
      setIsLocating(true);
      if (!silent) {
        setLocationError("");
      }
      setLocationNotice("");

      try {
        const detected = await detectCurrentLocation();
        const label =
          detected.address ||
          [detected.city, detected.state].filter(Boolean).join(", ") ||
          `${detected.lat}, ${detected.lng}`;

        const locObj = {
          lat: detected.lat,
          lng: detected.lng,
          accuracy: detected.accuracy ?? null,
          city: detected.city || "",
          state: detected.state || "",
          pincode: detected.pincode || "",
          label,
          isApproximate: Boolean(detected.isApproximate),
        };
        setUserLocation(locObj);
        saveCachedLocation(locObj);
        lastWatchedRef.current = {
          lat: detected.lat,
          lng: detected.lng,
          accuracy: detected.accuracy ?? null,
        };
        setPermissionStatus("granted");
        setLocationModalOpen(false);
        setLocationError("");

        if (detected.isApproximate) {
          setLocationNotice(
            `Approximate location detected (${label}). Drag your pin or click the map to adjust.`
          );
        } else {
          setLocationNotice(`Current location detected: ${label}`);
        }
        return { ...detected, label };
      } catch (err) {
        const isDenied =
          err?.cause?.code === 1 ||
          String(err?.message || "").toLowerCase().includes("denied");
        if (isDenied) {
          setPermissionStatus("denied");
          if (!silent && openModalOnDenied) {
            setLocationModalOpen(true);
          }
        }
        if (!silent) {
          setLocationError(
            err?.message || "Unable to detect current location. Click on the map to drop your pin."
          );
        }
        return null;
      } finally {
        setIsLocating(false);
      }
    },
    []
  );

  // Check browser geolocation permission state & listen for site-setting changes
  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.permissions?.query) return;
    let permObj = null;
    let mounted = true;

    navigator.permissions
      .query({ name: "geolocation" })
      .then((status) => {
        if (!mounted) return;
        permObj = status;
        setPermissionStatus(status.state);
        status.onchange = () => {
          if (!mounted) return;
          setPermissionStatus(status.state);
          if (status.state === "granted") {
            setLocationModalOpen(false);
            setLocationError("");
            handleDetectCurrentLocation({ silent: true, openModalOnDenied: false });
          }
        };
      })
      .catch(() => {});

    return () => {
      mounted = false;
      if (permObj) permObj.onchange = null;
    };
  }, [handleDetectCurrentLocation]);

  // On customer login/mount: auto-detect if already granted, or show permission popup if not yet decided
  useEffect(() => {
    if (!autoDetect || autoDetectedRef.current) return;
    autoDetectedRef.current = true;

    let cancelled = false;
    const initLocation = async () => {
      let state = "prompt";
      try {
        if (navigator.permissions?.query) {
          const perm = await navigator.permissions.query({ name: "geolocation" });
          state = perm.state;
          if (!cancelled) setPermissionStatus(state);
        }
      } catch {
        // Fallback when Permissions API is unavailable
      }

      if (cancelled) return;

      if (state === "granted") {
        handleDetectCurrentLocation({ silent: true, openModalOnDenied: false });
      } else if ((state === "prompt" || state === "denied") && !readCachedLocation()) {
        try {
          if (!sessionStorage.getItem(PROMPT_DISMISSED_KEY)) {
            setLocationModalOpen(true);
          }
        } catch {
          setLocationModalOpen(true);
        }
      }
    };

    initLocation();
    return () => {
      cancelled = true;
    };
  }, [autoDetect, handleDetectCurrentLocation]);

  const handleUseApproximateLocation = useCallback(async () => {
    setIsLocating(true);
    setLocationError("");
    setLocationNotice("");
    try {
      const detected = await detectApproximateLocation();
      if (!detected) {
        setLocationError("Could not detect approximate location. Please pick a point on the map.");
        return null;
      }
      const label =
        detected.address ||
        [detected.city, detected.state].filter(Boolean).join(", ") ||
        `${detected.lat}, ${detected.lng}`;
      const locObj = {
        lat: detected.lat,
        lng: detected.lng,
        city: detected.city || "",
        state: detected.state || "",
        pincode: detected.pincode || "",
        label,
        isApproximate: true,
      };
      setUserLocation(locObj);
      saveCachedLocation(locObj);
      lastWatchedRef.current = { lat: detected.lat, lng: detected.lng };
      setLocationModalOpen(false);
      setLocationNotice(`Approximate location detected (${label}).`);
      return { ...detected, label };
    } finally {
      setIsLocating(false);
    }
  }, []);

  const dismissLocationModal = useCallback(() => {
    setLocationModalOpen(false);
    try {
      sessionStorage.setItem(PROMPT_DISMISSED_KEY, "1");
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Continuously track GPS movement ONLY after permission is granted
  useEffect(() => {
    if (
      !watchPosition ||
      permissionStatus !== "granted" ||
      typeof navigator === "undefined" ||
      !navigator.geolocation
    ) {
      return;
    }

    let cancelled = false;
    const watchId = navigator.geolocation.watchPosition(
      async (pos) => {
        if (cancelled) return;
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const accuracy = Number.isFinite(pos.coords.accuracy)
          ? Math.round(pos.coords.accuracy)
          : null;
        const prev = lastWatchedRef.current;

        // Ignore noisy cell-tower / Wi-Fi jumps when we already have a much better fix
        if (
          prev &&
          prev.accuracy !== null &&
          accuracy !== null &&
          accuracy > 1500 &&
          prev.accuracy < accuracy
        ) {
          return;
        }

        const movedKm = prev ? calculateDistanceKm(prev.lat, prev.lng, lat, lng) : null;

        if (prev && movedKm !== null && movedKm < 0.2) {
          return;
        }
        lastWatchedRef.current = { lat, lng, accuracy };

        const geo = await reverseGeocodeCoords(lat, lng).catch(() => ({}));
        if (cancelled) return;

        const label =
          geo.address ||
          [geo.city, geo.state].filter(Boolean).join(", ") ||
          `${lat}, ${lng}`;

        const nextLoc = {
          lat,
          lng,
          accuracy,
          city: geo.city || "",
          state: geo.state || "",
          pincode: geo.pincode || "",
          label,
          isApproximate: false,
        };
        setUserLocation(nextLoc);
        saveCachedLocation(nextLoc);
      },
      () => {
        // Ignore watch errors silently when GPS permission is unavailable
      },
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 15000 }
    );

    return () => {
      cancelled = true;
      navigator.geolocation.clearWatch(watchId);
    };
  }, [watchPosition, permissionStatus]);

  const handleSetCustomLocation = useCallback(async (lat, lng) => {
    setLocationError("");
    setIsLocating(true);
    const initialLoc = {
      lat,
      lng,
      city: "",
      state: "",
      pincode: "",
      label: `${lat}, ${lng}`,
      isApproximate: false,
    };
    setUserLocation(initialLoc);
    saveCachedLocation(initialLoc);

    try {
      const geo = await reverseGeocodeCoords(lat, lng);
      const label =
        geo.address ||
        [geo.city, geo.state].filter(Boolean).join(", ") ||
        `${lat}, ${lng}`;

      const resolvedLoc = {
        lat,
        lng,
        city: geo.city || "",
        state: geo.state || "",
        pincode: geo.pincode || "",
        label,
        isApproximate: false,
      };
      setUserLocation(resolvedLoc);
      saveCachedLocation(resolvedLoc);
      setLocationNotice(`Location pinned: ${label}`);
    } finally {
      setIsLocating(false);
    }
  }, []);

  const handleClearLocation = useCallback(() => {
    setUserLocation(null);
    saveCachedLocation(null);
    setLocationNotice("");
    setLocationError("");
  }, []);

  const sortShopsByDistance = useCallback(
    (shopsList) => {
      if (!userLocation) return shopsList;
      return [...shopsList].sort((a, b) => {
        const distA = getShopDistanceKm(userLocation, a);
        const distB = getShopDistanceKm(userLocation, b);
        if (distA !== null && distB !== null && distA !== distB) {
          return distA - distB;
        }
        if (distA !== null && distB === null) return -1;
        if (distA === null && distB !== null) return 1;

        const matchA = getLocationMatchScore(userLocation, a);
        const matchB = getLocationMatchScore(userLocation, b);
        return matchB - matchA;
      });
    },
    [userLocation]
  );

  return {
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
  };
}
