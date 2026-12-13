import { useState, useMemo, useEffect } from "react";
import { useSearchParams, Link } from "react-router";
import { useOwner } from "../useOwner";
import { getQueueDefaultFromDate } from "../../shopUtils";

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
  const [busyTokenId, setBusyTokenId] = useState(null);
  const [statusFilter, setStatusFilter] = useState("All");
  const [fromDate, setFromDate] = useState(() => getQueueDefaultFromDate());
  const [toDate, setToDate] = useState("");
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
    }, 5000);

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
  const filteredTokens = tokens.filter((t) => statusFilter === "All" || t.status === statusFilter);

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

      <div className="own-queue-board">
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
                  <th>Token</th>
                  <th>Customer</th>
                  <th>Service</th>
                  <th>Status</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {isQueueLoading && tokens.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="adm-table-empty">
                      <span>Loading live tokens from database...</span>
                    </td>
                  </tr>
                ) : filteredTokens.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="adm-table-empty">
                      <span>No tokens found for this date range yet.</span>
                    </td>
                  </tr>
                ) : (
                  filteredTokens.map((tok, idx) => (
                    <tr key={tok.id ?? `tok-${idx}`}>
                      <td>
                        <strong>{tok.tokenNumber}</strong>
                        <div style={{ fontSize: "11px", color: "var(--adm-text-muted)" }}>{tok.issuedAt}</div>
                      </td>
                      <td>
                        <div>{tok.customerName}</div>
                        <div style={{ fontSize: "11px", color: "var(--adm-text-muted)" }}>{tok.phone}</div>
                      </td>
                      <td>{tok.service}</td>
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
                        {tok.status === "Serving" && (
                          <div style={{ display: "inline-flex", gap: "6px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                            <button
                              type="button"
                              className="adm-btn adm-btn-sm adm-btn-primary"
                              disabled={busyTokenId === tok.id}
                              onClick={() => handleManageToken(tok.id, "COMPLETE")}
                            >
                              Done
                            </button>
                            <button
                              type="button"
                              className="adm-btn adm-btn-sm adm-btn-secondary"
                              disabled={busyTokenId === tok.id}
                              onClick={() => handleManageToken(tok.id, "RECALL")}
                            >
                              Recall
                            </button>
                            <button
                              type="button"
                              className="adm-btn adm-btn-sm adm-btn-secondary"
                              disabled={busyTokenId === tok.id}
                              onClick={() => handleManageToken(tok.id, "HOLD")}
                            >
                              Hold
                            </button>
                            <button
                              type="button"
                              className="adm-btn adm-btn-sm adm-btn-secondary"
                              disabled={busyTokenId === tok.id}
                              onClick={() => handleManageToken(tok.id, "SKIP")}
                            >
                              Skip
                            </button>
                            <button
                              type="button"
                              className="adm-btn adm-btn-sm adm-btn-secondary"
                              style={{ color: "#dc2626" }}
                              disabled={busyTokenId === tok.id}
                              onClick={() => handleManageToken(tok.id, "CANCEL")}
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                        {tok.status === "Waiting" && (
                          <div style={{ display: "inline-flex", gap: "6px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                            <button
                              type="button"
                              className="adm-btn adm-btn-sm adm-btn-primary"
                              disabled={busyTokenId === tok.id}
                              onClick={() => handleManageToken(tok.id, "SERVE")}
                            >
                              Serve
                            </button>
                            <button
                              type="button"
                              className="adm-btn adm-btn-sm adm-btn-secondary"
                              disabled={busyTokenId === tok.id}
                              onClick={() => handleManageToken(tok.id, "HOLD")}
                            >
                              Hold
                            </button>
                            <button
                              type="button"
                              className="adm-btn adm-btn-sm adm-btn-secondary"
                              disabled={busyTokenId === tok.id}
                              onClick={() => handleManageToken(tok.id, "SKIP")}
                            >
                              Skip
                            </button>
                            <button
                              type="button"
                              className="adm-btn adm-btn-sm adm-btn-secondary"
                              style={{ color: "#dc2626" }}
                              disabled={busyTokenId === tok.id}
                              onClick={() => handleManageToken(tok.id, "CANCEL")}
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                        {tok.status === "On Hold" && (
                          <div style={{ display: "inline-flex", gap: "6px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                            <button
                              type="button"
                              className="adm-btn adm-btn-sm adm-btn-primary"
                              disabled={busyTokenId === tok.id}
                              onClick={() => handleManageToken(tok.id, "SERVE")}
                            >
                              Serve
                            </button>
                            <button
                              type="button"
                              className="adm-btn adm-btn-sm adm-btn-secondary"
                              disabled={busyTokenId === tok.id}
                              onClick={() => handleManageToken(tok.id, "RECALL")}
                            >
                              Recall
                            </button>
                            <button
                              type="button"
                              className="adm-btn adm-btn-sm adm-btn-secondary"
                              disabled={busyTokenId === tok.id}
                              onClick={() => handleManageToken(tok.id, "SKIP")}
                            >
                              Skip
                            </button>
                            <button
                              type="button"
                              className="adm-btn adm-btn-sm adm-btn-secondary"
                              style={{ color: "#dc2626" }}
                              disabled={busyTokenId === tok.id}
                              onClick={() => handleManageToken(tok.id, "CANCEL")}
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="adm-card" style={{ padding: "18px" }}>
          <h3 style={{ margin: "0 0 6px", fontSize: "15px", color: "var(--adm-text)" }}>
            Issue Walk-in Counter Token
          </h3>
          <p style={{ margin: "0 0 14px", fontSize: "12.5px", color: "var(--adm-text-muted)" }}>
            Quickly add a customer visiting your counter in person.
          </p>

          <form onSubmit={handleIssueSubmit} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <div className="adm-field">
              <label className="adm-label">Customer Name *</label>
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
              <label className="adm-label">Service *</label>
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

            <button
              type="submit"
              className="adm-btn adm-btn-primary"
              style={{ justifyContent: "center" }}
              disabled={!activeShop.isQueueOpen || isIssuingWalkin}
            >
              {!activeShop.isQueueOpen
                ? "Open Queue First"
                : isIssuingWalkin
                ? "Issuing Token..."
                : "+ Issue Walk-in Token"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
