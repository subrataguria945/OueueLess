import { useState, useEffect } from "react";
import { useOwner } from "../useOwner";

/**
 * Unified Owner Shop Operations card for managing Services, Counters, and Staff
 * via GET/POST/PATCH /shops/{shop_id}/services, /counters, and /staff.
 */
export function OwnerShopOperationsPanel({ shopId }) {
  const {
    servicesByShop,
    countersByShop,
    staffByShop,
    isCountersLoading,
    countersError,
    isStaffLoading,
    staffError,
    fetchShopServices,
    fetchShopCounters,
    fetchShopStaff,
    createShopService,
    updateShopService,
    createShopCounter,
    updateShopCounter,
    addShopStaff,
    updateShopStaff,
  } = useOwner();

  const [activeTab, setActiveTab] = useState("services");

  // Service forms
  const [srvName, setSrvName] = useState("");
  const [srvMins, setSrvMins] = useState("15");
  const [srvPrice, setSrvPrice] = useState("0.00");
  const [isAddingService, setIsAddingService] = useState(false);
  const [editingServiceId, setEditingServiceId] = useState(null);
  const [editServiceForm, setEditServiceForm] = useState({ name: "", mins: "15", price: "0.00" });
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
  const [staffUserIdInput, setStaffUserIdInput] = useState("");
  const [staffRoleIdInput, setStaffRoleIdInput] = useState("1");
  const [staffSalaryInput, setStaffSalaryInput] = useState("0.00");
  const [isAddingStaff, setIsAddingStaff] = useState(false);
  const [editingStaffId, setEditingStaffId] = useState(null);
  const [editStaffForm, setEditStaffForm] = useState({ roleId: "1", salary: "0.00" });
  const [busyStaffId, setBusyStaffId] = useState(null);

  useEffect(() => {
    if (!shopId) return;
    fetchShopServices(shopId);
    fetchShopCounters(shopId, { silent: false });
    fetchShopStaff(shopId, { silent: false });
  }, [shopId, fetchShopServices, fetchShopCounters, fetchShopStaff]);

  const services = servicesByShop[String(shopId)] || [];
  const counters = countersByShop[String(shopId)] || [];
  const staffList = staffByShop[String(shopId)] || [];
  const activeStaff = staffList.filter((s) => s.isActive);

  const handleAddService = async (e) => {
    e.preventDefault();
    setIsAddingService(true);
    const res = await createShopService(shopId, {
      serviceName: srvName,
      estimatedTimeMin: srvMins,
      price: srvPrice,
    });
    setIsAddingService(false);
    if (res?.ok) {
      setSrvName("");
      setSrvMins("15");
      setSrvPrice("0.00");
    }
  };

  const handleSaveServiceEdit = async (e, serviceId) => {
    e.preventDefault();
    setBusyServiceId(serviceId);
    const res = await updateShopService(shopId, serviceId, {
      serviceName: editServiceForm.name,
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
      staffUserId: staffUserIdInput,
      roleId: staffRoleIdInput,
      salary: staffSalaryInput,
    });
    setIsAddingStaff(false);
    if (res?.ok) {
      setStaffUserIdInput("");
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
            Add or update outlet services, counter desks, and assigned staff directly.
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
        <div>
          <form
            onSubmit={handleAddService}
            style={{
              display: "flex",
              gap: "8px",
              flexWrap: "wrap",
              alignItems: "center",
              padding: "12px",
              borderRadius: "10px",
              background: "var(--adm-surface-subtle)",
              border: "1px solid var(--adm-border)",
              marginBottom: "14px",
            }}
          >
            <input
              type="text"
              required
              className="adm-input"
              style={{ flex: "2 1 180px", height: "36px" }}
              placeholder="Service Name * (e.g. General Checkup)"
              value={srvName}
              onChange={(e) => setSrvName(e.target.value)}
            />
            <input
              type="number"
              min="1"
              required
              className="adm-input"
              style={{ width: "130px", height: "36px" }}
              placeholder="Time (mins) *"
              value={srvMins}
              onChange={(e) => setSrvMins(e.target.value)}
            />
            <input
              type="number"
              min="0"
              step="0.01"
              className="adm-input"
              style={{ width: "120px", height: "36px" }}
              placeholder="Price (₹)"
              value={srvPrice}
              onChange={(e) => setSrvPrice(e.target.value)}
            />
            <button
              type="submit"
              className="adm-btn adm-btn-primary adm-btn-sm"
              style={{ height: "36px" }}
              disabled={isAddingService}
            >
              {isAddingService ? "Adding..." : "+ Add Service"}
            </button>
          </form>

          {services.length === 0 ? (
            <p style={{ margin: "12px 0", fontSize: "13px", color: "var(--adm-text-muted)" }}>
              No services configured for this shop yet. Add one above.
            </p>
          ) : (
            <div className="adm-table-wrap">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>Service</th>
                    <th>Est. Time</th>
                    <th>Price</th>
                    <th>Status</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {services.map((srv) => {
                    const isEditing = editingServiceId === srv.serviceId;
                    return (
                      <tr key={srv.serviceId}>
                        <td>
                          {isEditing ? (
                            <input
                              type="text"
                              className="adm-input"
                              style={{ height: "30px", fontSize: "12.5px" }}
                              value={editServiceForm.name}
                              onChange={(e) =>
                                setEditServiceForm((prev) => ({ ...prev, name: e.target.value }))
                              }
                            />
                          ) : (
                            <>
                              <strong>{srv.name}</strong>
                              <div style={{ fontSize: "11px", color: "var(--adm-text-muted)" }}>
                                ID #{srv.serviceId}
                              </div>
                            </>
                          )}
                        </td>
                        <td>
                          {isEditing ? (
                            <input
                              type="number"
                              min="1"
                              className="adm-input"
                              style={{ height: "30px", width: "90px", fontSize: "12.5px" }}
                              value={editServiceForm.mins}
                              onChange={(e) =>
                                setEditServiceForm((prev) => ({ ...prev, mins: e.target.value }))
                              }
                            />
                          ) : (
                            `${srv.estimatedTimeMin ?? 15} mins`
                          )}
                        </td>
                        <td>
                          {isEditing ? (
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              className="adm-input"
                              style={{ height: "30px", width: "95px", fontSize: "12.5px" }}
                              value={editServiceForm.price}
                              onChange={(e) =>
                                setEditServiceForm((prev) => ({ ...prev, price: e.target.value }))
                              }
                            />
                          ) : (
                            `₹${srv.price ?? "0.00"}`
                          )}
                        </td>
                        <td>
                          <span className={`adm-badge ${srv.isActive ? "adm-badge-success" : "adm-badge-neutral"}`}>
                            {srv.isActive ? "Active" : "Inactive"}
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
                            <div style={{ display: "inline-flex", gap: "6px" }}>
                              <button
                                type="button"
                                className="adm-btn adm-btn-secondary adm-btn-sm"
                                onClick={() => {
                                  setEditingServiceId(srv.serviceId);
                                  setEditServiceForm({
                                    name: srv.name,
                                    mins: String(srv.estimatedTimeMin ?? 15),
                                    price: String(srv.price ?? "0.00"),
                                  });
                                }}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="adm-btn adm-btn-secondary adm-btn-sm"
                                style={{ color: srv.isActive ? "#dc2626" : "#059669" }}
                                disabled={busyServiceId === srv.serviceId}
                                onClick={() => handleToggleServiceActive(srv)}
                              >
                                {srv.isActive ? "Disable" : "Enable"}
                              </button>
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

      {/* TAB 2: COUNTERS */}
      {activeTab === "counters" && (
        <div>
          <form
            onSubmit={handleAddCounter}
            style={{
              display: "flex",
              gap: "8px",
              flexWrap: "wrap",
              alignItems: "center",
              padding: "12px",
              borderRadius: "10px",
              background: "var(--adm-surface-subtle)",
              border: "1px solid var(--adm-border)",
              marginBottom: "14px",
            }}
          >
            <input
              type="text"
              required
              maxLength={100}
              className="adm-input"
              style={{ flex: "2 1 180px", height: "36px" }}
              placeholder="Counter Name * (e.g. Desk #02)"
              value={ctrName}
              onChange={(e) => setCtrName(e.target.value)}
            />
            <select
              className="adm-select"
              style={{ width: "130px", height: "36px" }}
              value={ctrStatus}
              onChange={(e) => setCtrStatus(e.target.value)}
            >
              <option value="OPEN">OPEN</option>
              <option value="CLOSED">CLOSED</option>
            </select>
            {activeStaff.length > 0 ? (
              <select
                className="adm-select"
                style={{ width: "180px", height: "36px" }}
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
                style={{ width: "150px", height: "36px" }}
                placeholder="Staff ID (opt)"
                value={ctrStaffId}
                onChange={(e) => setCtrStaffId(e.target.value)}
              />
            )}
            <button
              type="submit"
              className="adm-btn adm-btn-primary adm-btn-sm"
              style={{ height: "36px" }}
              disabled={isAddingCounter}
            >
              {isAddingCounter ? "Creating..." : "+ Add Counter"}
            </button>
          </form>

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
            style={{
              display: "flex",
              gap: "8px",
              flexWrap: "wrap",
              alignItems: "center",
              padding: "12px",
              borderRadius: "10px",
              background: "var(--adm-surface-subtle)",
              border: "1px solid var(--adm-border)",
              marginBottom: "14px",
            }}
          >
            <input
              type="number"
              min="1"
              required
              className="adm-input"
              style={{ flex: "1 1 150px", height: "36px" }}
              placeholder="Staff User ID *"
              value={staffUserIdInput}
              onChange={(e) => setStaffUserIdInput(e.target.value)}
            />
            <input
              type="number"
              min="1"
              required
              className="adm-input"
              style={{ width: "120px", height: "36px" }}
              placeholder="Role ID *"
              value={staffRoleIdInput}
              onChange={(e) => setStaffRoleIdInput(e.target.value)}
            />
            <input
              type="number"
              min="0"
              step="0.01"
              className="adm-input"
              style={{ width: "130px", height: "36px" }}
              placeholder="Salary (₹)"
              value={staffSalaryInput}
              onChange={(e) => setStaffSalaryInput(e.target.value)}
            />
            <button
              type="submit"
              className="adm-btn adm-btn-primary adm-btn-sm"
              style={{ height: "36px" }}
              disabled={isAddingStaff}
            >
              {isAddingStaff ? "Adding..." : "+ Add Staff"}
            </button>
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
                            <div style={{ display: "inline-flex", gap: "6px" }}>
                              <button
                                type="button"
                                className="adm-btn adm-btn-secondary adm-btn-sm"
                                onClick={() => {
                                  setEditingStaffId(st.staffId);
                                  setEditStaffForm({
                                    roleId: String(st.roleId ?? 1),
                                    salary: String(st.salary ?? "0.00"),
                                  });
                                }}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="adm-btn adm-btn-secondary adm-btn-sm"
                                style={{ color: st.isActive ? "#dc2626" : "#059669" }}
                                disabled={busyStaffId === st.staffId}
                                onClick={() => handleToggleStaffActive(st)}
                              >
                                {st.isActive ? "Deactivate" : "Activate"}
                              </button>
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
    </div>
  );
}
