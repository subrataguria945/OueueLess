import { useState, useMemo, useEffect } from "react";
import { useSearchParams, Link } from "react-router";
import { useOwner } from "../useOwner";
import { getQueueDefaultFromDate } from "../../shopUtils";

function getQueueDefaultToDate(daysAhead = 7) {
  const dt = new Date();
  dt.setDate(dt.getDate() + daysAhead);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatDbTime(iso) {
  if (!iso) return "";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return String(iso);
  return dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatDbDate(dateStr) {
  if (!dateStr) return "";
  const [y, m, d] = String(dateStr).slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return String(dateStr);
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
  });
}

function formatSlotTimeLabel(timeStr) {
  const raw = String(timeStr || "").trim();
  if (!raw) return "";
  const [hStr, mStr] = raw.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return raw;
  const ampm = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 || 12;
  return `${String(h12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${ampm}`;
}

export function OwnerQueuePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    shops,
    queueByShop,
    isQueueLoading,
    queueError,
    fetchShopTokens,
    countersByShop,
    servicesByShop,
    isCountersLoading,
    countersError,
    fetchShopCounters,
    fetchShopServices,
    createShopCounter,
    updateShopCounter,
    issueCounterToken,
    callNextToken,
    updateTokenStatus,
    toggleShopQueueOpen,
    togglingShopId,
  } = useOwner();

  const requestedShopId = searchParams.get("shop");
  const activeShop = useMemo(() => {
    if (!shops.length) return null;
    if (requestedShopId) {
      const found = shops.find((s) => String(s.id) === String(requestedShopId));
      if (found) return found;
    }
    return shops[0];
  }, [shops, requestedShopId]);

  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [selectedServiceId, setSelectedServiceId] = useState("");
  const [isPriority, setIsPriority] = useState(false);
  const [isIssuingWalkin, setIsIssuingWalkin] = useState(false);
  const [showWalkinModal, setShowWalkinModal] = useState(false);
  const [busyTokenId, setBusyTokenId] = useState(null);
  const [openActionMenuId, setOpenActionMenuId] = useState(null);
  const [statusFilter, setStatusFilter] = useState("All");
  const [fromDate, setFromDate] = useState(() => getQueueDefaultFromDate());
  const [toDate, setToDate] = useState(() => getQueueDefaultToDate(7));
  const [selectedCounterId, setSelectedCounterId] = useState("");
  const [isCallingNext, setIsCallingNext] = useState(false);
  const [assigningCounterId, setAssigningCounterId] = useState(null);
  const [assignStaffIdInput, setAssignStaffIdInput] = useState("");
  const [showAddCounterForm, setShowAddCounterForm] = useState(false);
  const [newCounterName, setNewCounterName] = useState("");
  const [newCounterStatus, setNewCounterStatus] = useState("OPEN");
  const [isCreatingCounter, setIsCreatingCounter] = useState(false);

  useEffect(() => {
    if (!activeShop?.id) return;
    let cancelled = false;
    let intervalId = null;

    const sync = async (silent = false) => {
      if (cancelled) return;
      const [res] = await Promise.all([
        fetchShopTokens(activeShop.id, { fromDate, toDate, silent }),
        fetchShopCounters(activeShop.id, { silent }),
        ...(silent ? [] : [fetchShopServices(activeShop.id)]),
      ]);
      if (!res?.ok && (res?.status === 401 || res?.status === 403)) {
        if (intervalId) {
          clearInterval(intervalId);
          intervalId = null;
        }
      }
    };

    sync(false);

    intervalId = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        sync(true);
      }
    }, 10000);

    const handleVisibleOrFocus = () => {
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        sync(true);
      }
    };
    window.addEventListener("focus", handleVisibleOrFocus);
    document.addEventListener("visibilitychange", handleVisibleOrFocus);

    return () => {
      cancelled = true;
      if (intervalId) clearInterval(intervalId);
      window.removeEventListener("focus", handleVisibleOrFocus);
      document.removeEventListener("visibilitychange", handleVisibleOrFocus);
    };
  }, [activeShop?.id, fromDate, toDate, fetchShopTokens, fetchShopCounters, fetchShopServices]);

  useEffect(() => {
    if (openActionMenuId === null) return;
    const handleOutside = (e) => {
      if (!e.target.closest?.(".own-action-menu-wrap")) {
        setOpenActionMenuId(null);
      }
    };
    const handleEsc = (e) => {
      if (e.key === "Escape") setOpenActionMenuId(null);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [openActionMenuId]);

  if (!activeShop) {
    return (
      <div className="adm-page-body">
        <div className="adm-card" style={{ padding: "60px 20px", textAlign: "center" }}>
          <span style={{ fontSize: "40px" }}>🎫</span>
          <h2 style={{ margin: "12px 0 6px", fontSize: "18px", color: "var(--adm-text)" }}>
            No Shop Available for Queue Management
          </h2>
          <p style={{ color: "var(--adm-text-muted)", fontSize: "13px", marginBottom: "16px" }}>
            Add your first shop outlet to start issuing and managing live customer tokens.
          </p>
          <Link to="/owner/shops" className="adm-btn adm-btn-primary">
            Go to My Shops
          </Link>
        </div>
      </div>
    );
  }

  const tokens = queueByShop[String(activeShop.id)] || [];
  const counters = countersByShop[String(activeShop.id)] || [];
  const shopServices = servicesByShop[String(activeShop.id)] || [];
  const resolvedServiceId =
    selectedServiceId && shopServices.some((s) => String(s.serviceId) === String(selectedServiceId))
      ? selectedServiceId
      : shopServices[0]?.serviceId
      ? String(shopServices[0].serviceId)
      : selectedServiceId;
  const openCounters = counters.filter((c) => c.isOpen);
  const resolvedCounterId =
    selectedCounterId && counters.some((c) => String(c.counterId) === String(selectedCounterId))
      ? selectedCounterId
      : openCounters[0]?.counterId
      ? String(openCounters[0].counterId)
      : counters[0]?.counterId
      ? String(counters[0].counterId)
      : "";

  const servingToken = tokens.find((t) => t.status === "Serving");
  const waitingList = tokens.filter((t) => t.status === "Waiting");
  const filteredTokens = tokens
    .filter((t) => statusFilter === "All" || t.status === statusFilter)
    .sort((a, b) => {
      const order = { Waiting: 0, Serving: 1, "On Hold": 2, Completed: 3, Cancelled: 4 };
      return (order[a.status] ?? 9) - (order[b.status] ?? 9);
    });

  const handleCallNextClick = async () => {
    setIsCallingNext(true);
    await callNextToken(activeShop.id, resolvedCounterId);
    setIsCallingNext(false);
  };

  const handleManageToken = async (tokId, action) => {
    setBusyTokenId(tokId);
    await updateTokenStatus(activeShop.id, tokId, action, {
      counterId: resolvedCounterId || null,
    });
    setBusyTokenId(null);
  };

  const handleIssueSubmit = async (e) => {
    e.preventDefault();
    setIsIssuingWalkin(true);
    const res = await issueCounterToken(activeShop.id, {
      customerName,
      phone,
      serviceId: resolvedServiceId,
      isPriority,
    });
    setIsIssuingWalkin(false);
    if (res?.ok) {
      setCustomerName("");
      setPhone("");
      setIsPriority(false);
      setShowWalkinModal(false);
    }
  };

  return (
    <div className="adm-page-body">
      <div className="adm-page-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px", flexWrap: "wrap" }}>
        <div>
          <h1 className="adm-page-title">Live Queue Control</h1>
          <p className="adm-page-desc">
            Call next token, issue walk-in counter tickets, and manage active queue status.
          </p>
        </div>

        <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
          <select
            className="adm-select"
            style={{ minWidth: "220px" }}
            value={activeShop.id}
            onChange={(e) => setSearchParams({ shop: e.target.value })}
          >
            {shops.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.isQueueOpen ? "Open" : "Closed"})
              </option>
            ))}
          </select>

          <button
            type="button"
            className={`adm-btn ${activeShop.isQueueOpen ? "adm-btn-secondary" : "adm-btn-primary"}`}
            disabled={String(togglingShopId) === String(activeShop.id)}
            onClick={() => toggleShopQueueOpen(activeShop)}
          >
            {String(togglingShopId) === String(activeShop.id)
              ? "Updating..."
              : activeShop.isQueueOpen
              ? "Close Queue"
              : "Open Queue"}
          </button>
        </div>
      </div>

      <div className="own-serving-banner">
        <div>
          <div style={{ fontSize: "12px", fontWeight: 600, color: "var(--adm-text-muted)", textTransform: "uppercase" }}>
            Now Serving — {activeShop.name}
          </div>
          <div className="own-serving-token">
            {servingToken ? servingToken.tokenNumber : "--"}
          </div>
          <div style={{ fontSize: "13px", color: "var(--adm-text-secondary)", marginTop: "4px" }}>
            {servingToken
              ? `${servingToken.customerName} • ${servingToken.service}`
              : `No active token serving • ${waitingList.length} waiting`}
          </div>
        </div>

        <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
          {servingToken && (
            <>
              <button
                type="button"
                className="adm-btn adm-btn-secondary adm-btn-sm"
                disabled={busyTokenId === servingToken.id}
                onClick={() => handleManageToken(servingToken.id, "COMPLETE")}
              >
                ✓ Done
              </button>
              <button
                type="button"
                className="adm-btn adm-btn-secondary adm-btn-sm"
                disabled={busyTokenId === servingToken.id}
                onClick={() => handleManageToken(servingToken.id, "RECALL")}
              >
                Recall
              </button>
              <button
                type="button"
                className="adm-btn adm-btn-secondary adm-btn-sm"
                disabled={busyTokenId === servingToken.id}
                onClick={() => handleManageToken(servingToken.id, "HOLD")}
              >
                Hold
              </button>
              <button
                type="button"
                className="adm-btn adm-btn-secondary adm-btn-sm"
                disabled={busyTokenId === servingToken.id}
                onClick={() => handleManageToken(servingToken.id, "SKIP")}
              >
                Skip
              </button>
              <button
                type="button"
                className="adm-btn adm-btn-secondary adm-btn-sm"
                style={{ color: "#dc2626" }}
                disabled={busyTokenId === servingToken.id}
                onClick={() => handleManageToken(servingToken.id, "CANCEL")}
              >
                Cancel
              </button>
            </>
          )}

          <select
            className="adm-select"
            style={{ minWidth: "180px" }}
            value={resolvedCounterId}
            onChange={(e) => setSelectedCounterId(e.target.value)}
            aria-label="Select counter for Call Next"
          >
            {counters.length === 0 ? (
              <option value="">No Counters</option>
            ) : (
              counters.map((c) => (
                <option key={c.counterId} value={c.counterId}>
                  {c.name} ({c.isOccupied ? c.staffName || `Staff #${c.staffId}` : c.isOpen ? "Open" : "Closed"})
                </option>
              ))
            )}
          </select>

          <button
            type="button"
            className="adm-btn adm-btn-secondary"
            onClick={() => setShowWalkinModal(true)}
          >
            + Issue Walk-in
          </button>

          <button
            type="button"
            className="adm-btn adm-btn-primary"
            onClick={handleCallNextClick}
            disabled={isCallingNext || !resolvedCounterId || (!servingToken && waitingList.length === 0)}
          >
            {isCallingNext ? "Calling..." : "Call Next Token →"}
          </button>
        </div>
      </div>

      {/* Live Counters Desk */}
      <div className="adm-card" style={{ padding: "16px 20px", marginBottom: "18px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px", flexWrap: "wrap", gap: "8px" }}>
          <div>
            <h3 style={{ margin: 0, fontSize: "15px", color: "var(--adm-text)" }}>
              Shop Counters ({counters.length})
            </h3>
            <p style={{ margin: "2px 0 0", fontSize: "12px", color: "var(--adm-text-muted)" }}>
              Monitor staff occupancy per counter and open/close counters. Select a counter above before calling next.
            </p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <button
              type="button"
              className="adm-btn adm-btn-secondary adm-btn-sm"
              onClick={() => setShowAddCounterForm((prev) => !prev)}
            >
              {showAddCounterForm ? "Close Form" : "+ Add Counter"}
            </button>
            <span className="adm-badge adm-badge-success" style={{ fontSize: "11px", fontWeight: 600 }}>
              ● Auto Live
            </span>
          </div>
        </div>

        {showAddCounterForm && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setIsCreatingCounter(true);
              const res = await createShopCounter(activeShop.id, {
                counterName: newCounterName,
                status: newCounterStatus,
              });
              setIsCreatingCounter(false);
              if (res?.ok) {
                setNewCounterName("");
                setNewCounterStatus("OPEN");
                setShowAddCounterForm(false);
              }
            }}
            style={{
              display: "flex",
              gap: "8px",
              flexWrap: "wrap",
              alignItems: "center",
              padding: "10px 12px",
              borderRadius: "10px",
              background: "var(--adm-surface-subtle)",
              border: "1px solid var(--adm-border)",
              marginBottom: "12px",
            }}
          >
            <input
              type="text"
              required
              maxLength={100}
              className="adm-input"
              style={{ flex: "1 1 180px", height: "34px" }}
              placeholder="Counter Name * (e.g. Counter #02)"
              value={newCounterName}
              onChange={(e) => setNewCounterName(e.target.value)}
            />
            <select
              className="adm-select"
              style={{ width: "120px", height: "34px" }}
              value={newCounterStatus}
              onChange={(e) => setNewCounterStatus(e.target.value)}
            >
              <option value="OPEN">OPEN</option>
              <option value="CLOSED">CLOSED</option>
            </select>
            <button
              type="submit"
              className="adm-btn adm-btn-primary adm-btn-sm"
              disabled={isCreatingCounter}
            >
              {isCreatingCounter ? "Creating..." : "Create"}
            </button>
          </form>
        )}

        {countersError && (
          <div className="adm-alert adm-alert-danger" style={{ marginBottom: "12px" }}>
            <span>⚠️ {countersError}</span>
          </div>
        )}

        {isCountersLoading && counters.length === 0 ? (
          <p style={{ margin: 0, fontSize: "13px", color: "var(--adm-text-muted)" }}>Loading counters...</p>
        ) : counters.length === 0 ? (
          <p style={{ margin: 0, fontSize: "13px", color: "var(--adm-text-muted)" }}>No counters returned for this shop yet.</p>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: "12px" }}>
            {counters.map((c) => (
              <div
                key={c.counterId}
                style={{
                  padding: "12px 14px",
                  borderRadius: "10px",
                  border: String(resolvedCounterId) === String(c.counterId) ? "2px solid #2563eb" : "1px solid var(--adm-border)",
                  background: "var(--adm-surface-subtle, #f8fafc)",
                  display: "flex",
                  flexDirection: "column",
                  gap: "6px",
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
                <div style={{ display: "flex", gap: "6px", marginTop: "4px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="adm-btn adm-btn-secondary adm-btn-sm"
                    style={{ flex: 1 }}
                    onClick={() => setSelectedCounterId(String(c.counterId))}
                  >
                    {String(resolvedCounterId) === String(c.counterId) ? "Selected" : "Use Counter"}
                  </button>
                  <button
                    type="button"
                    className="adm-btn adm-btn-secondary adm-btn-sm"
                    onClick={() =>
                      updateShopCounter(activeShop.id, c.counterId, {
                        action: c.isOpen ? "CLOSE" : "OPEN",
                      })
                    }
                  >
                    {c.isOpen ? "Close" : "Open"}
                  </button>
                  {c.isOccupied ? (
                    <button
                      type="button"
                      className="adm-btn adm-btn-secondary adm-btn-sm"
                      style={{ color: "#dc2626" }}
                      onClick={() =>
                        updateShopCounter(activeShop.id, c.counterId, {
                          action: "LEAVE",
                        })
                      }
                    >
                      Unassign
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="adm-btn adm-btn-secondary adm-btn-sm"
                      onClick={() => {
                        if (String(assigningCounterId) === String(c.counterId)) {
                          setAssigningCounterId(null);
                          setAssignStaffIdInput("");
                        } else {
                          setAssigningCounterId(c.counterId);
                          setAssignStaffIdInput("");
                        }
                      }}
                    >
                      Assign
                    </button>
                  )}
                </div>
                {String(assigningCounterId) === String(c.counterId) && !c.isOccupied && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const sid = Number(assignStaffIdInput);
                      if (!Number.isFinite(sid) || sid <= 0) return;
                      await updateShopCounter(activeShop.id, c.counterId, {
                        action: "ASSIGN",
                        staffId: sid,
                      });
                      setAssigningCounterId(null);
                      setAssignStaffIdInput("");
                    }}
                    style={{ display: "flex", gap: "6px", marginTop: "4px" }}
                  >
                    <input
                      type="number"
                      min="1"
                      required
                      className="adm-input"
                      style={{ height: "30px", fontSize: "12px", padding: "2px 8px", flex: 1 }}
                      placeholder="Staff ID *"
                      value={assignStaffIdInput}
                      onChange={(e) => setAssignStaffIdInput(e.target.value)}
                    />
                    <button type="submit" className="adm-btn adm-btn-primary adm-btn-sm">
                      Set
                    </button>
                  </form>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="own-queue-board" style={{ gridTemplateColumns: "1fr" }}>
        <div className="adm-card adm-table-card">
          <div style={{ padding: "14px 16px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap", borderBottom: "1px solid var(--adm-border)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
              <strong style={{ fontSize: "14px", color: "var(--adm-text)" }}>
                Queue Tokens ({tokens.length})
              </strong>
              <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12px", color: "var(--adm-text-muted)" }}>
                <span>From:</span>
                <input
                  type="date"
                  className="adm-input"
                  style={{ height: "30px", padding: "2px 8px", fontSize: "12px", width: "auto" }}
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value || getQueueDefaultFromDate())}
                />
              </label>
              <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12px", color: "var(--adm-text-muted)" }}>
                <span>To:</span>
                <input
                  type="date"
                  className="adm-input"
                  style={{ height: "30px", padding: "2px 8px", fontSize: "12px", width: "auto" }}
                  value={toDate}
                  min={fromDate}
                  onChange={(e) => setToDate(e.target.value)}
                />
              </label>
              <span
                className="adm-badge adm-badge-success"
                style={{ fontSize: "11px", fontWeight: 600 }}
                title="Automatically syncing new bookings every 5 seconds"
              >
                ● Auto Live
              </span>
              <button
                type="button"
                className="adm-btn adm-btn-primary adm-btn-sm"
                onClick={() => setShowWalkinModal(true)}
              >
                + Issue Walk-in Token
              </button>
            </div>
            <div className="adm-pill-filters">
              {["All", "Serving", "Waiting", "On Hold", "Completed", "Cancelled"].map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`adm-pill-btn ${statusFilter === st ? "active" : ""}`}
                  onClick={() => setStatusFilter(st)}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {queueError && (
            <div className="adm-alert adm-alert-danger" style={{ margin: "12px 16px 0" }}>
              <span>⚠️ {queueError}</span>
            </div>
          )}

          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Token &amp; Slot</th>
                  <th>Customer</th>
                  <th>Service &amp; Desk</th>
                  <th>Timing Details</th>
                  <th>Status</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {isQueueLoading && tokens.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="adm-table-empty">
                      <span>Loading live tokens from database...</span>
                    </td>
                  </tr>
                ) : filteredTokens.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="adm-table-empty">
                      <span>No tokens found for this date range yet.</span>
                    </td>
                  </tr>
                ) : (
                  filteredTokens.map((tok, idx) => {
                    const rt = tok.rawToken || {};
                    const bDate = formatDbDate(tok.bookingDate || rt.booking_date || rt.date);
                    const sTime = formatSlotTimeLabel(tok.slotStartTime || rt.slot_start_time);
                    const issuedTimeStr = formatDbTime(rt.issue_time || rt.created_at) || tok.issuedAt;
                    const startTimeStr = formatDbTime(rt.start_time);
                    const completeTimeStr = formatDbTime(rt.complete_time);
                    const estMins = Number(rt.estimated_service_minutes ?? rt.estimated_wait_mins);
                    const counterLabel = rt.counter_name || (tok.counter && tok.counter !== "Main Counter" ? tok.counter : "");
                    return (
                    <tr key={tok.id ?? `tok-${idx}`}>
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                          <strong>{tok.tokenNumber}</strong>
                          {rt.is_priority && (
                            <span className="adm-badge adm-badge-warning" style={{ fontSize: "10px", padding: "1px 6px" }}>
                              Priority
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: "11px", color: "var(--adm-text-muted)", marginTop: "2px" }}>
                          {bDate ? `${bDate} • ` : ""}
                          {sTime ? `🕒 ${sTime}` : "⚡ Live Queue"}
                        </div>
                      </td>
                      <td>
                        <div><strong>{tok.customerName}</strong></div>
                        <div style={{ fontSize: "11px", color: "var(--adm-text-muted)" }}>{tok.phone}</div>
                      </td>
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                          <span>{tok.service}</span>
                          {Number.isFinite(estMins) && estMins > 0 && (
                            <span style={{ fontSize: "11px", color: "var(--adm-text-muted)" }}>
                              ({estMins}m)
                            </span>
                          )}
                        </div>
                        {(counterLabel || rt.served_by) && (
                          <div style={{ fontSize: "11px", color: "var(--adm-text-muted)", marginTop: "2px" }}>
                            {counterLabel ? `🖥️ ${counterLabel}` : ""}
                            {counterLabel && rt.served_by ? " • " : ""}
                            {rt.served_by ? `👤 ${rt.served_by}` : ""}
                          </div>
                        )}
                      </td>
                      <td>
                        <div style={{ fontSize: "11.5px", color: "var(--adm-text-secondary)", lineHeight: 1.45 }}>
                          {issuedTimeStr && issuedTimeStr !== "--" && (
                            <div>Issued: <strong>{issuedTimeStr}</strong></div>
                          )}
                          {startTimeStr && (
                            <div>Started: <strong style={{ color: "#059669" }}>{startTimeStr}</strong></div>
                          )}
                          {completeTimeStr && (
                            <div>
                              {tok.status === "Cancelled" ? "Cancelled" : "Done"}:{" "}
                              <strong>{completeTimeStr}</strong>
                            </div>
                          )}
                          {Number(rt.call_count) > 0 && (
                            <div style={{ color: "var(--adm-text-muted)" }}>
                              Called {rt.call_count}x
                            </div>
                          )}
                        </div>
                      </td>
                      <td>
                        <span
                          className={`adm-badge ${
                            tok.status === "Serving"
                              ? "adm-badge-success"
                              : tok.status === "Waiting"
                              ? "adm-badge-role-admin"
                              : tok.status === "On Hold"
                              ? "adm-badge-warning"
                              : tok.status === "Completed"
                              ? "adm-badge-neutral"
                              : "adm-badge-danger"
                          }`}
                        >
                          {tok.status}
                        </span>
                      </td>
                      <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                        {(() => {
                          const actions =
                            tok.status === "Serving"
                              ? [
                                  { action: "COMPLETE", label: "✅ Mark Done", primary: true },
                                  { action: "RECALL", label: "🔔 Recall" },
                                  { action: "HOLD", label: "⏸️ Put on Hold" },
                                  { action: "SKIP", label: "⏭️ Skip Turn" },
                                  { action: "CANCEL", label: "✕ Cancel Token", danger: true },
                                ]
                              : tok.status === "Waiting"
                              ? [
                                  { action: "SERVE", label: "▶ Serve Now", primary: true },
                                  { action: "HOLD", label: "⏸️ Put on Hold" },
                                  { action: "SKIP", label: "⏭️ Skip Turn" },
                                  { action: "CANCEL", label: "✕ Cancel Token", danger: true },
                                ]
                              : tok.status === "On Hold"
                              ? [
                                  { action: "SERVE", label: "▶ Serve Now", primary: true },
                                  { action: "RECALL", label: "🔔 Recall" },
                                  { action: "SKIP", label: "⏭️ Skip Turn" },
                                  { action: "CANCEL", label: "✕ Cancel Token", danger: true },
                                ]
                              : [];

                          if (actions.length === 0) {
                            return (
                              <span style={{ fontSize: "12px", color: "var(--adm-text-muted)" }}>
                                —
                              </span>
                            );
                          }

                          const menuKey = tok.id ?? `tok-${idx}`;
                          const isOpen = openActionMenuId === menuKey;

                          return (
                            <div className="own-action-menu-wrap">
                              <button
                                type="button"
                                className={`own-three-dot-btn ${isOpen ? "open" : ""}`}
                                aria-label="Token actions"
                                aria-expanded={isOpen}
                                disabled={busyTokenId === tok.id}
                                onClick={() =>
                                  setOpenActionMenuId((prev) => (prev === menuKey ? null : menuKey))
                                }
                              >
                                {busyTokenId === tok.id ? "⋯" : "⋮"}
                              </button>

                              {isOpen && (
                                <div className="own-action-dropdown" role="menu">
                                  {actions.map((item) => (
                                    <button
                                      key={item.action}
                                      type="button"
                                      role="menuitem"
                                      className={`own-action-item ${
                                        item.primary ? "primary" : item.danger ? "danger" : ""
                                      }`}
                                      disabled={busyTokenId === tok.id}
                                      onClick={() => {
                                        setOpenActionMenuId(null);
                                        handleManageToken(tok.id, item.action);
                                      }}
                                    >
                                      {item.label}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

      </div>

      {/* POPUP MODAL: ISSUE WALK-IN COUNTER TOKEN */}
      {showWalkinModal && (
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
                    background: "rgba(37, 99, 235, 0.12)",
                    color: "#2563eb",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: "18px",
                    flexShrink: 0,
                  }}
                >
                  🎟️
                </div>
                <div>
                  <h3 className="adm-modal-title">Issue Walk-in Counter Token</h3>
                  <p className="adm-modal-subtitle">
                    Quickly add a customer visiting your counter in person.
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="adm-modal-close"
                onClick={() => setShowWalkinModal(false)}
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleIssueSubmit}>
              <div className="adm-modal-body" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                <div className="adm-field">
                  <label className="adm-label">
                    Customer Name <span className="req">*</span>
                  </label>
                  <input
                    type="text"
                    className="adm-input"
                    placeholder="e.g. Rahul Mondal (min 2 chars)"
                    minLength={2}
                    maxLength={100}
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                  />
                </div>

                <div className="adm-field">
                  <label className="adm-label">Phone Number</label>
                  <input
                    type="tel"
                    className="adm-input"
                    placeholder="Optional 10-digit phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>

                <div className="adm-field">
                  <label className="adm-label">
                    Service <span className="req">*</span>
                  </label>
                  {shopServices.length > 0 ? (
                    <select
                      className="adm-select"
                      value={resolvedServiceId}
                      onChange={(e) => setSelectedServiceId(e.target.value)}
                      required
                    >
                      {shopServices.map((srv) => (
                        <option key={srv.serviceId} value={srv.serviceId}>
                          {srv.name}
                          {srv.price ? ` (₹${srv.price})` : ""}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="number"
                      min="1"
                      className="adm-input"
                      placeholder="Enter Service ID (e.g. 1)"
                      value={resolvedServiceId}
                      onChange={(e) => setSelectedServiceId(e.target.value)}
                      required
                    />
                  )}
                </div>

                <label style={{ display: "inline-flex", alignItems: "center", gap: "8px", fontSize: "13px", color: "var(--adm-text-secondary)", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={isPriority}
                    onChange={(e) => setIsPriority(e.target.checked)}
                  />
                  <span>Priority / Senior Citizen Token</span>
                </label>
              </div>

              <div className="adm-modal-footer">
                <button
                  type="button"
                  className="adm-btn adm-btn-secondary"
                  onClick={() => setShowWalkinModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="adm-btn adm-btn-primary"
                  disabled={!activeShop.isQueueOpen || isIssuingWalkin}
                >
                  {!activeShop.isQueueOpen
                    ? "Open Queue First"
                    : isIssuingWalkin
                    ? "Issuing Token..."
                    : "+ Issue Walk-in Token"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
