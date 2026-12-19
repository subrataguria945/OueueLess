import { useState, useEffect } from "react";
import { useOwner } from "../useOwner";
import { ComboManagerSection } from "./ComboManagerSection";
import { MediaUploaderStrip } from "./MediaUploaderStrip";

/**
 * Unified Owner Shop Operations card for managing Services, Combos, Counters, and Staff
 * via GET/POST/PATCH /shops/{shop_id}/services, /combos, /counters, and /staff.
 */
const DURATION_PRESETS = [10, 15, 20, 30, 45, 60];

function formatPriceText(rawPrice) {
  const num = Number(rawPrice ?? 0);
  if (!Number.isFinite(num) || num <= 0) return "Free";
  return `₹${num.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

export function OwnerShopOperationsPanel({ shopId }) {
  const {
    servicesByShop,
    combosByShop,
    countersByShop,
    staffByShop,
    isCombosLoading,
    combosError,
    isCountersLoading,
    countersError,
    isStaffLoading,
    staffError,
    fetchShopServices,
    fetchShopCombos,
    fetchShopCounters,
    fetchShopStaff,
    createShopService,
    updateShopService,
    createShopCombo,
    updateShopCombo,
    createShopCounter,
    updateShopCounter,
    addShopStaff,
    updateShopStaff,
  } = useOwner();

  const [activeTab, setActiveTab] = useState("services");
  const [showServiceModal, setShowServiceModal] = useState(false);
  const [showCounterModal, setShowCounterModal] = useState(false);
  const [showComboModal, setShowComboModal] = useState(false);
  const [openActionKey, setOpenActionKey] = useState(null);

  useEffect(() => {
    if (!openActionKey) return undefined;
    const handleDocClick = (e) => {
      if (!e.target?.closest?.(".own-action-menu-wrap")) {
        setOpenActionKey(null);
      }
    };
    document.addEventListener("mousedown", handleDocClick);
    return () => document.removeEventListener("mousedown", handleDocClick);
  }, [openActionKey]);

  // Service forms
  const [srvName, setSrvName] = useState("");
  const [srvDesc, setSrvDesc] = useState("");
  const [srvMins, setSrvMins] = useState("15");
  const [srvPrice, setSrvPrice] = useState("0");
  const [srvMedia, setSrvMedia] = useState([]);
  const [srvQuery, setSrvQuery] = useState("");
  const [isAddingService, setIsAddingService] = useState(false);
  const [editingServiceId, setEditingServiceId] = useState(null);
  const [editServiceForm, setEditServiceForm] = useState({
    name: "",
    description: "",
    mins: "15",
    price: "0",
  });
  const [busyServiceId, setBusyServiceId] = useState(null);

  // Counter forms
  const [ctrName, setCtrName] = useState("");
  const [ctrStatus, setCtrStatus] = useState("OPEN");
  const [ctrStaffId, setCtrStaffId] = useState("");
  const [isAddingCounter, setIsAddingCounter] = useState(false);
  const [assigningCounterId, setAssigningCounterId] = useState(null);
  const [assignStaffValue, setAssignStaffValue] = useState("");
  const [busyCounterId, setBusyCounterId] = useState(null);

  // Staff forms
  const [staffFullnameInput, setStaffFullnameInput] = useState("");
  const [staffEmailInput, setStaffEmailInput] = useState("");
  const [staffPasswordInput, setStaffPasswordInput] = useState("");
  const [staffPhoneInput, setStaffPhoneInput] = useState("");
  const [staffRoleIdInput, setStaffRoleIdInput] = useState("1");
  const [staffSalaryInput, setStaffSalaryInput] = useState("0.00");
  const [isAddingStaff, setIsAddingStaff] = useState(false);
  const [editingStaffId, setEditingStaffId] = useState(null);
  const [editStaffForm, setEditStaffForm] = useState({ roleId: "1", salary: "0.00" });
  const [busyStaffId, setBusyStaffId] = useState(null);

  useEffect(() => {
    if (!shopId) return;
    fetchShopServices(shopId);
    fetchShopCombos(shopId, { silent: false });
    fetchShopCounters(shopId, { silent: false });
    fetchShopStaff(shopId, { silent: false });
  }, [shopId, fetchShopServices, fetchShopCombos, fetchShopCounters, fetchShopStaff]);

  const services = servicesByShop[String(shopId)] || [];
  const combos = combosByShop[String(shopId)] || [];
  const filteredServices = services.filter((srv) => {
    const q = srvQuery.trim().toLowerCase();
    if (!q) return true;
    return String(srv.name || "").toLowerCase().includes(q);
  });
  const counters = countersByShop[String(shopId)] || [];
  const staffList = staffByShop[String(shopId)] || [];
  const activeStaff = staffList.filter((s) => s.isActive);

  const handleAddService = async (e) => {
    e.preventDefault();
    setIsAddingService(true);
    const res = await createShopService(shopId, {
      serviceName: srvName,
      description: srvDesc.trim(),
      estimatedTimeMin: srvMins,
      price: srvPrice,
      media: srvMedia,
    });
    setIsAddingService(false);
    if (res?.ok) {
      setSrvName("");
      setSrvDesc("");
      setSrvMins("15");
      setSrvPrice("0");
      setSrvMedia([]);
      setShowServiceModal(false);
    }
  };

  const handleSaveServiceEdit = async (e, serviceId) => {
    e.preventDefault();
    setBusyServiceId(serviceId);
    const res = await updateShopService(shopId, serviceId, {
      serviceName: editServiceForm.name,
      description: (editServiceForm.description || "").trim(),
      estimatedTimeMin: editServiceForm.mins,
      price: editServiceForm.price,
    });
    setBusyServiceId(null);
    if (res?.ok) {
      setEditingServiceId(null);
    }
  };

  const handleToggleServiceActive = async (srv) => {
    setBusyServiceId(srv.serviceId);
    await updateShopService(shopId, srv.serviceId, { isActive: !srv.isActive });
    setBusyServiceId(null);
  };

  const handleAddCounter = async (e) => {
    e.preventDefault();
    setIsAddingCounter(true);
    const res = await createShopCounter(shopId, {
      counterName: ctrName,
      status: ctrStatus,
      currentStaffId: ctrStaffId || null,
    });
    setIsAddingCounter(false);
    if (res?.ok) {
      setCtrName("");
      setCtrStatus("OPEN");
      setCtrStaffId("");
      setShowCounterModal(false);
    }
  };

  const handleCounterAssign = async (e, counterId) => {
    e.preventDefault();
    const sid = Number(assignStaffValue);
    if (!Number.isFinite(sid) || sid <= 0) return;
    setBusyCounterId(counterId);
    const res = await updateShopCounter(shopId, counterId, {
      action: "ASSIGN",
      staffId: sid,
    });
    setBusyCounterId(null);
    if (res?.ok) {
      setAssigningCounterId(null);
      setAssignStaffValue("");
    }
  };

  const handleAddStaff = async (e) => {
    e.preventDefault();
    setIsAddingStaff(true);
    const res = await addShopStaff(shopId, {
      fullname: staffFullnameInput,
      email: staffEmailInput,
      password: staffPasswordInput,
      phone: staffPhoneInput,
      roleId: staffRoleIdInput,
      salary: staffSalaryInput,
    });
    setIsAddingStaff(false);
    if (res?.ok) {
      setStaffFullnameInput("");
      setStaffEmailInput("");
      setStaffPasswordInput("");
      setStaffPhoneInput("");
      setStaffRoleIdInput("1");
      setStaffSalaryInput("0.00");
    }
  };

  const handleSaveStaffEdit = async (e, staffId) => {
    e.preventDefault();
    setBusyStaffId(staffId);
    const res = await updateShopStaff(shopId, staffId, {
      roleId: editStaffForm.roleId,
      salary: editStaffForm.salary,
    });
    setBusyStaffId(null);
    if (res?.ok) {
      setEditingStaffId(null);
    }
  };

  const handleToggleStaffActive = async (st) => {
    setBusyStaffId(st.staffId);
    await updateShopStaff(shopId, st.staffId, { isActive: !st.isActive });
    setBusyStaffId(null);
  };

  return (
    <div className="adm-card" style={{ padding: "20px", marginTop: "18px" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "12px",
          flexWrap: "wrap",
          marginBottom: "16px",
        }}
      >
        <div>
          <h3 style={{ margin: 0, fontSize: "15.5px", color: "var(--adm-text)" }}>
            Services, Counters &amp; Staff Management
          </h3>
          <p style={{ margin: "2px 0 0", fontSize: "12.5px", color: "var(--adm-text-muted)" }}>
            Add or update outlet services, combo packs, counter desks, and assigned staff directly.
          </p>
        </div>

        <div className="adm-pill-filters">
          {[
            { id: "services", label: `Services (${services.length})` },
            { id: "counters", label: `Counters (${counters.length})` },
            { id: "staff", label: `Staff (${staffList.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`adm-pill-btn ${activeTab === tab.id ? "active" : ""}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: SERVICES */}
      {activeTab === "services" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
            {services.length > 4 ? (
              <div className="adm-search-box" style={{ maxWidth: "340px", flex: 1 }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
                <input
                  type="text"
                  className="adm-search-input"
                  placeholder="Search services..."
                  value={srvQuery}
                  onChange={(e) => setSrvQuery(e.target.value)}
                />
              </div>
            ) : (
              <span style={{ fontSize: "12.5px", color: "var(--adm-text-muted)" }}>
                Manage your shop services, pricing, and media.
              </span>
            )}
            <button
              type="button"
              className="adm-btn adm-btn-primary adm-btn-sm"
              onClick={() => setShowServiceModal(true)}
            >
              + Add Service
            </button>
          </div>

          {services.length === 0 ? (
            <div className="own-empty-note">
              No services added yet. Add a service above (name, minutes needed, and price) so customers can pick one when booking.
            </div>
          ) : filteredServices.length === 0 ? (
            <div className="own-empty-note">
              No service matches &ldquo;{srvQuery}&rdquo;.
            </div>
          ) : (
            <div className="adm-table-wrap">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>Service Name</th>
                    <th>Time Needed</th>
                    <th>Price</th>
                    <th>Status</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredServices.map((srv) => {
                    const isEditing = editingServiceId === srv.serviceId;
                    return (
                      <tr key={srv.serviceId}>
                        <td>
                          {isEditing ? (
                            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                              <input
                                type="text"
                                className="adm-input"
                                aria-label="Service Name"
                                style={{ height: "34px", fontSize: "13px" }}
                                value={editServiceForm.name}
                                onChange={(e) =>
                                  setEditServiceForm((prev) => ({ ...prev, name: e.target.value }))
                                }
                              />
                              <input
                                type="text"
                                className="adm-input"
                                aria-label="Service Description"
                                placeholder="Short description (optional)"
                                style={{ height: "32px", fontSize: "12.5px" }}
                                value={editServiceForm.description}
                                onChange={(e) =>
                                  setEditServiceForm((prev) => ({
                                    ...prev,
                                    description: e.target.value,
                                  }))
                                }
                              />
                            </div>
                          ) : (
                            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                              {srv.media?.length > 0 && (
                                <div className="own-srv-thumb">
                                  {srv.media[0].mediaType === "IMAGE" ? (
                                    <img
                                      src={srv.media[0].thumbnailUrl || srv.media[0].mediaUrl}
                                      alt={srv.name}
                                    />
                                  ) : (
                                    <span>🎬</span>
                                  )}
                                </div>
                              )}
                              <div>
                                <strong style={{ color: "var(--adm-text)" }}>{srv.name}</strong>
                                {srv.description && (
                                  <div style={{ fontSize: "12px", color: "var(--adm-text-muted)", marginTop: "2px", lineHeight: 1.35 }}>
                                    {srv.description}
                                  </div>
                                )}
                                <div style={{ fontSize: "11px", color: "var(--adm-text-muted)", marginTop: "2px" }}>
                                  ID #{srv.serviceId}
                                  {srv.media?.length > 0 ? ` • ${srv.media.length} media` : ""}
                                </div>
                              </div>
                            </div>
                          )}
                        </td>
                        <td>
                          {isEditing ? (
                            <div style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                              <input
                                type="number"
                                min="1"
                                max="480"
                                aria-label="Time in minutes"
                                className="adm-input"
                                style={{ height: "34px", width: "84px", fontSize: "13px" }}
                                value={editServiceForm.mins}
                                onChange={(e) =>
                                  setEditServiceForm((prev) => ({ ...prev, mins: e.target.value }))
                                }
                              />
                              <span style={{ fontSize: "12px", color: "var(--adm-text-muted)" }}>min</span>
                            </div>
                          ) : (
                            <span className="own-section-badge">
                              ⏱ {srv.estimatedTimeMin ?? 15} mins
                            </span>
                          )}
                        </td>
                        <td>
                          {isEditing ? (
                            <div style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                              <span style={{ fontSize: "12.5px", color: "var(--adm-text-muted)" }}>₹</span>
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                aria-label="Price in rupees"
                                className="adm-input"
                                style={{ height: "34px", width: "92px", fontSize: "13px" }}
                                value={editServiceForm.price}
                                onChange={(e) =>
                                  setEditServiceForm((prev) => ({ ...prev, price: e.target.value }))
                                }
                              />
                            </div>
                          ) : (
                            <strong style={{ color: "var(--adm-text)" }}>
                              {formatPriceText(srv.price)}
                            </strong>
                          )}
                        </td>
                        <td>
                          <span className={`adm-badge ${srv.isActive ? "adm-badge-success" : "adm-badge-neutral"}`}>
                            {srv.isActive ? "Active" : "Paused"}
                          </span>
                        </td>
                        <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                          {isEditing ? (
                            <div style={{ display: "inline-flex", gap: "6px" }}>
                              <button
                                type="button"
                                className="adm-btn adm-btn-primary adm-btn-sm"
                                disabled={busyServiceId === srv.serviceId}
                                onClick={(e) => handleSaveServiceEdit(e, srv.serviceId)}
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                className="adm-btn adm-btn-secondary adm-btn-sm"
                                onClick={() => setEditingServiceId(null)}
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="own-action-menu-wrap">
                              <button
                                type="button"
                                className={`own-three-dot-btn ${openActionKey === `srv-${srv.serviceId}` ? "open" : ""}`}
                                aria-label="Service actions"
                                aria-expanded={openActionKey === `srv-${srv.serviceId}`}
                                disabled={busyServiceId === srv.serviceId}
                                onClick={() =>
                                  setOpenActionKey((prev) =>
                                    prev === `srv-${srv.serviceId}` ? null : `srv-${srv.serviceId}`
                                  )
                                }
                              >
                                {busyServiceId === srv.serviceId ? "⋯" : "⋮"}
                              </button>
                              {openActionKey === `srv-${srv.serviceId}` && (
                                <div className="own-action-dropdown" role="menu">
                                  <button
                                    type="button"
                                    role="menuitem"
                                    className="own-action-item"
                                    onClick={() => {
                                      setOpenActionKey(null);
                                      setEditingServiceId(srv.serviceId);
                                      setEditServiceForm({
                                        name: srv.name,
                                        description: srv.description || "",
                                        mins: String(srv.estimatedTimeMin ?? 15),
                                        price: String(srv.price ?? "0"),
                                      });
                                    }}
                                  >
                                    ✏️ Edit
                                  </button>
                                  <button
                                    type="button"
                                    role="menuitem"
                                    className={`own-action-item ${srv.isActive ? "danger" : "primary"}`}
                                    disabled={busyServiceId === srv.serviceId}
                                    onClick={() => {
                                      setOpenActionKey(null);
                                      handleToggleServiceActive(srv);
                                    }}
                                  >
                                    {srv.isActive ? "⏸️ Pause" : "▶️ Enable"}
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Combo Packs Subsection — list shown inline, Add/Edit opens in popup modal */}
          <div style={{ marginTop: "6px", paddingTop: "16px", borderTop: "1px dashed var(--adm-border)" }}>
            <div className="own-section-head" style={{ marginBottom: combos.length > 0 ? "12px" : 0 }}>
              <div>
                <strong style={{ fontSize: "13.5px", color: "var(--adm-text)" }}>
                  🎁 Combo Packs (Optional)
                </strong>
                <div style={{ fontSize: "12px", color: "var(--adm-text-muted)" }}>
                  Group 2 or more services together at a special price ({combos.length} active).
                </div>
              </div>
              <button
                type="button"
                className="adm-btn adm-btn-primary adm-btn-sm"
                onClick={() => setShowComboModal(true)}
              >
                + Add Combo Pack
              </button>
            </div>

            <ComboManagerSection
              shopId={shopId}
              services={services.map((srv) => ({
                id: srv.serviceId,
                name: srv.name,
                estimatedTimeMin: srv.estimatedTimeMin ?? 15,
                price: srv.price ?? 0,
              }))}
              combos={combos}
              isLoading={isCombosLoading}
              error={combosError}
              useModalForm
              isFormModalOpen={showComboModal}
              onOpenFormModal={() => setShowComboModal(true)}
              onCloseFormModal={() => setShowComboModal(false)}
              onCreateCombo={(payload) => createShopCombo(shopId, payload)}
              onUpdateCombo={(comboId, payload) => updateShopCombo(shopId, comboId, payload)}
            />
          </div>
        </div>
      )}

      {/* TAB 2: COUNTERS */}
      {activeTab === "counters" && (
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", marginBottom: "14px", flexWrap: "wrap" }}>
            <span style={{ fontSize: "12.5px", color: "var(--adm-text-muted)" }}>
              Create counter desks and assign staff members.
            </span>
            <button
              type="button"
              className="adm-btn adm-btn-primary adm-btn-sm"
              onClick={() => setShowCounterModal(true)}
            >
              + Add Counter
            </button>
          </div>

          {countersError && (
            <div className="adm-alert adm-alert-danger" style={{ marginBottom: "12px" }}>
              <span>⚠️ {countersError}</span>
            </div>
          )}

          {isCountersLoading && counters.length === 0 ? (
            <p style={{ margin: "12px 0", fontSize: "13px", color: "var(--adm-text-muted)" }}>
              Loading counters...
            </p>
          ) : counters.length === 0 ? (
            <p style={{ margin: "12px 0", fontSize: "13px", color: "var(--adm-text-muted)" }}>
              No counters created for this shop yet. Add one above.
            </p>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: "12px" }}>
              {counters.map((c) => (
                <div
                  key={c.counterId}
                  style={{
                    padding: "12px 14px",
                    borderRadius: "10px",
                    border: "1px solid var(--adm-border)",
                    background: "var(--adm-surface-subtle)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <strong style={{ fontSize: "13.5px", color: "var(--adm-text)" }}>{c.name}</strong>
                    <span className={`adm-badge ${c.isOpen ? "adm-badge-success" : "adm-badge-neutral"}`}>
                      {c.status}
                    </span>
                  </div>
                  <div style={{ fontSize: "12px", color: c.isOccupied ? "#b45309" : "#059669", fontWeight: 600 }}>
                    {c.isOccupied ? `Staff: ${c.staffName || `#${c.staffId}`}` : "Unoccupied / Empty"}
                  </div>
                  <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginTop: "auto" }}>
                    <button
                      type="button"
                      className="adm-btn adm-btn-secondary adm-btn-sm"
                      disabled={busyCounterId === c.counterId}
                      onClick={async () => {
                        setBusyCounterId(c.counterId);
                        await updateShopCounter(shopId, c.counterId, {
                          action: c.isOpen ? "CLOSE" : "OPEN",
                        });
                        setBusyCounterId(null);
                      }}
                    >
                      {c.isOpen ? "Close" : "Open"}
                    </button>
                    {c.isOccupied ? (
                      <button
                        type="button"
                        className="adm-btn adm-btn-secondary adm-btn-sm"
                        style={{ color: "#dc2626" }}
                        disabled={busyCounterId === c.counterId}
                        onClick={async () => {
                          setBusyCounterId(c.counterId);
                          await updateShopCounter(shopId, c.counterId, { action: "LEAVE" });
                          setBusyCounterId(null);
                        }}
                      >
                        Unassign
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="adm-btn adm-btn-secondary adm-btn-sm"
                        onClick={() => {
                          if (assigningCounterId === c.counterId) {
                            setAssigningCounterId(null);
                            setAssignStaffValue("");
                          } else {
                            setAssigningCounterId(c.counterId);
                            setAssignStaffValue(activeStaff[0] ? String(activeStaff[0].staffId) : "");
                          }
                        }}
                      >
                        Assign
                      </button>
                    )}
                  </div>

                  {assigningCounterId === c.counterId && !c.isOccupied && (
                    <form
                      onSubmit={(e) => handleCounterAssign(e, c.counterId)}
                      style={{ display: "flex", gap: "6px", marginTop: "4px" }}
                    >
                      {activeStaff.length > 0 ? (
                        <select
                          className="adm-select"
                          style={{ height: "30px", fontSize: "12px", padding: "2px 6px", flex: 1 }}
                          value={assignStaffValue}
                          onChange={(e) => setAssignStaffValue(e.target.value)}
                          required
                        >
                          <option value="">Select Staff...</option>
                          {activeStaff.map((st) => (
                            <option key={st.staffId} value={st.staffId}>
                              {st.name} (#{st.staffId})
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="number"
                          min="1"
                          required
                          className="adm-input"
                          style={{ height: "30px", fontSize: "12px", padding: "2px 8px", flex: 1 }}
                          placeholder="Staff ID *"
                          value={assignStaffValue}
                          onChange={(e) => setAssignStaffValue(e.target.value)}
                        />
                      )}
                      <button
                        type="submit"
                        className="adm-btn adm-btn-primary adm-btn-sm"
                        disabled={busyCounterId === c.counterId}
                      >
                        Set
                      </button>
                    </form>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: STAFF */}
      {activeTab === "staff" && (
        <div>
          <form
            onSubmit={handleAddStaff}
            className="own-service-builder"
            style={{ marginBottom: "14px" }}
          >
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                gap: "10px",
                alignItems: "end",
              }}
            >
              <div className="adm-field">
                <label className="adm-label">
                  Full Name <span className="req">*</span>
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  className="adm-input"
                  placeholder="e.g. Ananya Roy"
                  value={staffFullnameInput}
                  onChange={(e) => setStaffFullnameInput(e.target.value)}
                />
              </div>

              <div className="adm-field">
                <label className="adm-label">
                  Email <span className="req">*</span>
                </label>
                <input
                  type="email"
                  required
                  className="adm-input"
                  placeholder="staff@example.com"
                  value={staffEmailInput}
                  onChange={(e) => setStaffEmailInput(e.target.value)}
                />
              </div>

              <div className="adm-field">
                <label className="adm-label">
                  Password <span className="req">*</span>
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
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
                <label className="adm-label">
                  Role <span className="req">*</span>
                </label>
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
                  placeholder="0.00"
                  value={staffSalaryInput}
                  onChange={(e) => setStaffSalaryInput(e.target.value)}
                />
              </div>

              <div className="adm-field" style={{ justifyContent: "flex-end" }}>
                <button
                  type="submit"
                  className="adm-btn adm-btn-primary"
                  style={{ height: "38px", whiteSpace: "nowrap" }}
                  disabled={isAddingStaff}
                >
                  {isAddingStaff ? "Adding..." : "+ Add Staff"}
                </button>
              </div>
            </div>
            <div style={{ fontSize: "11.5px", color: "var(--adm-text-muted)", marginTop: "6px" }}>
              Create a new staff login account and assign their role &amp; monthly salary for this shop.
            </div>
          </form>

          {staffError && (
            <div className="adm-alert adm-alert-danger" style={{ marginBottom: "12px" }}>
              <span>⚠️ {staffError}</span>
            </div>
          )}

          {isStaffLoading && staffList.length === 0 ? (
            <p style={{ margin: "12px 0", fontSize: "13px", color: "var(--adm-text-muted)" }}>
              Loading shop staff...
            </p>
          ) : staffList.length === 0 ? (
            <p style={{ margin: "12px 0", fontSize: "13px", color: "var(--adm-text-muted)" }}>
              No staff assigned to this shop yet. Add a user by their User ID above.
            </p>
          ) : (
            <div className="adm-table-wrap">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>Staff</th>
                    <th>Role ID</th>
                    <th>Salary</th>
                    <th>Status</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {staffList.map((st) => {
                    const isEditing = editingStaffId === st.staffId;
                    return (
                      <tr key={st.staffId}>
                        <td>
                          <strong>{st.name}</strong>
                          <div style={{ fontSize: "11px", color: "var(--adm-text-muted)" }}>
                            Staff #{st.staffId}
                            {st.userId ? ` • User #${st.userId}` : ""}
                            {st.email ? ` • ${st.email}` : ""}
                          </div>
                        </td>
                        <td>
                          {isEditing ? (
                            <input
                              type="number"
                              min="1"
                              className="adm-input"
                              style={{ height: "30px", width: "85px", fontSize: "12.5px" }}
                              value={editStaffForm.roleId}
                              onChange={(e) =>
                                setEditStaffForm((prev) => ({ ...prev, roleId: e.target.value }))
                              }
                            />
                          ) : (
                            <span>
                              {st.roleName} {st.roleId ? `(#${st.roleId})` : ""}
                            </span>
                          )}
                        </td>
                        <td>
                          {isEditing ? (
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              className="adm-input"
                              style={{ height: "30px", width: "100px", fontSize: "12.5px" }}
                              value={editStaffForm.salary}
                              onChange={(e) =>
                                setEditStaffForm((prev) => ({ ...prev, salary: e.target.value }))
                              }
                            />
                          ) : (
                            `₹${st.salary ?? "0.00"}`
                          )}
                        </td>
                        <td>
                          <span className={`adm-badge ${st.isActive ? "adm-badge-success" : "adm-badge-neutral"}`}>
                            {st.isActive ? "Active" : "Inactive"}
                          </span>
                        </td>
                        <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                          {isEditing ? (
                            <div style={{ display: "inline-flex", gap: "6px" }}>
                              <button
                                type="button"
                                className="adm-btn adm-btn-primary adm-btn-sm"
                                disabled={busyStaffId === st.staffId}
                                onClick={(e) => handleSaveStaffEdit(e, st.staffId)}
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                className="adm-btn adm-btn-secondary adm-btn-sm"
                                onClick={() => setEditingStaffId(null)}
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="own-action-menu-wrap">
                              <button
                                type="button"
                                className={`own-three-dot-btn ${openActionKey === `stf-${st.staffId}` ? "open" : ""}`}
                                aria-label="Staff actions"
                                aria-expanded={openActionKey === `stf-${st.staffId}`}
                                disabled={busyStaffId === st.staffId}
                                onClick={() =>
                                  setOpenActionKey((prev) =>
                                    prev === `stf-${st.staffId}` ? null : `stf-${st.staffId}`
                                  )
                                }
                              >
                                {busyStaffId === st.staffId ? "⋯" : "⋮"}
                              </button>
                              {openActionKey === `stf-${st.staffId}` && (
                                <div className="own-action-dropdown" role="menu">
                                  <button
                                    type="button"
                                    role="menuitem"
                                    className="own-action-item"
                                    onClick={() => {
                                      setOpenActionKey(null);
                                      setEditingStaffId(st.staffId);
                                      setEditStaffForm({
                                        roleId: String(st.roleId ?? 1),
                                        salary: String(st.salary ?? "0.00"),
                                      });
                                    }}
                                  >
                                    ✏️ Edit
                                  </button>
                                  <button
                                    type="button"
                                    role="menuitem"
                                    className={`own-action-item ${st.isActive ? "danger" : "primary"}`}
                                    disabled={busyStaffId === st.staffId}
                                    onClick={() => {
                                      setOpenActionKey(null);
                                      handleToggleStaffActive(st);
                                    }}
                                  >
                                    {st.isActive ? "🚫 Deactivate" : "✅ Activate"}
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* POPUP MODAL: ADD SERVICE */}
      {showServiceModal && (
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
                    background: "rgba(37, 99, 235, 0.12)",
                    color: "#2563eb",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: "18px",
                    flexShrink: 0,
                  }}
                >
                  🛠️
                </div>
                <div>
                  <h3 className="adm-modal-title">Add New Service</h3>
                  <p className="adm-modal-subtitle">
                    Add service name, duration, price, and optional photo or video.
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="adm-modal-close"
                onClick={() => setShowServiceModal(false)}
                aria-label="Close"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleAddService}>
              <div className="adm-modal-body" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              <div className="own-service-builder-grid">
                <div className="adm-field">
                  <label className="adm-label">
                    Service Name <span className="req">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    className="adm-input"
                    placeholder="e.g. General Checkup, Haircut, Consultation"
                    value={srvName}
                    onChange={(e) => setSrvName(e.target.value)}
                  />
                </div>
                <div className="adm-field">
                  <label className="adm-label">
                    Time Needed (mins) <span className="req">*</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="480"
                    required
                    className="adm-input"
                    placeholder="15"
                    value={srvMins}
                    onChange={(e) => setSrvMins(e.target.value)}
                  />
                </div>
                <div className="adm-field">
                  <label className="adm-label">Price (₹, 0 = Free)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    className="adm-input"
                    placeholder="0"
                    value={srvPrice}
                    onChange={(e) => setSrvPrice(e.target.value)}
                  />
                </div>
              </div>

              <div className="adm-field">
                <label className="adm-label">Short Description (Optional)</label>
                <input
                  type="text"
                  className="adm-input"
                  placeholder="e.g. Includes consultation, basic checkup & prescription..."
                  value={srvDesc}
                  onChange={(e) => setSrvDesc(e.target.value)}
                />
              </div>

              <div className="own-duration-pills">
                <span style={{ fontSize: "11.5px", color: "var(--adm-text-muted)", fontWeight: 600 }}>
                  Quick time:
                </span>
                {DURATION_PRESETS.map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    className={`own-chip-btn ${Number(srvMins) === mins ? "active" : ""}`}
                    onClick={() => setSrvMins(String(mins))}
                  >
                    {mins} min
                  </button>
                ))}
              </div>

              <MediaUploaderStrip
                shopId={shopId}
                folderSuffix="services"
                media={srvMedia}
                onChange={setSrvMedia}
                title="Service Photo or Video (Optional)"
                subtitle="Upload a photo or video showing this service."
                compact
              />

              </div>
              <div className="adm-modal-footer">
                <button
                  type="button"
                  className="adm-btn adm-btn-secondary"
                  onClick={() => setShowServiceModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="adm-btn adm-btn-primary"
                  disabled={isAddingService}
                >
                  {isAddingService ? "Adding..." : "+ Add Service"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* POPUP MODAL: ADD COUNTER */}
      {showCounterModal && (
        <div className="adm-modal-backdrop">
          <div
            className="adm-modal-dialog adm-modal-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="adm-modal-header">
              <div className="own-modal-title-wrap">
                <div
                  style={{
                    width: "38px",
                    height: "38px",
                    borderRadius: "10px",
                    background: "rgba(16, 185, 129, 0.12)",
                    color: "#059669",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: "18px",
                    flexShrink: 0,
                  }}
                >
                  🖥️
                </div>
                <div>
                  <h3 className="adm-modal-title">Add New Counter</h3>
                  <p className="adm-modal-subtitle">
                    Create a service counter and optionally assign a staff member.
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="adm-modal-close"
                onClick={() => setShowCounterModal(false)}
                aria-label="Close"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleAddCounter}>
              <div className="adm-modal-body" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              <div className="adm-field">
                <label className="adm-label">
                  Counter Name <span className="req">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  className="adm-input"
                  placeholder="e.g. Counter #1, Desk #02"
                  value={ctrName}
                  onChange={(e) => setCtrName(e.target.value)}
                />
              </div>

              <div className="adm-field">
                <label className="adm-label">Initial Status</label>
                <select
                  className="adm-select"
                  value={ctrStatus}
                  onChange={(e) => setCtrStatus(e.target.value)}
                >
                  <option value="OPEN">OPEN</option>
                  <option value="CLOSED">CLOSED</option>
                </select>
              </div>

              <div className="adm-field">
                <label className="adm-label">Assign Staff (Optional)</label>
                {activeStaff.length > 0 ? (
                  <select
                    className="adm-select"
                    value={ctrStaffId}
                    onChange={(e) => setCtrStaffId(e.target.value)}
                  >
                    <option value="">Unassigned Staff</option>
                    {activeStaff.map((st) => (
                      <option key={st.staffId} value={st.staffId}>
                        {st.name} (Staff #{st.staffId})
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="number"
                    min="1"
                    className="adm-input"
                    placeholder="Staff ID (opt)"
                    value={ctrStaffId}
                    onChange={(e) => setCtrStaffId(e.target.value)}
                  />
                )}
              </div>

              </div>
              <div className="adm-modal-footer">
                <button
                  type="button"
                  className="adm-btn adm-btn-secondary"
                  onClick={() => setShowCounterModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="adm-btn adm-btn-primary"
                  disabled={isAddingCounter}
                >
                  {isAddingCounter ? "Creating..." : "+ Add Counter"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
