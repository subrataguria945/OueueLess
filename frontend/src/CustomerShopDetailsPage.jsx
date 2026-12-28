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
import { NotificationBell } from "./components/NotificationBell";
import { CustomerThemeToggle } from "./components/CustomerThemeToggle";
import { PayTokenButton } from "./payments/PayTokenButton";
import { openRazorpayCheckoutForToken } from "./payments/razorpayApi";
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

function formatTime12h(hhmm) {
  const m = String(hhmm || "").trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return String(hhmm || "");
  let h = Number(m[1]);
  const min = m[2];
  const suffix = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${h}:${min} ${suffix}`;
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
  const [isServicesLoading, setIsServicesLoading] = useState(true);
  const [slotsApiError, setSlotsApiError] = useState("");
  const [slotViewFilter, setSlotViewFilter] = useState("all");
  const [serviceQuery, setServiceQuery] = useState("");
  const [serviceSort, setServiceSort] = useState("default");
  const [serviceViewMode, setServiceViewMode] = useState(null); // null = auto ('list' if > 6 services, else 'grid')
  const [serviceVisibleLimit, setServiceVisibleLimit] = useState(6);
  const [bookingStep, setBookingStep] = useState(1); // 1 = Service, 2 = Staff, 3 = Mode & Time, 4 = Preview, 5 = Payment
  const [advancePolicyAccepted, setAdvancePolicyAccepted] = useState(false);
  const bookingStepperRef = useRef(null);
  const serviceScrollRef = useRef(null);
  const serviceDragRef = useRef({ active: false, startX: 0, startScrollLeft: 0, moved: false });
  const [isDraggingServices, setIsDraggingServices] = useState(false);
  const staffScrollRef = useRef(null);
  const staffDragRef = useRef({ active: false, startX: 0, startScrollLeft: 0, moved: false });
  const [isDraggingStaff, setIsDraggingStaff] = useState(false);
  const [staffViewMode, setStaffViewMode] = useState("grid"); // 'grid' | 'list'
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [isShareOpen, setIsShareOpen] = useState(false);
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

      // Fetch live services directly from public GET /shops/{shop_id}/services
      // (no auth gate, no local cache, fast silent auto-retry on transient failure)
      const loadServicesWithSilentRetry = async (attempts = 3) => {
        if (active) setIsServicesLoading(true);
        for (let attempt = 0; attempt < attempts; attempt += 1) {
          if (!active) return null;
          const srvPayload = await fetchShopServicesFromApi(shopId);
          if (srvPayload?.ok && Array.isArray(srvPayload.services)) {
            if (active) {
              setApiServices(srvPayload.services);
              setIsServicesLoading(false);
            }
            return srvPayload;
          }
          if (attempt < attempts - 1) {
            await new Promise((resolve) => setTimeout(resolve, 500 + attempt * 600));
          }
        }
        if (active) setIsServicesLoading(false);
        return null;
      };

      const servicesPromise = loadServicesWithSilentRetry(3);

      // Prioritize services first so Render doesn't queue secondary calls ahead of it;
      // then silently fetch secondary details in the background.
      servicesPromise.finally(() => {
        if (!active) return;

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
      });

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
    origin: userLocation,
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
    if (list.length === 0 && !isServicesLoading) {
      list.push({
        id: shopDefaultServiceId,
        name: "General Service",
        price: null,
        estimatedTimeMin: null,
        description: "",
      });
    }
    return list;
  }, [apiServices, detailServices, shopRawServices, shopServices, shopDefaultServiceId, isServicesLoading]);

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
        const payableAmount = Number(booked.servicePrice);
        const shouldRequireOnlinePayment =
          Number.isFinite(payableAmount) &&
          payableAmount > 0 &&
          Number.isFinite(Number(booked.id)) &&
          Number(booked.id) > 0;

        if (shouldRequireOnlinePayment) {
          let paymentConfirmed = false;
          try {
            const payResult = await openRazorpayCheckoutForToken({
              tokenId: booked.id,
              prefill: {
                name: currentUser?.fullname || currentUser?.name || "",
                email: currentUser?.email || "",
                phone: currentUser?.phone || "",
              },
              onVerified: () => {
                paymentConfirmed = true;
                const paidToken = { ...booked, isPaid: true, is_paid: true };
                setBookedToken(paidToken);
                setCustomerTokensList((prev) => [paidToken, ...prev]);
                const latest = loadCustomerAccountBookings();
                const updatedHist = [paidToken, ...(latest.history || [])];
                saveCustomerAccountBookings({ activeToken: paidToken, history: updatedHist });
                localStorage.setItem("activeToken", JSON.stringify(paidToken));
                localStorage.setItem("customer_token_history", JSON.stringify(updatedHist));
                showToast(`Payment successful! Token ${booked.tokenNumber} is confirmed & Paid.`, "success");
              },
              onFailed: (payErr) => {
                const msg = payErr?.message || "Payment failed. Booking was not confirmed.";
                setBookingError(msg);
                showToast(msg, "error");
              },
              onDismiss: () => {
                const msg = "Payment cancelled. Booking was not confirmed.";
                setBookingError(msg);
                showToast(msg, "info");
              },
            });

            if (!paymentConfirmed && payResult?.status !== "paid") {
              // Automatically cancel the unpaid pending token so no unpaid booking stays active
              await cancelCustomerTokenInApi(booked.id).catch(() => {});
            }
          } catch (payErr) {
            await cancelCustomerTokenInApi(booked.id).catch(() => {});
            const msg = payErr?.message || "Payment could not be started. Booking was not confirmed.";
            setBookingError(msg);
            showToast(msg, "error");
          }
        } else {
          // Free service (₹0) — confirm directly without payment
          setBookedToken(booked);
          setCustomerTokensList((prev) => [booked, ...prev]);
          const existing = loadCustomerAccountBookings();
          const nextHistory = [booked, ...(existing.history || [])];
          saveCustomerAccountBookings({ activeToken: booked, history: nextHistory });
          localStorage.setItem("activeToken", JSON.stringify(booked));
          localStorage.setItem("customer_token_history", JSON.stringify(nextHistory));
          showToast(`Token ${booked.tokenNumber} booked successfully!`, "success");
        }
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
    const tokenId = bookedToken.id ?? bookedToken.token_id ?? bookedToken.rawToken?.token_id ?? bookedToken.rawToken?.id;
    setIsCancelling(true);
    try {
      const result = await cancelCustomerTokenInApi(tokenId);
      if (result && result.supported === false) {
        throw new Error("Could not cancel this token. Invalid token ID.");
      }
      const existing = loadCustomerAccountBookings();
      const nextHistory = (existing.history || []).map((t) =>
        String(t.id) === String(tokenId) ? { ...t, status: "Cancelled" } : t
      );
      saveCustomerAccountBookings({ activeToken: null, history: nextHistory });
      localStorage.removeItem("activeToken");
      localStorage.setItem("customer_token_history", JSON.stringify(nextHistory));
      setCustomerTokensList((prev) =>
        prev.map((t) => (String(t.id) === String(tokenId) ? { ...t, status: "Cancelled" } : t))
      );
      setBookedToken(null);
      setBookingStep(1);
      showToast("Your token has been cancelled.", "info");
    } catch (err) {
      showToast(err.message || "Could not cancel token right now.", "error");
    } finally {
      setIsCancelling(false);
    }
  };

  const shareUrl = typeof window !== "undefined" ? window.location.href : "";
  const shareText = `Book your queue token at ${displayName}${fullAddress ? ` (${fullAddress})` : ""} on QueueLess: ${shareUrl}`;

  const handleShareShop = () => {
    setIsShareOpen(true);
  };

  const handleCopyShareLink = async () => {
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl);
        showToast("Shop link copied to clipboard!", "success");
        setIsShareOpen(false);
        return;
      }
    } catch {
      // Fallback below
    }
    showToast("Copy link from your browser address bar.", "info");
  };

  const handleNativeShare = async () => {
    try {
      await navigator.share({
        title: displayName,
        text: `Book your queue token at ${displayName} on QueueLess`,
        url: shareUrl,
      });
      setIsShareOpen(false);
    } catch {
      // User cancelled share sheet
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
            <CustomerThemeToggle />
            {currentUser && <NotificationBell />}
            <button type="button" className="ql-sp-pill-btn ql-sd-nav-back" onClick={handleBack} aria-label="Back">
              ← <span className="ql-sd-hide-xs">Back</span>
            </button>
            <button type="button" className="ql-sp-pill-btn ql-sd-nav-search" onClick={() => navigate("/search")} aria-label="Find Shops">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <span className="ql-sd-hide-xs">Find Shops</span>
            </button>
            {currentUser ? (() => {
              const userAvatarSrc =
                currentUser?.profile_image ||
                currentUser?.avatar ||
                currentUser?.avatarImg ||
                (typeof window !== "undefined" ? localStorage.getItem("customerAvatar") : "") ||
                "";
              return (
                <button
                  type="button"
                  className={`ql-sp-pill-btn primary ql-sd-nav-profile ${userAvatarSrc ? "has-avatar" : ""}`}
                  onClick={() => navigate("/profile")}
                  aria-label="My Profile"
                >
                  <span className="ql-sd-nav-avatar-only" aria-hidden="true">
                    {userAvatarSrc ? (
                      <img src={userAvatarSrc} alt="" />
                    ) : (
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                        <circle cx="12" cy="7" r="4" />
                      </svg>
                    )}
                  </span>
                  <span className="ql-sd-hide-xs">My Profile</span>
                </button>
              );
            })() : (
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
                    {(() => {
                      const todaySched = getOperatingHoursForDate(
                        raw.operating_hours || shop?.operatingHours,
                        getLocalIsoDate(),
                        openTimeRaw,
                        closeTimeRaw
                      );
                      if (!todaySched) return null;
                      return (
                        <span className="ql-sd-tag">
                          {todaySched.isClosed
                            ? "Closed today"
                            : `🕒 ${formatTime12h(todaySched.open)} – ${formatTime12h(todaySched.close)}`}
                        </span>
                      );
                    })()}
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
                {(phone || email || fullAddress) && (
                  <button
                    type="button"
                    className="ql-sd-action-btn"
                    onClick={() => setIsHelpOpen(true)}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <circle cx="12" cy="12" r="10" />
                      <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
                      <line x1="12" y1="17" x2="12.01" y2="17" />
                    </svg>
                    <span>Help</span>
                  </button>
                )}
                {directionsUrl && (
                  <a
                    href={directionsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ql-sd-action-btn"
                    title={fullAddress ? `Get directions to ${fullAddress}` : "Get directions on Google Maps"}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <polygon points="3 11 22 2 13 21 11 13 3 11" />
                    </svg>
                    <span>Directions</span>
                  </a>
                )}
                <button type="button" className="ql-sd-action-btn" onClick={handleShareShop}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="18" cy="5" r="3" />
                    <circle cx="6" cy="12" r="3" />
                    <circle cx="18" cy="19" r="3" />
                    <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                    <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
                  </svg>
                  <span>Share</span>
                </button>
              </div>
            </section>

            {/* Single-Column Content Layout */}
            <div className="ql-sd-content-grid single-col">
              <div className="ql-sd-left-col" ref={bookingCardRef} id="book">
                {/* 1. Live Queue Status */}
                <section className="ql-sd-card">
                  <div className="ql-sd-card-head ql-sd-live-head">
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

                {/* Simple Step-by-Step Booking (or Confirmed Token Pass) */}
                {bookedToken ? (
                  <div className="ql-sd-booking-card">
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

                      <div className="ql-sd-booked-actions" style={{ marginTop: "12px", display: "flex", flexDirection: "column", gap: "8px" }}>
                        {!String(bookedToken.status || "").toLowerCase().includes("cancel") &&
                          Number(bookedToken.servicePrice) > 0 && (() => {
                            const fullFee = Number(bookedToken.servicePrice);
                            const advanceFee = Math.round(fullFee * 0.2 * 100) / 100;
                            const remainingFee = Math.max(0, Math.round((fullFee - advanceFee) * 100) / 100);
                            return (
                              <>
                                <PayTokenButton
                                  tokenId={bookedToken.id}
                                  amount={advanceFee}
                                  initialIsPaid={Boolean(bookedToken.isPaid || bookedToken.is_paid)}
                                  prefill={{
                                    name: currentUser?.fullname || currentUser?.name || "",
                                    email: currentUser?.email || "",
                                    phone: currentUser?.phone || "",
                                  }}
                                  onPaid={() => {
                                    setBookedToken((prev) =>
                                      prev ? { ...prev, isPaid: true, is_paid: true } : prev
                                    );
                                    showToast("20% advance payment successful! Token marked as Paid.", "success");
                                  }}
                                  onError={(msg) => showToast(msg, "error")}
                                />
                                {!(bookedToken.isPaid || bookedToken.is_paid) && (
                                  <div style={{ fontSize: "11.5px", color: "#64748b", textAlign: "center" }}>
                                    20% non-refundable advance ({formatServicePrice(advanceFee)}) · Pay remaining {formatServicePrice(remainingFee)} at shop
                                  </div>
                                )}
                              </>
                            );
                          })()}
                        <button
                          type="button"
                          className="ql-sd-step-next-btn"
                          style={{ width: "100%" }}
                          onClick={() => {
                            setBookedToken(null);
                            setSelectedTimeSlot("");
                            setBookingError("");
                            setBookingStep(1);
                            if (bookingCardRef.current) {
                              bookingCardRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
                            }
                          }}
                        >
                          + Book Another Token
                        </button>
                        <button
                          type="button"
                          className="ql-sd-step-back-btn"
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
                  </div>
                ) : (
                <div className="ql-sd-simple-book" ref={bookingStepperRef}>
                  <div className="ql-sd-simple-tabs" role="tablist" aria-label="Booking steps">
                    {[
                      { step: 1, title: "Service" },
                      { step: 2, title: "Staff" },
                      { step: 3, title: "Time" },
                      { step: 4, title: "Preview" },
                      { step: 5, title: "Payment" },
                    ].map((item) => {
                      const isActive = bookingStep === item.step;
                      const isDone = bookingStep > item.step;
                      return (
                        <button
                          key={item.step}
                          type="button"
                          role="tab"
                          aria-selected={isActive}
                          className={`ql-sd-simple-tab ${isActive ? "active" : ""} ${isDone ? "done" : ""}`}
                          onClick={() => setBookingStep(item.step)}
                        >
                          <span className="ql-sd-simple-tab-num">{isDone ? "✓" : item.step}</span>
                          <span>{item.title}</span>
                        </button>
                      );
                    })}
                  </div>

                {/* 2. Services & Pricing Selection */}
                {bookingStep === 1 && (
                <section className="ql-sd-step-card">
                  <div className="ql-sd-card-head">
                    <div>
                      <h2>Choose a Service</h2>
                      <p className="ql-sd-card-sub">
                        {servicesOptions.length <= 3
                          ? "Pick the service you need to continue."
                          : "Search, sort, and pick the service you need."}
                      </p>
                    </div>
                    <span className="ql-sd-svc-count">
                      {servicesOptions.length} {servicesOptions.length === 1 ? "service" : "services"}
                    </span>
                  </div>

                  {/* Show Search + Sort + View Toggle only when there are more than 3 services */}
                  {(servicesOptions.length > 3 || serviceQuery.trim().length > 0) && (
                    <div className="ql-sd-catalog-controls">
                      <div className="ql-sd-catalog-search">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <circle cx="11" cy="11" r="8" />
                          <line x1="21" y1="21" x2="16.65" y2="16.65" />
                        </svg>
                        <input
                          type="text"
                          placeholder={`Search ${servicesOptions.length} services...`}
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

                      <div className="ql-sd-catalog-toolbar-right">
                        <select
                          className="ql-sd-sort-select"
                          aria-label="Sort services"
                          value={serviceSort}
                          onChange={(e) => setServiceSort(e.target.value)}
                        >
                          <option value="default">Sort: Default</option>
                          <option value="price-asc">Price: Low to High</option>
                          <option value="price-desc">Price: High to Low</option>
                          <option value="fastest">Fastest First</option>
                        </select>

                        {(() => {
                          const effectiveView = serviceViewMode || "grid";
                          return (
                            <div className="ql-sd-view-toggle" role="group" aria-label="Service layout">
                              <button
                                type="button"
                                className={`ql-sd-view-btn ${effectiveView === "list" ? "active" : ""}`}
                                onClick={() => {
                                  setServiceViewMode("list");
                                  setServiceVisibleLimit((prev) => Math.max(prev, 8));
                                }}
                                title="List view"
                                aria-label="List view"
                                aria-pressed={effectiveView === "list"}
                              >
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                                  <line x1="8" y1="6" x2="21" y2="6" />
                                  <line x1="8" y1="12" x2="21" y2="12" />
                                  <line x1="8" y1="18" x2="21" y2="18" />
                                  <circle cx="4" cy="6" r="1" fill="currentColor" />
                                  <circle cx="4" cy="12" r="1" fill="currentColor" />
                                  <circle cx="4" cy="18" r="1" fill="currentColor" />
                                </svg>
                              </button>
                              <button
                                type="button"
                                className={`ql-sd-view-btn ${effectiveView === "grid" ? "active" : ""}`}
                                onClick={() => setServiceViewMode("grid")}
                                title="Grid view"
                                aria-label="Grid view"
                                aria-pressed={effectiveView === "grid"}
                              >
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                  <rect x="3" y="3" width="7" height="7" rx="1.5" />
                                  <rect x="14" y="3" width="7" height="7" rx="1.5" />
                                  <rect x="3" y="14" width="7" height="7" rx="1.5" />
                                  <rect x="14" y="14" width="7" height="7" rx="1.5" />
                                </svg>
                              </button>
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  )}

                  {/* Active selection is shown cleanly in the wizard footer below */}

                  {isServicesLoading && servicesOptions.length === 0 ? (
                    <div className="ql-sd-catalog-empty">
                      <p>Loading services...</p>
                    </div>
                  ) : filteredServicesOptions.length === 0 ? (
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
                    (() => {
                      const effectiveView = serviceViewMode || "grid";
                      const isCarousel = effectiveView !== "list";
                      const basePageSize = 8;
                      const effectiveLimit =
                        isCarousel || serviceQuery.trim()
                          ? filteredServicesOptions.length
                          : Math.max(basePageSize, serviceVisibleLimit);
                      const visibleServices = filteredServicesOptions.slice(0, effectiveLimit);
                      const remainingCount = filteredServicesOptions.length - visibleServices.length;
                      const canCollapse =
                        !isCarousel && !serviceQuery.trim() && visibleServices.length > basePageSize;

                      const scrollServices = (dir) => {
                        const el = serviceScrollRef.current;
                        if (!el) return;
                        el.scrollBy({ left: dir * Math.max(290, el.clientWidth * 0.72), behavior: "smooth" });
                      };

                      const handleServiceMouseDown = (e) => {
                        const el = serviceScrollRef.current;
                        if (!el || e.button !== 0) return;
                        serviceDragRef.current = {
                          active: true,
                          startX: e.pageX - el.offsetLeft,
                          startScrollLeft: el.scrollLeft,
                          moved: false,
                        };
                        setIsDraggingServices(true);
                      };

                      const handleServiceMouseMove = (e) => {
                        const el = serviceScrollRef.current;
                        const st = serviceDragRef.current;
                        if (!el || !st.active) return;
                        const x = e.pageX - el.offsetLeft;
                        const walk = x - st.startX;
                        if (Math.abs(walk) > 6) st.moved = true;
                        if (st.moved) {
                          e.preventDefault();
                          el.scrollLeft = st.startScrollLeft - walk;
                        }
                      };

                      const handleServiceMouseUp = () => {
                        serviceDragRef.current.active = false;
                        setIsDraggingServices(false);
                      };

                      return (
                        <>
                          <div
                            className={`ql-sd-service-catalog ${
                              isCarousel ? "is-carousel" : "is-list"
                            }`}
                          >
                            {isCarousel ? (
                              <div className="ql-sd-carousel-wrap">
                                {visibleServices.length > 3 && (
                                  <button
                                    type="button"
                                    className="ql-sd-carousel-arrow left"
                                    aria-label="Scroll services left"
                                    onClick={() => scrollServices(-1)}
                                  >
                                    ‹
                                  </button>
                                )}
                                <div
                                  className={`ql-sd-service-carousel ${isDraggingServices ? "dragging" : ""}`}
                                  ref={serviceScrollRef}
                                  onMouseDown={handleServiceMouseDown}
                                  onMouseMove={handleServiceMouseMove}
                                  onMouseUp={handleServiceMouseUp}
                                  onMouseLeave={handleServiceMouseUp}
                                >
                                  {visibleServices.map((srv, idx) => {
                                    const isSelected = selectedService === srv.name;
                                    const priceText = formatServicePrice(srv.price);
                                    return (
                                      <button
                                        key={`${srv.id ?? idx}-${srv.name}`}
                                        type="button"
                                        className={`ql-sd-choice-card ${isSelected ? "selected" : ""}`}
                                        onClick={() => {
                                          if (serviceDragRef.current.moved) {
                                            serviceDragRef.current.moved = false;
                                            return;
                                          }
                                          handleSelectServiceCard(srv);
                                        }}
                                      >
                                        <div className="ql-sd-choice-top">
                                          <span className="ql-sd-choice-title">
                                            <span className="ql-sd-radio-dot">{isSelected ? "✓" : ""}</span>
                                            <span>{srv.name}</span>
                                          </span>
                                          <span className={`ql-sd-clean-price ${srv.price == null ? "muted" : ""}`}>
                                            {priceText}
                                          </span>
                                        </div>
                                        <div className="ql-sd-choice-desc">
                                          {srv.description || "Quick counter check-in"}
                                        </div>
                                        {srv.estimatedTimeMin ? (
                                          <div className="ql-sd-choice-meta">
                                            <span>~{srv.estimatedTimeMin} mins</span>
                                          </div>
                                        ) : null}
                                      </button>
                                    );
                                  })}
                                </div>
                                {visibleServices.length > 3 && (
                                  <button
                                    type="button"
                                    className="ql-sd-carousel-arrow right"
                                    aria-label="Scroll services right"
                                    onClick={() => scrollServices(1)}
                                  >
                                    ›
                                  </button>
                                )}
                              </div>
                            ) : (
                              <div className="ql-sd-service-list">
                                {visibleServices.map((srv, idx) => {
                                  const isSelected = selectedService === srv.name;
                                  const priceText = formatServicePrice(srv.price);
                                  return (
                                    <button
                                      key={`${srv.id ?? idx}-${srv.name}`}
                                      type="button"
                                      className={`ql-sd-list-row ${isSelected ? "selected" : ""}`}
                                      onClick={() => handleSelectServiceCard(srv)}
                                    >
                                      <span className="ql-sd-radio-dot">{isSelected ? "✓" : ""}</span>
                                      <span className="ql-sd-list-main">
                                        <span className="ql-sd-list-name">{srv.name}</span>
                                        <span className="ql-sd-list-desc">
                                          {srv.description || "Quick counter check-in"}
                                        </span>
                                      </span>
                                      <span className="ql-sd-list-right">
                                        {srv.estimatedTimeMin ? (
                                          <span className="ql-sd-time-chip">~{srv.estimatedTimeMin} min</span>
                                        ) : null}
                                        <span className={`ql-sd-clean-price ${srv.price == null ? "muted" : ""}`}>
                                          {priceText}
                                        </span>
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>

                          {!isCarousel && (remainingCount > 0 || canCollapse || filteredServicesOptions.length > basePageSize) && (
                            <div className="ql-sd-catalog-footer">
                              <span>
                                Showing <strong>{visibleServices.length}</strong> of{" "}
                                <strong>{filteredServicesOptions.length}</strong> services
                                {serviceQuery.trim() ? " matching search" : ""}
                              </span>
                              <div className="ql-sd-catalog-actions">
                                {remainingCount > 0 && (
                                  <>
                                    <button
                                      type="button"
                                      className="ql-sd-expand-btn"
                                      onClick={() =>
                                        setServiceVisibleLimit(
                                          visibleServices.length + basePageSize
                                        )
                                      }
                                    >
                                      Show {Math.min(remainingCount, basePageSize)} more ▼
                                    </button>
                                    {remainingCount > basePageSize && (
                                      <button
                                        type="button"
                                        className="ql-sd-expand-btn subtle"
                                        onClick={() =>
                                          setServiceVisibleLimit(filteredServicesOptions.length)
                                        }
                                      >
                                        Show all ({filteredServicesOptions.length})
                                      </button>
                                    )}
                                  </>
                                )}
                                {canCollapse && (
                                  <button
                                    type="button"
                                    className="ql-sd-expand-btn subtle"
                                    onClick={() => setServiceVisibleLimit(basePageSize)}
                                  >
                                    Show less ▲
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                        </>
                      );
                    })()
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
                  <div className="ql-sd-step-nav">
                    <div className="ql-sd-step-nav-info">
                      <span className="ql-sd-step-nav-label">Selected service</span>
                      <strong>
                        {isServicesLoading && servicesOptions.length === 0
                          ? "Loading services..."
                          : selectedComboObj
                          ? `${selectedComboObj.comboName} · ${formatServicePrice(selectedComboObj.comboPrice)}`
                          : `${selectedServiceObj?.name || selectedService} · ${formatServicePrice(selectedServiceObj?.price)}`}
                      </strong>
                    </div>
                    <button
                      type="button"
                      className="ql-sd-step-next-btn"
                      disabled={isServicesLoading && servicesOptions.length === 0}
                      onClick={() => {
                        setBookingStep(2);
                        if (bookingStepperRef.current) {
                          bookingStepperRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
                        }
                      }}
                    >
                      Continue to Staff →
                    </button>
                  </div>
                </section>
                )}

                {/* 3. Staff / Who Will Serve You */}
                {bookingStep === 2 && (
                <section className="ql-sd-step-card">
                  <div className="ql-sd-card-head">
                    <div>
                      <h2>2. Choose Staff / Specialist</h2>
                      <p className="ql-sd-card-sub">
                        {staffDirectory.length > 0
                          ? `${staffDirectory.length} staff member${staffDirectory.length === 1 ? "" : "s"} available — pick who you want service from, or leave Any Staff for fastest turn.`
                          : "No individual staff listed for this shop yet — Any Available Staff will auto-assign."}
                      </p>
                    </div>
                    <div className="ql-sd-catalog-toolbar-right">
                      <span className="ql-sd-svc-count">
                        {staffDirectory.length} staff
                      </span>
                      {staffDirectory.length > 0 && (
                        <div className="ql-sd-view-toggle" role="group" aria-label="Staff layout">
                          <button
                            type="button"
                            className={`ql-sd-view-btn ${staffViewMode === "list" ? "active" : ""}`}
                            onClick={() => setStaffViewMode("list")}
                            title="List view"
                            aria-label="List view"
                            aria-pressed={staffViewMode === "list"}
                          >
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                              <line x1="8" y1="6" x2="21" y2="6" />
                              <line x1="8" y1="12" x2="21" y2="12" />
                              <line x1="8" y1="18" x2="21" y2="18" />
                              <circle cx="4" cy="6" r="1" fill="currentColor" />
                              <circle cx="4" cy="12" r="1" fill="currentColor" />
                              <circle cx="4" cy="18" r="1" fill="currentColor" />
                            </svg>
                          </button>
                          <button
                            type="button"
                            className={`ql-sd-view-btn ${staffViewMode === "grid" ? "active" : ""}`}
                            onClick={() => setStaffViewMode("grid")}
                            title="Carousel card view"
                            aria-label="Grid view"
                            aria-pressed={staffViewMode === "grid"}
                          >
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                              <rect x="3" y="3" width="7" height="7" rx="1.5" />
                              <rect x="14" y="3" width="7" height="7" rx="1.5" />
                              <rect x="3" y="14" width="7" height="7" rx="1.5" />
                              <rect x="14" y="14" width="7" height="7" rx="1.5" />
                            </svg>
                          </button>
                        </div>
                      )}
                    </div>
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

                  {staffViewMode === "list" ? (
                    <div className="ql-sd-service-list">
                      <button
                        type="button"
                        className={`ql-sd-list-row ${selectedStaffId === "any" ? "selected" : ""}`}
                        onClick={() => handleSelectStaffCard(null)}
                      >
                        <span className="ql-sd-radio-dot">{selectedStaffId === "any" ? "✓" : ""}</span>
                        <div className="ql-sd-staff-avatar sm">⚡</div>
                        <span className="ql-sd-list-main">
                          <span className="ql-sd-list-name">Any Available Staff</span>
                          <span className="ql-sd-list-desc">Fastest turn · Auto-assign</span>
                        </span>
                        <span className="ql-sd-list-right">
                          <span className="ql-sd-staff-counter-pill pending">
                            Next open counter
                          </span>
                        </span>
                      </button>

                      {filteredStaffDirectory.map((st) => {
                        const isSelected = selectedStaffId === st.id;
                        const initial = (st.name || "S").charAt(0).toUpperCase();
                        return (
                          <button
                            key={st.id}
                            type="button"
                            className={`ql-sd-list-row ${isSelected ? "selected" : ""}`}
                            onClick={() => handleSelectStaffCard(st)}
                          >
                            <span className="ql-sd-radio-dot">{isSelected ? "✓" : ""}</span>
                            <div className="ql-sd-staff-avatar sm">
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
                            <span className="ql-sd-list-main">
                              <span className="ql-sd-list-name">{st.name}</span>
                              <span className="ql-sd-list-desc">
                                {st.specialty || st.roleName}
                                {st.experienceYears ? ` · ${st.experienceYears}y exp` : ""}
                              </span>
                            </span>
                            <span className="ql-sd-list-right">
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
                                    ? `${st.counterName} · Open`
                                    : `${st.counterName} · Closed`
                                  : "Counter auto-assigns"}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                  <div className="ql-sd-carousel-wrap">
                    {filteredStaffDirectory.length + 1 > 3 && (
                      <button
                        type="button"
                        className="ql-sd-carousel-arrow left"
                        aria-label="Scroll staff left"
                        onClick={() => {
                          const el = staffScrollRef.current;
                          if (el) el.scrollBy({ left: -Math.max(290, el.clientWidth * 0.72), behavior: "smooth" });
                        }}
                      >
                        ‹
                      </button>
                    )}
                    <div
                      className={`ql-sd-staff-carousel ${isDraggingStaff ? "dragging" : ""}`}
                      ref={staffScrollRef}
                      onMouseDown={(e) => {
                        const el = staffScrollRef.current;
                        if (!el || e.button !== 0) return;
                        staffDragRef.current = {
                          active: true,
                          startX: e.pageX - el.offsetLeft,
                          startScrollLeft: el.scrollLeft,
                          moved: false,
                        };
                        setIsDraggingStaff(true);
                      }}
                      onMouseMove={(e) => {
                        const el = staffScrollRef.current;
                        const st = staffDragRef.current;
                        if (!el || !st.active) return;
                        const x = e.pageX - el.offsetLeft;
                        const walk = x - st.startX;
                        if (Math.abs(walk) > 6) st.moved = true;
                        if (st.moved) {
                          e.preventDefault();
                          el.scrollLeft = st.startScrollLeft - walk;
                        }
                      }}
                      onMouseUp={() => {
                        staffDragRef.current.active = false;
                        setIsDraggingStaff(false);
                      }}
                      onMouseLeave={() => {
                        staffDragRef.current.active = false;
                        setIsDraggingStaff(false);
                      }}
                    >
                      <button
                        type="button"
                        className={`ql-sd-staff-card ${selectedStaffId === "any" ? "selected" : ""}`}
                        onClick={() => {
                          if (staffDragRef.current.moved) {
                            staffDragRef.current.moved = false;
                            return;
                          }
                          handleSelectStaffCard(null);
                        }}
                      >
                        <div className="ql-sd-staff-avatar">⚡</div>
                        <div className="ql-sd-staff-info">
                          <strong>Any Available Staff</strong>
                          <span className="ql-sd-staff-role">Fastest turn · Auto-assign</span>
                          <span className="ql-sd-staff-counter-pill pending">
                            Next open counter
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
                            onClick={() => {
                              if (staffDragRef.current.moved) {
                                staffDragRef.current.moved = false;
                                return;
                              }
                              handleSelectStaffCard(st);
                            }}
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
                              <span className="ql-sd-staff-role">
                                {st.specialty || st.roleName}
                                {st.experienceYears ? ` · ${st.experienceYears}y exp` : ""}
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
                                    ? `${st.counterName} · Open`
                                    : `${st.counterName} · Closed`
                                  : "Counter auto-assigns"}
                              </span>
                            </div>
                            <span className="ql-sd-staff-check">
                              {isSelected ? "✓" : ""}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    {filteredStaffDirectory.length + 1 > 3 && (
                      <button
                        type="button"
                        className="ql-sd-carousel-arrow right"
                        aria-label="Scroll staff right"
                        onClick={() => {
                          const el = staffScrollRef.current;
                          if (el) el.scrollBy({ left: Math.max(290, el.clientWidth * 0.72), behavior: "smooth" });
                        }}
                      >
                        ›
                      </button>
                    )}
                  </div>
                  )}

                  <div className="ql-sd-step-nav">
                    <button
                      type="button"
                      className="ql-sd-step-back-btn"
                      onClick={() => {
                        setBookingStep(1);
                        if (bookingStepperRef.current) {
                          bookingStepperRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
                        }
                      }}
                    >
                      ← Back to Service
                    </button>
                    <button
                      type="button"
                      className="ql-sd-step-next-btn"
                      onClick={() => {
                        setBookingStep(3);
                        if (bookingStepperRef.current) {
                          bookingStepperRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
                        }
                      }}
                    >
                      Continue to Time →
                    </button>
                  </div>
                </section>
                )}

                {/* 4. Booking Mode, Date & Time Slot Availability */}
                {bookingStep === 3 && (
                <section className="ql-sd-step-card">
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
                  <div className="ql-sd-step-nav">
                    <button
                      type="button"
                      className="ql-sd-step-back-btn"
                      onClick={() => {
                        setBookingStep(2);
                        if (bookingStepperRef.current) {
                          bookingStepperRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
                        }
                      }}
                    >
                      ← Back to Staff
                    </button>
                    <button
                      type="button"
                      className="ql-sd-step-next-btn"
                      onClick={() => {
                        setBookingStep(4);
                        if (bookingStepperRef.current) {
                          bookingStepperRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
                        }
                      }}
                      disabled={effectiveBookingMode === 2 && !selectedSlotObj}
                    >
                      {effectiveBookingMode === 2 && !selectedSlotObj
                        ? "Select a Time Slot"
                        : "Preview Booking →"}
                    </button>
                  </div>
                </section>
                )}

                {/* 4. Preview Your Booking */}
                {bookingStep === 4 && (() => {
                  const previewTotal = Number(effectiveBookedPrice);
                  const hasPaidPreview = hasServiceOrComboSelected && Number.isFinite(previewTotal) && previewTotal > 0;
                  const previewAdvance = hasPaidPreview ? Math.round(previewTotal * 0.2 * 100) / 100 : 0;
                  const previewBalance = hasPaidPreview
                    ? Math.max(0, Math.round((previewTotal - previewAdvance) * 100) / 100)
                    : 0;
                  const previewService = selectedComboObj
                    ? selectedComboObj.comboName
                    : selectedServiceObj?.name || selectedService || "Not selected";
                  const previewTime =
                    effectiveBookingMode === 1
                      ? "Today · Live Queue"
                      : `${formattedSelectedDateDisplay} · ${resolvedBookingTimeLabel}`;
                  const previewCounter =
                    selectedStaffObj &&
                    !selectedStaffObj.counterName &&
                    selectedCounterId === "any"
                      ? "Auto-assigned"
                      : selectedCounter;

                  return (
                <section className="ql-sd-step-card">
                  <div className="ql-sd-card-head">
                    <div>
                      <h2>4. Preview Your Booking</h2>
                      <p className="ql-sd-card-sub">
                        Review your booking summary before proceeding to payment.
                      </p>
                    </div>
                  </div>

                  <div className="ql-sd-split-preview">
                    {/* Left: Clean Booking Details List */}
                    <div className="ql-sd-split-details">
                      <div className="ql-sd-split-row">
                        <span className="ql-sd-split-lbl">Shop</span>
                        <strong className="ql-sd-split-val">{displayName}</strong>
                      </div>
                      <div className="ql-sd-split-row">
                        <span className="ql-sd-split-lbl">Service</span>
                        <strong className="ql-sd-split-val">{previewService}</strong>
                      </div>
                      <div className="ql-sd-split-row">
                        <span className="ql-sd-split-lbl">Staff</span>
                        <strong className="ql-sd-split-val">
                          {selectedStaffObj ? selectedStaffObj.name : "Any available"}
                        </strong>
                      </div>
                      <div className="ql-sd-split-row">
                        <span className="ql-sd-split-lbl">Date &amp; Time</span>
                        <strong className="ql-sd-split-val">{previewTime}</strong>
                      </div>
                      <div className="ql-sd-split-row">
                        <span className="ql-sd-split-lbl">Counter</span>
                        <strong className="ql-sd-split-val">{previewCounter}</strong>
                      </div>
                      <div className="ql-sd-split-row">
                        <span className="ql-sd-split-lbl">Est. Wait</span>
                        <strong className="ql-sd-split-val">
                          {peopleInQueue} ahead ·{" "}
                          {selectedServiceObj?.estimatedTimeMin
                            ? `~${selectedServiceObj.estimatedTimeMin} mins`
                            : estWait}
                        </strong>
                      </div>
                    </div>

                    {/* Right: Price Summary Box */}
                    <div className="ql-sd-split-price-box">
                      <div className="ql-sd-split-price-head">Payment Summary</div>
                      <div className="ql-sd-split-price-row">
                        <span>Total Service Fee</span>
                        <strong>
                          {hasServiceOrComboSelected ? formatServicePrice(effectiveBookedPrice) : "—"}
                        </strong>
                      </div>
                      {hasPaidPreview ? (
                        <>
                          <div className="ql-sd-split-price-divider" />
                          <div className="ql-sd-split-price-row highlight">
                            <span>Pay Now (20%)</span>
                            <strong>{formatServicePrice(previewAdvance)}</strong>
                          </div>
                          <div className="ql-sd-split-price-row">
                            <span>Pay at Shop (80%)</span>
                            <strong>{formatServicePrice(previewBalance)}</strong>
                          </div>
                          <div className="ql-sd-split-price-note">
                            20% advance is non-refundable. Remaining 80% is paid at the shop counter.
                          </div>
                        </>
                      ) : (
                        <div className="ql-sd-split-price-note">
                          No online advance payment required for this booking.
                        </div>
                      )}
                    </div>
                  </div>

                  {bookingError && (
                    <div className="ql-sd-simple-alert error" style={{ marginTop: "14px" }}>
                      {bookingError}
                    </div>
                  )}

                  {existingActiveTokenForDate && (
                    <div className="ql-sd-simple-alert warn" style={{ marginTop: "14px" }}>
                      You already have token <strong>{existingActiveTokenForDate.tokenNumber}</strong> for this date.
                    </div>
                  )}

                  <div className="ql-sd-step-nav">
                    <button
                      type="button"
                      className="ql-sd-step-back-btn"
                      onClick={() => {
                        setBookingStep(3);
                        if (bookingStepperRef.current) {
                          bookingStepperRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
                        }
                      }}
                    >
                      ← Back to Time
                    </button>
                    <button
                      type="button"
                      className="ql-sd-step-next-btn"
                      onClick={() => {
                        setBookingStep(5);
                        if (bookingStepperRef.current) {
                          bookingStepperRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
                        }
                      }}
                      disabled={
                        !hasServiceOrComboSelected ||
                        Boolean(existingActiveTokenForDate) ||
                        (effectiveBookingMode === 1 && !isQueueOpenFlag) ||
                        (effectiveBookingMode === 2 && (!selectedBookingDate || !selectedSlotObj))
                      }
                    >
                      {existingActiveTokenForDate
                        ? "Already Booked"
                        : effectiveBookingMode === 1 && !isQueueOpenFlag
                        ? "Queue Closed"
                        : !hasServiceOrComboSelected
                        ? "Select a Service"
                        : effectiveBookingMode === 2 && !selectedSlotObj
                        ? "Select a Time Slot"
                        : "Continue to Payment →"}
                    </button>
                  </div>
                </section>
                  );
                })()}

                {/* 5. Dedicated Payment Section */}
                {bookingStep === 5 && (() => {
                  const totalFee = Number(effectiveBookedPrice);
                  const isPaidService = hasServiceOrComboSelected && Number.isFinite(totalFee) && totalFee > 0;
                  const advanceAmount = isPaidService ? Math.round(totalFee * 0.2 * 100) / 100 : 0;
                  const remainingAmount = isPaidService
                    ? Math.max(0, Math.round((totalFee - advanceAmount) * 100) / 100)
                    : 0;
                  const serviceLabel = selectedComboObj
                    ? selectedComboObj.comboName
                    : selectedServiceObj?.name || selectedService || "Service";
                  return (
                    <section className="ql-sd-step-card">
                      <div className="ql-sd-card-head">
                        <div>
                          <h2>5. Payment</h2>
                          <p className="ql-sd-card-sub">
                            {isPaidService
                              ? "Pay 20% advance online to confirm your slot, and the remaining 80% directly at the shop."
                              : "Review your booking payment summary."}
                          </p>
                        </div>
                        <span className="ql-sd-svc-count">
                          {isPaidService ? `20% Advance: ${formatServicePrice(advanceAmount)}` : "Free"}
                        </span>
                      </div>

                      {isPaidService ? (
                        <div
                          className="ql-sd-pay-breakdown"
                          style={{
                            marginBottom: "16px",
                            padding: "16px 18px",
                            borderRadius: "12px",
                            border: "1px solid #e2e8f0",
                            background: "#f8fafc",
                            display: "flex",
                            flexDirection: "column",
                            gap: "10px",
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "13.5px" }}>
                            <span className="ql-sd-pay-sub" style={{ color: "#64748b" }}>
                              Total Service Fee ({serviceLabel})
                            </span>
                            <strong className="ql-sd-pay-title" style={{ color: "#0f172a" }}>
                              {formatServicePrice(totalFee)}
                            </strong>
                          </div>

                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              fontSize: "14px",
                              paddingTop: "10px",
                              borderTop: "1px dashed #cbd5e1",
                            }}
                          >
                            <span style={{ color: "#4f46e5", fontWeight: 700 }}>
                              20% Booking Advance (Pay Now · Non-Refundable)
                            </span>
                            <strong style={{ color: "#4f46e5", fontSize: "17px" }}>
                              {formatServicePrice(advanceAmount)}
                            </strong>
                          </div>

                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "13px" }}>
                            <span className="ql-sd-pay-sub" style={{ color: "#64748b" }}>
                              Remaining 80% (Pay at Shop Counter)
                            </span>
                            <strong className="ql-sd-pay-title" style={{ color: "#0f172a" }}>
                              {formatServicePrice(remainingAmount)}
                            </strong>
                          </div>
                        </div>
                      ) : (
                        <div className="ql-sd-simple-total" style={{ marginBottom: "16px" }}>
                          <span>Amount Payable ({serviceLabel})</span>
                          <strong>{hasServiceOrComboSelected ? formatServicePrice(effectiveBookedPrice) : "—"}</strong>
                        </div>
                      )}

                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: "12px" }}>
                        {isPaidService ? (
                          <div
                            className="ql-sd-pay-method-card selected"
                            style={{
                              textAlign: "left",
                              padding: "16px",
                              borderRadius: "12px",
                              border: "1.5px solid #4f46e5",
                              background: "rgba(79, 70, 229, 0.08)",
                              display: "flex",
                              flexDirection: "column",
                              gap: "6px",
                            }}
                          >
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                              <strong className="ql-sd-pay-title" style={{ fontSize: "14.5px", color: "#0f172a" }}>
                                💳 Pay 20% Advance Online ({formatServicePrice(advanceAmount)})
                              </strong>
                              <span className="ql-sd-radio-dot">✓</span>
                            </div>
                            <span className="ql-sd-pay-sub" style={{ fontSize: "12.5px", color: "#64748b", lineHeight: 1.4 }}>
                              Online advance payment via Razorpay (UPI, Card, Netbanking) is required to confirm your booking. Pay remaining {formatServicePrice(remainingAmount)} at the shop counter.
                            </span>
                            <span style={{ fontSize: "11px", fontWeight: 700, color: "#d97706", marginTop: "2px" }}>
                              Booking is confirmed only after payment succeeds · Non-refundable
                            </span>
                          </div>
                        ) : (
                          <div
                            className="ql-sd-pay-method-card selected"
                            style={{
                              textAlign: "left",
                              padding: "16px",
                              borderRadius: "12px",
                              border: "1.5px solid #1665d8",
                              background: "rgba(22, 101, 216, 0.08)",
                              display: "flex",
                              flexDirection: "column",
                              gap: "6px",
                            }}
                          >
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                              <strong className="ql-sd-pay-title" style={{ fontSize: "14.5px", color: "#0f172a" }}>
                                ✓ Free Booking
                              </strong>
                              <span className="ql-sd-radio-dot">✓</span>
                            </div>
                            <span className="ql-sd-pay-sub" style={{ fontSize: "12.5px", color: "#64748b", lineHeight: 1.4 }}>
                              No online payment needed for this booking.
                            </span>
                          </div>
                        )}
                      </div>

                      {isPaidService && (
                        <>
                          <div
                            className="ql-sd-nonref-box"
                            style={{
                              marginTop: "14px",
                              padding: "12px 14px",
                              borderRadius: "10px",
                              fontSize: "12.5px",
                              lineHeight: 1.5,
                              color: "#92400e",
                              background: "#fffbeb",
                              border: "1px solid #fcd34d",
                            }}
                          >
                            <strong>Non-Refundable Policy:</strong> The <strong>20% booking advance ({formatServicePrice(advanceAmount)})</strong> is strictly{" "}
                            <strong>non-refundable</strong> if you cancel or miss your turn. The remaining{" "}
                            <strong>80% ({formatServicePrice(remainingAmount)})</strong> is payable directly at the shop counter after service.
                          </div>

                          <label
                            className="ql-sd-pay-sub"
                            style={{
                              marginTop: "12px",
                              display: "flex",
                              alignItems: "flex-start",
                              gap: "8px",
                              fontSize: "12.5px",
                              color: "#334155",
                              cursor: "pointer",
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={advancePolicyAccepted}
                              onChange={(e) => setAdvancePolicyAccepted(e.target.checked)}
                              style={{ marginTop: "2px", accentColor: "#4f46e5" }}
                            />
                            <span>
                              I understand that the 20% booking advance (<strong>{formatServicePrice(advanceAmount)}</strong>) is <strong>non-refundable</strong>.
                            </span>
                          </label>

                          <div
                            className="ql-sd-pay-test-note"
                            style={{
                              marginTop: "10px",
                              padding: "10px 12px",
                              borderRadius: "10px",
                              fontSize: "12px",
                              color: "#475569",
                              background: "#f8fafc",
                              border: "1px solid #e2e8f0",
                            }}
                          >
                            Secured by <strong>Razorpay</strong>. Test UPI IDs: <code>success@razorpay</code> (success) / <code>failure@razorpay</code> (fail).
                          </div>
                        </>
                      )}

                      {bookingError && (
                        <div className="ql-sd-simple-alert error" style={{ marginTop: "14px" }}>
                          {bookingError}
                        </div>
                      )}

                      {existingActiveTokenForDate && (
                        <div className="ql-sd-simple-alert warn" style={{ marginTop: "14px" }}>
                          You already have token <strong>{existingActiveTokenForDate.tokenNumber}</strong> for this date.
                        </div>
                      )}

                      <div className="ql-sd-step-nav">
                        <button
                          type="button"
                          className="ql-sd-step-back-btn"
                          onClick={() => {
                            setBookingStep(4);
                            if (bookingStepperRef.current) {
                              bookingStepperRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
                            }
                          }}
                        >
                          ← Back to Preview
                        </button>
                        {currentUser ? (
                          <button
                            type="button"
                            className="ql-sd-step-next-btn"
                            onClick={handleBookToken}
                            disabled={
                              isBookingSubmitting ||
                              !hasServiceOrComboSelected ||
                              Boolean(existingActiveTokenForDate) ||
                              (effectiveBookingMode === 1 && !isQueueOpenFlag) ||
                              (effectiveBookingMode === 2 && (!selectedBookingDate || !selectedSlotObj)) ||
                              (isPaidService && !advancePolicyAccepted)
                            }
                            style={
                              isPaidService
                                ? { background: "#4f46e5", borderColor: "#4338ca" }
                                : undefined
                            }
                          >
                            {isBookingSubmitting
                              ? "Waiting for Payment..."
                              : existingActiveTokenForDate
                              ? "Already Booked"
                              : isPaidService
                              ? `Pay ${formatServicePrice(advanceAmount)} Advance & Confirm →`
                              : "Confirm Free Booking →"}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="ql-sd-step-next-btn"
                            onClick={() => navigate("/login")}
                          >
                            Login to Book
                          </button>
                        )}
                      </div>
                    </section>
                  );
                })()}
                </div>
                )}
              </div>
            </div>
          </>
        )}
      </main>

      {isHelpOpen && (
        <div
          className="ql-sd-help-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Shop Help and Contact"
        >
          <div className="ql-sd-help-modal" onClick={(e) => e.stopPropagation()}>
            <div className="ql-sd-help-head">
              <h3>Need Help?</h3>
              <button
                type="button"
                className="ql-sd-help-close"
                aria-label="Close help modal"
                onClick={() => setIsHelpOpen(false)}
              >
                ✕
              </button>
            </div>
            <p className="ql-sd-help-sub">
              Reach out to <strong>{displayName}</strong> for queue or booking assistance.
            </p>
            <div className="ql-sd-help-list">
              {phone && (
                <a
                  href={`tel:${String(phone).replace(/\s+/g, "")}`}
                  className="ql-sd-help-item"
                >
                  <span>Phone</span>
                  <strong>{phone}</strong>
                </a>
              )}
              {email && (
                <a href={`mailto:${email}`} className="ql-sd-help-item">
                  <span>Email</span>
                  <strong>{email}</strong>
                </a>
              )}
              {fullAddress && (
                <div className="ql-sd-help-item static">
                  <span>Address</span>
                  <strong>{fullAddress}</strong>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {isShareOpen && (
        <div
          className="ql-sd-help-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Share Shop"
        >
          <div className="ql-sd-help-modal" onClick={(e) => e.stopPropagation()}>
            <div className="ql-sd-help-head">
              <h3>Share {displayName}</h3>
              <button
                type="button"
                className="ql-sd-help-close"
                aria-label="Close share modal"
                onClick={() => setIsShareOpen(false)}
              >
                ✕
              </button>
            </div>
            <p className="ql-sd-help-sub">
              Choose how you want to share this shop link.
            </p>
            <div className="ql-sd-share-grid">
              <a
                href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="ql-sd-share-option wa"
                onClick={() => setIsShareOpen(false)}
              >
                <span className="ql-sd-share-icon wa" aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="#ffffff">
                    <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38c1.45.79 3.08 1.21 4.79 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2Zm5.78 14.07c-.24.68-1.42 1.3-1.95 1.38-.5.08-1.13.11-1.82-.11-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.17-4.94-4.37-.14-.2-1.18-1.57-1.18-3 0-1.42.75-2.12 1.01-2.41.27-.29.58-.36.77-.36h.56c.18 0 .42-.07.65.49.24.58.82 2 .89 2.15.07.14.12.31.02.5-.1.19-.14.31-.29.48-.14.17-.3.38-.43.51-.14.14-.29.3-.13.59.17.29.75 1.24 1.61 2 1.11.99 2.04 1.3 2.33 1.44.29.14.46.12.63-.07.17-.19.72-.84.91-1.13.19-.29.38-.24.65-.14.27.1 1.69.8 1.98.94.29.14.48.22.55.34.07.12.07.7-.17 1.38Z" />
                  </svg>
                </span>
                <strong>WhatsApp</strong>
              </a>
              <a
                href={`sms:?body=${encodeURIComponent(shareText)}`}
                className="ql-sd-share-option sms"
                onClick={() => setIsShareOpen(false)}
              >
                <span className="ql-sd-share-icon sms" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                    <line x1="8" y1="12" x2="8.01" y2="12" strokeWidth="2.8" />
                    <line x1="12" y1="12" x2="12.01" y2="12" strokeWidth="2.8" />
                    <line x1="16" y1="12" x2="16.01" y2="12" strokeWidth="2.8" />
                  </svg>
                </span>
                <strong>Message</strong>
              </a>
              <a
                href={`mailto:?subject=${encodeURIComponent(`Book token at ${displayName}`)}&body=${encodeURIComponent(shareText)}`}
                className="ql-sd-share-option mail"
                onClick={() => setIsShareOpen(false)}
              >
                <span className="ql-sd-share-icon mail" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="2" y="4" width="20" height="16" rx="2" />
                    <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                  </svg>
                </span>
                <strong>Email</strong>
              </a>
              <button
                type="button"
                className="ql-sd-share-option copy"
                onClick={handleCopyShareLink}
              >
                <span className="ql-sd-share-icon copy" aria-hidden="true">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                    <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
                  </svg>
                </span>
                <strong>Copy Link</strong>
              </button>
            </div>
            <div className="ql-sd-share-link-box">
              <input
                type="text"
                readOnly
                value={shareUrl}
                aria-label="Shop share URL"
                onFocus={(e) => e.target.select()}
              />
              <button type="button" onClick={handleCopyShareLink}>
                Copy
              </button>
            </div>
            {typeof navigator !== "undefined" && typeof navigator.share === "function" && (
              <button
                type="button"
                className="ql-sd-share-more-btn"
                onClick={handleNativeShare}
              >
                More apps…
              </button>
            )}
          </div>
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
