import { useState, useRef } from "react";
import { MediaUploaderStrip } from "./MediaUploaderStrip";

function formatPriceText(rawPrice) {
  const num = Number(rawPrice ?? 0);
  if (!Number.isFinite(num) || num <= 0) return "Free";
  return `₹${num.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

function toDatetimeLocalValue(isoStr) {
  if (!isoStr) return "";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatValidityLabel(validFrom, validUntil) {
  if (!validFrom && !validUntil) return "Always available";
  const fmt = (iso) => {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  };
  const fromStr = fmt(validFrom);
  const untilStr = fmt(validUntil);
  if (fromStr && untilStr) return `${fromStr} – ${untilStr}`;
  if (fromStr) return `From ${fromStr}`;
  if (untilStr) return `Until ${untilStr}`;
  return "Always available";
}

/**
 * Reusable Combo Packages builder & manager used on both Add/Edit Shop and Shop Details.
 * Note: Uses a <div> container (not <form>) so it safely embeds inside OwnerShopFormPage's outer <form>.
 */
export function ComboManagerSection({
  shopId = null,
  services = [],
  combos = [],
  isLoading = false,
  error = null,
  onCreateCombo,
  onUpdateCombo,
  onDeleteDraftCombo,
  onGoToServices,
  useModalForm = false,
  isFormModalOpen = false,
  onOpenFormModal = null,
  onCloseFormModal = null,
  title = "Add a Combo Pack",
  subtitle = "Put 2 or more services together in one pack at a lower price.",
}) {
  const comboBuilderRef = useRef(null);

  const [editingComboId, setEditingComboId] = useState(null);
  const [comboName, setComboName] = useState("");
  const [comboDesc, setComboDesc] = useState("");
  const [comboPrice, setComboPrice] = useState("0");
  const [comboIsActive, setComboIsActive] = useState(true);
  const [comboValidFrom, setComboValidFrom] = useState("");
  const [comboValidUntil, setComboValidUntil] = useState("");
  const [comboServices, setComboServices] = useState([]); // [{ serviceId, quantity }]
  const [comboMedia, setComboMedia] = useState([]); // [{ mediaType, mediaUrl, thumbnailUrl, publicId, displayOrder }]
  const [comboFormError, setComboFormError] = useState("");
  const [isSavingCombo, setIsSavingCombo] = useState(false);
  const [busyComboId, setBusyComboId] = useState(null);

  const resetComboForm = () => {
    setEditingComboId(null);
    setComboName("");
    setComboDesc("");
    setComboPrice("0");
    setComboIsActive(true);
    setComboValidFrom("");
    setComboValidUntil("");
    setComboServices([]);
    setComboMedia([]);
    setComboFormError("");
    if (useModalForm && onCloseFormModal) {
      onCloseFormModal();
    }
  };

  const toggleComboService = (serviceId) => {
    const targetKey = String(serviceId);
    setComboServices((prev) => {
      const exists = prev.find((item) => String(item.serviceId) === targetKey);
      if (exists) {
        return prev.filter((item) => String(item.serviceId) !== targetKey);
      }
      return [...prev, { serviceId, quantity: 1 }];
    });
  };

  const updateComboServiceQty = (serviceId, delta) => {
    const targetKey = String(serviceId);
    setComboServices((prev) =>
      prev.map((item) =>
        String(item.serviceId) === targetKey
          ? { ...item, quantity: Math.max(1, item.quantity + delta) }
          : item
      )
    );
  };

  const handleSaveCombo = async () => {
    setComboFormError("");
    if (!comboName.trim()) {
      setComboFormError("Please type a name for this combo pack (for example: Haircut + Beard).");
      return;
    }
    if (comboServices.length === 0) {
      setComboFormError("Please pick at least 1 service to put in this pack.");
      return;
    }
    if (comboValidFrom && comboValidUntil && new Date(comboValidUntil) < new Date(comboValidFrom)) {
      setComboFormError("End date must be after Start date.");
      return;
    }

    setIsSavingCombo(true);
    const payload = {
      comboName: comboName.trim(),
      description: comboDesc.trim(),
      comboPrice: Number(comboPrice === "" ? 0 : comboPrice),
      isActive: comboIsActive,
      validFrom: comboValidFrom || null,
      validUntil: comboValidUntil || null,
      services: comboServices.map((s) => ({ serviceId: s.serviceId, service_id: s.serviceId, quantity: s.quantity })),
      media: comboMedia.map((m, idx) => ({
        mediaType: m.mediaType,
        mediaUrl: m.mediaUrl,
        thumbnailUrl: m.thumbnailUrl || null,
        publicId: m.publicId || null,
        pendingFile: m.pendingFile || null,
        displayOrder: idx,
        media_type: m.mediaType,
        media_url: m.mediaUrl,
        thumbnail_url: m.thumbnailUrl || null,
        public_id: m.publicId || null,
        display_order: idx,
      })),
    };

    const res = editingComboId
      ? await onUpdateCombo?.(editingComboId, payload)
      : await onCreateCombo?.(payload);

    setIsSavingCombo(false);
    if (res?.ok) {
      resetComboForm();
    } else if (res?.error) {
      setComboFormError(res.error);
    }
  };

  const handleStartEditCombo = (combo) => {
    setEditingComboId(combo.comboId);
    setComboName(combo.comboName || "");
    setComboDesc(combo.description || "");
    setComboPrice(String(combo.comboPrice ?? 0));
    setComboIsActive(combo.isActive ?? true);
    setComboValidFrom(toDatetimeLocalValue(combo.validFrom));
    setComboValidUntil(toDatetimeLocalValue(combo.validUntil));
    setComboServices(
      (combo.services || []).map((s) => ({
        serviceId: s.serviceId ?? s.service_id,
        quantity: Math.max(1, Number(s.quantity || 1)),
      }))
    );
    setComboMedia(
      (combo.media || []).map((m, idx) => ({
        mediaType: m.mediaType || m.media_type || "IMAGE",
        mediaUrl: m.mediaUrl || m.media_url || "",
        thumbnailUrl: m.thumbnailUrl || m.thumbnail_url || "",
        publicId: m.publicId || m.public_id || null,
        pendingFile: m.pendingFile || null,
        displayOrder: m.displayOrder ?? m.display_order ?? idx,
      }))
    );
    setComboFormError("");
    if (useModalForm && onOpenFormModal) {
      onOpenFormModal();
    } else {
      comboBuilderRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const handleToggleComboActive = async (combo) => {
    setBusyComboId(combo.comboId);
    await onUpdateCombo?.(combo.comboId, { isActive: !combo.isActive });
    setBusyComboId(null);
  };

  const comboRegularTotal = comboServices.reduce((sum, item) => {
    const srv = services.find((s) => String(s.id) === String(item.serviceId));
    const unitPrice = Number(srv?.price ?? 0);
    return sum + (Number.isFinite(unitPrice) ? unitPrice * item.quantity : 0);
  }, 0);
  const parsedComboPrice = Number(comboPrice === "" ? 0 : comboPrice);
  const comboSavings =
    comboRegularTotal > 0 && Number.isFinite(parsedComboPrice) && parsedComboPrice < comboRegularTotal
      ? comboRegularTotal - parsedComboPrice
      : 0;
  const comboSavingsPct =
    comboRegularTotal > 0 && comboSavings > 0
      ? Math.round((comboSavings / comboRegularTotal) * 100)
      : 0;

  const comboBuilderCard = (
    <div
      ref={comboBuilderRef}
      className={useModalForm ? "" : "own-combo-builder"}
      style={useModalForm ? { display: "flex", flexDirection: "column", gap: "14px" } : undefined}
    >
      {!useModalForm && (
        <div className="own-section-head">
          <div>
            <h4 className="own-section-title" style={{ fontSize: "14.5px" }}>
              🎁 {editingComboId ? "Edit Combo Pack" : title}
            </h4>
            <p style={{ margin: "2px 0 0", fontSize: "12px", color: "var(--adm-text-muted)" }}>
              {subtitle}
            </p>
          </div>
          {editingComboId && (
            <button
              type="button"
              className="adm-btn adm-btn-sm adm-btn-secondary"
              onClick={resetComboForm}
            >
              Cancel Edit
            </button>
          )}
        </div>
      )}

        {comboFormError && (
          <div className="adm-alert adm-alert-danger">
            <span>⚠️ {comboFormError}</span>
            <button
              type="button"
              className="adm-btn adm-btn-sm adm-btn-secondary"
              onClick={() => setComboFormError("")}
            >
              Dismiss
            </button>
          </div>
        )}

        {/* 1. Basic Combo Info */}
        <div className="own-combo-top-grid">
          <div className="adm-field">
            <label className="adm-label">
              Combo Pack Name <span className="req">*</span>
            </label>
            <input
              type="text"
              maxLength={150}
              className="adm-input"
              placeholder="e.g. Haircut + Beard Pack"
              value={comboName}
              onChange={(e) => setComboName(e.target.value)}
            />
          </div>

          <div className="adm-field">
            <label className="adm-label">
              Pack Price (₹) <span className="req">*</span>
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              className="adm-input"
              placeholder="0"
              value={comboPrice}
              onChange={(e) => setComboPrice(e.target.value)}
            />
          </div>

          <div className="adm-field">
            <label className="adm-label">Status</label>
            <button
              type="button"
              className={`own-day-toggle-btn ${comboIsActive ? "" : "closed"}`}
              style={{ height: "38px", justifyContent: "center" }}
              onClick={() => setComboIsActive((prev) => !prev)}
            >
              <span>{comboIsActive ? "✓ Active" : "✕ Paused"}</span>
            </button>
          </div>
        </div>

        <div className="adm-field">
          <label className="adm-label">Short Note (Optional)</label>
          <textarea
            rows={2}
            className="adm-input"
            style={{ minHeight: "60px", paddingTop: "8px", resize: "vertical" }}
            placeholder="Write what customers get in this combo pack..."
            value={comboDesc}
            onChange={(e) => setComboDesc(e.target.value)}
          />
        </div>

        {/* 2. Included Services Picker */}
        <div className="own-combo-subbox">
          <div className="own-section-head">
            <div>
              <strong style={{ fontSize: "13px", color: "var(--adm-text)" }}>
                1. Choose Services for This Pack <span className="req">*</span>
              </strong>
              <div style={{ fontSize: "11.5px", color: "var(--adm-text-muted)" }}>
                Tap services below to add them. Use − / + to change how many times.
              </div>
            </div>
            {comboRegularTotal > 0 && (
              <div className="own-combo-savings-pill">
                <span>Normal Price: {formatPriceText(comboRegularTotal)}</span>
                {comboSavings > 0 && (
                  <strong>
                    • Save {formatPriceText(comboSavings)} ({comboSavingsPct}% OFF)
                  </strong>
                )}
              </div>
            )}
          </div>

          {services.length === 0 ? (
            <div className="own-empty-note">
              Add at least 1 service above first (like Haircut), then you can make a combo pack here.
              {typeof onGoToServices === "function" && (
                <button
                  type="button"
                  className="adm-btn adm-btn-sm adm-btn-secondary"
                  style={{ marginLeft: "8px" }}
                  onClick={onGoToServices}
                >
                  Go to Services &rarr;
                </button>
              )}
            </div>
          ) : (
            <div className="own-combo-service-picker">
              {services.map((srv) => {
                const picked = comboServices.find(
                  (item) => String(item.serviceId) === String(srv.id)
                );
                const isPicked = Boolean(picked);
                return (
                  <div
                    key={srv.id}
                    className={`own-combo-srv-chip ${isPicked ? "selected" : ""}`}
                    onClick={() => toggleComboService(srv.id)}
                  >
                    <div className="own-combo-srv-main">
                      <span className="own-combo-srv-check">{isPicked ? "✓" : "+"}</span>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: "12.5px", color: "var(--adm-text)" }}>
                          {srv.name}
                        </div>
                        <div style={{ fontSize: "11px", color: "var(--adm-text-muted)" }}>
                          ⏱ {srv.estimatedTimeMin ?? 15}m • {formatPriceText(srv.price)}
                        </div>
                      </div>
                    </div>

                    {isPicked && (
                      <div
                        className="own-combo-qty"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          aria-label="Decrease quantity"
                          onClick={() => updateComboServiceQty(srv.id, -1)}
                        >
                          −
                        </button>
                        <span>{picked.quantity}</span>
                        <button
                          type="button"
                          aria-label="Increase quantity"
                          onClick={() => updateComboServiceQty(srv.id, 1)}
                        >
                          +
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 3. Validity Dates */}
        <div className="own-combo-subbox">
          <div className="own-section-head">
            <div>
              <strong style={{ fontSize: "13px", color: "var(--adm-text)" }}>
                2. Offer Dates (Optional)
              </strong>
              <div style={{ fontSize: "11.5px", color: "var(--adm-text-muted)" }}>
                Leave as Always Available if this pack has no end date.
              </div>
            </div>
            <div className="own-duration-pills">
              <button
                type="button"
                className={`own-chip-btn ${!comboValidFrom && !comboValidUntil ? "active" : ""}`}
                onClick={() => {
                  setComboValidFrom("");
                  setComboValidUntil("");
                }}
              >
                Always Available
              </button>
              <button
                type="button"
                className="own-chip-btn"
                onClick={() => {
                  const now = new Date();
                  const end = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
                  setComboValidFrom(toDatetimeLocalValue(now.toISOString()));
                  setComboValidUntil(toDatetimeLocalValue(end.toISOString()));
                }}
              >
                7 Days
              </button>
              <button
                type="button"
                className="own-chip-btn"
                onClick={() => {
                  const now = new Date();
                  const end = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
                  setComboValidFrom(toDatetimeLocalValue(now.toISOString()));
                  setComboValidUntil(toDatetimeLocalValue(end.toISOString()));
                }}
              >
                30 Days
              </button>
            </div>
          </div>

          <div className="adm-form-grid-2">
            <div className="adm-field">
              <label className="adm-label">Start Date</label>
              <input
                type="datetime-local"
                className="adm-input"
                value={comboValidFrom}
                onChange={(e) => setComboValidFrom(e.target.value)}
              />
            </div>
            <div className="adm-field">
              <label className="adm-label">End Date</label>
              <input
                type="datetime-local"
                className="adm-input"
                value={comboValidUntil}
                onChange={(e) => setComboValidUntil(e.target.value)}
              />
            </div>
          </div>
        </div>

        {/* 4. Combo Media */}
        <MediaUploaderStrip
          shopId={shopId}
          folderSuffix="combos"
          media={comboMedia}
          onChange={setComboMedia}
          title="3. Add a Photo or Video (Optional)"
          subtitle="Upload a photo or video, or paste a link so customers can see this pack."
        />

        <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", flexWrap: "wrap" }}>
          {editingComboId && (
            <button
              type="button"
              className="adm-btn adm-btn-secondary"
              onClick={resetComboForm}
              disabled={isSavingCombo}
            >
              Cancel
            </button>
          )}
          <button
            type="button"
            className="adm-btn adm-btn-primary"
            disabled={isSavingCombo || services.length === 0}
            onClick={handleSaveCombo}
          >
            {isSavingCombo
              ? "Saving..."
              : editingComboId
              ? "Save Changes"
              : "+ Save Combo Pack"}
          </button>
        </div>
      </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      {!useModalForm && comboBuilderCard}

      {useModalForm && isFormModalOpen && (
        <div className="adm-modal-backdrop">
          <div
            className="adm-modal-dialog adm-modal-md"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="adm-modal-header">
              <div className="own-modal-title-wrap">
                <div
                  style={{
                    width: "38px",
                    height: "38px",
                    borderRadius: "10px",
                    background: "rgba(139, 92, 246, 0.12)",
                    color: "#7c3aed",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: "18px",
                    flexShrink: 0,
                  }}
                >
                  🎁
                </div>
                <div>
                  <h3 className="adm-modal-title">
                    {editingComboId ? "Edit Combo Pack" : title}
                  </h3>
                  <p className="adm-modal-subtitle">{subtitle}</p>
                </div>
              </div>
              <button
                type="button"
                className="adm-modal-close"
                onClick={resetComboForm}
                aria-label="Close"
              >
                ✕
              </button>
            </div>
            <div className="adm-modal-body" style={{ maxHeight: "76vh", overflowY: "auto" }}>
              {comboBuilderCard}
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="adm-alert adm-alert-danger">
          <span>⚠️ {error}</span>
        </div>
      )}

      {isLoading && combos.length === 0 ? (
        <div style={{ textAlign: "center", padding: "24px" }}>
          <div className="adm-loading-spinner" />
        </div>
      ) : combos.length > 0 ? (
        <div className="own-combos-grid">
          {combos.map((combo) => {
            const firstMedia = combo.media?.[0];
            const thumbSrc =
              firstMedia?.thumbnailUrl ||
              (firstMedia?.mediaType === "IMAGE" ? firstMedia?.mediaUrl : null);
            const origTotal = (combo.services || []).reduce((sum, cs) => {
              const sid = cs.serviceId ?? cs.service_id;
              const matched = services.find((s) => String(s.id) === String(sid));
              const p = Number(cs.price ?? matched?.price ?? 0);
              return sum + (Number.isFinite(p) ? p * (cs.quantity || 1) : 0);
            }, 0);
            const savedAmt = origTotal > combo.comboPrice ? origTotal - combo.comboPrice : 0;

            return (
              <div key={combo.comboId} className="own-combo-card">
                <div className="own-combo-card-head">
                  <div style={{ display: "flex", alignItems: "center", gap: "12px", minWidth: 0 }}>
                    <div className="own-combo-card-thumb">
                      {thumbSrc ? <img src={thumbSrc} alt={combo.comboName} /> : "🎁"}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                        <strong style={{ fontSize: "14.5px", color: "var(--adm-text)" }}>
                          {combo.comboName}
                        </strong>
                        <span className={`adm-badge ${combo.isActive ? "adm-badge-success" : "adm-badge-neutral"}`}>
                          {combo.isActive ? "Active" : "Paused"}
                        </span>
                      </div>
                      <div style={{ fontSize: "12px", color: "var(--adm-text-muted)", marginTop: "2px" }}>
                        {formatValidityLabel(combo.validFrom, combo.validUntil)}
                      </div>
                    </div>
                  </div>

                  <div style={{ textAlign: "right", flexShrink: 0 }}>
                    <div style={{ fontSize: "17px", fontWeight: 800, color: "var(--adm-accent)" }}>
                      {formatPriceText(combo.comboPrice)}
                    </div>
                    {savedAmt > 0 && (
                      <div style={{ fontSize: "11px", fontWeight: 700, color: "#059669" }}>
                        Save {formatPriceText(savedAmt)}
                      </div>
                    )}
                  </div>
                </div>

                {combo.description && (
                  <p style={{ margin: 0, fontSize: "12.5px", color: "var(--adm-text-secondary)" }}>
                    {combo.description}
                  </p>
                )}

                <div className="own-combo-card-services">
                  {(combo.services || []).map((cs, i) => {
                    const sid = cs.serviceId ?? cs.service_id;
                    const matched = services.find((s) => String(s.id) === String(sid));
                    const label = cs.serviceName || matched?.name || `Service #${sid}`;
                    return (
                      <span key={`${sid}-${i}`} className="own-section-badge">
                        {cs.quantity || 1}× {label}
                      </span>
                    );
                  })}
                </div>

                <div className="own-combo-card-actions">
                  <button
                    type="button"
                    className="adm-btn adm-btn-sm adm-btn-secondary"
                    onClick={() => handleStartEditCombo(combo)}
                  >
                    Edit Combo
                  </button>
                  <button
                    type="button"
                    className="adm-btn adm-btn-sm adm-btn-secondary"
                    style={{ color: combo.isActive ? "#dc2626" : "#059669" }}
                    disabled={busyComboId === combo.comboId}
                    onClick={() => handleToggleComboActive(combo)}
                  >
                    {combo.isActive ? "Pause" : "Enable"}
                  </button>
                  {typeof onDeleteDraftCombo === "function" && (
                    <button
                      type="button"
                      className="adm-btn adm-btn-sm adm-btn-secondary"
                      style={{ color: "#dc2626" }}
                      onClick={() => onDeleteDraftCombo(combo.comboId)}
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
