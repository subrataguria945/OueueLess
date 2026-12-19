import { useState, useEffect, useRef, useMemo } from "react";
import { useParams, useNavigate, useLocation } from "react-router";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { ShopAvatar } from "./ShopAvatar";
import {
  loadCachedCustomerShops,
  fetchCustomerShops,
  fetchShopServicesFromApi,
  fetchShopCombosFromApi,
  fetchPublicShopStaffFromApi,
  fetchShopCountersFromApi,
  generateDayTimeSlots,
  getOperatingHoursForDate,
  getShopBookingSlotInterval,
} from "./shopUtils";
import { hasCustomerSession } from "./apiClient";
import {
  fetchShopServiceDetails,
  fetchCustomerBookingsFromApi,
  fetchShopSlotsFromApi,
  bookCustomerTokenInApi,
  cancelCustomerTokenInApi,
  loadCustomerAccountBookings,
  saveCustomerAccountBookings,
  isActiveTokenStatus,
} from "./customer/customerApi";
import { TokenQrCode } from "./customer/components/TokenQrCode";
import { QueueLessLoader } from "./components/QueueLessLoader";
import { useCustomerLocation } from "./customer/useCustomerLocation";
import { getShopDistanceKm, formatDistanceLabel, isValidLatLng } from "./locationUtils";
import {
  MAP_STYLE_BUTTONS,
  attachTileLayerWithFallback,
  buildGoogleMapsDirectionsUrl,
} from "./mapConfig";
import "./CustomerHome.css";
import "./CustomerShopDetailsPage.css";

