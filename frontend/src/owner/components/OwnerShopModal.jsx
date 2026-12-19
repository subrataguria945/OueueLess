import { useState, useRef } from "react";
import { ShopLocationMapPicker } from "./ShopLocationMapPicker";
import { detectCurrentLocation, reverseGeocodeCoords, formatWktPoint } from "../../locationUtils";
import { WEEK_DAYS, DEFAULT_OPERATING_HOURS, normalizeOperatingHours } from "../../shopUtils";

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

export function OwnerShopModal({ isOpen, onClose, editingShop, onSave }) {
  const [form, setForm] = useState(() => buildInitialForm(editingShop));
  const [isSaving, setIsSaving] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [locationNotice, setLocationNotice] = useState("");
  const [error, setError] = useState("");
  const photoInputRef = useRef(null);

  if (!isOpen) return null;

  const wktPreview = formatWktPoint(form.longitude, form.latitude);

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
      setLocationNotice("Current location & address detected.");
    } else {
      setLocationNotice("GPS coordinates captured. Please enter your street address & city.");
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
          "Exact GPS is unavailable on this device; approximate location filled from network. Please verify your street address."
        );
      } else if (detected.city || detectedAddress) {
        setLocationNotice("Current location & address detected.");
      } else {
        setLocationNotice("GPS coordinates captured. Please enter your street address & city.");
      }
    } catch (locErr) {
      setError(
        locErr?.message ||
          "Unable to detect current location. Please check browser/OS location settings or pin it on the map."
      );
    } finally {
      setIsLocating(false);
    }
  };

  const handleMapPinSelect = async (lat, lng) => {
    setError("");
    setIsLocating(true);
    try {
      await applyDetectedCoords(lat, lng, {}, "Pin placed on map & address updated.");
    } finally {
      setIsLocating(false);
    }
  };

  const handleImageFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError("Please select an image smaller than 2 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setForm((prev) => ({ ...prev, image: reader.result }));
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.address.trim() || !form.city.trim()) {
      setError("Shop Name, Address, and City are required.");
      return;
    }

    const hasLat =
      form.latitude !== "" && form.latitude !== null && form.latitude !== undefined;
    const hasLng =
      form.longitude !== "" && form.longitude !== null && form.longitude !== undefined;
    const latNum = hasLat ? Number(form.latitude) : NaN;
    const lngNum = hasLng ? Number(form.longitude) : NaN;

    if (!editingShop && (!hasLat || !hasLng || !Number.isFinite(latNum) || !Number.isFinite(lngNum))) {
      setError("Latitude and Longitude are required. Click 'Use Current Location' or pick a spot on the map.");
      return;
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
      setError("Please enter valid coordinates (Latitude -90 to 90, Longitude -180 to 180).");
      return;
    }

    setIsSaving(true);
    setError("");
    try {
      await onSave(form);
      onClose();
    } catch (err) {
      setError(err.message || "Could not save shop details.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="adm-modal-backdrop" onClick={onClose}>
      <div
        className="adm-modal-dialog adm-modal-compact own-shop-modal-dialog"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="adm-modal-header">
          <div className="own-modal-title-wrap">
            <div className="own-modal-icon-badge" aria-hidden="true">
              🏪
            </div>
            <div>
              <h3 className="adm-modal-title">
                {editingShop ? "Edit Shop Outlet" : "Add New Shop Outlet"}
              </h3>
              <p className="adm-modal-subtitle">
                Configure store info, pin exact map coordinates, and open your queue counter.
              </p>
            </div>
          </div>
          <button type="button" className="adm-modal-close" onClick={onClose} title="Close">
            ✕
          </button>
        </div>

        {error && (
          <div className="adm-modal-alert">
            <span>⚠️</span>
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="adm-modal-form">
          <div className="adm-modal-body">
            <div className="own-modal-sections">
              {/* Section 1: Store Information */}
              <div className="own-modal-section">
                <div className="own-section-head">
                  <h4 className="own-section-title">1. Store Information</h4>
                </div>

                <div className="adm-form-grid-2">
                  <div className="adm-field">
                    <label className="adm-label">
                      Shop Name <span className="req">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      className="adm-input"
                      placeholder="e.g. City Care Clinic"
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                    />
                  </div>

                  <div className="adm-field">
                    <label className="adm-label">Contact Phone</label>
                    <input
                      type="tel"
                      className="adm-input"
                      placeholder="10-digit contact number"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    />
                  </div>

                  <div className="adm-field">
                    <label className="adm-label">Shop Email</label>
                    <input
                      type="email"
                      className="adm-input"
                      placeholder="shop@example.com"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                    />
                  </div>

                  <div className="adm-field">
                    <label className="adm-label">Max Daily Tokens</label>
                    <input
                      type="number"
                      min={1}
                      className="adm-input"
                      value={form.maxDailyTokens}
                      onChange={(e) => setForm({ ...form, maxDailyTokens: e.target.value })}
                    />
                  </div>
                </div>

                <div className="adm-field">
                  <label className="adm-label">Short Description</label>
                  <input
                    type="text"
                    className="adm-input"
                    placeholder="e.g. Dental consultation, X-ray & checkup counter"
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                  />
                </div>
              </div>

              {/* Section 2: Location & Interactive Map Pin */}
              <div className="own-modal-section">
                <div className="own-section-head">
                  <h4 className="own-section-title">📍 2. Shop Location &amp; Map Pin</h4>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    {wktPreview && <span className="own-section-badge">{wktPreview}</span>}
                    <button
                      type="button"
                      className="adm-btn adm-btn-sm adm-btn-secondary"
                      onClick={handleDetectLocation}
                      disabled={isLocating}
                    >
                      {isLocating ? "Detecting..." : "📍 Use Current Location"}
                    </button>
                  </div>
                </div>

                {locationNotice && (
                  <div
                    style={{
                      padding: "8px 10px",
                      borderRadius: "8px",
                      fontSize: "12px",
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
                    Street Address <span className="req">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    className="adm-input"
                    placeholder="House / Shop No, Road, Landmark"
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                  />
                </div>

                <div className="own-form-grid-3">
                  <div className="adm-field">
                    <label className="adm-label">
                      City <span className="req">*</span>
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
                    <label className="adm-label">Pincode</label>
                    <input
                      type="text"
                      className="adm-input"
                      placeholder="e.g. 721602"
                      value={form.pincode}
                      onChange={(e) => setForm({ ...form, pincode: e.target.value })}
                    />
                  </div>
                </div>

                <div className="adm-form-grid-2">
                  <div className="adm-field">
                    <label className="adm-label">
                      Latitude {!editingShop && <span className="req">*</span>}
                    </label>
                    <input
                      type="number"
                      step="any"
                      min={-90}
                      max={90}
                      required={!editingShop}
                      className="adm-input"
                      placeholder="e.g. 22.0667"
                      value={form.latitude}
                      onChange={(e) => setForm({ ...form, latitude: e.target.value })}
                    />
                  </div>
                  <div className="adm-field">
                    <label className="adm-label">
                      Longitude {!editingShop && <span className="req">*</span>}
                    </label>
                    <input
                      type="number"
                      step="any"
                      min={-180}
                      max={180}
                      required={!editingShop}
                      className="adm-input"
                      placeholder="e.g. 88.0698"
                      value={form.longitude}
                      onChange={(e) => setForm({ ...form, longitude: e.target.value })}
                    />
                  </div>
                </div>
              </div>

              {/* Section 3: Storefront Photo & Queue Availability */}
              <div className="own-modal-section">
                <div className="own-section-head">
                  <h4 className="own-section-title">3. Storefront Photo &amp; Queue Status</h4>
                </div>

                <div className="own-photo-status-grid">
                  <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                    <div className="own-photo-box">
                      <div className="own-photo-preview">
                        {form.image ? <img src={form.image} alt="Shop preview" /> : "🏪"}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: "12.5px", fontWeight: 600, color: "var(--adm-text)" }}>
                          Shop Cover Photo
                        </div>
                        <div style={{ fontSize: "11px", color: "var(--adm-text-muted)", marginBottom: "6px" }}>
                          PNG or JPG up to 2 MB, or paste an image URL below.
                        </div>
                        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                          <button
                            type="button"
                            className="adm-btn adm-btn-sm adm-btn-secondary"
                            onClick={() => photoInputRef.current?.click()}
                          >
                            Upload Photo
                          </button>
                          {form.image && (
                            <button
                              type="button"
                              className="adm-btn adm-btn-sm adm-btn-secondary"
                              style={{ color: "#dc2626" }}
                              onClick={() => setForm({ ...form, image: "" })}
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <input
                      ref={photoInputRef}
                      type="file"
                      accept="image/*"
                      style={{ display: "none" }}
                      onChange={handleImageFile}
                    />

                    <input
                      type="text"
                      className="adm-input"
                      placeholder="Or paste image URL (https://...)"
                      value={form.image}
                      onChange={(e) => setForm({ ...form, image: e.target.value })}
                    />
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
                        {form.isQueueOpen ? "Queue is Open" : "Queue is Closed"}
                      </div>
                      <div style={{ fontSize: "11.5px", color: "var(--adm-text-muted)", marginTop: "2px" }}>
                        {form.isQueueOpen
                          ? "Customers can see and book tokens right away."
                          : "Outlet stays hidden from active queue booking."}
                      </div>
                    </div>
                    <div className={`own-switch ${form.isQueueOpen ? "on" : ""}`}>
                      <span className="own-switch-thumb" />
                    </div>
                  </div>
                </div>
              </div>

              {/* Section 4: Weekly Operating Hours */}
              <div className="own-modal-section">
                <div className="own-section-head">
                  <h4 className="own-section-title">🕒 4. Operating Hours (Mon – Sun)</h4>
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
                    Copy Mon to Mon–Sat
                  </button>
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
                        style={{
                          display: "grid",
                          gridTemplateColumns: "110px 1fr 1fr auto",
                          gap: "8px",
                          alignItems: "center",
                          padding: "8px 10px",
                          borderRadius: "8px",
                          border: "1px solid var(--adm-border, #e2e8f0)",
                          background: isClosed
                            ? "var(--adm-surface-subtle, #f8fafc)"
                            : "var(--adm-surface, #ffffff)",
                        }}
                      >
                        <strong style={{ fontSize: "12.5px", color: "var(--adm-text)" }}>
                          {dayLabel}
                        </strong>

                        <input
                          type="time"
                          className="adm-input"
                          style={{ padding: "6px 8px", fontSize: "12.5px" }}
                          value={dayHours.open || ""}
                          disabled={isClosed}
                          aria-label={`${dayLabel} open time`}
                          onChange={(e) => updateDay({ open: e.target.value || "09:00" })}
                        />

                        <input
                          type="time"
                          className="adm-input"
                          style={{ padding: "6px 8px", fontSize: "12.5px" }}
                          value={dayHours.close || ""}
                          disabled={isClosed}
                          aria-label={`${dayLabel} close time`}
                          onChange={(e) => updateDay({ close: e.target.value || "20:00" })}
                        />

                        <label
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "5px",
                            fontSize: "12px",
                            fontWeight: 600,
                            color: isClosed ? "#dc2626" : "#059669",
                            cursor: "pointer",
                            whiteSpace: "nowrap",
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={!isClosed}
                            onChange={(e) => {
                              const openNow = e.target.checked;
                              updateDay({
                                is_closed: !openNow,
                                open: openNow ? dayHours.open || "09:00" : dayHours.open || null,
                                close: openNow ? dayHours.close || "20:00" : dayHours.close || null,
                              });
                            }}
                          />
                          <span>{isClosed ? "Closed" : "Open"}</span>
                        </label>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <div className="adm-modal-footer">
            <button type="button" className="adm-btn adm-btn-secondary" onClick={onClose} disabled={isSaving}>
              Cancel
            </button>
            <button type="submit" className="adm-btn adm-btn-primary" disabled={isSaving}>
              {isSaving ? "Saving..." : editingShop ? "Update Shop" : "Create Shop"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
