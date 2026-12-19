import { useState, useEffect, useRef, useMemo } from "react";
import { useParams, useNavigate } from "react-router";
import { useOwner } from "../useOwner";
import { ShopLocationMapPicker } from "../components/ShopLocationMapPicker";
import { ComboManagerSection } from "../components/ComboManagerSection";
import { MediaUploaderStrip } from "../components/MediaUploaderStrip";
import { QueueLessLoader } from "../../components/QueueLessLoader";
import { API_BASE_URL, authFetch } from "../../apiClient";
import { detectCurrentLocation, reverseGeocodeCoords } from "../../locationUtils";
import {
  WEEK_DAYS,
  DEFAULT_OPERATING_HOURS,
  normalizeOperatingHours,
  BOOKING_SLOT_INTERVALS,
  getShopBookingSlotInterval,
  saveShopBookingSlotInterval,
  generateDayTimeSlots,
  fetchShopServicesFromApi,
  uploadShopMediaViaSignature,
  resolvePendingMediaItems,
} from "../../shopUtils";

const SERVICE_DURATION_PRESETS = [10, 15, 20, 30, 45, 60];

const SERVICE_QUICK_TEMPLATES = [
  { serviceName: "Normal Visit", estimatedTimeMin: 15, price: "0" },
  { serviceName: "Consultation", estimatedTimeMin: 20, price: "200" },
  { serviceName: "Full Service", estimatedTimeMin: 30, price: "300" },
  { serviceName: "Quick Counter", estimatedTimeMin: 10, price: "50" },
];

const INITIAL_FORM = {
  name: "",
  description: "",
  address: "",
  city: "",
  state: "",
  pincode: "",
  phone: "",
  email: "",
  maxDailyTokens: 100,
  isQueueOpen: true,
  operatingHours: normalizeOperatingHours(DEFAULT_OPERATING_HOURS),
  latitude: "",
  longitude: "",
  image: "",
};

function buildInitialForm(editingShop) {
  if (!editingShop) return INITIAL_FORM;
  return {
    name: editingShop.name || "",
    description: editingShop.description || "",
    address: editingShop.address || "",
    city: editingShop.city || "",
    state: editingShop.state || "",
    pincode: editingShop.pincode || "",
    phone: editingShop.phone || "",
    email: editingShop.email || "",
    maxDailyTokens: editingShop.maxDailyTokens || 100,
    isQueueOpen: editingShop.isQueueOpen ?? true,
    operatingHours: normalizeOperatingHours(
      editingShop.operatingHours || editingShop.rawShop?.operating_hours
    ),
    latitude: editingShop.latitude ?? "",
    longitude: editingShop.longitude ?? "",
    image: editingShop.image || "",
  };
}

function normalizeFetchedDetailShop(rawDetail) {
  if (!rawDetail || typeof rawDetail !== "object") return null;
  const shopId = rawDetail.shop_id ?? rawDetail.id;
  if (!shopId) return null;
  return {
    id: shopId,
    ownerId: rawDetail.owner_id ?? null,
    name: rawDetail.shop_name || rawDetail.name || "",
    description: rawDetail.description || "",
    address: rawDetail.address || "",
    city: rawDetail.city || "",
    state: rawDetail.state || "",
    pincode: rawDetail.pincode || "",
    phone: rawDetail.phone || "",
    email: rawDetail.email || "",
    latitude: rawDetail.latitude ?? "",
    longitude: rawDetail.longitude ?? "",
    image: rawDetail.shop_image || rawDetail.image || "",
    maxDailyTokens: rawDetail.max_daily_tokens ?? rawDetail.maxDailyTokens ?? 100,
    operatingHours: rawDetail.operating_hours || rawDetail.operatingHours || null,
    isQueueOpen:
      rawDetail.is_queue_open !== undefined && rawDetail.is_queue_open !== null
        ? Boolean(rawDetail.is_queue_open)
        : true,
    rawShop: rawDetail,
  };
}