function formatServicePrice(price) {
  if (price === null || price === undefined || String(price).trim() === "") {
    return "Standard Rate";
  }
  const num = Number(price);
  if (!Number.isFinite(num)) return String(price);
  if (num === 0) return "Free";
  return `₹${num.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

function getLocalIsoDate(dateObj = new Date()) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function buildBookingDatesList(daysCount = 6) {
  const list = [];
  const base = new Date();
  for (let i = 0; i < daysCount; i += 1) {
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i);
    const iso = getLocalIsoDate(d);
    const label =
      i === 0
        ? "Today"
        : i === 1
        ? "Tomorrow"
        : d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
    const subLabel =
      i <= 1
        ? d.toLocaleDateString("en-IN", { day: "numeric", month: "short" })
        : d.toLocaleDateString("en-IN", { weekday: "long" });
    list.push({ iso, label, subLabel });
  }
  return list;
}

function createDetailShopPin(isOpen) {
  const fill = isOpen ? "#059669" : "#dc2626";
  return L.divIcon({
    className: "ql-sd-map-pin",
    iconSize: [34, 42],
    iconAnchor: [17, 40],
    html: `
      <svg width="34" height="42" viewBox="0 0 32 40" fill="none" style="filter:drop-shadow(0 4px 8px rgba(15,23,42,0.36))">
        <path d="M16 0C7.163 0 0 7.163 0 16c0 11.045 14.2 22.8 14.805 23.295a1.9 1.9 0 0 0 2.39 0C17.8 38.8 32 27.045 32 16 32 7.163 24.837 0 16 0Z" fill="${fill}" stroke="#ffffff" stroke-width="1.5"/>
        <circle cx="16" cy="15" r="6" fill="#ffffff"/>
      </svg>
    `,
  });
}

function createDetailUserPin() {
  return L.divIcon({
    className: "ql-sd-map-pin",
    iconSize: [22, 22],
    iconAnchor: [11, 11],
    html: `<div class="ql-sd-user-dot" title="Your location"></div>`,
  });
}

export function CustomerShopDetailsPage() {
  const { shopId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const routeShop = location.state?.shop || null;

  const { userLocation } = useCustomerLocation({ autoDetect: false, watchPosition: false });

  const [currentUser] = useState(() => {
    if (!hasCustomerSession()) return null;
    try {
      const str = localStorage.getItem("user") || sessionStorage.getItem("user");
      return str ? JSON.parse(str) : null;
    } catch {
      return null;
    }
  });

  const [shop, setShop] = useState(() => {
    if (routeShop && String(routeShop.id) === String(shopId)) return routeShop;
    const cached = loadCachedCustomerShops();
    return cached.find((s) => String(s?.id) === String(shopId)) || null;
  });
  const [detailData, setDetailData] = useState(null);
  const [apiServices, setApiServices] = useState([]);
  const [shopCombos, setShopCombos] = useState([]);
  const [selectedComboId, setSelectedComboId] = useState(null);
  const [staffList, setStaffList] = useState([]);
  const [countersListData, setCountersListData] = useState([]);
  const [isLoading, setIsLoading] = useState(!shop);
  const [mapStyle, setMapStyle] = useState("streets");

  const [selectedService, setSelectedService] = useState("");
  const [selectedServiceId, setSelectedServiceId] = useState(
    () => shop?.serviceId ?? null
  );
  const [selectedCounter, setSelectedCounter] = useState("Any Available Counter");
  const [selectedCounterId, setSelectedCounterId] = useState("any");
  const [selectedStaffId, setSelectedStaffId] = useState("any");
  const todayIsoDate = getLocalIsoDate();
  const [selectedBookingDate, setSelectedBookingDate] = useState(() => {
    const passed = location.state?.selectedDate;
    return passed && passed >= getLocalIsoDate() ? passed : getLocalIsoDate();
  });
  const [bookingMode, setBookingMode] = useState(1); // 1 = Live, 2 = Slot
  const [selectedTimeSlot, setSelectedTimeSlot] = useState("");
  const [apiSlots, setApiSlots] = useState(null);
  const [isSlotsLoading, setIsSlotsLoading] = useState(false);
  const [slotsApiError, setSlotsApiError] = useState("");
  const [slotViewFilter, setSlotViewFilter] = useState("all");
  const [serviceQuery, setServiceQuery] = useState("");
  const [serviceSort, setServiceSort] = useState("default");
  const [servicesExpanded, setServicesExpanded] = useState(false);
  const [staffQuery, setStaffQuery] = useState("");
  const [isBookingSubmitting, setIsBookingSubmitting] = useState(false);
  const [bookingError, setBookingError] = useState("");
  const [customerTokensList, setCustomerTokensList] = useState([]);
  const [isCancelling, setIsCancelling] = useState(false);
  const [bookedToken, setBookedToken] = useState(() => {
    if (!hasCustomerSession()) return null;
    const stored = loadCustomerAccountBookings();
    const tok = stored?.activeToken;
    if (tok && isActiveTokenStatus(tok.status) && String(tok.shopId) === String(shopId)) {
      return tok;
    }
    return null;
  });
  const [toast, setToast] = useState({ visible: false, message: "", type: "success" });

  const mapElRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const tileLayerRef = useRef(null);
  const bookingCardRef = useRef(null);

  const showToast = (message, type = "success") => {
    setToast({ visible: true, message, type });
    setTimeout(() => {
      setToast((prev) => ({ ...prev, visible: false }));
    }, 3200);
  };

  // Load shop details, services, combos, staff, counters, and bookings progressively
  useEffect(() => {
    let active = true;
    Promise.resolve().then(async () => {
      if (!active) return;
      if (!shop) setIsLoading(true);

      const detailsPromise = fetchShopServiceDetails(shopId, { fresh: true }).then((details) => {
        if (!active || !details) return details;
        setDetailData(details);
        const modeFromApi = Number(
          details.raw?.booking_mode ?? details.raw?.data?.booking_mode ?? 3
        );
        const queueOpenFromApi =
          details.raw?.is_queue_open !== undefined
            ? Boolean(details.raw.is_queue_open)
            : details.raw?.data?.is_queue_open !== undefined
            ? Boolean(details.raw.data.is_queue_open)
            : true;
        if (modeFromApi === 1) {
          setBookingMode(1);
        } else if (modeFromApi === 2) {
          setBookingMode(2);
        } else if (!queueOpenFromApi) {
          setBookingMode(2);
        }
        return details;
      });

      const servicesPromise = hasCustomerSession()
        ? fetchShopServicesFromApi(shopId).then((srvPayload) => {
            if (active && srvPayload?.ok && Array.isArray(srvPayload.services) && srvPayload.services.length > 0) {
              setApiServices(srvPayload.services);
            }
            return srvPayload;
          })
        : Promise.resolve(null);

      // Fire secondary requests in parallel without blocking initial render
      if (!shop) {
        fetchCustomerShops()
          .then((allList) => {
            if (!active || !Array.isArray(allList)) return;
            const matched = allList.find((s) => String(s?.id) === String(shopId));
            if (matched) setShop((prev) => ({ ...prev, ...matched }));
          })
          .catch(() => {});
      }

      fetchShopCombosFromApi(shopId, { includeInactive: false })
        .then((cmbPayload) => {
          if (!active || !cmbPayload?.ok || !Array.isArray(cmbPayload.combos)) return;
          const nowMs = Date.now();
          const activeValidCombos = cmbPayload.combos.filter((c) => {
            if (!c.isActive) return false;
            if (c.validFrom && new Date(c.validFrom).getTime() > nowMs) return false;
            if (c.validUntil && new Date(c.validUntil).getTime() < nowMs) return false;
            return true;
          });
          setShopCombos(activeValidCombos);
        })
        .catch(() => {});

      fetchPublicShopStaffFromApi(shopId)
        .then((stfPayload) => {
          if (active && stfPayload?.ok && Array.isArray(stfPayload.staff)) {
            setStaffList(stfPayload.staff.filter((st) => st.isActive !== false));
          }
        })
        .catch(() => {});

      if (hasCustomerSession()) {

        fetchShopCountersFromApi(shopId)
          .then((cntPayload) => {
            if (active && cntPayload?.ok && Array.isArray(cntPayload.counters) && cntPayload.counters.length > 0) {
              setCountersListData(cntPayload.counters);
            }
          })
          .catch(() => {});

        fetchCustomerBookingsFromApi()
          .then((bookings) => {
            if (!active || !bookings?.supported) return;
            const allHist = Array.isArray(bookings.history) ? bookings.history : [];
            setCustomerTokensList(allHist);
            if (bookings.activeToken && String(bookings.activeToken.shopId) === String(shopId)) {
              setBookedToken(bookings.activeToken);
            }
          })
          .catch(() => {});
      }

      try {
        await Promise.allSettled([detailsPromise, servicesPromise]);
      } finally {
        if (active) setIsLoading(false);
      }
    });

    const refreshStaffAndCounters = () => {
      if (!active || (typeof document !== "undefined" && document.visibilityState !== "visible")) {
        return;
      }
      fetchPublicShopStaffFromApi(shopId)
        .then((stfPayload) => {
          if (active && stfPayload?.ok && Array.isArray(stfPayload.staff)) {
            setStaffList(stfPayload.staff.filter((st) => st.isActive !== false));
          }
        })
        .catch(() => {});
      if (hasCustomerSession()) {
        fetchShopCountersFromApi(shopId)
          .then((cntPayload) => {
            if (active && cntPayload?.ok && Array.isArray(cntPayload.counters) && cntPayload.counters.length > 0) {
              setCountersListData(cntPayload.counters);
            }
          })
          .catch(() => {});
      }
    };

    const staffRefreshTimer = setInterval(refreshStaffAndCounters, 15000);
    document.addEventListener("visibilitychange", refreshStaffAndCounters);

    return () => {
      active = false;
      clearInterval(staffRefreshTimer);
      document.removeEventListener("visibilitychange", refreshStaffAndCounters);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shopId]);

  // Silently refresh active booked token every 10s so counter allocation & queue position update live
  useEffect(() => {
    if (!hasCustomerSession() || !bookedToken || !isActiveTokenStatus(bookedToken.status)) {
      return undefined;
    }
    let active = true;
    const isPendingCounter = (c) =>
      !c || c === "Auto-allocates with staff" || c === "Any Counter" || c === "Any Available Counter";

    const refreshBookedToken = async () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      try {
        const bookings = await fetchCustomerBookingsFromApi();
        if (!active || !bookings?.supported) return;
        const allHist = Array.isArray(bookings.history) ? bookings.history : [];
        setCustomerTokensList(allHist);

        const match =
          (bookings.activeToken &&
          (String(bookings.activeToken.id) === String(bookedToken.id) ||
            (String(bookings.activeToken.shopId) === String(shopId) &&
              bookings.activeToken.tokenNumber === bookedToken.tokenNumber))
            ? bookings.activeToken
            : null) ||
          allHist.find(
            (t) =>
              String(t.id) === String(bookedToken.id) ||
              (String(t.shopId) === String(shopId) && t.tokenNumber === bookedToken.tokenNumber)
          );

        if (!match) return;

        const wasPending = isPendingCounter(bookedToken.counter);
        const nowAssigned = !isPendingCounter(match.counter);
        if (wasPending && nowAssigned) {
          showToast(`Counter allocated: ${match.counter} for Token ${match.tokenNumber}!`, "success");
        }

        const merged = {
          ...bookedToken,
          ...match,
          service: bookedToken.service || match.service,
          shopAddress: bookedToken.shopAddress || match.shopAddress,
          staffName: match.staffName || bookedToken.staffName || null,
          servicePrice: bookedToken.servicePrice ?? match.servicePrice ?? null,
          counter: nowAssigned ? match.counter : bookedToken.counter,
        };
        setBookedToken(merged);
        saveCustomerAccountBookings({
          activeToken: isActiveTokenStatus(merged.status) ? merged : null,
          history: allHist,
        });
      } catch {
        // Silent background refresh
      }
    };

    const timerId = setInterval(refreshBookedToken, 10000);
    document.addEventListener("visibilitychange", refreshBookedToken);
    return () => {
      active = false;
      clearInterval(timerId);
      document.removeEventListener("visibilitychange", refreshBookedToken);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shopId, bookedToken?.id, bookedToken?.status, bookedToken?.counter]);

  useEffect(() => {
    if (location.state?.scrollToBook && bookingCardRef.current) {
      const timer = setTimeout(() => {
        bookingCardRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }, 250);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [location.state?.scrollToBook]);

  const raw = detailData?.shop || shop?.rawShop || {};
  const displayName = raw.shop_name || raw.name || shop?.name || "Shop Details";
  const categoryLabel = shop?.categoryLabel || raw.category || "Local Service";
  const description = raw.description || shop?.description || "";
  const fullAddress =
    [raw.address, raw.city, raw.state, raw.pincode]
      .filter(
        (p) => p && typeof p !== "object" && String(p).trim() && String(p).trim() !== "N/A"
      )
      .join(", ") ||
    shop?.location ||
    "Address not provided yet";

  const phone = raw.phone || shop?.phone || "";
  const email = raw.email || shop?.email || "";
  const ownerName = raw.owner_name || shop?.owner || "";
  const maxDailyTokens = raw.max_daily_tokens ?? shop?.maxDailyTokens ?? null;
  const shopLat = raw.latitude ?? shop?.latitude ?? null;
  const shopLng = raw.longitude ?? shop?.longitude ?? null;
  const hasMapCoords = isValidLatLng(shopLat, shopLng);
  const distLabel = formatDistanceLabel(getShopDistanceKm(userLocation, shop));
  const directionsUrl = buildGoogleMapsDirectionsUrl({
    latitude: shopLat,
    longitude: shopLng,
    address: fullAddress,
    name: displayName,
  });

  const liveQueue = detailData?.queue || null;
  const currentServing = liveQueue?.currentServing || shop?.currentServing || "--";
  const peopleInQueue = liveQueue?.waitingCount ?? shop?.peopleInQueue ?? 0;
  const estWait =
    liveQueue?.estWaitMins && liveQueue.estWaitMins > 0
      ? `~${liveQueue.estWaitMins} mins`
      : shop?.estWait || "--";

  const detailServices = detailData?.services;
  const shopRawServices = shop?.rawServices;
  const shopServices = shop?.services;
  const shopDefaultServiceId = shop?.serviceId ?? null;

  // Merge services with price & duration from GET /shops/{id}/services, GET /shops/{id}, or shop object
  const servicesOptions = useMemo(() => {
    const map = new Map();
    const upsert = (item) => {
      if (!item || !item.name) return;
      if (item.isActive === false) return;
      const key = item.name.toLowerCase();
      const prev = map.get(key) || {};
      map.set(key, {
        id: item.serviceId ?? item.id ?? prev.id ?? null,
        name: item.name,
        price:
          item.price !== undefined && item.price !== null
            ? item.price
            : prev.price ?? null,
        estimatedTimeMin:
          item.estimatedTimeMin !== undefined && item.estimatedTimeMin !== null
            ? item.estimatedTimeMin
            : prev.estimatedTimeMin ?? null,
        description: item.description || prev.description || "",
      });
    };

    if (Array.isArray(shopServices)) {
      shopServices.forEach((name) => upsert({ id: shopDefaultServiceId, name }));
    }
    if (Array.isArray(shopRawServices)) {
      shopRawServices.forEach((s) =>
        upsert({
          id: s?.service_id ?? s?.serviceId ?? s?.id ?? null,
          name: s?.service_name || s?.name || "",
          price: s?.price ?? s?.service_price ?? null,
          estimatedTimeMin: s?.estimated_time_min ?? s?.estimatedTimeMin ?? null,
          isActive: s?.is_active ?? s?.isActive ?? true,
        })
      );
    }
    if (Array.isArray(detailServices)) {
      detailServices.forEach((s) => upsert(s));
    }
    if (Array.isArray(apiServices)) {
      apiServices.forEach((s) => upsert(s));
    }

    const list = Array.from(map.values());
    if (list.length === 0) {
      list.push({
        id: shopDefaultServiceId,
        name: "General Service",
        price: null,
        estimatedTimeMin: null,
        description: "",
      });
    }
    return list;
  }, [apiServices, detailServices, shopRawServices, shopServices, shopDefaultServiceId]);

  const normalizedCounters = useMemo(() => {
    if (countersListData.length > 0) return countersListData;
    return [];
  }, [countersListData]);

  // Merge staff from /staff endpoint + any staff assigned directly on counters
  const staffDirectory = useMemo(() => {
    const byKey = new Map();
    staffList.forEach((st) => {
      const assignedCounter = normalizedCounters.find(
        (c) =>
          (st.staffId && c.staffId === st.staffId) ||
          (st.userId && c.staffUserId === st.userId) ||
          (st.name && c.staffName && c.staffName.toLowerCase() === st.name.toLowerCase())
      );
      byKey.set(`staff-${st.staffId}`, {
        id: String(st.staffId),
        staffId: st.staffId ?? null,
        name: st.name,
        profileImage: st.profileImage || null,
        bio: st.bio || "",
        specialty: st.specialty || "",
        experienceYears: st.experienceYears ?? null,
        roleName: st.roleName || "Staff Member",
        counterId: assignedCounter?.counterId
          ? String(assignedCounter.counterId)
          : st.currentCounterId
          ? String(st.currentCounterId)
          : null,
        counterName: assignedCounter?.name || st.currentCounterName || null,
        counterIsOpen: assignedCounter
          ? Boolean(assignedCounter.isOpen)
          : Boolean(st.currentCounterId || st.currentCounterName),
        isAvailable: assignedCounter ? assignedCounter.isOpen : true,
      });
    });

    normalizedCounters.forEach((cnt) => {
      const resolvedStaffName = cnt.staffName || (cnt.staffId ? `Staff #${cnt.staffId}` : "");
      if (!resolvedStaffName) return;
      const already = Array.from(byKey.values()).some(
        (item) => item.name.toLowerCase() === resolvedStaffName.toLowerCase()
      );
      if (!already) {
        byKey.set(`cnt-staff-${cnt.counterId}`, {
          id: `counter-staff-${cnt.staffId || cnt.counterId}`,
          staffId: cnt.staffId ?? null,
          name: resolvedStaffName,
          roleName: "Counter Staff",
          counterId: cnt.counterId ? String(cnt.counterId) : null,
          counterName: cnt.name,
          counterIsOpen: Boolean(cnt.isOpen),
          isAvailable: cnt.isOpen,
        });
      }
    });

    return Array.from(byKey.values());
  }, [staffList, normalizedCounters]);

  const selectedComboObj =
    shopCombos.find((c) => String(c.comboId) === String(selectedComboId)) || null;
  const selectedServiceObj =
    servicesOptions.find((s) => s.name === selectedService) || servicesOptions[0];
  const effectiveBookedServiceName = selectedComboObj
    ? selectedComboObj.comboName
    : selectedServiceObj?.name || selectedService;
  const effectiveBookedPrice = selectedComboObj
    ? selectedComboObj.comboPrice
    : selectedServiceObj?.price;
  const selectedStaffObj =
    staffDirectory.find((st) => st.id === selectedStaffId) || null;
  const isOpenNow = shop?.status === "open";

  const filteredServicesOptions = useMemo(() => {
    const q = serviceQuery.trim().toLowerCase();
    const list = servicesOptions.filter((srv) => {
      if (!q) return true;
      const sName = String(srv.name || "").toLowerCase();
      const sDesc = String(srv.description || "").toLowerCase();
      const sPrice = formatServicePrice(srv.price).toLowerCase();
      return sName.includes(q) || sDesc.includes(q) || sPrice.includes(q);
    });

    if (serviceSort === "price-asc") {
      return [...list].sort((a, b) => {
        const pa = a.price !== null && a.price !== undefined ? Number(a.price) : Number.MAX_SAFE_INTEGER;
        const pb = b.price !== null && b.price !== undefined ? Number(b.price) : Number.MAX_SAFE_INTEGER;
        return pa - pb;
      });
    }
    if (serviceSort === "price-desc") {
      return [...list].sort((a, b) => {
        const pa = a.price !== null && a.price !== undefined ? Number(a.price) : -1;
        const pb = b.price !== null && b.price !== undefined ? Number(b.price) : -1;
        return pb - pa;
      });
    }
    if (serviceSort === "fastest") {
      return [...list].sort((a, b) => {
        const ta = a.estimatedTimeMin ? Number(a.estimatedTimeMin) : Number.MAX_SAFE_INTEGER;
        const tb = b.estimatedTimeMin ? Number(b.estimatedTimeMin) : Number.MAX_SAFE_INTEGER;
        return ta - tb;
      });
    }
    return list;
  }, [servicesOptions, serviceQuery, serviceSort]);

  const filteredStaffDirectory = useMemo(() => {
    const q = staffQuery.trim().toLowerCase();
    if (!q) return staffDirectory;
    return staffDirectory.filter(
      (st) =>
        String(st.name || "").toLowerCase().includes(q) ||
        String(st.roleName || "").toLowerCase().includes(q) ||
        String(st.counterName || "").toLowerCase().includes(q)
    );
  }, [staffDirectory, staffQuery]);

  const bookingDatesList = useMemo(() => buildBookingDatesList(6), []);

  const detailRawPayload = detailData?.raw;
  const openTimeRaw = raw.open_time || raw.opening_time || raw.start_time || "";
  const closeTimeRaw = raw.close_time || raw.closing_time || raw.end_time || "";
  const countersCountForCapacity = Math.max(1, normalizedCounters.length);
  const daySchedule = useMemo(
    () =>
      getOperatingHoursForDate(
        raw.operating_hours || shop?.operatingHours,
        selectedBookingDate,
        openTimeRaw,
        closeTimeRaw
      ),
    [raw.operating_hours, shop?.operatingHours, selectedBookingDate, openTimeRaw, closeTimeRaw]
  );
  const slotIntervalMins = getShopBookingSlotInterval(shop?.id, raw);
  const shopBookingMode = Number(
    raw?.booking_mode ?? detailRawPayload?.booking_mode ?? detailRawPayload?.data?.booking_mode ?? 3
  );
  const isQueueOpenFlag =
    raw?.is_queue_open !== undefined
      ? Boolean(raw.is_queue_open)
      : shop?.isQueueOpen !== undefined
      ? Boolean(shop.isQueueOpen)
      : isOpenNow;
  const effectiveBookingMode =
    shopBookingMode === 1 ? 1 : shopBookingMode === 2 ? 2 : bookingMode;
  const hasServiceOrComboSelected = Boolean(
    selectedComboId ||
      selectedServiceId ||
      (selectedService && servicesOptions.some((s) => s.name === selectedService))
  );

  // Fetch slots from GET /shops/{shop_id}/slots ONLY after a service/combo is selected
  useEffect(() => {
    if (!shopId || !hasServiceOrComboSelected || effectiveBookingMode === 1) {
      return;
    }

    let active = true;
    Promise.resolve().then(async () => {
      if (!active) return;
      setIsSlotsLoading(true);
      setSlotsApiError("");
      try {
        const res = await fetchShopSlotsFromApi(shopId, {
          date: selectedBookingDate,
          serviceId:
            selectedServiceId ||
            selectedServiceObj?.id ||
            selectedComboObj?.services?.[0]?.serviceId ||
            null,
          comboId: selectedComboId,
          counterId: selectedCounterId === "any" ? null : selectedCounterId,
        });
        if (!active) return;
        if (res?.supported) {
          setApiSlots(Array.isArray(res.slots) ? res.slots : []);
          if (res.error) setSlotsApiError(res.error);
        } else {
          setApiSlots(null);
        }
      } catch {
        if (active) setApiSlots(null);
      } finally {
        if (active) setIsSlotsLoading(false);
      }
    });

    return () => {
      active = false;
    };
  }, [
    shopId,
    hasServiceOrComboSelected,
    effectiveBookingMode,
    selectedBookingDate,
    selectedServiceId,
    selectedServiceObj?.id,
    selectedComboId,
    selectedComboObj?.services,
    selectedCounterId,
  ]);

  const dayTimeSlots = useMemo(() => {
    if (hasServiceOrComboSelected && effectiveBookingMode !== 1 && Array.isArray(apiSlots)) {
      return apiSlots;
    }
    const busyCounts = new Map();
    const rawTokens = Array.isArray(detailRawPayload?.tokens)
      ? detailRawPayload.tokens
      : Array.isArray(detailRawPayload?.data?.tokens)
      ? detailRawPayload.data.tokens
      : [];
    rawTokens.forEach((tok) => {
      const slotText = String(tok?.time_slot || tok?.timeSlot || "").trim();
      if (!slotText) return;
      const startPart = slotText.split("–")[0].trim();
      busyCounts.set(startPart, (busyCounts.get(startPart) || 0) + 1);
    });

    return generateDayTimeSlots({
      selectedDate: selectedBookingDate,
      todayStr: todayIsoDate,
      isShopOpen: isOpenNow,
      isDayClosed: daySchedule.isClosed,
      openTimeStr: daySchedule.open,
      closeTimeStr: daySchedule.close,
      intervalMins: slotIntervalMins,
      busyCountsByLabel: busyCounts,
      maxPerSlot: Math.max(3, countersCountForCapacity * 2),
    });
  }, [
    hasServiceOrComboSelected,
    effectiveBookingMode,
    apiSlots,
    detailRawPayload,
    selectedBookingDate,
    todayIsoDate,
    isOpenNow,
    daySchedule,
    slotIntervalMins,
    countersCountForCapacity,
  ]);

  const availableTimeSlots = useMemo(
    () => dayTimeSlots.filter((sl) => sl.isAvailable),
    [dayTimeSlots]
  );

  const visibleTimeSlots = useMemo(
    () => (slotViewFilter === "available" ? availableTimeSlots : dayTimeSlots),
    [slotViewFilter, availableTimeSlots, dayTimeSlots]
  );

  const groupedVisibleSlots = useMemo(() => {
    const groups = [
      { key: "Morning", icon: "🌅", label: "Morning (Before 12 PM)", items: [] },
      { key: "Afternoon", icon: "☀️", label: "Afternoon (12 PM – 5 PM)", items: [] },
      { key: "Evening", icon: "🌆", label: "Evening (After 5 PM)", items: [] },
    ];
    const byKey = new Map(groups.map((g) => [g.key, g]));
    visibleTimeSlots.forEach((sl) => {
      byKey.get(sl.period)?.items.push(sl);
    });
    return groups.filter((g) => g.items.length > 0);
  }, [visibleTimeSlots]);

  const selectedSlotObj = useMemo(
    () =>
      availableTimeSlots.find(
        (s) => s.label === selectedTimeSlot || s.slotTime === selectedTimeSlot
      ) || null,
    [availableTimeSlots, selectedTimeSlot]
  );

  const resolvedBookingTimeLabel = useMemo(() => {
    if (effectiveBookingMode === 1) {
      return "Instant Next Turn (Live Queue)";
    }
    if (selectedSlotObj) return selectedSlotObj.label;
    return "Select a time slot";
  }, [effectiveBookingMode, selectedSlotObj]);

  const targetBookingDateIso = effectiveBookingMode === 1 ? todayIsoDate : selectedBookingDate;

  const existingActiveTokenForDate = useMemo(() => {
    const pool = [...(customerTokensList || []), ...(bookedToken ? [bookedToken] : [])];
    return (
      pool.find((tok) => {
        if (!tok || !isActiveTokenStatus(tok.status)) return false;
        if (String(tok.shopId) !== String(shopId)) return false;
        const tokDate = String(
          tok.slotDate || tok.slot_date || tok.createdAt || tok.created_at || ""
        ).slice(0, 10);
        if (!tokDate) return true;
        return tokDate === targetBookingDateIso;
      }) || null
    );
  }, [customerTokensList, bookedToken, shopId, targetBookingDateIso]);

  const formattedSelectedDateDisplay = useMemo(() => {
    const match = bookingDatesList.find((d) => d.iso === selectedBookingDate);
    if (match) return `${match.label} (${match.subLabel})`;
    const [y, m, d] = String(selectedBookingDate || todayIsoDate).split("-").map(Number);
    if (!y || !m || !d) return selectedBookingDate;
    return new Date(y, m - 1, d).toLocaleDateString("en-IN", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }, [bookingDatesList, selectedBookingDate, todayIsoDate]);

  // Initialize interactive Leaflet map if shop has coordinates
  useEffect(() => {
    const container = mapElRef.current;
    if (!container || !hasMapCoords || mapInstanceRef.current) return;

    const coords = [Number(shopLat), Number(shopLng)];
    const map = L.map(container, {
      center: coords,
      zoom: 16,
      zoomControl: true,
      scrollWheelZoom: false,
      maxZoom: 20,
    });

    attachTileLayerWithFallback(L, map, tileLayerRef, "streets", (fallbackKey) => {
      setMapStyle(fallbackKey);
    });
    L.control.scale({ imperial: false, position: "bottomright" }).addTo(map);

    const shopPin = L.marker(coords, {
      icon: createDetailShopPin(isOpenNow),
    }).addTo(map);
    shopPin.bindPopup(`<strong>${displayName}</strong><br/>${fullAddress}`);

    if (isValidLatLng(userLocation?.lat, userLocation?.lng)) {
      const userCoords = [Number(userLocation.lat), Number(userLocation.lng)];
      L.marker(userCoords, { icon: createDetailUserPin() })
        .addTo(map)
        .bindTooltip("Your Location", { direction: "top" });
      map.fitBounds([coords, userCoords], { padding: [46, 46], maxZoom: 16 });
    }

    mapInstanceRef.current = map;
    const timer = setTimeout(() => map.invalidateSize(), 160);

    return () => {
      clearTimeout(timer);
      map.remove();
      mapInstanceRef.current = null;
      tileLayerRef.current = null;
    };
  }, [hasMapCoords, shopLat, shopLng, isOpenNow, displayName, fullAddress, userLocation]);

  // Switch tile layer style
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    attachTileLayerWithFallback(L, map, tileLayerRef, mapStyle, (fallbackKey) => {
      setMapStyle(fallbackKey);
    });
  }, [mapStyle]);

  const handleSelectServiceCard = (srv) => {
    setSelectedComboId(null);
    setSelectedService(srv.name);
    if (srv.id !== null && srv.id !== undefined) {
      setSelectedServiceId(srv.id);
    }
  };

  const handleSelectComboCard = (combo) => {
    if (String(selectedComboId) === String(combo.comboId)) {
      setSelectedComboId(null);
      return;
    }
    setSelectedComboId(combo.comboId);
    const firstSrv = combo.services?.[0];
    if (firstSrv) {
      const matched = servicesOptions.find((s) => Number(s.id) === Number(firstSrv.serviceId));
      if (matched) {
        setSelectedService(matched.name);
        setSelectedServiceId(matched.id);
      } else {
        setSelectedServiceId(firstSrv.serviceId);
      }
    }
  };

  const handleSelectStaffCard = (staffItem) => {
    if (!staffItem) {
      setSelectedStaffId("any");
      setSelectedCounter("Any Available Counter");
      setSelectedCounterId("any");
      return;
    }
    setSelectedStaffId(staffItem.id);
    if (staffItem.counterName) {
      const matchedCounter = normalizedCounters.find(
        (c) =>
          (staffItem.counterId && String(c.counterId) === String(staffItem.counterId)) ||
          c.name === staffItem.counterName
      );
      if (matchedCounter && matchedCounter.isOpen) {
        setSelectedCounter(matchedCounter.name);
        setSelectedCounterId(matchedCounter.counterId ? String(matchedCounter.counterId) : "any");
      } else if (matchedCounter && !matchedCounter.isOpen) {
        setSelectedCounter("Any Available Counter");
        setSelectedCounterId("any");
        showToast(
          `${staffItem.name}'s counter (${matchedCounter.name}) is currently closed. Counter will auto-assign when open.`,
          "info"
        );
      }
    } else {
      setSelectedCounter("Any Available Counter");
      setSelectedCounterId("any");
    }
  };

  const handleBookToken = async (e) => {
    e.preventDefault();
    setBookingError("");
    if (!currentUser) {
      showToast("Please log in first to book your token.", "info");
      navigate("/login");
      return;
    }
    if (!shop) return;

    if (!hasServiceOrComboSelected) {
      const msg = "Please select a service or combo pack first.";
      setBookingError(msg);
      showToast(msg, "error");
      return;
    }

    if (effectiveBookingMode === 1 && !isQueueOpenFlag) {
      const msg = "Live queue is currently closed for this shop.";
      setBookingError(msg);
      showToast(msg, "error");
      return;
    }

    if (effectiveBookingMode === 2 && (!selectedBookingDate || !selectedSlotObj)) {
      const msg = "Please select a booking date and an available time slot.";
      setBookingError(msg);
      showToast(msg, "error");
      return;
    }

    if (existingActiveTokenForDate) {
      const msg = `You already have an active token (${existingActiveTokenForDate.tokenNumber}) at this shop for this date.`;
      setBookingError(msg);
      showToast(msg, "error");
      return;
    }

    setIsBookingSubmitting(true);
    try {
      const result = await bookCustomerTokenInApi({
        shop,
        serviceId: selectedComboId ? null : selectedServiceId ?? selectedServiceObj?.id,
        comboId: selectedComboId,
        bookingMode: effectiveBookingMode,
        slotDate: effectiveBookingMode === 2 ? selectedBookingDate : null,
        slotTime: effectiveBookingMode === 2 ? selectedSlotObj?.slotTime || selectedSlotObj?.label : null,
        counterId: selectedCounterId !== "any" ? selectedCounterId : null,
        preferredStaffId: selectedStaffObj?.staffId ?? null,
        service: effectiveBookedServiceName || "General Service",
      });

      if (!result.supported) {
        showToast("Online booking is not enabled for this shop yet.", "info");
        return;
      }

      if (result.token) {
        const booked = {
          ...result.token,
          service: effectiveBookedServiceName || result.token.service,
          shopAddress: fullAddress || result.token.shopAddress,
          counter:
            result.token.counter &&
            result.token.counter !== "Any Counter" &&
            result.token.counter !== "Auto-allocates with staff"
              ? result.token.counter
              : selectedCounterId !== "any"
              ? selectedCounter
              : selectedStaffObj && !selectedStaffObj.counterName
              ? "Auto-allocates with staff"
              : selectedCounter || result.token.counter,
          staffName: selectedStaffObj?.name || result.token.staffName || null,
          date:
            effectiveBookingMode === 1
              ? "Today (Live Queue)"
              : formattedSelectedDateDisplay || result.token.date,
          timeSlot: resolvedBookingTimeLabel || result.token.timeSlot || "Instant Next Turn",
          slotDate: effectiveBookingMode === 2 ? selectedBookingDate : todayIsoDate,
          servicePrice:
            effectiveBookedPrice !== undefined && effectiveBookedPrice !== null
              ? effectiveBookedPrice
              : null,
          peopleAhead:
            result.token.peopleAhead && result.token.peopleAhead > 0
              ? result.token.peopleAhead
              : peopleInQueue,
          currentServing:
            result.token.currentServing && result.token.currentServing !== "--"
              ? result.token.currentServing
              : currentServing,
          estWaitMins:
            result.token.estWaitMins ??
            selectedServiceObj?.estimatedTimeMin ??
            liveQueue?.estWaitMins ??
            null,
        };
        setBookedToken(booked);
        setCustomerTokensList((prev) => [booked, ...prev]);
        const existing = loadCustomerAccountBookings();
        const nextHistory = [booked, ...(existing.history || [])];
        saveCustomerAccountBookings({ activeToken: booked, history: nextHistory });
        localStorage.setItem("activeToken", JSON.stringify(booked));
        localStorage.setItem("customer_token_history", JSON.stringify(nextHistory));
        showToast(`Token ${booked.tokenNumber} booked successfully!`, "success");
      }
    } catch (err) {
      const msg = err.message || "Could not book token. Please try again.";
      setBookingError(msg);
      showToast(msg, "error");
    } finally {
      setIsBookingSubmitting(false);
    }
  };

  const handleCancelBookedToken = async () => {
    if (!bookedToken) return;
    setIsCancelling(true);
    try {
      await cancelCustomerTokenInApi(bookedToken);
      const existing = loadCustomerAccountBookings();
      const nextHistory = (existing.history || []).map((t) =>
        t.id === bookedToken.id ? { ...t, status: "Cancelled" } : t
      );
      saveCustomerAccountBookings({ activeToken: null, history: nextHistory });
      localStorage.removeItem("activeToken");
      localStorage.setItem("customer_token_history", JSON.stringify(nextHistory));
      setBookedToken(null);
      showToast("Your token has been cancelled.", "info");
    } catch (err) {
      showToast(err.message || "Could not cancel token right now.", "error");
    } finally {
      setIsCancelling(false);
    }
  };

  const handleShareShop = async () => {
    const shareUrl = window.location.href;
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl);
        showToast("Shop link copied to clipboard!", "success");
      }
    } catch {
      showToast("Copy link from your browser address bar.", "info");
    }
  };

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate("/search");
    }
  };

  return (
    <div className="ql-customer-root ql-sd-root">
      {/* Top Navbar */}
      <header className="ql-nav-header">
        <div className="ql-nav-container">
          <div className="ql-nav-brand" onClick={() => navigate("/home")}>
            <svg className="ql-logo-svg" viewBox="0 0 40 40" fill="none">
              <circle cx="20" cy="20" r="18" fill="#1665D8" />
              <circle cx="20" cy="20" r="8.5" fill="#FFFFFF" />
              <path d="M26 26 L36 36" stroke="#1665D8" strokeWidth="6" strokeLinecap="round" />
            </svg>
            <span className="ql-brand-title">
              Queue<span className="ql-accent">Less</span>
            </span>
          </div>

          <div className="ql-sd-nav-actions">
            <button type="button" className="ql-sp-pill-btn" onClick={handleBack}>
              ← Back
            </button>
            <button type="button" className="ql-sp-pill-btn" onClick={() => navigate("/search")}>
              🔍 Find Shops
            </button>
            {currentUser ? (
              <button
                type="button"
                className="ql-sp-pill-btn primary"
                onClick={() => navigate("/profile")}
              >
                My Profile
              </button>
            ) : (
              <button
                type="button"
                className="ql-sp-pill-btn primary"
                onClick={() => navigate("/login")}
              >
                Login / Sign Up
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="ql-sd-main">
        {isLoading && !shop ? (
          <div className="ql-sd-state-card">
            <QueueLessLoader
              title="Loading shop details..."
              subtitle="Fetching services, prices, staff, counters, and live queue."
            />
          </div>
        ) : !shop && !detailData ? (
          <div className="ql-sd-state-card">
            <div style={{ fontSize: "42px", marginBottom: "8px" }}>🏪</div>
            <h2>Shop Not Found</h2>
            <p>This shop may have been removed or the link is incorrect.</p>
            <button
              type="button"
              className="ql-btn-signup"
              onClick={() => navigate("/search")}
            >
              Browse All Shops →
            </button>
          </div>
        ) : (
          <>
            {/* Breadcrumb */}
            <div className="ql-sd-breadcrumb">
              <button type="button" onClick={() => navigate("/home")}>
                Home
              </button>
              <span>/</span>
              <button type="button" onClick={() => navigate("/search")}>
                Shops
              </button>
              <span>/</span>
              <span>{displayName}</span>
            </div>

            {/* Shop Hero Banner */}
            <section className="ql-sd-hero-card">
              <div className="ql-sd-hero-left">
                <ShopAvatar shop={shop || { name: displayName }} className="ql-sd-avatar" />
                <div className="ql-sd-hero-meta">
                  <div className="ql-sd-title-row">
                    <h1>{displayName}</h1>
                    <span className={`ql-shop-status-badge ${shop?.status || "open"}`}>
                      <span>●</span>{" "}
                      <span>{shop?.statusLabel || (isOpenNow ? "Open Now" : "Closed")}</span>
                    </span>
                  </div>

                  <div className="ql-sd-tags-row">
                    <span className="ql-sd-tag">{categoryLabel}</span>
                    <span className="ql-sd-tag blue">
                      👥 {staffDirectory.length > 0 ? `${staffDirectory.length} Staff` : `${normalizedCounters.length} Counter${normalizedCounters.length === 1 ? "" : "s"}`}
                    </span>
                    {distLabel && <span className="ql-sd-tag blue">📍 {distLabel}</span>}
                    {shop?.rating && <span className="ql-sd-tag amber">⭐ {shop.rating}</span>}
                    {ownerName && <span className="ql-sd-tag">Owner: {ownerName}</span>}
                  </div>

                  <p className="ql-sd-address">📍 {fullAddress}</p>
                </div>
              </div>

              <div className="ql-sd-hero-actions">
                {directionsUrl && (
                  <a
                    href={directionsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ql-sd-action-btn"
                  >
                    🧭 Directions
                  </a>
                )}
                <button type="button" className="ql-sd-action-btn" onClick={handleShareShop}>
                  🔗 Share
                </button>
              </div>
            </section>

            {/* 2-Column Content Grid */}
            <div className="ql-sd-content-grid">
              {/* Left Column: Live Queue, Services & Prices, Staff, Counters, Map */}
              <div className="ql-sd-left-col">
                {/* 1. Live Queue Status */}
                <section className="ql-sd-card">
                  <div className="ql-sd-card-head">
                    <h2>Live Queue Right Now</h2>
                    <span className="ql-sd-live-pill">● Live</span>
                  </div>

                  <div className="ql-sd-metrics-grid">
                    <div className="ql-sd-metric-box">
                      <span className="ql-sd-metric-label">Now Serving</span>
                      <strong className="ql-sd-metric-val blue">{currentServing}</strong>
                    </div>
                    <div className="ql-sd-metric-box">
                      <span className="ql-sd-metric-label">People Waiting</span>
                      <strong className="ql-sd-metric-val">{peopleInQueue}</strong>
                    </div>
                    <div className="ql-sd-metric-box">
                      <span className="ql-sd-metric-label">Est. Wait Time</span>
                      <strong className="ql-sd-metric-val green">{estWait}</strong>
                    </div>
                    <div className="ql-sd-metric-box">
                      <span className="ql-sd-metric-label">Staff / Counters</span>
                      <strong className="ql-sd-metric-val">
                        {staffDirectory.length > 0 ? staffDirectory.length : normalizedCounters.length}
                      </strong>
                    </div>
                  </div>
                </section>

                {/* 2. Services & Pricing Selection (Scalable for Many Services) */}
                <section className="ql-sd-card">
                  <div className="ql-sd-card-head">
                    <div>
                      <h2>1. Choose Service &amp; Check Price</h2>
                      <p className="ql-sd-card-sub">
                        Search or scroll through all available services, check each fee, and pick one.
                      </p>
                    </div>
                    <span className="ql-sd-count-pill">
                      {servicesOptions.length} {servicesOptions.length === 1 ? "Service" : "Services"}
                    </span>
                  </div>

                  {/* Search + Sort Bar for Shops with Many Services */}
                  <div className="ql-sd-catalog-controls">
                    <div className="ql-sd-catalog-search">
                      <span aria-hidden="true">🔍</span>
                      <input
                        type="text"
                        placeholder={`Search among ${servicesOptions.length} service${servicesOptions.length === 1 ? "" : "s"} by name or price...`}
                        value={serviceQuery}
                        onChange={(e) => setServiceQuery(e.target.value)}
                      />
                      {serviceQuery && (
                        <button
                          type="button"
                          onClick={() => setServiceQuery("")}
                          aria-label="Clear service search"
                        >
                          ✕
                        </button>
                      )}
                    </div>

                    <div className="ql-sd-sort-pills">
                      {[
                        { id: "default", label: "All" },
                        { id: "price-asc", label: "Low Price" },
                        { id: "price-desc", label: "High Price" },
                        { id: "fastest", label: "Fastest" },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className={`ql-sd-sort-pill ${serviceSort === opt.id ? "active" : ""}`}
                          onClick={() => setServiceSort(opt.id)}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Active Selection Ribbon */}
                  <div className="ql-sd-selected-ribbon">
                    <span>
                      Selected Service: <strong>{selectedServiceObj?.name || selectedService}</strong>
                    </span>
                    <span className="ql-sd-ribbon-price">
                      {formatServicePrice(selectedServiceObj?.price)}
                    </span>
                  </div>

                  {filteredServicesOptions.length === 0 ? (
                    <div className="ql-sd-catalog-empty">
                      <p>No services matched &ldquo;{serviceQuery}&rdquo;.</p>
                      <button
                        type="button"
                        className="ql-sd-sort-pill active"
                        onClick={() => {
                          setServiceQuery("");
                          setServiceSort("default");
                        }}
                      >
                        Show All Services
                      </button>
                    </div>
                  ) : (
                    <>
                      <div
                        className={`ql-sd-service-catalog ${
                          servicesExpanded ? "expanded" : ""
                        }`}
                      >
                        <div className="ql-sd-service-cards-grid">
                          {filteredServicesOptions.map((srv, idx) => {
                            const isSelected = selectedService === srv.name;
                            const priceText = formatServicePrice(srv.price);
                            return (
                              <button
                                key={`${srv.id ?? idx}-${srv.name}`}
                                type="button"
                                className={`ql-sd-choice-card ${isSelected ? "selected" : ""}`}
                                onClick={() => handleSelectServiceCard(srv)}
                              >
                                <div className="ql-sd-choice-top">
                                  <span className="ql-sd-choice-title">
                                    <span className="ql-sd-radio-dot">{isSelected ? "✓" : ""}</span>
                                    <span>{srv.name}</span>
                                  </span>
                                  <span className="ql-sd-price-badge">{priceText}</span>
                                </div>
                                {srv.description && (
                                  <div className="ql-sd-choice-desc">{srv.description}</div>
                                )}
                                <div className="ql-sd-choice-meta">
                                  {srv.estimatedTimeMin ? (
                                    <span>⏱️ ~{srv.estimatedTimeMin} mins</span>
                                  ) : (
                                    <span>✓ Quick counter check-in</span>
                                  )}
                                  <span className="ql-sd-select-state">
                                    {isSelected ? "Selected" : "Select"}
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {filteredServicesOptions.length > 6 && (
                        <div className="ql-sd-catalog-footer">
                          <span>
                            Showing {filteredServicesOptions.length} of {servicesOptions.length} services
                          </span>
                          <button
                            type="button"
                            className="ql-sd-expand-btn"
                            onClick={() => setServicesExpanded((prev) => !prev)}
                          >
                            {servicesExpanded
                              ? "Compact View ▲"
                              : `Expand Full List (${filteredServicesOptions.length}) ▼`}
                          </button>
                        </div>
                      )}
                    </>
                  )}

                  {shopCombos.length > 0 && (
                    <div className="ql-sd-combos-section">
                      <div className="ql-sd-combos-head">
                        <div>
                          <h3>🎁 Combo Packs &amp; Special Offers</h3>
                          <p>Save more by choosing a bundled service pack.</p>
                        </div>
                        <span className="ql-sd-count-pill">
                          {shopCombos.length} {shopCombos.length === 1 ? "Combo" : "Combos"}
                        </span>
                      </div>

                      <div className="ql-sd-combos-grid">
                        {shopCombos.map((combo) => {
                          const isChosen = String(selectedComboId) === String(combo.comboId);
                          const firstMedia = combo.media?.[0];
                          const thumbSrc =
                            firstMedia?.thumbnailUrl ||
                            (firstMedia?.mediaType === "IMAGE" ? firstMedia?.mediaUrl : null);

                          const origTotal = (combo.services || []).reduce((sum, cs) => {
                            const matched = servicesOptions.find((s) => Number(s.id) === Number(cs.serviceId));
                            const p = Number(cs.price ?? matched?.price ?? 0);
                            return sum + (Number.isFinite(p) ? p * (cs.quantity || 1) : 0);
                          }, 0);
                          const savings = origTotal > combo.comboPrice ? origTotal - combo.comboPrice : 0;

                          return (
                            <button
                              key={combo.comboId}
                              type="button"
                              className={`ql-sd-combo-card ${isChosen ? "selected" : ""}`}
                              onClick={() => handleSelectComboCard(combo)}
                            >
                              <div className="ql-sd-combo-top">
                                <div className="ql-sd-combo-thumb">
                                  {thumbSrc ? <img src={thumbSrc} alt={combo.comboName} /> : "🎁"}
                                </div>
                                <div className="ql-sd-combo-title-wrap">
                                  <strong>{combo.comboName}</strong>
                                  <div className="ql-sd-combo-prices">
                                    <span className="ql-sd-combo-price">
                                      {formatServicePrice(combo.comboPrice)}
                                    </span>
                                    {savings > 0 && (
                                      <span className="ql-sd-combo-save">
                                        Save {formatServicePrice(savings)}
                                      </span>
                                    )}
                                  </div>
                                </div>
                                <span className="ql-sd-staff-check">{isChosen ? "✓" : ""}</span>
                              </div>

                              {combo.description && (
                                <p className="ql-sd-combo-desc">{combo.description}</p>
                              )}

                              <div className="ql-sd-combo-items">
                                {(combo.services || []).map((cs, i) => {
                                  const matched = servicesOptions.find((s) => Number(s.id) === Number(cs.serviceId));
                                  const label = cs.serviceName || matched?.name || `Service #${cs.serviceId}`;
                                  return (
                                    <span key={`${cs.serviceId}-${i}`} className="ql-sd-combo-pill">
                                      {cs.quantity || 1}× {label}
                                    </span>
                                  );
                                })}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </section>

                {/* 3. Staff / Who Will Serve You */}
                <section className="ql-sd-card">
                  <div className="ql-sd-card-head">
                    <div>
                      <h2>2. Choose Staff / Specialist</h2>
                      <p className="ql-sd-card-sub">
                        {staffDirectory.length > 0
                          ? `${staffDirectory.length} staff member${staffDirectory.length === 1 ? "" : "s"} available — pick who you want service from, or leave Any Staff for fastest turn.`
                          : "No individual staff listed for this shop yet — Any Available Staff will auto-assign."}
                      </p>
                    </div>
                    <span className="ql-sd-count-pill">
                      {staffDirectory.length} Staff
                    </span>
                  </div>

                  {staffDirectory.length > 5 && (
                    <div className="ql-sd-catalog-search" style={{ marginBottom: "12px" }}>
                      <span aria-hidden="true">🔍</span>
                      <input
                        type="text"
                        placeholder="Search staff by name, role, or counter..."
                        value={staffQuery}
                        onChange={(e) => setStaffQuery(e.target.value)}
                      />
                      {staffQuery && (
                        <button
                          type="button"
                          onClick={() => setStaffQuery("")}
                          aria-label="Clear staff search"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  )}

                  <div className="ql-sd-staff-catalog">
                    <div className="ql-sd-staff-grid">
                      <button
                        type="button"
                        className={`ql-sd-staff-card ${selectedStaffId === "any" ? "selected" : ""}`}
                        onClick={() => handleSelectStaffCard(null)}
                      >
                        <div className="ql-sd-staff-avatar">⚡</div>
                        <div className="ql-sd-staff-info">
                          <strong>Any Available Staff</strong>
                          <span>Fastest next turn • Auto-assign</span>
                          <span className="ql-sd-staff-counter-pill pending">
                            🖥️ Next available open counter
                          </span>
                        </div>
                        <span className="ql-sd-staff-check">
                          {selectedStaffId === "any" ? "✓" : ""}
                        </span>
                      </button>

                      {filteredStaffDirectory.map((st) => {
                        const isSelected = selectedStaffId === st.id;
                        const initial = (st.name || "S").charAt(0).toUpperCase();
                        return (
                          <button
                            key={st.id}
                            type="button"
                            className={`ql-sd-staff-card ${isSelected ? "selected" : ""}`}
                            onClick={() => handleSelectStaffCard(st)}
                          >
                            <div className="ql-sd-staff-avatar">
                              {st.profileImage ? (
                                <img
                                  src={st.profileImage}
                                  alt={st.name}
                                  style={{ width: "100%", height: "100%", borderRadius: "50%", objectFit: "cover" }}
                                />
                              ) : (
                                initial
                              )}
                            </div>
                            <div className="ql-sd-staff-info">
                              <strong>{st.name}</strong>
                              <span>
                                {st.specialty || st.roleName}
                                {st.experienceYears ? ` • ${st.experienceYears}y exp` : ""}
                              </span>
                              <span
                                className={`ql-sd-staff-counter-pill ${
                                  st.counterName
                                    ? st.counterIsOpen
                                      ? "open"
                                      : "closed"
                                    : "pending"
                                }`}
                              >
                                {st.counterName
                                  ? st.counterIsOpen
                                    ? `🖥️ ${st.counterName} • Open`
                                    : `🖥️ ${st.counterName} • Closed`
                                  : "⏳ Auto-assigns counter when joined"}
                              </span>
                            </div>
                            <span className="ql-sd-staff-check">
                              {isSelected ? "✓" : ""}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </section>

                {/* 4. Booking Mode, Date & Time Slot Availability */}
                <section className="ql-sd-card">
                  <div className="ql-sd-card-head">
                    <div>
                      <h2>3. Choose Booking Mode &amp; Time</h2>
                      <p className="ql-sd-card-sub">
                        {shopBookingMode === 1
                          ? "This shop accepts Instant Live Queue tokens."
                          : shopBookingMode === 2
                          ? "Select a service first, then pick your preferred date and available time slot."
                          : "Join the Live Queue now or book a scheduled time slot."}
                      </p>
                    </div>
                    {effectiveBookingMode === 2 && (
                      <span className="ql-sd-count-pill" style={{ color: "#059669", background: "#ecfdf5", borderColor: "#a7f3d0" }}>
                        {isSlotsLoading ? "Loading..." : `${availableTimeSlots.length} Available`}
                      </span>
                    )}
                  </div>

                  {/* Mode Switcher (Live vs Slot) */}
                  {shopBookingMode !== 2 && (
                    <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", marginBottom: "14px" }}>
                      <button
                        type="button"
                        disabled={!isQueueOpenFlag}
                        className={`ql-sd-instant-slot ${effectiveBookingMode === 1 ? "selected" : ""}`}
                        style={{ flex: "1 1 220px", opacity: isQueueOpenFlag ? 1 : 0.55 }}
                        onClick={() => {
                          setBookingMode(1);
                          setSelectedBookingDate(todayIsoDate);
                        }}
                      >
                        <div className="ql-sd-instant-left">
                          <span className="ql-sd-instant-icon">⚡</span>
                          <div>
                            <strong>Live Queue (Instant Turn)</strong>
                            <span>
                              {isQueueOpenFlag
                                ? `Join right now • ${peopleInQueue} ahead • Est. wait ${estWait}`
                                : "Queue is currently closed"}
                            </span>
                          </div>
                        </div>
                        <span className={`ql-sd-slot-status ${isQueueOpenFlag ? "avail" : ""}`}>
                          {!isQueueOpenFlag
                            ? "Closed"
                            : effectiveBookingMode === 1
                            ? "✓ Selected"
                            : "Join Live"}
                        </span>
                      </button>

                      {shopBookingMode === 3 && (
                        <button
                          type="button"
                          className={`ql-sd-instant-slot ${effectiveBookingMode === 2 ? "selected" : ""}`}
                          style={{ flex: "1 1 220px" }}
                          onClick={() => setBookingMode(2)}
                        >
                          <div className="ql-sd-instant-left">
                            <span className="ql-sd-instant-icon">🕒</span>
                            <div>
                              <strong>Book Time Slot</strong>
                              <span>Pick a future date &amp; specific time</span>
                            </div>
                          </div>
                          <span className="ql-sd-slot-status avail">
                            {effectiveBookingMode === 2 ? "✓ Selected" : "Choose Slot"}
                          </span>
                        </button>
                      )}
                    </div>
                  )}

                  {effectiveBookingMode === 2 && (
                    <>
                      {!hasServiceOrComboSelected ? (
                        <div className="ql-sd-catalog-empty" style={{ padding: "22px 16px" }}>
                          <p style={{ margin: 0 }}>
                            Please select a <strong>Service</strong> or <strong>Combo Pack</strong> above first to view available time slots.
                          </p>
                        </div>
                      ) : (
                        <>
                          {/* Date Selector Row */}
                          <div className="ql-sd-date-row">
                            {bookingDatesList.map((d) => {
                              const isSelected = selectedBookingDate === d.iso;
                              return (
                                <button
                                  key={d.iso}
                                  type="button"
                                  className={`ql-sd-date-pill ${isSelected ? "selected" : ""}`}
                                  onClick={() => {
                                    setSelectedBookingDate(d.iso);
                                    setSelectedTimeSlot("");
                                  }}
                                >
                                  <strong>{d.label}</strong>
                                  <span>{d.subLabel}</span>
                                </button>
                              );
                            })}

                            <label className="ql-sd-date-picker-wrap">
                              <span>Pick Date</span>
                              <input
                                type="date"
                                min={todayIsoDate}
                                value={selectedBookingDate}
                                onChange={(e) => {
                                  if (!e.target.value || e.target.value < todayIsoDate) return;
                                  setSelectedBookingDate(e.target.value);
                                  setSelectedTimeSlot("");
                                }}
                              />
                            </label>
                          </div>

                          {/* All Times vs Available Filter & Legend */}
                          <div className="ql-sd-slots-toolbar">
                            <div className="ql-sd-sort-pills">
                              <button
                                type="button"
                                className={`ql-sd-sort-pill ${slotViewFilter === "all" ? "active" : ""}`}
                                onClick={() => setSlotViewFilter("all")}
                              >
                                All Times ({dayTimeSlots.length})
                              </button>
                              <button
                                type="button"
                                className={`ql-sd-sort-pill ${slotViewFilter === "available" ? "active" : ""}`}
                                onClick={() => setSlotViewFilter("available")}
                              >
                                Available Only ({availableTimeSlots.length})
                              </button>
                            </div>

                            <div className="ql-sd-slot-legend">
                              <span><i className="ql-dot avail" /> Available</span>
                              <span><i className="ql-dot sel" /> Selected</span>
                              <span><i className="ql-dot off" /> Full / Passed</span>
                            </div>
                          </div>

                          {slotsApiError && (
                            <div style={{ padding: "10px 12px", borderRadius: "10px", background: "#fef2f2", border: "1px solid #fecaca", color: "#b91c1c", fontSize: "13px", marginBottom: "10px" }}>
                              ⚠️ {slotsApiError}
                            </div>
                          )}

                          {/* Grouped Time Slots (Morning / Afternoon / Evening) */}
                          {isSlotsLoading ? (
                            <div className="ql-sd-catalog-empty">
                              <p>Checking live slot availability...</p>
                            </div>
                          ) : slotsApiError ? null : groupedVisibleSlots.length === 0 ? (
                            <div className="ql-sd-catalog-empty">
                              <p>
                                {daySchedule.isClosed
                                  ? `Shop is marked Closed on ${daySchedule.dayLabel}. Please select another date above.`
                                  : selectedBookingDate === todayIsoDate
                                  ? "No upcoming time slots left for today. Please choose Tomorrow or another date above."
                                  : "No time slots available for this filter."}
                              </p>
                              {selectedBookingDate === todayIsoDate && bookingDatesList[1] && (
                                <button
                                  type="button"
                                  className="ql-sd-sort-pill active"
                                  onClick={() => {
                                    setSelectedBookingDate(bookingDatesList[1].iso);
                                    setSlotViewFilter("all");
                                  }}
                                >
                                  Switch to Tomorrow →
                                </button>
                              )}
                            </div>
                          ) : (
                            <div className="ql-sd-slot-groups">
                              {groupedVisibleSlots.map((grp) => (
                                <div key={grp.key} className="ql-sd-slot-group">
                                  <div className="ql-sd-slot-group-title">
                                    <span>{grp.icon}</span>
                                    <span>{grp.label}</span>
                                  </div>
                                  <div className="ql-sd-slots-grid">
                                    {grp.items.map((sl) => {
                                      const isSlotDisabled = !sl.isAvailable || sl.isFull;
                                      const isChosen =
                                        !isSlotDisabled &&
                                        (selectedTimeSlot === sl.label || selectedTimeSlot === sl.slotTime);
                                      return (
                                        <button
                                          key={sl.id}
                                          type="button"
                                          disabled={isSlotDisabled}
                                          className={`ql-sd-slot-chip ${
                                            isChosen
                                              ? "selected"
                                              : !isSlotDisabled
                                              ? "available"
                                              : "unavailable"
                                          }`}
                                          onClick={() => setSelectedTimeSlot(sl.label)}
                                          title={sl.rangeLabel}
                                        >
                                          <span className="ql-sd-slot-time">{sl.label}</span>
                                          <span className="ql-sd-slot-state">
                                            {isChosen ? "✓ Selected" : sl.isFull ? "Full" : sl.statusText}
                                          </span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </>
                  )}
                </section>

                {/* 5. About & Contact Info */}
                <section className="ql-sd-card">
                  <div className="ql-sd-card-head">
                    <h2>About This Shop</h2>
                  </div>
                  <p className="ql-sd-desc">
                    {description ||
                      `${displayName} provides ${categoryLabel.toLowerCase()} services. Book your token online, see how many people are ahead, and arrive right before your turn.`}
                  </p>

                  <div className="ql-sd-info-grid">
                    <div>
                      <span>Full Address</span>
                      <strong>{fullAddress}</strong>
                    </div>
                    {phone && (
                      <div>
                        <span>Contact Number</span>
                        <strong>{phone}</strong>
                      </div>
                    )}
                    {email && (
                      <div>
                        <span>Email</span>
                        <strong>{email}</strong>
                      </div>
                    )}
                    {maxDailyTokens && (
                      <div>
                        <span>Daily Token Limit</span>
                        <strong>{maxDailyTokens} tokens/day</strong>
                      </div>
                    )}
                  </div>
                </section>

                {/* 6. Location & Interactive Map */}
                <section className="ql-sd-card">
                  <div className="ql-sd-card-head">
                    <h2>Shop Location on Map</h2>
                    {directionsUrl && (
                      <a
                        href={directionsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ql-sd-map-ext-link"
                      >
                        Open in Google Maps ↗
                      </a>
                    )}
                  </div>

                  {hasMapCoords ? (
                    <div className="ql-sd-map-stage">
                      <div ref={mapElRef} className="ql-sd-leaflet-map" />
                      <div className="ql-sd-map-style-bar">
                        {MAP_STYLE_BUTTONS.map((btn) => (
                          <button
                            key={btn.key}
                            type="button"
                            className={`ql-sd-map-pill ${mapStyle === btn.key ? "active" : ""}`}
                            onClick={() => setMapStyle(btn.key)}
                          >
                            {btn.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="ql-sd-map-fallback">
                      <p>📍 {fullAddress}</p>
                      <span>Exact map pin has not been added by the shop owner yet.</span>
                    </div>
                  )}
                </section>
              </div>

              {/* Right Sticky Column: Complete Booking Summary & Confirmation */}
              <aside className="ql-sd-right-col" ref={bookingCardRef} id="book">
                <div className="ql-sd-booking-card">
                  {bookedToken ? (
                    <div className="ql-sd-booked-box">
                      <div className="ql-sd-booked-pill">✓ Your Token Is Confirmed</div>
                      <h3>Token {bookedToken.tokenNumber}</h3>
                      <p>
                        Show this QR pass at <strong>{displayName}</strong> when your turn comes.
                      </p>

                      <div className="ql-sd-qr-wrap">
                        <TokenQrCode token={bookedToken} size={165} />
                      </div>

                      <div className="ql-sd-booked-meta">
                        <div>
                          <span>Service</span>
                          <strong>{bookedToken.service}</strong>
                        </div>
                        <div>
                          <span>Counter</span>
                          <strong>{bookedToken.counter || selectedCounter}</strong>
                        </div>
                        <div>
                          <span>People Ahead</span>
                          <strong>{bookedToken.peopleAhead ?? peopleInQueue}</strong>
                        </div>
                      </div>

                      {bookedToken.timeSlot && (
                        <div className="ql-sd-booked-extra">
                          Booking Time:{" "}
                          <strong>
                            {bookedToken.date ? `${bookedToken.date} • ` : ""}
                            {bookedToken.timeSlot}
                          </strong>
                        </div>
                      )}
                      {bookedToken.staffName && (
                        <div className="ql-sd-booked-extra">
                          Preferred Staff: <strong>{bookedToken.staffName}</strong>
                        </div>
                      )}
                      {bookedToken.servicePrice !== null && bookedToken.servicePrice !== undefined && (
                        <div className="ql-sd-booked-extra">
                          Service Fee: <strong>{formatServicePrice(bookedToken.servicePrice)}</strong>
                        </div>
                      )}

                      <div className="ql-sd-booked-actions" style={{ marginTop: "12px" }}>
                        <button
                          type="button"
                          className="ql-btn-signup"
                          style={{ width: "100%" }}
                          onClick={() => navigate("/profile?tab=tokens")}
                        >
                          View My Bookings →
                        </button>
                        <button
                          type="button"
                          className="ql-sd-cancel-btn"
                          onClick={handleCancelBookedToken}
                          disabled={isCancelling}
                        >
                          {isCancelling ? "Cancelling..." : "Cancel Token"}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <form onSubmit={handleBookToken} className="ql-sd-book-form">
                      <div className="ql-sd-book-head">
                        <span className="ql-section-eyebrow" style={{ marginBottom: "6px" }}>
                          BOOK YOUR TOKEN
                        </span>
                        <h3>Your Selection Summary</h3>
                        <p>
                          Review your chosen service, price, staff, and counter before confirming.
                        </p>
                      </div>

                      {/* Quick Dropdowns kept synced with Left Cards */}
                      {selectedComboObj && (
                        <div className="ql-sd-receipt-row" style={{ background: "#eff6ff", padding: "8px 12px", borderRadius: "10px", border: "1px solid #bfdbfe" }}>
                          <span>🎁 Selected Combo Pack</span>
                          <strong style={{ color: "#1665d8" }}>
                            {selectedComboObj.comboName} ({formatServicePrice(selectedComboObj.comboPrice)})
                          </strong>
                        </div>
                      )}

                      <div className="ql-sd-form-field">
                        <label htmlFor="sd-service">Service &amp; Price</label>
                        <select
                          id="sd-service"
                          value={selectedService}
                          onChange={(e) => {
                            const matched = servicesOptions.find((s) => s.name === e.target.value);
                            if (matched) {
                              handleSelectServiceCard(matched);
                            } else {
                              setSelectedService("");
                              setSelectedServiceId(null);
                            }
                          }}
                        >
                          <option value="">-- Select a service --</option>
                          {servicesOptions.map((srv, idx) => (
                            <option key={`${srv.id ?? idx}-${srv.name}`} value={srv.name}>
                              {srv.name} — {formatServicePrice(srv.price)}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="ql-sd-form-field">
                        <label htmlFor="sd-staff">Staff / Specialist</label>
                        <select
                          id="sd-staff"
                          value={selectedStaffId}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === "any") {
                              handleSelectStaffCard(null);
                            } else {
                              const found = staffDirectory.find((st) => st.id === val);
                              handleSelectStaffCard(found || null);
                            }
                          }}
                        >
                          <option value="any">Any Available Staff (Fastest)</option>
                          {staffDirectory.map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.name} ({st.roleName})
                            </option>
                          ))}
                        </select>
                      </div>

                      {effectiveBookingMode === 2 && (
                        <div className="ql-sd-form-field">
                          <label htmlFor="sd-timeslot">Time Slot</label>
                          <select
                            id="sd-timeslot"
                            value={selectedSlotObj?.label || ""}
                            disabled={!hasServiceOrComboSelected || isSlotsLoading}
                            onChange={(e) => setSelectedTimeSlot(e.target.value)}
                          >
                            <option value="">
                              {!hasServiceOrComboSelected
                                ? "Select a service first"
                                : isSlotsLoading
                                ? "Loading slots..."
                                : availableTimeSlots.length === 0
                                ? "No available slots"
                                : "-- Select a time slot --"}
                            </option>
                            {availableTimeSlots.map((sl) => (
                              <option key={sl.id} value={sl.label}>
                                {sl.rangeLabel} ({sl.statusText})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      {/* Summary Receipt Box */}
                      <div className="ql-sd-receipt-box">
                        <div className="ql-sd-receipt-row">
                          <span>Service</span>
                          <strong>
                            {selectedComboObj
                              ? selectedComboObj.comboName
                              : selectedServiceObj?.name || selectedService || "Not selected"}
                          </strong>
                        </div>
                        <div className="ql-sd-receipt-row">
                          <span>Service Price</span>
                          <strong style={{ color: "#1665d8" }}>
                            {hasServiceOrComboSelected
                              ? formatServicePrice(effectiveBookedPrice)
                              : "—"}
                          </strong>
                        </div>
                        <div className="ql-sd-receipt-row">
                          <span>Booking Date &amp; Time</span>
                          <strong>
                            {effectiveBookingMode === 1
                              ? "Today • Live Queue"
                              : `${formattedSelectedDateDisplay} • ${resolvedBookingTimeLabel}`}
                          </strong>
                        </div>
                        <div className="ql-sd-receipt-row">
                          <span>Staff</span>
                          <strong>
                            {selectedStaffObj ? selectedStaffObj.name : "Any Available Staff"}
                          </strong>
                        </div>
                        <div className="ql-sd-receipt-row">
                          <span>Counter</span>
                          <strong>
                            {selectedStaffObj &&
                            !selectedStaffObj.counterName &&
                            selectedCounterId === "any"
                              ? `Auto-allocates when ${selectedStaffObj.name} joins`
                              : selectedCounter}
                            {selectedStaffObj?.counterName === selectedCounter
                              ? ` (${selectedStaffObj.name})`
                              : ""}
                          </strong>
                        </div>
                        <div className="ql-sd-receipt-row">
                          <span>People Ahead / Wait</span>
                          <strong style={{ color: "#059669" }}>
                            {peopleInQueue} ahead •{" "}
                            {selectedServiceObj?.estimatedTimeMin
                              ? `~${selectedServiceObj.estimatedTimeMin} mins`
                              : estWait}
                          </strong>
                        </div>
                      </div>

                      {bookingError && (
                        <div style={{ padding: "10px 12px", borderRadius: "10px", background: "#fef2f2", border: "1px solid #fecaca", color: "#b91c1c", fontSize: "12.5px", fontWeight: 500 }}>
                          ⚠️ {bookingError}
                        </div>
                      )}

                      {existingActiveTokenForDate && (
                        <div style={{ padding: "10px 12px", borderRadius: "10px", background: "#fffbeb", border: "1px solid #fde68a", color: "#92400e", fontSize: "12.5px" }}>
                          ℹ️ You already have an active token (<strong>{existingActiveTokenForDate.tokenNumber}</strong>) at this shop for this date.
                        </div>
                      )}

                      {currentUser ? (
                        <button
                          type="submit"
                          className="ql-btn-book-token"
                          style={{ width: "100%", height: "46px" }}
                          disabled={
                            isBookingSubmitting ||
                            !hasServiceOrComboSelected ||
                            Boolean(existingActiveTokenForDate) ||
                            (effectiveBookingMode === 1 && !isQueueOpenFlag) ||
                            (effectiveBookingMode === 2 && (!selectedBookingDate || !selectedSlotObj))
                          }
                        >
                          {isBookingSubmitting
                            ? "Booking Token..."
                            : existingActiveTokenForDate
                            ? "Already Booked for This Date"
                            : effectiveBookingMode === 1 && !isQueueOpenFlag
                            ? "Queue Currently Closed"
                            : !hasServiceOrComboSelected
                            ? "Select a Service First"
                            : effectiveBookingMode === 2 && !selectedSlotObj
                            ? "Select a Time Slot First"
                            : "Confirm & Book Token →"}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="ql-btn-book-token"
                          style={{ width: "100%", height: "46px" }}
                          onClick={() => navigate("/login")}
                        >
                          Login to Book Token →
                        </button>
                      )}
                    </form>
                  )}
                </div>
              </aside>
            </div>
          </>
        )}
      </main>

      {!isLoading && (shop || detailData) && !bookedToken && (
        <div className="ql-sd-mobile-bar">
          <div className="ql-sd-mobile-bar-info">
            <strong>{selectedServiceObj?.name || selectedService}</strong>
            <span>
              {formatServicePrice(selectedServiceObj?.price)} • {resolvedBookingTimeLabel} • {selectedCounter}
            </span>
          </div>
          <button
            type="button"
            className="ql-btn-book-token"
            style={{ height: "40px", padding: "0 16px" }}
            onClick={() =>
              bookingCardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
            }
          >
            Review &amp; Book →
          </button>
        </div>
      )}

      {toast.visible && (
        <div className="ql-toast">
          <span>{toast.type === "success" ? "✅" : "ℹ️"}</span>
          <span style={{ fontSize: "13.5px", fontWeight: 600 }}>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
