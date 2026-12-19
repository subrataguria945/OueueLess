import { useState, useEffect } from "react";
import { useNavigate } from "react-router";
import { useOwner } from "../useOwner";
import { QueueLessLoader } from "../../components/QueueLessLoader";

const DEFAULT_ROLE_OPTIONS = [
  { id: "1", label: "Manager" },
  { id: "2", label: "Counter Staff" },
  { id: "3", label: "Specialist" },
  { id: "4", label: "Receptionist" },
];

function formatRoleLabel(st) {
  if (st?.roleName) {
    const raw = String(st.roleName).trim();
    return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
  }
  const match = DEFAULT_ROLE_OPTIONS.find((r) => r.id === String(st?.roleId));
  return match ? match.label : "Staff";
}

function getRoleBadgeClass(roleName) {
  const upper = String(roleName || "").toUpperCase();
  if (upper.includes("MANAGER")) return "manager";
  if (upper.includes("SPECIALIST") || upper.includes("DOCTOR")) return "specialist";
  if (upper.includes("RECEPTION")) return "receptionist";
  return "";
}

function getInitials(name) {
  const parts = String(name || "ST")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "ST";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function OwnerStaffPage() {
  const navigate = useNavigate();
  const {
    shops,
    isShopsLoading,
    staffByShop,
    isStaffLoading,
    staffError,
    fetchOwnerShops,
    fetchShopStaff,
    addShopStaff,
    updateShopStaff,
  } = useOwner();

  const [selectedShopId, setSelectedShopId] = useState("");
  const [showAddModal, setShowAddModal] = useState(false);
  const [staffFullname, setStaffFullname] = useState("");
  const [staffEmail, setStaffEmail] = useState("");
  const [staffPassword, setStaffPassword] = useState("");
  const [showStaffPassword, setShowStaffPassword] = useState(false);
  const [staffPhone, setStaffPhone] = useState("");
  const [staffAddress, setStaffAddress] = useState("");
  const [roleId, setRoleId] = useState("1");
  const [salary, setSalary] = useState("0");
  const [addError, setAddError] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [editingStaffId, setEditingStaffId] = useState(null);
  const [editForm, setEditForm] = useState({ roleId: "1", salary: "0" });
  const [busyStaffId, setBusyStaffId] = useState(null);
  const [selectedStaffDetail, setSelectedStaffDetail] = useState(null);

  useEffect(() => {
    fetchOwnerShops({ silent: true });
  }, [fetchOwnerShops]);

  const effectiveShopId = selectedShopId || (shops[0]?.id ? String(shops[0].id) : "");

  useEffect(() => {
    if (effectiveShopId) {
      fetchShopStaff(effectiveShopId, { silent: false });
    }
  }, [effectiveShopId, fetchShopStaff]);

  const staffList = effectiveShopId ? staffByShop[String(effectiveShopId)] || [] : [];
  const roleOptions = (() => {
    const map = new Map(DEFAULT_ROLE_OPTIONS.map((r) => [r.id, r.label]));
    staffList.forEach((st) => {
      if (st?.roleId && st?.roleName) {
        map.set(String(st.roleId), formatRoleLabel(st));
      }
    });
    return Array.from(map.entries()).map(([id, label]) => ({ id, label }));
  })();
  const activeCount = staffList.filter((s) => s.isActive).length;
  const inactiveCount = staffList.length - activeCount;
  const totalMonthlyPayroll = staffList
    .filter((s) => s.isActive)
    .reduce((sum, s) => sum + (Number(s.salary) || 0), 0);

  const filteredStaff = staffList.filter((st) => {
    if (statusFilter === "active" && !st.isActive) return false;
    if (statusFilter === "inactive" && st.isActive) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      String(st.name || "").toLowerCase().includes(q) ||
      String(st.email || "").toLowerCase().includes(q) ||
      String(st.staffId || "").includes(q) ||
      String(st.userId || "").includes(q)
    );
  });

  useEffect(() => {
    if (!showAddModal) return;
    const handleEsc = (e) => {
      if (e.key === "Escape") setShowAddModal(false);
    };
    document.addEventListener("keydown", handleEsc);
    return () => document.removeEventListener("keydown", handleEsc);
  }, [showAddModal]);

  const handleAddStaff = async (e) => {
    e.preventDefault();
    if (!effectiveShopId) return;
    setAddError("");
    setIsAdding(true);
    const res = await addShopStaff(effectiveShopId, {
      fullname: staffFullname,
      email: staffEmail,
      password: staffPassword,
      phone: staffPhone,
      address: staffAddress,
      roleId,
      salary,
    });
    setIsAdding(false);
    if (res?.ok) {
      setStaffFullname("");
      setStaffEmail("");
      setStaffPassword("");
      setShowStaffPassword(false);
      setStaffPhone("");
      setStaffAddress("");
      setRoleId("1");
      setSalary("0");
      setShowAddModal(false);
    } else if (res?.error) {
      setAddError(res.error);
    }
  };

  const handleSaveEdit = async (e, staffId) => {
    e.preventDefault();
    if (!effectiveShopId) return;
    setBusyStaffId(staffId);
    const res = await updateShopStaff(effectiveShopId, staffId, {
      roleId: editForm.roleId,
      salary: editForm.salary,
    });
    setBusyStaffId(null);
    if (res?.ok) {
      setEditingStaffId(null);
    }
  };

  return (
    <div className="adm-page-body">
      {/* Hero Header */}
      <div className="own-shop-hero" style={{ marginBottom: "18px" }}>
        <div className="own-shop-hero-top">
          <div className="own-shop-hero-brand">
            <div className="own-shop-hero-icon" aria-hidden="true">
              👥
            </div>
            <div>
              <h1 className="adm-page-title" style={{ margin: 0 }}>
                Team &amp; Staff Management
              </h1>
              <p className="adm-page-desc" style={{ margin: "3px 0 0" }}>
                Add team members to your shops, assign roles &amp; salaries, and manage active access.
              </p>
            </div>
          </div>

          {shops.length > 0 && (
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <select
                className="adm-select"
                style={{ minWidth: "230px" }}
                aria-label="Select Shop"
                value={effectiveShopId}
                onChange={(e) => {
                  setSelectedShopId(e.target.value);
                  setEditingStaffId(null);
                }}
              >
                {shops.map((s) => (
                  <option key={s.id} value={String(s.id)}>
                    🏪 {s.name} {s.city ? `(${s.city})` : ""}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {!isShopsLoading && shops.length === 0 ? (
        <div className="adm-card" style={{ padding: "52px 20px", textAlign: "center" }}>
          <div style={{ fontSize: "40px", marginBottom: "8px" }}>🏪</div>
          <h2 style={{ margin: "0 0 6px", fontSize: "18px", color: "var(--adm-text)" }}>
            No Shops Yet
          </h2>
          <p style={{ margin: "0 auto 16px", maxWidth: "420px", fontSize: "13px", color: "var(--adm-text-muted)" }}>
            Create your first shop before adding staff members to it.
          </p>
          <button
            type="button"
            className="adm-btn adm-btn-primary"
            onClick={() => navigate("/owner/shops/new")}
          >
            + Add New Shop
          </button>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
          {/* KPI Row */}
          <div className="own-staff-kpis">
            <div className="adm-kpi-card own-staff-kpi">
              <div className="own-staff-kpi-icon">👥</div>
              <div>
                <div className="adm-kpi-label">Total Team</div>
                <div className="adm-kpi-value">{staffList.length}</div>
              </div>
            </div>
            <div className="adm-kpi-card own-staff-kpi">
              <div className="own-staff-kpi-icon green">✅</div>
              <div>
                <div className="adm-kpi-label">Active Staff</div>
                <div className="adm-kpi-value" style={{ color: "#059669" }}>
                  {activeCount}
                </div>
              </div>
            </div>
            <div className="adm-kpi-card own-staff-kpi">
              <div className="own-staff-kpi-icon slate">⏸️</div>
              <div>
                <div className="adm-kpi-label">Inactive</div>
                <div className="adm-kpi-value" style={{ color: "var(--adm-text-muted)" }}>
                  {inactiveCount}
                </div>
              </div>
            </div>
            <div className="adm-kpi-card own-staff-kpi">
              <div className="own-staff-kpi-icon amber">💰</div>
              <div>
                <div className="adm-kpi-label">Monthly Payroll</div>
                <div className="adm-kpi-value">
                  ₹{totalMonthlyPayroll.toLocaleString("en-IN")}
                </div>
              </div>
            </div>
          </div>

          {/* Team Members Card */}
          <div className="adm-card own-form-card">
            <div className="own-staff-toolbar">
              <div className="own-staff-filters">
                {[
                  { id: "all", label: `All (${staffList.length})` },
                  { id: "active", label: `Active (${activeCount})` },
                  { id: "inactive", label: `Inactive (${inactiveCount})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    className={`own-staff-filter-btn ${statusFilter === tab.id ? "active" : ""}`}
                    onClick={() => setStatusFilter(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                <input
                  type="text"
                  className="adm-input"
                  style={{ width: "240px", height: "36px" }}
                  placeholder="🔍 Search by name, email, or ID..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                <button
                  type="button"
                  className="adm-btn adm-btn-primary adm-btn-sm"
                  style={{ height: "36px", whiteSpace: "nowrap" }}
                  onClick={() => {
                    setAddError("");
                    setShowAddModal(true);
                  }}
                >
                  + Add Staff
                </button>
              </div>
            </div>

            {staffError && (
              <div className="adm-alert adm-alert-danger">
                <span>⚠️ {staffError}</span>
              </div>
            )}

            {isStaffLoading && staffList.length === 0 ? (
              <QueueLessLoader compact title="Loading shop team..." />
            ) : filteredStaff.length === 0 ? (
              <div className="own-empty-note" style={{ textAlign: "center", padding: "28px 16px" }}>
                {staffList.length === 0
                  ? "No staff members assigned to this shop yet. Add a team member using their User ID above."
                  : "No staff members match this filter."}
              </div>
            ) : (
              <div className="own-staff-grid">
                {filteredStaff.map((st) => {
                  const isEditing = editingStaffId === st.staffId;
                  const roleLabel = formatRoleLabel(st);
                  const roleBadgeClass = getRoleBadgeClass(st.roleName);
                  return (
                    <div
                      key={st.staffId}
                      className={`own-staff-card ${st.isActive ? "" : "is-inactive"}`}
                      style={{ cursor: isEditing ? "default" : "pointer" }}
                      onClick={() => {
                        if (!isEditing) setSelectedStaffDetail(st);
                      }}
                    >
                      <div className="own-staff-card-top">
                        <div className="own-staff-identity">
                          <div className={`own-staff-avatar ${st.isActive ? "" : "inactive"}`}>
                            {getInitials(st.name)}
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <strong
                              style={{
                                display: "block",
                                fontSize: "14.5px",
                                color: "var(--adm-text)",
                                whiteSpace: "nowrap",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                              }}
                            >
                              {st.name}
                            </strong>
                            <div style={{ fontSize: "12px", color: "var(--adm-text-muted)" }}>
                              Staff #{st.staffId}
                              {st.userId ? ` • User #${st.userId}` : ""}
                            </div>
                            {st.email && (
                              <div
                                style={{
                                  fontSize: "11.5px",
                                  color: "var(--adm-text-muted)",
                                  whiteSpace: "nowrap",
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                }}
                              >
                                {st.email}
                              </div>
                            )}
                            {st.phone && st.phone !== "—" && (
                              <div style={{ fontSize: "11.5px", color: "var(--adm-text-muted)" }}>
                                📞 {st.phone}
                              </div>
                            )}
                          </div>
                        </div>

                        <span
                          className={`adm-badge ${
                            st.isActive ? "adm-badge-success" : "adm-badge-neutral"
                          }`}
                        >
                          {st.isActive ? "Active" : "Inactive"}
                        </span>
                      </div>

                      {isEditing ? (
                        <form
                          onSubmit={(e) => handleSaveEdit(e, st.staffId)}
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: "8px",
                            padding: "10px",
                            borderRadius: "10px",
                            background: "var(--adm-surface-subtle)",
                            border: "1px solid var(--adm-border)",
                          }}
                        >
                          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
                            <div>
                              <label className="adm-label" style={{ fontSize: "11px" }}>
                                Role
                              </label>
                              <select
                                className="adm-select"
                                style={{ height: "32px", fontSize: "12.5px" }}
                                value={editForm.roleId}
                                onChange={(e) =>
                                  setEditForm((prev) => ({ ...prev, roleId: e.target.value }))
                                }
                              >
                                {roleOptions.map((r) => (
                                  <option key={r.id} value={r.id}>
                                    {r.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="adm-label" style={{ fontSize: "11px" }}>
                                Salary (₹)
                              </label>
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                className="adm-input"
                                style={{ height: "32px", fontSize: "12.5px" }}
                                value={editForm.salary}
                                onChange={(e) =>
                                  setEditForm((prev) => ({ ...prev, salary: e.target.value }))
                                }
                              />
                            </div>
                          </div>
                          <div style={{ display: "flex", justifyContent: "flex-end", gap: "6px" }}>
                            <button
                              type="button"
                              className="adm-btn adm-btn-secondary adm-btn-sm"
                              onClick={() => setEditingStaffId(null)}
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              className="adm-btn adm-btn-primary adm-btn-sm"
                              disabled={busyStaffId === st.staffId}
                            >
                              {busyStaffId === st.staffId ? "Saving..." : "Save"}
                            </button>
                          </div>
                        </form>
                      ) : (
                        <>
                          <div className="own-staff-meta-row">
                            <span className={`own-role-pill ${roleBadgeClass}`}>
                              {roleLabel}
                            </span>
                            <strong style={{ fontSize: "13px", color: "var(--adm-text)" }}>
                              ₹{Number(st.salary || 0).toLocaleString("en-IN")}
                              <span style={{ fontSize: "11px", fontWeight: 500, color: "var(--adm-text-muted)" }}>
                                {" "}
                                / mo
                              </span>
                            </strong>
                          </div>

                          <div style={{ fontSize: "12px", color: "var(--adm-text-muted)" }}>
                            🖥️ Counter:{" "}
                            <strong style={{ color: "var(--adm-text)" }}>
                              {st.currentCounterName || "Not assigned"}
                            </strong>
                          </div>

                          <div
                            className="own-staff-card-actions"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              className="adm-btn adm-btn-secondary adm-btn-sm"
                              onClick={() => {
                                setEditingStaffId(st.staffId);
                                setEditForm({
                                  roleId: String(st.roleId || 1),
                                  salary: String(st.salary ?? "0"),
                                });
                              }}
                            >
                              Edit Role &amp; Salary
                            </button>
                            <button
                              type="button"
                              className="adm-btn adm-btn-secondary adm-btn-sm"
                              style={{ color: st.isActive ? "#dc2626" : "#059669" }}
                              disabled={busyStaffId === st.staffId}
                              onClick={async () => {
                                setBusyStaffId(st.staffId);
                                await updateShopStaff(effectiveShopId, st.staffId, {
                                  isActive: !st.isActive,
                                });
                                setBusyStaffId(null);
                              }}
                            >
                              {st.isActive ? "Deactivate" : "Activate"}
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add Staff Popup Modal */}
      {showAddModal && (
        <div
          className="own-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-staff-modal-title"
        >
          <div className="own-modal-card">
            <div className="own-modal-head">
              <div className="own-card-title-row">
                <span className="own-step-badge">👥</span>
                <div>
                  <h2 id="add-staff-modal-title" className="own-section-title" style={{ fontSize: "16px", margin: 0 }}>
                    Add New Staff Member
                  </h2>
                  <p style={{ margin: "3px 0 0", fontSize: "12.5px", color: "var(--adm-text-muted)" }}>
                    Create a staff login account and assign their role &amp; salary.
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="own-modal-close"
                aria-label="Close popup"
                onClick={() => setShowAddModal(false)}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddStaff}>
              <div className="own-modal-body">
                {addError && (
                  <div className="adm-alert adm-alert-danger" role="alert">
                    <span>⚠️ {addError}</span>
                  </div>
                )}

                <div className="own-modal-grid">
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
                      value={staffFullname}
                      onChange={(e) => setStaffFullname(e.target.value)}
                    />
                  </div>

                  <div className="adm-field">
                    <label className="adm-label">
                      Email Address <span className="req">*</span>
                    </label>
                    <input
                      type="email"
                      required
                      className="adm-input"
                      placeholder="staff@example.com"
                      value={staffEmail}
                      onChange={(e) => setStaffEmail(e.target.value)}
                    />
                  </div>

                  <div className="adm-field">
                    <label className="adm-label">
                      Password <span className="req">*</span>
                    </label>
                    <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
                      <input
                        type={showStaffPassword ? "text" : "password"}
                        required
                        minLength={8}
                        className="adm-input"
                        style={{ paddingRight: "54px" }}
                        placeholder="Min 8 characters"
                        value={staffPassword}
                        onChange={(e) => setStaffPassword(e.target.value)}
                      />
                      <button
                        type="button"
                        onClick={() => setShowStaffPassword((p) => !p)}
                        style={{
                          position: "absolute",
                          right: "10px",
                          border: "none",
                          background: "transparent",
                          color: "var(--adm-accent, #2563eb)",
                          fontSize: "11.5px",
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {showStaffPassword ? "Hide" : "Show"}
                      </button>
                    </div>
                  </div>

                  <div className="adm-field">
                    <label className="adm-label">Phone Number</label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      className="adm-input"
                      placeholder="10-digit mobile"
                      value={staffPhone}
                      onChange={(e) => setStaffPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                    />
                  </div>

                  <div className="adm-field">
                    <label className="adm-label">
                      Role <span className="req">*</span>
                    </label>
                    <select
                      className="adm-select"
                      value={roleId}
                      onChange={(e) => setRoleId(e.target.value)}
                    >
                      {roleOptions.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.label}
                        </option>
                      ))}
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
                      value={salary}
                      onChange={(e) => setSalary(e.target.value)}
                    />
                  </div>
                </div>

                <div className="adm-field">
                  <label className="adm-label">Address (Optional)</label>
                  <input
                    type="text"
                    className="adm-input"
                    placeholder="City or street address"
                    value={staffAddress}
                    onChange={(e) => setStaffAddress(e.target.value)}
                  />
                </div>
              </div>

              <div className="own-modal-footer">
                <button
                  type="button"
                  className="adm-btn adm-btn-secondary"
                  onClick={() => setShowAddModal(false)}
                  disabled={isAdding}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="adm-btn adm-btn-primary"
                  disabled={isAdding || !effectiveShopId}
                >
                  {isAdding ? "Creating & Adding..." : "+ Create & Add Staff"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* POPUP MODAL: STAFF DETAILS */}
      {selectedStaffDetail && (
        <div className="adm-modal-backdrop">
          <div
            className="adm-modal-dialog adm-modal-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="adm-modal-header">
              <div className="own-modal-title-wrap">
                <div
                  className={`own-staff-avatar ${selectedStaffDetail.isActive ? "" : "inactive"}`}
                  style={{ width: "44px", height: "44px", fontSize: "16px" }}
                >
                  {selectedStaffDetail.profileImage ? (
                    <img
                      src={selectedStaffDetail.profileImage}
                      alt={selectedStaffDetail.name}
                      style={{ width: "100%", height: "100%", borderRadius: "50%", objectFit: "cover" }}
                    />
                  ) : (
                    getInitials(selectedStaffDetail.name)
                  )}
                </div>
                <div>
                  <h3 className="adm-modal-title">{selectedStaffDetail.name}</h3>
                  <p className="adm-modal-subtitle">
                    Staff #{selectedStaffDetail.staffId}
                    {selectedStaffDetail.userId ? ` • User #${selectedStaffDetail.userId}` : ""}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="adm-modal-close"
                onClick={() => setSelectedStaffDetail(null)}
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            <div className="adm-modal-body" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
                <span className={`own-role-pill ${getRoleBadgeClass(selectedStaffDetail.roleName)}`}>
                  {formatRoleLabel(selectedStaffDetail)}
                </span>
                <span
                  className={`adm-badge ${
                    selectedStaffDetail.isActive ? "adm-badge-success" : "adm-badge-neutral"
                  }`}
                >
                  {selectedStaffDetail.isActive ? "● Active" : "● Inactive"}
                </span>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: "12px",
                  padding: "14px",
                  borderRadius: "12px",
                  background: "var(--adm-surface-subtle)",
                  border: "1px solid var(--adm-border)",
                  fontSize: "13px",
                }}
              >
                <div>
                  <span style={{ display: "block", fontSize: "11px", color: "var(--adm-text-muted)" }}>Email</span>
                  <strong style={{ color: "var(--adm-text)", wordBreak: "break-word" }}>
                    {selectedStaffDetail.email || "—"}
                  </strong>
                </div>
                <div>
                  <span style={{ display: "block", fontSize: "11px", color: "var(--adm-text-muted)" }}>Phone</span>
                  <strong style={{ color: "var(--adm-text)" }}>
                    {selectedStaffDetail.phone || "—"}
                  </strong>
                </div>
                <div>
                  <span style={{ display: "block", fontSize: "11px", color: "var(--adm-text-muted)" }}>Monthly Salary</span>
                  <strong style={{ color: "var(--adm-text)" }}>
                    ₹{Number(selectedStaffDetail.salary || 0).toLocaleString("en-IN")} / mo
                  </strong>
                </div>
                <div>
                  <span style={{ display: "block", fontSize: "11px", color: "var(--adm-text-muted)" }}>Assigned Counter</span>
                  <strong style={{ color: "var(--adm-text)" }}>
                    {selectedStaffDetail.currentCounterName || "Not assigned"}
                  </strong>
                </div>
                {selectedStaffDetail.specialty && (
                  <div>
                    <span style={{ display: "block", fontSize: "11px", color: "var(--adm-text-muted)" }}>Specialty</span>
                    <strong style={{ color: "var(--adm-text)" }}>{selectedStaffDetail.specialty}</strong>
                  </div>
                )}
                {selectedStaffDetail.experienceYears !== null &&
                  selectedStaffDetail.experienceYears !== undefined && (
                    <div>
                      <span style={{ display: "block", fontSize: "11px", color: "var(--adm-text-muted)" }}>Experience</span>
                      <strong style={{ color: "var(--adm-text)" }}>
                        {selectedStaffDetail.experienceYears} years
                      </strong>
                    </div>
                  )}
              </div>

              {selectedStaffDetail.bio && (
                <div
                  style={{
                    padding: "12px",
                    borderRadius: "10px",
                    background: "var(--adm-surface-subtle)",
                    border: "1px solid var(--adm-border)",
                    fontSize: "12.5px",
                    color: "var(--adm-text-secondary)",
                  }}
                >
                  <strong style={{ display: "block", marginBottom: "4px", color: "var(--adm-text)" }}>
                    Bio / Notes
                  </strong>
                  {selectedStaffDetail.bio}
                </div>
              )}
            </div>

            <div className="adm-modal-footer">
              <button
                type="button"
                className="adm-btn adm-btn-secondary"
                onClick={() => {
                  const target = selectedStaffDetail;
                  setSelectedStaffDetail(null);
                  setEditingStaffId(target.staffId);
                  setEditForm({
                    roleId: String(target.roleId ?? 1),
                    salary: String(target.salary ?? "0.00"),
                  });
                }}
              >
                ✏️ Edit Role &amp; Salary
              </button>
              <button
                type="button"
                className="adm-btn adm-btn-secondary"
                style={{ color: selectedStaffDetail.isActive ? "#dc2626" : "#059669" }}
                disabled={busyStaffId === selectedStaffDetail.staffId}
                onClick={async () => {
                  const target = selectedStaffDetail;
                  setSelectedStaffDetail(null);
                  setBusyStaffId(target.staffId);
                  await updateShopStaff(effectiveShopId, target.staffId, {
                    isActive: !target.isActive,
                  });
                  setBusyStaffId(null);
                }}
              >
                {selectedStaffDetail.isActive ? "Deactivate" : "Activate"}
              </button>
              <button
                type="button"
                className="adm-btn adm-btn-primary"
                onClick={() => setSelectedStaffDetail(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