function OwnerShopFormBody({
  editingShop,
  isEditMode,
  liveServices = [],
  liveCombos = [],
  liveStaff = [],
  isCombosLoading = false,
  combosError = null,
  onAddLiveService,
  onUpdateLiveService,
  onAddLiveCombo,
  onUpdateLiveCombo,
  onAddLiveStaff,
  onUpdateLiveStaff,
  onSave,
  onCancel,
}) {
  const [form, setForm] = useState(() => buildInitialForm(editingShop));
  const [slotIntervalMins, setSlotIntervalMins] = useState(() =>
    getShopBookingSlotInterval(editingShop?.id, editingShop?.rawShop)
  );
  const [previewDay, setPreviewDay] = useState("monday");
  const [activeStep, setActiveStep] = useState(1);

  // Services & Service Time state
  const [draftServices, setDraftServices] = useState([]);
  const [draftCombos, setDraftCombos] = useState([]);
  const [draftStaff, setDraftStaff] = useState([]);
  const [showComboBuilder, setShowComboBuilder] = useState(() => isEditMode);
  const [showStaffBuilder, setShowStaffBuilder] = useState(() => isEditMode);
  const [staffFullnameInput, setStaffFullnameInput] = useState("");
  const [staffEmailInput, setStaffEmailInput] = useState("");
  const [staffPasswordInput, setStaffPasswordInput] = useState("");
  const [staffPhoneInput, setStaffPhoneInput] = useState("");
  const [staffRoleIdInput, setStaffRoleIdInput] = useState("1");
  const [staffSalaryInput, setStaffSalaryInput] = useState("0");
  const [isMutatingStaff, setIsMutatingStaff] = useState(false);
  const [srvNameInput, setSrvNameInput] = useState("");
  const [srvDescInput, setSrvDescInput] = useState("");
  const [srvMinsInput, setSrvMinsInput] = useState("15");
  const [srvPriceInput, setSrvPriceInput] = useState("0");
  const [srvMediaInput, setSrvMediaInput] = useState([]);
  const [isMutatingService, setIsMutatingService] = useState(false);
  const [editingServiceKey, setEditingServiceKey] = useState(null);
  const [editServiceDraft, setEditServiceDraft] = useState({
    serviceName: "",
    description: "",
    estimatedTimeMin: "15",
    price: "0",
  });

  const [isSaving, setIsSaving] = useState(false);
  const [pendingCoverFile, setPendingCoverFile] = useState(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState("");
  const [isUploadingCover, setIsUploadingCover] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [locationNotice, setLocationNotice] = useState("");
  const [showManualCoords, setShowManualCoords] = useState(false);
  const [error, setError] = useState("");
  const photoInputRef = useRef(null);
  const sec1Ref = useRef(null);
  const sec2Ref = useRef(null);
  const sec3Ref = useRef(null);
  const sec4Ref = useRef(null);

  const previewDayHours = form.operatingHours?.[previewDay] || DEFAULT_OPERATING_HOURS[previewDay];
  const previewDaySlots = useMemo(() => {
    return generateDayTimeSlots({
      selectedDate: "",
      todayStr: "",
      isShopOpen: true,
      isDayClosed: Boolean(previewDayHours?.is_closed),
      openTimeStr: previewDayHours?.open || "09:00",
      closeTimeStr: previewDayHours?.close || "20:00",
      intervalMins: Math.max(5, Math.min(180, Number(slotIntervalMins) || 30)),
    });
  }, [previewDayHours, slotIntervalMins]);

  const previewSlotGroups = useMemo(() => {
    const groups = [
      { key: "Morning", icon: "🌅", label: "Morning", items: [] },
      { key: "Afternoon", icon: "☀️", label: "Afternoon", items: [] },
      { key: "Evening", icon: "🌆", label: "Evening", items: [] },
    ];
    const map = new Map(groups.map((g) => [g.key, g]));
    previewDaySlots.forEach((sl) => map.get(sl.period)?.items.push(sl));
    return groups.filter((g) => g.items.length > 0);
  }, [previewDaySlots]);

  const displayedServices = isEditMode ? liveServices : draftServices;
  const displayedCombos = isEditMode ? liveCombos : draftCombos;
  const displayedStaff = isEditMode ? liveStaff : draftStaff;
  const comboServiceOptions = displayedServices.map((srv) => ({
    id: isEditMode ? srv.serviceId : srv.tempId,
    name: srv.serviceName || srv.name,
    estimatedTimeMin: srv.estimatedTimeMin ?? 15,
    price: srv.price ?? 0,
  }));

  const hasPinnedCoords =
    form.latitude !== "" &&
    form.latitude !== null &&
    form.latitude !== undefined &&
    form.longitude !== "" &&
    form.longitude !== null &&
    form.longitude !== undefined &&
    Number.isFinite(Number(form.latitude)) &&
    Number.isFinite(Number(form.longitude));

  const openDaysCount = WEEK_DAYS.filter((day) => {
    const h = form.operatingHours?.[day] || DEFAULT_OPERATING_HOURS[day];
    return !h?.is_closed;
  }).length;

  const step1Done = Boolean(form.name.trim());
  const step2Done = Boolean(hasPinnedCoords && form.address.trim() && form.city.trim());
  const step3Done = displayedServices.length > 0;
  const step4Done = openDaysCount > 0;
  const completedStepsCount = [step1Done, step2Done, step3Done, step4Done].filter(Boolean).length;
  const setupPercent = Math.round((completedStepsCount / 4) * 100);

  const setupNavSteps = [
    { num: 1, title: "Shop Details", sub: step1Done ? form.name.trim() : "Name & contact", done: step1Done, ref: sec1Ref },
    { num: 2, title: "Map Location", sub: step2Done ? form.city.trim() : "Pin & address", done: step2Done, ref: sec2Ref },
    { num: 3, title: "Services & Time", sub: step3Done ? `${displayedServices.length} added` : "Optional now", done: step3Done, ref: sec3Ref },
    { num: 4, title: "Opening Hours", sub: `${openDaysCount} days open`, done: step4Done, ref: sec4Ref },
  ];

  const applyDetectedCoords = async (lat, lng, fallbackMeta = {}, notice = "") => {
    setForm((prev) => ({
      ...prev,
      latitude: lat,
      longitude: lng,
    }));

    const geo = await reverseGeocodeCoords(lat, lng);
    const detectedCity = geo.city || fallbackMeta.city || "";
    const detectedState = geo.state || fallbackMeta.state || "";
    const detectedPin = geo.pincode || fallbackMeta.pincode || "";
    const detectedAddress = geo.address || [detectedCity, detectedState].filter(Boolean).join(", ");

    setForm((prev) => ({
      ...prev,
      latitude: lat,
      longitude: lng,
      city: detectedCity || prev.city,
      state: detectedState || prev.state,
      pincode: detectedPin || prev.pincode,
      address: detectedAddress || prev.address,
    }));

    if (notice) {
      setLocationNotice(notice);
    } else if (detectedCity || detectedAddress) {
      setLocationNotice("Your location and address have been filled in below.");
    } else {
      setLocationNotice("Map pin updated! Please type your street address and city below.");
    }
  };

  const handleDetectLocation = async () => {
    setIsLocating(true);
    setError("");
    setLocationNotice("");

    try {
      const detected = await detectCurrentLocation();
      const detectedAddress =
        detected.address || [detected.city, detected.state].filter(Boolean).join(", ");

      setForm((prev) => ({
        ...prev,
        latitude: detected.lat,
        longitude: detected.lng,
        city: detected.city || prev.city,
        state: detected.state || prev.state,
        pincode: detected.pincode || prev.pincode,
        address: detectedAddress || prev.address,
      }));

      if (detected.isApproximate) {
        setLocationNotice(
          "We found your approximate area. Please drag the map pin or check your street address below."
        );
      } else if (detected.city || detectedAddress) {
        setLocationNotice("Your current location and address have been filled in.");
      } else {
        setLocationNotice("Location found! Please enter your street address and city below.");
      }
    } catch (locErr) {
      setError(
        locErr?.message ||
          "We could not detect your location automatically. Please click directly on the map to place your pin."
      );
    } finally {
      setIsLocating(false);
    }
  };

  const handleMapPinSelect = async (lat, lng) => {
    setError("");
    setIsLocating(true);
    try {
      await applyDetectedCoords(lat, lng, {}, "Map pin updated and address filled in!");
    } finally {
      setIsLocating(false);
    }
  };

  const handleImageFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError("Please select an image smaller than 5 MB.");
      return;
    }
    if (isEditMode && editingShop?.id) {
      setError("");
      setIsUploadingCover(true);
      const uploaded = await uploadShopMediaViaSignature(editingShop.id, file, {
        folderSuffix: "cover",
      });
      setIsUploadingCover(false);
      if (!uploaded?.ok || !uploaded.mediaUrl) {
        setError(uploaded?.error || "Could not upload shop cover photo.");
        return;
      }
      setPendingCoverFile(null);
      setCoverPreviewUrl("");
      setForm((prev) => ({ ...prev, image: uploaded.mediaUrl }));
    } else {
      const preview = typeof URL !== "undefined" && URL.createObjectURL ? URL.createObjectURL(file) : "";
      setPendingCoverFile(file);
      setCoverPreviewUrl(preview);
    }
  };

  const handleAddServiceItem = async () => {
    const cleanName = srvNameInput.trim();
    const parsedMins = Number(srvMinsInput);
    const parsedPrice = Number(srvPriceInput === "" ? 0 : srvPriceInput);

    if (!cleanName) {
      setError("Please enter a service name first (e.g. Haircut, Consultation, or Checkup).");
      return;
    }
    if (!Number.isFinite(parsedMins) || parsedMins <= 0) {
      setError("Please enter how many minutes this service takes (at least 1 minute).");
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setError("Service price cannot be negative — enter 0 if it's free.");
      return;
    }

    setError("");
    const cleanDesc = srvDescInput.trim();
    if (isEditMode && typeof onAddLiveService === "function") {
      setIsMutatingService(true);
      const res = await onAddLiveService({
        serviceName: cleanName,
        description: cleanDesc,
        estimatedTimeMin: Math.round(parsedMins),
        price: parsedPrice,
        media: srvMediaInput,
      });
      setIsMutatingService(false);
      if (!res?.ok) {
        setError(res?.error || "Could not add service.");
        return;
      }
    } else {
      setDraftServices((prev) => [
        ...prev,
        {
          tempId: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          serviceName: cleanName,
          description: cleanDesc,
          estimatedTimeMin: Math.round(parsedMins),
          price: parsedPrice,
          media: srvMediaInput,
          isActive: true,
        },
      ]);
    }
    setSrvNameInput("");
    setSrvDescInput("");
    setSrvMinsInput("15");
    setSrvPriceInput("0");
    setSrvMediaInput([]);
  };

  const handleSaveEditedService = async (serviceItem) => {
    const cleanName = editServiceDraft.serviceName.trim();
    const cleanDesc = (editServiceDraft.description || "").trim();
    const parsedMins = Number(editServiceDraft.estimatedTimeMin);
    const parsedPrice = Number(editServiceDraft.price === "" ? 0 : editServiceDraft.price);

    if (!cleanName || !Number.isFinite(parsedMins) || parsedMins <= 0) {
      setError("Please enter a valid service name and time (> 0 mins).");
      return;
    }
    setError("");

    if (isEditMode && typeof onUpdateLiveService === "function") {
      setIsMutatingService(true);
      const res = await onUpdateLiveService(serviceItem.serviceId, {
        serviceName: cleanName,
        description: cleanDesc,
        estimatedTimeMin: Math.round(parsedMins),
        price: Number.isFinite(parsedPrice) && parsedPrice >= 0 ? parsedPrice : 0,
      });
      setIsMutatingService(false);
      if (!res?.ok) {
        setError(res?.error || "Could not update service.");
        return;
      }
    } else {
      setDraftServices((prev) =>
        prev.map((item) =>
          item.tempId === serviceItem.tempId
            ? {
                ...item,
                serviceName: cleanName,
                description: cleanDesc,
                estimatedTimeMin: Math.round(parsedMins),
                price: Number.isFinite(parsedPrice) && parsedPrice >= 0 ? parsedPrice : 0,
              }
            : item
        )
      );
    }
    setEditingServiceKey(null);
  };

  const handleAddStaffItem = async () => {
    const cleanName = staffFullnameInput.trim();
    const cleanEmail = staffEmailInput.trim();
    const cleanPassword = staffPasswordInput;
    const cleanPhone = staffPhoneInput.trim();
    const rid = Number(staffRoleIdInput);
    const sal = Number(staffSalaryInput === "" ? 0 : staffSalaryInput);
    if (cleanName.length < 2) {
      setError("Please enter the staff member's full name (at least 2 characters).");
      return;
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError("Please enter a valid email address for the staff member.");
      return;
    }
    if (cleanPassword.length < 8) {
      setError("Staff password must be at least 8 characters.");
      return;
    }
    if (cleanPhone && !/^\d{10}$/.test(cleanPhone)) {
      setError("Staff phone number must be 10 digits.");
      return;
    }
    if (!Number.isFinite(rid) || rid <= 0) {
      setError("Please select a valid Staff Role.");
      return;
    }
    if (!Number.isFinite(sal) || sal < 0) {
      setError("Salary cannot be negative.");
      return;
    }
    setError("");
    if (isEditMode && typeof onAddLiveStaff === "function") {
      setIsMutatingStaff(true);
      const res = await onAddLiveStaff({
        fullname: cleanName,
        email: cleanEmail,
        password: cleanPassword,
        phone: cleanPhone || null,
        roleId: Math.round(rid),
        salary: sal,
      });
      setIsMutatingStaff(false);
      if (!res?.ok) {
        setError(res?.error || "Could not add staff member.");
        return;
      }
    } else {
      setDraftStaff((prev) => [
        ...prev,
        {
          tempId: `staff-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          fullname: cleanName,
          email: cleanEmail,
          password: cleanPassword,
          phone: cleanPhone || null,
          roleId: Math.round(rid),
          salary: sal,
        },
      ]);
    }
    setStaffFullnameInput("");
    setStaffEmailInput("");
    setStaffPasswordInput("");
    setStaffPhoneInput("");
    setStaffRoleIdInput("1");
    setStaffSalaryInput("0");
  };

  const validateStep1Fields = () => {
    if (!form.name.trim()) {
      return "Shop Name is required. Please enter your shop name to continue.";
    }
    const rawPhone = String(form.phone || "").trim();
    if (rawPhone) {
      if (!/^\d{10}$/.test(rawPhone)) {
        return "Phone Number must be exactly 10 digits.";
      }
    }
    const rawEmail = String(form.email || "").trim();
    if (rawEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
      return "Please enter a valid Email Address.";
    }
    if (String(form.maxDailyTokens ?? "").trim() !== "") {
      const parsedLimit = Number(form.maxDailyTokens);
      if (!Number.isFinite(parsedLimit) || parsedLimit < 1) {
        return "Daily Customer Limit must be at least 1.";
      }
    }
    return "";
  };

  const validateStep2Fields = ({ requireCoords = false } = {}) => {
    if (!form.address.trim() || !form.city.trim()) {
      return "Street Address and City are required. Please fill them in or pick a spot on the map.";
    }
    const rawPin = String(form.pincode || "").trim();
    if (rawPin && !/^\d{5,10}$/.test(rawPin)) {
      return "Please enter a valid Pincode (5 to 10 digits).";
    }
    const hasLat =
      form.latitude !== "" && form.latitude !== null && form.latitude !== undefined;
    const hasLng =
      form.longitude !== "" && form.longitude !== null && form.longitude !== undefined;
    const latNum = hasLat ? Number(form.latitude) : NaN;
    const lngNum = hasLng ? Number(form.longitude) : NaN;

    if (requireCoords && (!hasLat || !hasLng || !Number.isFinite(latNum) || !Number.isFinite(lngNum))) {
      return "Shop location is required. Please pin your shop on the map or use your current location.";
    }
    if (
      (hasLat || hasLng) &&
      (!Number.isFinite(latNum) ||
        !Number.isFinite(lngNum) ||
        latNum < -90 ||
        latNum > 90 ||
        lngNum < -180 ||
        lngNum > 180)
    ) {
      return "The map coordinates look invalid. Please click your shop's location on the map again.";
    }
    return "";
  };

  const handleNextStep = () => {
    if (activeStep === 1) {
      const err1 = validateStep1Fields();
      if (err1) {
        setError(err1);
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
    }
    if (activeStep === 2) {
      const err2 = validateStep2Fields({ requireCoords: !isEditMode });
      if (err2) {
        setError(err2);
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
    }
    if (activeStep === 3) {
      if (srvNameInput.trim()) {
        setError("You typed a service name — click '+ Add to List' to add it, or clear the box before continuing.");
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      if (editingServiceKey !== null) {
        setError("Please save or cancel the service you are currently editing before continuing.");
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
    }
    setError("");
    setActiveStep((prev) => Math.min(4, prev + 1));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleJumpToStep = (targetStep) => {
    if (targetStep > activeStep) {
      if (targetStep > 1) {
        const err1 = validateStep1Fields();
        if (err1) {
          setError(err1);
          setActiveStep(1);
          window.scrollTo({ top: 0, behavior: "smooth" });
          return;
        }
      }
      if (targetStep > 2) {
        const err2 = validateStep2Fields({ requireCoords: !isEditMode });
        if (err2) {
          setError(err2);
          setActiveStep(2);
          window.scrollTo({ top: 0, behavior: "smooth" });
          return;
        }
      }
    }
    setError("");
    setActiveStep(targetStep);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handlePrevStep = () => {
    setError("");
    setActiveStep((prev) => Math.max(1, prev - 1));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const err1 = validateStep1Fields();
    if (err1) {
      setError(err1);
      setActiveStep(1);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    const err2 = validateStep2Fields({ requireCoords: !isEditMode });
    if (err2) {
      setError(err2);
      setActiveStep(2);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (openDaysCount === 0) {
      setError("Please keep at least 1 day open in Opening Hours so customers can book.");
      setActiveStep(4);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    setIsSaving(true);
    setError("");
    try {
      await onSave(form, { draftServices, draftCombos, draftStaff, slotIntervalMins, pendingCoverFile });
    } catch (err) {
      setError(err?.message || "Could not save shop details.");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <div className="own-shop-hero">
        <div className="own-shop-hero-top">
          <div className="own-shop-hero-brand">
            <div className="own-shop-hero-icon" aria-hidden="true">
              🏪
            </div>
            <div>
              <h1 className="adm-page-title" style={{ margin: 0 }}>
                {isEditMode ? "Edit Your Shop" : "Add Your Shop"}
              </h1>
              <p className="adm-page-desc" style={{ margin: "3px 0 0" }}>
                {isEditMode
                  ? "Update your shop details, map pin, services, or opening hours anytime."
                  : "Set up your shop in 4 quick steps — basic info, map pin, services, and opening hours."}
              </p>
            </div>
          </div>

          <span className={`adm-badge ${isEditMode ? "adm-badge-neutral" : "adm-badge-success"}`}>
            {isEditMode ? `Editing Shop #${editingShop?.id}` : `${completedStepsCount}/4 Steps Ready`}
          </span>
        </div>

        <div className="own-step-nav">
          {setupNavSteps.map((st) => (
            <button
              key={st.num}
              type="button"
              className={`own-step-nav-btn ${activeStep === st.num ? "active" : ""} ${st.done ? "done" : ""}`}
              onClick={() => handleJumpToStep(st.num)}
            >
              <span className="own-step-nav-num">{st.done && activeStep !== st.num ? "✓" : st.num}</span>
              <span className="own-step-nav-meta">
                <strong>{st.title}</strong>
                <span>{st.sub}</span>
              </span>
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="adm-alert adm-alert-danger" role="alert" style={{ marginBottom: "18px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span aria-hidden="true" style={{ fontSize: "16px", flexShrink: 0 }}>⚠️</span>
            <span>{error}</span>
          </div>
          <button
            type="button"
            className="adm-btn adm-btn-sm adm-btn-secondary"
            style={{ flexShrink: 0 }}
            onClick={() => setError("")}
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="own-shop-wizard-body">
          {/* Section 1: Basic Shop Details */}
          {activeStep === 1 && (
          <div ref={sec1Ref} className="adm-card own-form-card">
            <div className="own-section-head">
              <div className="own-card-title-row">
                <span className="own-step-badge">1</span>
                <div>
                  <h2 className="own-section-title" style={{ fontSize: "15.5px" }}>
                    Basic Shop Details
                  </h2>
                  <p style={{ margin: "2px 0 0", fontSize: "12.5px", color: "var(--adm-text-muted)" }}>
                    Add your shop name, contact details, and a cover photo so customers recognize you.
                  </p>
                </div>
              </div>
              <span className="adm-badge adm-badge-neutral">* Needed</span>
            </div>

            <div className="adm-form-grid-2">
              <div className="adm-field">
                <label className="adm-label">
                  Shop / Business Name <span className="req">*</span>
                </label>
                <input
                  type="text"
                  required
                  className="adm-input"
                  placeholder="e.g. City Care Clinic or Royal Salon"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>

              <div className="adm-field">
                <label className="adm-label">Phone Number</label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  className="adm-input"
                  placeholder="e.g. 9876543210"
                  value={form.phone}
                  onChange={(e) =>
                    setForm({ ...form, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })
                  }
                />
              </div>

              <div className="adm-field">
                <label className="adm-label">Email Address</label>
                <input
                  type="email"
                  className="adm-input"
                  placeholder="e.g. contact@yourshop.com"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>

              <div className="adm-field">
                <label className="adm-label">Daily Customer Limit</label>
                <input
                  type="number"
                  min={1}
                  className="adm-input"
                  placeholder="e.g. 100"
                  value={form.maxDailyTokens}
                  onChange={(e) => setForm({ ...form, maxDailyTokens: e.target.value })}
                />
              </div>
            </div>

            <div className="adm-field">
              <label className="adm-label">About Your Shop</label>
              <textarea
                rows={3}
                className="adm-input"
                style={{ minHeight: "78px", paddingTop: "10px", resize: "vertical" }}
                placeholder="Write a quick note about what your shop offers or any helpful instructions for visitors..."
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>

            <div className="adm-field">
              <label className="adm-label">Shop Cover Photo (Optional)</label>
              <div className="own-cover-photo-box">
                <div className="own-cover-photo-thumb">
                  {(coverPreviewUrl || form.image) ? (
                    <img src={coverPreviewUrl || form.image} alt="Shop cover preview" />
                  ) : (
                    "🏪"
                  )}
                </div>
                <div style={{ flex: 1, minWidth: "200px", display: "flex", flexDirection: "column", gap: "8px" }}>
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                    <button
                      type="button"
                      className="adm-btn adm-btn-sm adm-btn-secondary"
                      onClick={() => photoInputRef.current?.click()}
                      disabled={isUploadingCover}
                    >
                      {isUploadingCover ? "Uploading..." : "📷 Upload Photo"}
                    </button>
                    {(coverPreviewUrl || form.image) && (
                      <button
                        type="button"
                        className="adm-btn adm-btn-sm adm-btn-secondary"
                        style={{ color: "#dc2626" }}
                        onClick={() => {
                          setPendingCoverFile(null);
                          setCoverPreviewUrl("");
                          setForm({ ...form, image: "" });
                        }}
                      >
                        Remove
                      </button>
                    )}
                    <input
                      ref={photoInputRef}
                      type="file"
                      accept="image/*"
                      style={{ display: "none" }}
                      onChange={handleImageFile}
                    />
                  </div>
                  <input
                    type="text"
                    className="adm-input"
                    placeholder="Or paste an image link (https://...)"
                    value={form.image}
                    onChange={(e) => setForm({ ...form, image: e.target.value })}
                  />
                </div>
              </div>
            </div>

            <div className="own-wizard-footer">
              <button
                type="button"
                className="adm-btn adm-btn-secondary"
                onClick={onCancel}
                disabled={isSaving}
              >
                Cancel
              </button>
              <div className="own-wizard-footer-actions">
                {isEditMode && (
                  <button type="submit" className="adm-btn adm-btn-secondary" disabled={isSaving}>
                    {isSaving ? "Saving..." : "Save Changes"}
                  </button>
                )}
                <button type="button" className="adm-btn adm-btn-primary" onClick={handleNextStep}>
                  Next: Map Location &rarr;
                </button>
              </div>
            </div>
          </div>
          )}

          {/* Section 2: Location & Interactive Map Pin */}
          {activeStep === 2 && (
          <div ref={sec2Ref} className="adm-card own-form-card">
            <div className="own-section-head">
              <div className="own-card-title-row">
                <span className="own-step-badge">2</span>
                <div>
                  <h2 className="own-section-title" style={{ fontSize: "15.5px" }}>
                    Shop Address &amp; Map Location
                  </h2>
                  <p style={{ margin: "2px 0 0", fontSize: "12.5px", color: "var(--adm-text-muted)" }}>
                    Pin your exact spot on the map so nearby customers can find and navigate to your shop.
                  </p>
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                {hasPinnedCoords && <span className="adm-badge adm-badge-success">✓ Pin Set on Map</span>}
                <button
                  type="button"
                  className="adm-btn adm-btn-sm adm-btn-primary"
                  onClick={handleDetectLocation}
                  disabled={isLocating}
                >
                  {isLocating ? "Finding location..." : "📍 Use My Current Location"}
                </button>
              </div>
            </div>

            {locationNotice && (
              <div
                style={{
                  padding: "9px 12px",
                  borderRadius: "8px",
                  fontSize: "12.5px",
                  background: "rgba(37, 99, 235, 0.08)",
                  color: "#2563eb",
                  border: "1px solid rgba(37, 99, 235, 0.2)",
                }}
              >
                {locationNotice}
              </div>
            )}

            <ShopLocationMapPicker
              latitude={form.latitude}
              longitude={form.longitude}
              onSelectLocation={handleMapPinSelect}
              onDetectLocation={handleDetectLocation}
              isBusy={isLocating}
            />

            <div className="adm-field">
              <label className="adm-label">
                Street Address &amp; Landmark <span className="req">*</span>
              </label>
              <input
                type="text"
                required
                className="adm-input"
                placeholder="Shop No, Building Name, Road, Nearby Landmark"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
            </div>

            <div className="own-form-grid-3">
              <div className="adm-field">
                <label className="adm-label">
                  City / Town <span className="req">*</span>
                </label>
                <input
                  type="text"
                  required
                  className="adm-input"
                  placeholder="e.g. Haldia"
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                />
              </div>
              <div className="adm-field">
                <label className="adm-label">State</label>
                <input
                  type="text"
                  className="adm-input"
                  placeholder="e.g. West Bengal"
                  value={form.state}
                  onChange={(e) => setForm({ ...form, state: e.target.value })}
                />
              </div>
              <div className="adm-field">
                <label className="adm-label">PIN Code</label>
                <input
                  type="text"
                  className="adm-input"
                  placeholder="e.g. 721602"
                  value={form.pincode}
                  onChange={(e) => setForm({ ...form, pincode: e.target.value })}
                />
              </div>
            </div>

            <div className="own-coords-toggle-row">
              <span>
                {hasPinnedCoords
                  ? `Map Pin Coordinates: ${Number(form.latitude).toFixed(5)}, ${Number(form.longitude).toFixed(5)}`
                  : "No map pin placed yet — pick a spot on the map above or enter numbers manually."}
              </span>
              <button
                type="button"
                className="adm-btn adm-btn-sm adm-btn-secondary"
                onClick={() => setShowManualCoords((prev) => !prev)}
              >
                {showManualCoords ? "Hide Coordinates" : "Edit Manually"}
              </button>
            </div>

            {showManualCoords && (
              <div className="adm-form-grid-2">
                <div className="adm-field">
                  <label className="adm-label">
                    Latitude {!isEditMode && <span className="req">*</span>}
                  </label>
                  <input
                    type="number"
                    step="any"
                    min={-90}
                    max={90}
                    className="adm-input"
                    placeholder="e.g. 22.0667"
                    value={form.latitude}
                    onChange={(e) => setForm({ ...form, latitude: e.target.value })}
                  />
                </div>
                <div className="adm-field">
                  <label className="adm-label">
                    Longitude {!isEditMode && <span className="req">*</span>}
                  </label>
                  <input
                    type="number"
                    step="any"
                    min={-180}
                    max={180}
                    className="adm-input"
                    placeholder="e.g. 88.0698"
                    value={form.longitude}
                    onChange={(e) => setForm({ ...form, longitude: e.target.value })}
                  />
                </div>
              </div>
            )}

            <div className="own-wizard-footer">
              <button type="button" className="adm-btn adm-btn-secondary" onClick={handlePrevStep}>
                &larr; Back: Shop Details
              </button>
              <div className="own-wizard-footer-actions">
                {isEditMode && (
                  <button type="submit" className="adm-btn adm-btn-secondary" disabled={isSaving}>
                    {isSaving ? "Saving..." : "Save Changes"}
                  </button>
                )}
                <button type="button" className="adm-btn adm-btn-primary" onClick={handleNextStep}>
                  Next: Services &amp; Time &rarr;
                </button>
              </div>
            </div>
          </div>
          )}

          {/* Section 3: Services & Time Needed */}
          {activeStep === 3 && (
          <div ref={sec3Ref} className="adm-card own-form-card">
            <div className="own-section-head">
              <div className="own-card-title-row">
                <span className="own-step-badge">3</span>
                <div>
                  <h2 className="own-section-title" style={{ fontSize: "15.5px" }}>
                    Services &amp; Time Needed
                  </h2>
                  <p style={{ margin: "2px 0 0", fontSize: "12.5px", color: "var(--adm-text-muted)" }}>
                    List the services you offer, how long each takes, and optional combo packs or team members.
                  </p>
                </div>
              </div>
              <span className="adm-badge adm-badge-neutral">
                {displayedServices.length} {displayedServices.length === 1 ? "Service" : "Services"}
              </span>
            </div>

            {/* Quick preset templates */}
            <div className="own-quick-templates">
              <span style={{ fontSize: "11.5px", color: "var(--adm-text-muted)", fontWeight: 600 }}>
                Quick ideas:
              </span>
              {SERVICE_QUICK_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.serviceName}
                  type="button"
                  className="own-chip-btn"
                  onClick={() => {
                    setSrvNameInput(tpl.serviceName);
                    setSrvMinsInput(String(tpl.estimatedTimeMin));
                    setSrvPriceInput(tpl.price);
                  }}
                >
                  + {tpl.serviceName} ({tpl.estimatedTimeMin}m)
                </button>
              ))}
            </div>

            {/* Add Service inline builder */}
            <div className="own-service-builder">
              <div className="own-service-builder-grid">
                <div className="adm-field">
                  <label className="adm-label">Service Name</label>
                  <input
                    type="text"
                    className="adm-input"
                    placeholder="e.g. Haircut, Doctor Visit, Checkup"
                    value={srvNameInput}
                    onChange={(e) => setSrvNameInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddServiceItem();
                      }
                    }}
                  />
                </div>

                <div className="adm-field">
                  <label className="adm-label">Time Needed (mins)</label>
                  <input
                    type="number"
                    min={1}
                    max={480}
                    className="adm-input"
                    placeholder="15"
                    value={srvMinsInput}
                    onChange={(e) => setSrvMinsInput(e.target.value)}
                  />
                </div>

                <div className="adm-field">
                  <label className="adm-label">Price (₹, 0 = Free)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    className="adm-input"
                    placeholder="0"
                    value={srvPriceInput}
                    onChange={(e) => setSrvPriceInput(e.target.value)}
                  />
                </div>

                <div className="adm-field" style={{ justifyContent: "flex-end" }}>
                  <button
                    type="button"
                    className="adm-btn adm-btn-primary"
                    style={{ height: "38px", whiteSpace: "nowrap" }}
                    onClick={handleAddServiceItem}
                    disabled={isMutatingService}
                  >
                    {isMutatingService ? "Adding..." : "+ Add to List"}
                  </button>
                </div>
              </div>

              <div className="adm-field" style={{ marginTop: "10px" }}>
                <label className="adm-label">Short Description (Optional)</label>
                <input
                  type="text"
                  className="adm-input"
                  placeholder="e.g. Includes consultation, basic checkup & prescription..."
                  value={srvDescInput}
                  onChange={(e) => setSrvDescInput(e.target.value)}
                />
              </div>

              <div className="own-duration-pills">
                <span style={{ fontSize: "11.5px", color: "var(--adm-text-muted)" }}>
                  Pick minutes:
                </span>
                {SERVICE_DURATION_PRESETS.map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    className={`own-chip-btn ${Number(srvMinsInput) === mins ? "active" : ""}`}
                    onClick={() => setSrvMinsInput(String(mins))}
                  >
                    {mins} min
                  </button>
                ))}
              </div>

              <MediaUploaderStrip
                shopId={isEditMode ? editingShop?.id : null}
                folderSuffix="services"
                media={srvMediaInput}
                onChange={setSrvMediaInput}
                title="Service Photo or Video (Optional)"
                subtitle="Upload a photo or video showing this service."
                compact
              />
            </div>

            {displayedServices.length === 0 ? (
              <div className="own-empty-note">
                No services added yet. Add your services above (for example: 15 min or 30 min) so customers can pick what they need when booking.
              </div>
            ) : (
              <div className="own-services-list">
                {displayedServices.map((srv, idx) => {
                  const key = isEditMode ? String(srv.serviceId) : srv.tempId;
                  const isEditingThis = editingServiceKey === key;
                  const name = srv.serviceName || srv.name || `Service #${idx + 1}`;
                  const mins = srv.estimatedTimeMin ?? 15;
                  const priceNum = Number(srv.price ?? 0);
                  const priceLabel =
                    Number.isFinite(priceNum) && priceNum > 0
                      ? `₹${priceNum.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`
                      : "Free";

                  return (
                    <div key={key} className="own-service-item">
                      {isEditingThis ? (
                        <div className="own-service-edit-row">
                          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                            <input
                              type="text"
                              className="adm-input"
                              value={editServiceDraft.serviceName}
                              onChange={(e) =>
                                setEditServiceDraft((d) => ({ ...d, serviceName: e.target.value }))
                              }
                              placeholder="Service name"
                            />
                            <input
                              type="text"
                              className="adm-input"
                              value={editServiceDraft.description}
                              onChange={(e) =>
                                setEditServiceDraft((d) => ({ ...d, description: e.target.value }))
                              }
                              placeholder="Short description (optional)"
                            />
                          </div>
                          <input
                            type="number"
                            min={1}
                            className="adm-input"
                            value={editServiceDraft.estimatedTimeMin}
                            onChange={(e) =>
                              setEditServiceDraft((d) => ({ ...d, estimatedTimeMin: e.target.value }))
                            }
                            placeholder="Mins"
                          />
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            className="adm-input"
                            value={editServiceDraft.price}
                            onChange={(e) =>
                              setEditServiceDraft((d) => ({ ...d, price: e.target.value }))
                            }
                            placeholder="Price"
                          />
                          <div style={{ display: "flex", gap: "6px" }}>
                            <button
                              type="button"
                              className="adm-btn adm-btn-sm adm-btn-primary"
                              disabled={isMutatingService}
                              onClick={() => handleSaveEditedService(srv)}
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              className="adm-btn adm-btn-sm adm-btn-secondary"
                              onClick={() => setEditingServiceKey(null)}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                              <strong style={{ fontSize: "13.5px", color: "var(--adm-text)" }}>
                                {name}
                              </strong>
                              <span className="own-section-badge">⏱ {mins} mins</span>
                              <span className="adm-badge adm-badge-success">{priceLabel}</span>
                              {srv.isActive === false && (
                                <span className="adm-badge adm-badge-neutral">Paused</span>
                              )}
                            </div>
                            {srv.description && (
                              <div style={{ fontSize: "12.5px", color: "var(--adm-text-muted)", marginTop: "4px", lineHeight: 1.4 }}>
                                {srv.description}
                              </div>
                            )}
                          </div>

                          <div style={{ display: "flex", gap: "6px", flexShrink: 0 }}>
                            <button
                              type="button"
                              className="adm-btn adm-btn-sm adm-btn-secondary"
                              onClick={() => {
                                setEditingServiceKey(key);
                                setEditServiceDraft({
                                  serviceName: name,
                                  description: srv.description || "",
                                  estimatedTimeMin: String(mins),
                                  price: String(priceNum || 0),
                                });
                              }}
                            >
                              Edit
                            </button>
                            {isEditMode ? (
                              <button
                                type="button"
                                className="adm-btn adm-btn-sm adm-btn-secondary"
                                disabled={isMutatingService}
                                onClick={async () => {
                                  if (typeof onUpdateLiveService !== "function") return;
                                  setIsMutatingService(true);
                                  await onUpdateLiveService(srv.serviceId, { isActive: !srv.isActive });
                                  setIsMutatingService(false);
                                }}
                              >
                                {srv.isActive === false ? "Enable" : "Pause"}
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="adm-btn adm-btn-sm adm-btn-secondary"
                                style={{ color: "#dc2626" }}
                                onClick={() => {
                                  setDraftServices((prev) => prev.filter((item) => item.tempId !== srv.tempId));
                                  setDraftCombos((prev) =>
                                    prev
                                      .map((c) => ({
                                        ...c,
                                        services: (c.services || []).filter(
                                          (cs) => String(cs.serviceId ?? cs.service_id) !== String(srv.tempId)
                                        ),
                                      }))
                                      .filter((c) => c.services.length > 0)
                                  );
                                }}
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Combo Packages Subsection */}
            <div style={{ marginTop: "6px", paddingTop: "14px", borderTop: "1px dashed var(--adm-border)" }}>
              <div className="own-section-head" style={{ marginBottom: showComboBuilder || displayedCombos.length > 0 ? "12px" : 0 }}>
                <div>
                  <strong style={{ fontSize: "13.5px", color: "var(--adm-text)" }}>
                    🎁 Combo Packs (Optional)
                  </strong>
                  <div style={{ fontSize: "12px", color: "var(--adm-text-muted)" }}>
                    Group 2 or more services together at a special price.
                  </div>
                </div>
                <button
                  type="button"
                  className={`adm-btn adm-btn-sm ${showComboBuilder ? "adm-btn-secondary" : "adm-btn-primary"}`}
                  onClick={() => setShowComboBuilder((prev) => !prev)}
                >
                  {showComboBuilder ? "Hide" : `+ Add Combo Pack (${displayedCombos.length})`}
                </button>
              </div>

              {(showComboBuilder || displayedCombos.length > 0) && (
                <ComboManagerSection
                  shopId={isEditMode ? editingShop?.id : null}
                  services={comboServiceOptions}
                  combos={displayedCombos}
                  isLoading={isEditMode ? isCombosLoading : false}
                  error={isEditMode ? combosError : null}
                  onCreateCombo={
                    isEditMode
                      ? onAddLiveCombo
                      : async (payload) => {
                          setDraftCombos((prev) => [
                            ...prev,
                            {
                              comboId: `draft-combo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                              comboName: payload.comboName,
                              description: payload.description,
                              comboPrice: payload.comboPrice,
                              isActive: payload.isActive,
                              validFrom: payload.validFrom,
                              validUntil: payload.validUntil,
                              services: payload.services,
                              media: payload.media,
                            },
                          ]);
                          return { ok: true };
                        }
                  }
                  onUpdateCombo={
                    isEditMode
                      ? onUpdateLiveCombo
                      : async (comboId, patch) => {
                          setDraftCombos((prev) =>
                            prev.map((c) => (c.comboId === comboId ? { ...c, ...patch } : c))
                          );
                          return { ok: true };
                        }
                  }
                  onDeleteDraftCombo={
                    isEditMode
                      ? undefined
                      : (comboId) => setDraftCombos((prev) => prev.filter((c) => c.comboId !== comboId))
                  }
                />
              )}
            </div>

            {/* Staff Subsection */}
            <div style={{ marginTop: "6px", paddingTop: "14px", borderTop: "1px dashed var(--adm-border)" }}>
              <div className="own-section-head" style={{ marginBottom: showStaffBuilder || displayedStaff.length > 0 ? "12px" : 0 }}>
                <div>
                  <strong style={{ fontSize: "13.5px", color: "var(--adm-text)" }}>
                    👥 Team / Staff (Optional)
                  </strong>
                  <div style={{ fontSize: "12px", color: "var(--adm-text-muted)" }}>
                    Create staff accounts for your shop so they can manage counters &amp; queues.
                  </div>
                </div>
                <button
                  type="button"
                  className={`adm-btn adm-btn-sm ${showStaffBuilder ? "adm-btn-secondary" : "adm-btn-primary"}`}
                  onClick={() => setShowStaffBuilder((prev) => !prev)}
                >
                  {showStaffBuilder ? "Hide" : `+ Add Staff (${displayedStaff.length})`}
                </button>
              </div>

              {(showStaffBuilder || displayedStaff.length > 0) && (
                <div className="own-service-builder">
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                      gap: "10px",
                      alignItems: "end",
                    }}
                  >
                    <div className="adm-field">
                      <label className="adm-label">Full Name *</label>
                      <input
                        type="text"
                        className="adm-input"
                        placeholder="e.g. Ananya Roy"
                        value={staffFullnameInput}
                        onChange={(e) => setStaffFullnameInput(e.target.value)}
                      />
                    </div>
                    <div className="adm-field">
                      <label className="adm-label">Email *</label>
                      <input
                        type="email"
                        className="adm-input"
                        placeholder="staff@example.com"
                        value={staffEmailInput}
                        onChange={(e) => setStaffEmailInput(e.target.value)}
                      />
                    </div>
                    <div className="adm-field">
                      <label className="adm-label">Password *</label>
                      <input
                        type="password"
                        className="adm-input"
                        placeholder="Min 8 chars"
                        value={staffPasswordInput}
                        onChange={(e) => setStaffPasswordInput(e.target.value)}
                      />
                    </div>
                    <div className="adm-field">
                      <label className="adm-label">Phone</label>
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        className="adm-input"
                        placeholder="10-digit mobile"
                        value={staffPhoneInput}
                        onChange={(e) => setStaffPhoneInput(e.target.value.replace(/\D/g, "").slice(0, 10))}
                      />
                    </div>
                    <div className="adm-field">
                      <label className="adm-label">Role</label>
                      <select
                        className="adm-select"
                        value={staffRoleIdInput}
                        onChange={(e) => setStaffRoleIdInput(e.target.value)}
                      >
                        <option value="1">Manager</option>
                        <option value="2">Counter Staff</option>
                        <option value="3">Specialist</option>
                        <option value="4">Receptionist</option>
                      </select>
                    </div>
                    <div className="adm-field">
                      <label className="adm-label">Monthly Salary (₹)</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        className="adm-input"
                        placeholder="0"
                        value={staffSalaryInput}
                        onChange={(e) => setStaffSalaryInput(e.target.value)}
                      />
                    </div>
                    <div className="adm-field" style={{ justifyContent: "flex-end" }}>
                      <button
                        type="button"
                        className="adm-btn adm-btn-primary"
                        style={{ height: "38px", whiteSpace: "nowrap" }}
                        onClick={handleAddStaffItem}
                        disabled={isMutatingStaff}
                      >
                        {isMutatingStaff ? "Adding..." : "+ Add Staff"}
                      </button>
                    </div>
                  </div>

                  {displayedStaff.length > 0 && (
                    <div className="own-services-list" style={{ marginTop: "10px" }}>
                      {displayedStaff.map((st) => {
                        const key = isEditMode ? String(st.staffId) : st.tempId;
                        const label = isEditMode
                          ? `${st.name || `Staff #${st.staffId}`}${st.email ? ` (${st.email})` : ""}`
                          : `${st.fullname} (${st.email})`;
                        const roleLabel = st.roleName
                          ? String(st.roleName).charAt(0).toUpperCase() +
                            String(st.roleName).slice(1).toLowerCase()
                          : Number(st.roleId) === 1
                          ? "Manager"
                          : Number(st.roleId) === 2
                          ? "Counter Staff"
                          : Number(st.roleId) === 3
                          ? "Specialist"
                          : Number(st.roleId) === 4
                          ? "Receptionist"
                          : "Staff";
                        return (
                          <div key={key} className="own-service-item">
                            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                              <strong style={{ fontSize: "13.5px", color: "var(--adm-text)" }}>
                                {label}
                              </strong>
                              <span className="own-section-badge">{roleLabel}</span>
                              <span className="adm-badge adm-badge-neutral">
                                ₹{Number(st.salary || 0).toLocaleString("en-IN")}
                              </span>
                              {isEditMode && st.isActive === false && (
                                <span className="adm-badge adm-badge-neutral">Inactive</span>
                              )}
                            </div>
                            <div style={{ display: "flex", gap: "6px", flexShrink: 0 }}>
                              {isEditMode ? (
                                <button
                                  type="button"
                                  className="adm-btn adm-btn-sm adm-btn-secondary"
                                  disabled={isMutatingStaff}
                                  onClick={async () => {
                                    if (typeof onUpdateLiveStaff !== "function") return;
                                    setIsMutatingStaff(true);
                                    await onUpdateLiveStaff(st.staffId, { isActive: !st.isActive });
                                    setIsMutatingStaff(false);
                                  }}
                                >
                                  {st.isActive ? "Deactivate" : "Activate"}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  className="adm-btn adm-btn-sm adm-btn-secondary"
                                  style={{ color: "#dc2626" }}
                                  onClick={() =>
                                    setDraftStaff((prev) => prev.filter((item) => item.tempId !== st.tempId))
                                  }
                                >
                                  Remove
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="own-wizard-footer">
              <button type="button" className="adm-btn adm-btn-secondary" onClick={handlePrevStep}>
                &larr; Back: Map Location
              </button>
              <div className="own-wizard-footer-actions">
                {isEditMode && (
                  <button type="submit" className="adm-btn adm-btn-secondary" disabled={isSaving}>
                    {isSaving ? "Saving..." : "Save Changes"}
                  </button>
                )}
                <button type="button" className="adm-btn adm-btn-primary" onClick={handleNextStep}>
                  Next: Opening Hours &rarr;
                </button>
              </div>
            </div>
          </div>
          )}

          {/* Section 4: Opening Hours & Booking Time Slots */}
          {activeStep === 4 && (
          <>
          <div ref={sec4Ref} className="adm-card own-form-card">
            <div className="own-section-head">
              <div className="own-card-title-row">
                <span className="own-step-badge">4</span>
                <div>
                  <h2 className="own-section-title" style={{ fontSize: "15.5px" }}>
                    Opening Hours &amp; Booking Times
                  </h2>
                  <p style={{ margin: "2px 0 0", fontSize: "12.5px", color: "var(--adm-text-muted)" }}>
                    Set your daily opening hours and booking time slots so customers only book when you&apos;re open.
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="adm-btn adm-btn-sm adm-btn-secondary"
                onClick={() => {
                  const mon = form.operatingHours?.monday || DEFAULT_OPERATING_HOURS.monday;
                  const nextHours = { ...(form.operatingHours || DEFAULT_OPERATING_HOURS) };
                  for (const day of WEEK_DAYS) {
                    if (day !== "sunday") {
                      nextHours[day] = {
                        open: mon.open || "09:00",
                        close: mon.close || "20:00",
                        is_closed: Boolean(mon.is_closed),
                      };
                    }
                  }
                  setForm((prev) => ({ ...prev, operatingHours: nextHours }));
                }}
              >
                Use Monday Hours for Mon–Sat
              </button>
            </div>

            {/* Booking Slot Duration Selector */}
            <div className="own-slot-interval-bar">
              <div>
                <div style={{ fontSize: "13px", fontWeight: 700, color: "var(--adm-text)" }}>
                  Time Gap Between Booking Slots
                </div>
                <div style={{ fontSize: "11.5px", color: "var(--adm-text-muted)" }}>
                  Customers can pick booking times spaced by this duration (for example, every 30 mins).
                </div>
              </div>
              <div className="own-duration-pills" style={{ flexWrap: "wrap", alignItems: "center" }}>
                {BOOKING_SLOT_INTERVALS.map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    className={`own-chip-btn ${Number(slotIntervalMins) === mins ? "active" : ""}`}
                    onClick={() => setSlotIntervalMins(mins)}
                  >
                    {mins} min
                  </button>
                ))}
                <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", marginLeft: "4px" }}>
                  <span style={{ fontSize: "12px", color: "var(--adm-text-muted)", fontWeight: 600 }}>
                    Custom:
                  </span>
                  <input
                    type="number"
                    min={5}
                    max={180}
                    aria-label="Custom booking slot minutes"
                    className="adm-input"
                    style={{ width: "74px", height: "32px", fontSize: "12.5px", padding: "4px 8px" }}
                    value={slotIntervalMins}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === "") {
                        setSlotIntervalMins("");
                        return;
                      }
                      const num = Math.round(Number(val));
                      if (Number.isFinite(num)) {
                        setSlotIntervalMins(num);
                      }
                    }}
                    onBlur={() => {
                      const num = Number(slotIntervalMins);
                      if (!Number.isFinite(num) || num < 5) {
                        setSlotIntervalMins(5);
                      } else if (num > 180) {
                        setSlotIntervalMins(180);
                      }
                    }}
                  />
                  <span style={{ fontSize: "12px", color: "var(--adm-text-muted)" }}>min</span>
                </div>
              </div>
            </div>

            <div style={{ display: "grid", gap: "8px" }}>
              {WEEK_DAYS.map((day) => {
                const dayHours =
                  form.operatingHours?.[day] || DEFAULT_OPERATING_HOURS[day];
                const isClosed = Boolean(dayHours.is_closed);
                const dayLabel = day.charAt(0).toUpperCase() + day.slice(1);

                const updateDay = (patch) => {
                  setForm((prev) => ({
                    ...prev,
                    operatingHours: {
                      ...(prev.operatingHours || DEFAULT_OPERATING_HOURS),
                      [day]: {
                        ...dayHours,
                        ...patch,
                      },
                    },
                  }));
                };

                return (
                  <div
                    key={day}
                    className={`own-hours-row ${isClosed ? "is-closed" : ""}`}
                  >
                    <span className="own-day-pill">
                      <span className="own-day-dot" aria-hidden="true" />
                      <span>{dayLabel}</span>
                    </span>

                    <input
                      type="time"
                      className="adm-input"
                      style={{ padding: "7px 10px", fontSize: "13px" }}
                      value={dayHours.open || ""}
                      disabled={isClosed}
                      aria-label={`${dayLabel} open time`}
                      onChange={(e) => updateDay({ open: e.target.value || "09:00" })}
                    />

                    <span className="own-hours-sep">to</span>

                    <input
                      type="time"
                      className="adm-input"
                      style={{ padding: "7px 10px", fontSize: "13px" }}
                      value={dayHours.close || ""}
                      disabled={isClosed}
                      aria-label={`${dayLabel} close time`}
                      onChange={(e) => updateDay({ close: e.target.value || "20:00" })}
                    />

                    <button
                      type="button"
                      className={`own-day-toggle-btn ${isClosed ? "closed" : ""}`}
                      onClick={() => {
                        const openNow = isClosed;
                        updateDay({
                          is_closed: !openNow,
                          open: openNow ? dayHours.open || "09:00" : dayHours.open || null,
                          close: openNow ? dayHours.close || "20:00" : dayHours.close || null,
                        });
                      }}
                    >
                      <span>{isClosed ? "✕ Closed" : "✓ Open"}</span>
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Customer Booking Time Slots Live Preview */}
            <div className="own-slot-preview-box">
              <div className="own-section-head">
                <div>
                  <strong style={{ fontSize: "13px", color: "var(--adm-text)" }}>
                    Times Customers Will See on {previewDay.charAt(0).toUpperCase() + previewDay.slice(1)}
                  </strong>
                  <div style={{ fontSize: "11.5px", color: "var(--adm-text-muted)" }}>
                    {previewDayHours?.is_closed
                      ? "Marked Closed — customers cannot book slots on this day."
                      : `${previewDaySlots.length} available time slots (every ${slotIntervalMins} mins) from ${previewDayHours?.open || "09:00"} to ${previewDayHours?.close || "20:00"}`}
                  </div>
                </div>
                <div className="own-duration-pills">
                  {WEEK_DAYS.map((day) => (
                    <button
                      key={day}
                      type="button"
                      className={`own-chip-btn ${previewDay === day ? "active" : ""}`}
                      onClick={() => setPreviewDay(day)}
                    >
                      {day.slice(0, 3).toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>

              {previewDayHours?.is_closed || previewSlotGroups.length === 0 ? (
                <div className="own-empty-note" style={{ marginTop: "4px" }}>
                  Your shop is marked Closed on {previewDay.charAt(0).toUpperCase() + previewDay.slice(1)}. Turn on &ldquo;Open&rdquo; above if you take bookings on this day.
                </div>
              ) : (
                <div className="own-slot-preview-groups">
                  {previewSlotGroups.map((grp) => (
                    <div key={grp.key} className="own-slot-preview-group">
                      <div className="own-slot-preview-title">
                        <span>{grp.icon}</span>
                        <span>{grp.label} ({grp.items.length})</span>
                      </div>
                      <div className="own-slot-preview-chips">
                        {grp.items.map((sl) => (
                          <span key={sl.id} className="own-slot-preview-chip" title={sl.rangeLabel}>
                            {sl.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Step 4 Finish: Booking Status, Live Preview & Publish */}
          <div className="adm-card own-form-card">
            <div className="own-section-head">
              <div>
                <h2 className="own-section-title" style={{ fontSize: "15.5px" }}>
                  ✅ Review &amp; Publish Your Shop
                </h2>
                <p style={{ margin: "2px 0 0", fontSize: "12.5px", color: "var(--adm-text-muted)" }}>
                  Everything looks good! Review your shop card below and publish whenever you&apos;re ready.
                </p>
              </div>
              <span className="adm-badge adm-badge-success">{setupPercent}% Ready</span>
            </div>

            <div
              role="switch"
              aria-checked={form.isQueueOpen}
              tabIndex={0}
              className={`own-queue-toggle-card ${form.isQueueOpen ? "is-open" : ""}`}
              onClick={() => setForm({ ...form, isQueueOpen: !form.isQueueOpen })}
              onKeyDown={(e) => {
                if (e.key === " " || e.key === "Enter") {
                  e.preventDefault();
                  setForm({ ...form, isQueueOpen: !form.isQueueOpen });
                }
              }}
            >
              <div>
                <div style={{ fontSize: "13px", fontWeight: 700, color: "var(--adm-text)" }}>
                  {form.isQueueOpen ? "Accepting Bookings Now" : "Bookings Paused"}
                </div>
                <div style={{ fontSize: "11.5px", color: "var(--adm-text-muted)", marginTop: "2px" }}>
                  {form.isQueueOpen
                    ? "Customers can see your shop and book a turn right away."
                    : "Your shop stays saved, but new bookings are paused."}
                </div>
              </div>
              <div className={`own-switch ${form.isQueueOpen ? "on" : ""}`}>
                <span className="own-switch-thumb" />
              </div>
            </div>

            <div className="own-finish-grid">
              <div className="own-live-preview-card">
                <div className="own-live-preview-cover">
                  {(coverPreviewUrl || form.image) ? (
                    <img src={coverPreviewUrl || form.image} alt="Shop cover preview" />
                  ) : (
                    "🏪"
                  )}
                  <span className={`own-live-preview-badge ${form.isQueueOpen ? "" : "paused"}`}>
                    {form.isQueueOpen ? "OPEN NOW" : "PAUSED"}
                  </span>
                </div>
                <div className="own-live-preview-body">
                  <span className="own-live-preview-city">{form.city.trim() || "YOUR CITY"}</span>
                  <h3 className="own-live-preview-title">{form.name.trim() || "Your Shop Name"}</h3>
                  <div className="own-live-preview-sub">
                    {form.address.trim()
                      ? [form.address.trim(), form.city.trim()].filter(Boolean).join(", ")
                      : "Your street address will appear here"}
                  </div>
                  <div className="own-live-preview-meta">
                    <span>⏱ {displayedServices.length} Services</span>
                    <span>•</span>
                    <span>🕒 {slotIntervalMins}m slots</span>
                    <span>•</span>
                    <span>📅 {openDaysCount}d/wk</span>
                  </div>
                </div>
              </div>

              <div className="own-summary-list">
                <div className="own-summary-row">
                  <span>Shop Name</span>
                  <strong>{form.name.trim() || "Not added yet"}</strong>
                </div>
                <div className="own-summary-row">
                  <span>City / Town</span>
                  <strong>{form.city.trim() ? form.city.trim() : "Not added yet"}</strong>
                </div>
                <div className="own-summary-row">
                  <span>Map Location</span>
                  <strong style={{ color: hasPinnedCoords ? "#059669" : "#d97706" }}>
                    {hasPinnedCoords ? "✓ Marked on map" : "Needs map pin"}
                  </strong>
                </div>
                <div className="own-summary-row">
                  <span>Daily Limit</span>
                  <strong>{form.maxDailyTokens || 100} customers/day</strong>
                </div>
                <div className="own-summary-row">
                  <span>Services Added</span>
                  <strong>
                    {displayedServices.length} {displayedServices.length === 1 ? "service" : "services"}
                    {displayedCombos.length > 0 ? ` • ${displayedCombos.length} combo` : ""}
                  </strong>
                </div>
                <div className="own-summary-row">
                  <span>Booking Times</span>
                  <strong>Every {slotIntervalMins} mins</strong>
                </div>
                <div className="own-summary-row">
                  <span>Open Days</span>
                  <strong>{openDaysCount} days a week</strong>
                </div>
              </div>
            </div>

            <div className="own-wizard-footer">
              <button type="button" className="adm-btn adm-btn-secondary" onClick={handlePrevStep}>
                &larr; Back: Services &amp; Time
              </button>
              <div className="own-wizard-footer-actions">
                <button
                  type="button"
                  className="adm-btn adm-btn-secondary"
                  onClick={onCancel}
                  disabled={isSaving}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="adm-btn adm-btn-primary"
                  style={{ minWidth: "160px", justifyContent: "center" }}
                  disabled={isSaving}
                >
                  {isSaving
                    ? isEditMode
                      ? "Saving your changes..."
                      : "Creating shop & uploading media..."
                    : isEditMode
                    ? "Save Changes"
                    : "Publish My Shop"}
                </button>
              </div>
            </div>
          </div>
          </>
          )}
      </div>
    </form>
  );
}

export function OwnerShopFormPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const isEditMode = Boolean(id);

  const {
    shops,
    isShopsLoading,
    servicesByShop,
    combosByShop,
    staffByShop,
    isCombosLoading,
    combosError,
    fetchOwnerShops,
    fetchShopServices,
    fetchShopCombos,
    fetchShopStaff,
    createShop,
    updateShop,
    createShopService,
    updateShopService,
    createShopCombo,
    updateShopCombo,
    addShopStaff,
    updateShopStaff,
  } = useOwner();

  const listMatch = isEditMode
    ? shops.find((s) => String(s.id) === String(id)) || null
    : null;
  const liveServices = isEditMode ? servicesByShop[String(id)] || [] : [];
  const liveCombos = isEditMode ? combosByShop[String(id)] || [] : [];
  const liveStaff = isEditMode ? staffByShop[String(id)] || [] : [];

  const [fetchedShop, setFetchedShop] = useState(null);
  const [isDetailLoading, setIsDetailLoading] = useState(false);

  useEffect(() => {
    fetchOwnerShops({ silent: true });
    if (isEditMode && id) {
      fetchShopServices(id);
      fetchShopCombos(id, { silent: true });
      fetchShopStaff(id, { silent: true });
    }
  }, [fetchOwnerShops, fetchShopServices, fetchShopCombos, fetchShopStaff, isEditMode, id]);

  useEffect(() => {
    if (!isEditMode || !id) return;
    let active = true;

    const loadShop = async () => {
      setIsDetailLoading(true);
      try {
        const res = await authFetch(`${API_BASE_URL}/shops/${id}`, { method: "GET" });
        if (res.ok) {
          const data = await res.json().catch(() => null);
          const obj = data?.data?.shop || data?.shop || data?.data || data;
          const normalized = normalizeFetchedDetailShop(obj);
          if (active && normalized) {
            setFetchedShop(normalized);
          }
        }
      } catch {
        // Fallback to list data
      } finally {
        if (active) setIsDetailLoading(false);
      }
    };

    loadShop();
    return () => {
      active = false;
    };
  }, [isEditMode, id]);

  const resolvedShop = isEditMode
    ? listMatch
      ? {
          ...listMatch,
          description: listMatch.description || fetchedShop?.description || "",
          phone: listMatch.phone || fetchedShop?.phone || "",
          email: listMatch.email || fetchedShop?.email || "",
          address: listMatch.address || fetchedShop?.address || "",
          city: listMatch.city || fetchedShop?.city || "",
          state: listMatch.state || fetchedShop?.state || "",
          pincode: listMatch.pincode || fetchedShop?.pincode || "",
          latitude: listMatch.latitude !== "" ? listMatch.latitude : fetchedShop?.latitude ?? "",
          longitude: listMatch.longitude !== "" ? listMatch.longitude : fetchedShop?.longitude ?? "",
          operatingHours: listMatch.operatingHours || fetchedShop?.operatingHours || null,
        }
      : fetchedShop
    : null;

  const backTarget = isEditMode && id ? `/owner/shops/${id}` : "/owner/shops";

  const handleSave = async (form, extras = {}) => {
    const {
      draftServices = [],
      draftCombos = [],
      draftStaff = [],
      slotIntervalMins = 30,
      pendingCoverFile = null,
    } = extras;
    if (isEditMode && id) {
      await updateShop(id, form);
      saveShopBookingSlotInterval(id, slotIntervalMins);
      navigate(`/owner/shops/${id}`);
    } else {
      const created = await createShop(form);
      if (created?.id) {
        saveShopBookingSlotInterval(created.id, slotIntervalMins);

        const coverTask = pendingCoverFile
          ? (async () => {
              const coverUpload = await uploadShopMediaViaSignature(created.id, pendingCoverFile, {
                folderSuffix: "cover",
              });
              if (coverUpload?.ok && coverUpload.mediaUrl) {
                await updateShop(created.id, { ...form, image: coverUpload.mediaUrl }, { silent: true });
              }
            })()
          : Promise.resolve();

        const tempToRealServiceId = new Map();
        const serviceTasks = draftServices.map(async (srv) => {
          const resolvedMedia = await resolvePendingMediaItems(
            created.id,
            srv.media || [],
            "services"
          );
          const res = await createShopService(
            created.id,
            {
              serviceName: srv.serviceName,
              description: srv.description || "",
              estimatedTimeMin: srv.estimatedTimeMin,
              price: srv.price,
              media: resolvedMedia,
            },
            { skipRefetch: true, silent: true }
          );
          const newId =
            res?.data?.service_id ??
            res?.data?.data?.service_id ??
            res?.data?.service?.service_id ??
            res?.data?.id ??
            null;
          if (newId) {
            tempToRealServiceId.set(String(srv.tempId), Number(newId));
          }
        });

        const staffTasks = draftStaff.map((st) =>
          addShopStaff(
            created.id,
            {
              fullname: st.fullname,
              email: st.email,
              password: st.password,
              phone: st.phone,
              roleId: st.roleId,
              salary: st.salary,
            },
            { skipRefetch: true, silent: true }
          )
        );

        await Promise.all([coverTask, ...serviceTasks, ...staffTasks]);

        if (draftCombos.length > 0) {
          if (tempToRealServiceId.size < draftServices.length) {
            const fetched = await fetchShopServicesFromApi(created.id);
            if (fetched.ok && Array.isArray(fetched.services)) {
              for (const srv of draftServices) {
                if (tempToRealServiceId.has(String(srv.tempId))) continue;
                const match = fetched.services.find(
                  (fs) => fs.name.toLowerCase() === String(srv.serviceName || "").trim().toLowerCase()
                );
                if (match?.serviceId) {
                  tempToRealServiceId.set(String(srv.tempId), Number(match.serviceId));
                }
              }
            }
          }

          await Promise.all(
            draftCombos.map(async (combo) => {
              const mappedServices = (combo.services || [])
                .map((cs) => ({
                  service_id: tempToRealServiceId.get(String(cs.serviceId ?? cs.service_id)),
                  quantity: cs.quantity || 1,
                }))
                .filter((cs) => Number.isFinite(cs.service_id) && cs.service_id > 0);
              if (mappedServices.length > 0) {
                const resolvedComboMedia = await resolvePendingMediaItems(
                  created.id,
                  combo.media || [],
                  "combos"
                );
                await createShopCombo(
                  created.id,
                  {
                    ...combo,
                    media: resolvedComboMedia,
                    services: mappedServices,
                  },
                  { skipRefetch: true, silent: true }
                );
              }
            })
          );
        }

        navigate(`/owner/shops/${created.id}`);
      } else {
        navigate("/owner/shops");
      }
    }
  };

  return (
    <div className="adm-page-body">
      <div
        className="adm-detail-nav"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "12px",
          flexWrap: "wrap",
          marginBottom: "14px",
        }}
      >
        <button
          type="button"
          className="adm-back-link"
          onClick={() => navigate(backTarget)}
        >
          &larr; {isEditMode ? "Back to Shop Details" : "Back to My Shops"}
        </button>
      </div>

      {isEditMode && !resolvedShop && (isShopsLoading || isDetailLoading) ? (
        <div className="adm-card" style={{ padding: "24px 20px" }}>
          <QueueLessLoader compact title="Loading shop details for editing..." />
        </div>
      ) : isEditMode && !resolvedShop ? (
        <div className="adm-card" style={{ padding: "56px 20px", textAlign: "center" }}>
          <div style={{ fontSize: "38px", marginBottom: "8px" }}>🏪</div>
          <h2 style={{ margin: "0 0 6px", fontSize: "18px", color: "var(--adm-text)" }}>
            Shop Not Found
          </h2>
          <p style={{ margin: "0 auto 16px", maxWidth: "420px", fontSize: "13px", color: "var(--adm-text-muted)" }}>
            Could not load shop #{id} for editing.
          </p>
          <button type="button" className="adm-btn adm-btn-primary" onClick={() => navigate("/owner/shops")}>
            Return to My Shops
          </button>
        </div>
      ) : (
        <OwnerShopFormBody
          key={isEditMode ? `edit-${resolvedShop.id}` : "new-shop-page"}
          editingShop={resolvedShop}
          isEditMode={isEditMode}
          liveServices={liveServices}
          liveCombos={liveCombos}
          liveStaff={liveStaff}
          isCombosLoading={isCombosLoading}
          combosError={combosError}
          onAddLiveService={(payload) => createShopService(id, payload)}
          onUpdateLiveService={(serviceId, payload) => updateShopService(id, serviceId, payload)}
          onAddLiveCombo={(payload) => createShopCombo(id, payload)}
          onUpdateLiveCombo={(comboId, payload) => updateShopCombo(id, comboId, payload)}
          onAddLiveStaff={(payload) => addShopStaff(id, payload)}
          onUpdateLiveStaff={(staffId, payload) => updateShopStaff(id, staffId, payload)}
          onSave={handleSave}
          onCancel={() => navigate(backTarget)}
        />
      )}
    </div>
  );
}
