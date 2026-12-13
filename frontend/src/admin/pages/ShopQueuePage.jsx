import { useState, useEffect, useCallback } from "react";
import { useParams, useNavigate } from "react-router";
import { useAdmin } from "../AdminContext";
import { API_BASE_URL, authFetch } from "../../apiClient";
import { ShopImage } from "../../ShopAvatar";
import {
  fetchShopTokensFromApi,
  fetchShopCountersFromApi,
  updateShopCounterInApi,
  callNextTokenInApi,
  manageShopTokenInApi,
  getQueueDefaultFromDate,
} from "../../shopUtils";

export function ShopQueuePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [queueFilter, setQueueFilter] = useState("All");
  const [tokenSearch, setTokenSearch] = useState("");
  const [fromDate, setFromDate] = useState(() => getQueueDefaultFromDate());
  const [toDate, setToDate] = useState("");
  const [liveTokens, setLiveTokens] = useState([]);
  const [isTokensLoading, setIsTokensLoading] = useState(false);
  const [tokensError, setTokensError] = useState(null);
  const [counters, setCounters] = useState([]);
  const [selectedCounterId, setSelectedCounterId] = useState("");
  const [isCallingNext, setIsCallingNext] = useState(false);
  const [busyTokenId, setBusyTokenId] = useState(null);
  const [fetchedShop, setFetchedShop] = useState(null);

  const { shopsData, selectedShopDetail, handleToggleShopOpen, showToast } = useAdmin();

  // Find shop by ID
  const shopFromList =
    shopsData.find((s) => String(s.id) === String(id)) ||
    (selectedShopDetail && String(selectedShopDetail.id) === String(id) ? selectedShopDetail : null);

  useEffect(() => {
    if (!id || shopFromList) return;
    let active = true;
    authFetch(`${API_BASE_URL}/shops/${id}`, { method: "GET" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const s = data?.data?.shop || data?.shop || data?.data || data;
        if (active && s && (s.shop_id || s.id)) {
          setFetchedShop({
            id: s.shop_id ?? s.id,
            name: s.shop_name || s.name || `Shop #${id}`,
            owner: s.owner_name || "Store Owner",
            location: [s.address, s.city, s.state].filter(Boolean).join(", "),
            category: s.category || "General",
            timing: s.timing || "Regular Store Hours",
            avgWaitTime: s.average_wait_time ? `${s.average_wait_time} mins` : "--",
            waitingCount: s.waiting_count ?? 0,
            dailyTokens: s.daily_tokens ?? 0,
            isOpen: s.is_queue_open !== undefined ? Boolean(s.is_queue_open) : true,
            isActive: s.is_active !== undefined ? Boolean(s.is_active) : true,
            image: s.shop_image || null,
          });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [id, shopFromList]);

  const shop = shopFromList || fetchedShop;

  const loadShopTokens = useCallback(
    async ({ silent = false } = {}) => {
      if (!id) return null;
      if (!silent) {
        setIsTokensLoading(true);
        setTokensError(null);
      }
      const [result, countersResult] = await Promise.all([
        fetchShopTokensFromApi(id, { fromDate, toDate }),
        fetchShopCountersFromApi(id),
      ]);
      if (result.ok) {
        setLiveTokens(result.tokens);
        if (!silent) setTokensError(null);
      } else if (result.status === 404) {
        setLiveTokens([]);
        if (!silent) setTokensError(null);
      } else if (!silent) {
        setTokensError(result.error || "Could not load shop tokens.");
      }
      if (countersResult.ok) {
        setCounters(countersResult.counters);
      }
      if (!silent) setIsTokensLoading(false);
      return result;
    },
    [id, fromDate, toDate]
  );

  useEffect(() => {
    let active = true;
    let intervalId = null;

    const runSync = async (silent = false) => {
      if (!active) return;
      const result = await loadShopTokens({ silent });
      if (
        result &&
        !result.ok &&
        (result.status === 401 || result.status === 403)
      ) {
        if (intervalId) {
          clearInterval(intervalId);
          intervalId = null;
        }
      }
    };

    Promise.resolve().then(() => {
      if (active) runSync(false);
    });

    intervalId = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        runSync(true);
      }
    }, 5000);

    const handleVisibleOrFocus = () => {
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        runSync(true);
      }
    };
    window.addEventListener("focus", handleVisibleOrFocus);
    document.addEventListener("visibilitychange", handleVisibleOrFocus);

    return () => {
      active = false;
      if (intervalId) clearInterval(intervalId);
      window.removeEventListener("focus", handleVisibleOrFocus);
      document.removeEventListener("visibilitychange", handleVisibleOrFocus);
    };
  }, [loadShopTokens]);

  if (!shop) {
    return (
      <div className="adm-page-body">
        <div className="adm-detail-nav">
          <button type="button" className="adm-back-link" onClick={() => navigate("/admin/shops")}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
              <line x1="19" y1="12" x2="5" y2="12" />
              <polyline points="12 19 5 12 12 5" />
            </svg>
            <span>Back to Shops</span>
          </button>
        </div>
        <div className="adm-card" style={{ padding: "60px 20px", textAlign: "center" }}>
          <span style={{ fontSize: "40px" }}>🏪</span>
          <h3 style={{ margin: "14px 0 6px", fontSize: "18px", color: "var(--adm-text)" }}>Store Not Found</h3>
          <p style={{ color: "var(--adm-text-muted)", fontSize: "13px", maxWidth: "420px", margin: "0 auto 20px" }}>
            The store location with ID <code>{id}</code> could not be located.
          </p>
          <button type="button" className="adm-btn adm-btn-primary" onClick={() => navigate("/admin/shops")}>
            Return to Shops
          </button>
        </div>
      </div>
    );
  }

  const isOpen = shop.isOpen !== undefined ? shop.isOpen : (shop.status === "Open" || shop.status === "Active");
  const isActive = shop.isActive !== undefined ? shop.isActive : (shop.status !== "Inactive" && shop.status !== "Suspended");

  const openCounters = counters.filter((c) => c.isOpen);
  const resolvedCounterId =
    selectedCounterId && counters.some((c) => String(c.counterId) === String(selectedCounterId))
      ? selectedCounterId
      : openCounters[0]?.counterId
      ? String(openCounters[0].counterId)
      : counters[0]?.counterId
      ? String(counters[0].counterId)
      : "";

  const handleAdminCallNext = async () => {
    if (!id) return;
    setIsCallingNext(true);
    const res = await callNextTokenInApi(id, {
      counterId: resolvedCounterId,
      isStaff: false,
    });
    setIsCallingNext(false);

    if (!res.ok) {
      if (showToast) showToast(res.error || "Failed to call next token.", "error");
      return;
    }

    const calledLabel = res.token?.tokenNumber ? `Called ${res.token.tokenNumber}` : res.message;
    if (showToast) showToast(calledLabel, "success");
    await loadShopTokens({ silent: true });
  };

  const handleAdminCounterToggle = async (counter) => {
    if (!id || !counter) return;
    const res = await updateShopCounterInApi(id, counter.counterId, {
      action: counter.isOpen ? "CLOSE" : "OPEN",
    });
    if (!res.ok) {
      if (showToast) showToast(res.error || "Could not update counter.", "error");
      return;
    }
    if (showToast) showToast(res.message || "Counter updated.", "success");
    await loadShopTokens({ silent: true });
  };

  const handleAdminManageToken = async (targetTokenId, action) => {
    if (!id || !targetTokenId) return;
    setBusyTokenId(targetTokenId);
    const res = await manageShopTokenInApi(id, targetTokenId, {
      action,
      counterId: resolvedCounterId || null,
      isStaff: false,
    });
    setBusyTokenId(null);
    if (!res.ok) {
      if (showToast) showToast(res.error || "Could not update token.", "error");
      return;
    }
    if (showToast) showToast(res.message || "Token updated.", "success");
    await loadShopTokens({ silent: true });
  };

  const servingFromApi = liveTokens.find((t) => t.status === "Serving")?.token || shop.currentServing || "--";
  const waitingFromApi = liveTokens.length > 0
    ? liveTokens.filter((t) => t.status === "Waiting").length
    : shop.waitingCount;
  const completedFromApi = liveTokens.length > 0
    ? liveTokens.filter((t) => t.status === "Completed").length
    : shop.dailyTokens;

  const filteredTokens = liveTokens.filter((item) => {
    const matchFilter = queueFilter === "All" || item.status === queueFilter;
    const q = tokenSearch.toLowerCase().trim();
    const matchSearch =
      !q ||
      item.token.toLowerCase().includes(q) ||
      item.name.toLowerCase().includes(q) ||
      item.counter.toLowerCase().includes(q);
    return matchFilter && matchSearch;
  });

  return (
    <div className="adm-page-body">
      {/* Top Back Navigation */}
      <div className="adm-detail-nav">
        <button type="button" className="adm-back-link" onClick={() => navigate("/admin/shops")}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
            <line x1="19" y1="12" x2="5" y2="12" />
            <polyline points="12 19 5 12 12 5" />
          </svg>
          <span>Back to Shops</span>
        </button>

        <div style={{ display: "flex", gap: "8px" }}>
          <span className="adm-live-badge-pulse">
            <span className="adm-status-dot-pulse" />
            <span>LIVE QUEUE ACTIVE</span>
          </span>
        </div>
      </div>

      {/* Hero Banner Card */}
      <div className="adm-hero-card">
        <div className="adm-hero-left">
          <div className="adm-hero-avatar" style={{ borderRadius: "12px", width: "70px", height: "70px" }}>
            <ShopImage shop={shop} fallback={shop.name.charAt(0)} />
          </div>
          <div className="adm-hero-meta">
            <div className="adm-hero-title-row">
              <h1 className="adm-hero-title">{shop.name}</h1>
              <span className="adm-badge adm-badge-neutral">{shop.category}</span>
              <span className={`adm-badge ${isActive ? "adm-badge-role-admin" : "adm-badge-danger"}`}>
                {isActive ? "✓ Active Outlet" : "✕ Inactive"}
              </span>
              <span
                className={`adm-badge ${isOpen ? "adm-badge-success" : "adm-badge-neutral"}`}
                style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}
              >
                <span
                  style={{
                    width: "7px",
                    height: "7px",
                    borderRadius: "50%",
                    backgroundColor: isOpen ? "#10b981" : "#94a3b8",
                  }}
                />
                <span>{isOpen ? "Counter Open" : "Counter Closed"}</span>
              </span>
            </div>
            <p className="adm-hero-subtitle">
              <span>Managed by: <strong style={{ color: "var(--adm-text)" }}>{shop.owner}</strong></span>
              <span>•</span>
              <span>Location: {shop.location}</span>
              <span>•</span>
              <span>Operating Hours: {shop.timing || "Regular Store Hours"}</span>
            </p>
          </div>
        </div>

        <div className="adm-hero-actions" style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
          <button
            type="button"
            className={`adm-btn ${isOpen ? "adm-btn-secondary" : "adm-btn-primary"}`}
            onClick={() => {
              handleToggleShopOpen(shop.id);
              if (showToast) showToast(`Counter ${isOpen ? "closed" : "opened"} for ${shop.name}`, "success");
            }}
          >
            {isOpen ? "🔴 Close Counter" : "🟢 Open Counter"}
          </button>
          <select
            className="adm-select"
            style={{ minWidth: "170px", height: "38px" }}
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
            onClick={handleAdminCallNext}
            disabled={!isOpen || isCallingNext || !resolvedCounterId}
          >
            {isCallingNext ? "Calling..." : "📢 Call Next Token"}
          </button>
        </div>
      </div>

      {/* 4 Highlight Stat Cards */}
      <div className="adm-stats-grid">
        <div className="adm-stat-card">
          <div className="adm-stat-top">
            <span className="adm-stat-label">Now Serving</span>
            <span className="adm-stat-trend" style={{ backgroundColor: "#eff6ff", color: "#2563eb", borderColor: "#bfdbfe" }}>Counter A</span>
          </div>
          <div className="adm-stat-value" style={{ color: "#2563eb", fontSize: "20px" }}>
            {servingFromApi}
          </div>
          <div className="adm-stat-context">Customer at service desk</div>
        </div>

        <div className="adm-stat-card">
          <div className="adm-stat-top">
            <span className="adm-stat-label">Waiting Visitors</span>
            <span className="adm-stat-trend">In Line</span>
          </div>
          <div className="adm-stat-value" style={{ fontSize: "20px" }}>
            {waitingFromApi}
          </div>
          <div className="adm-stat-context">Customers in waiting room</div>
        </div>

        <div className="adm-stat-card">
          <div className="adm-stat-top">
            <span className="adm-stat-label">Average Wait</span>
          </div>
          <div className="adm-stat-value" style={{ fontSize: "20px" }}>
            {shop.avgWaitTime}
          </div>
          <div className="adm-stat-context">Turnaround per visitor</div>
        </div>

        <div className="adm-stat-card">
          <div className="adm-stat-top">
            <span className="adm-stat-label">Daily Processed</span>
          </div>
          <div className="adm-stat-value" style={{ fontSize: "20px" }}>
            {completedFromApi}
          </div>
          <div className="adm-stat-context">Completed visits today</div>
        </div>
      </div>

      {/* Shop Counters & Staff Assignment */}
      {counters.length > 0 && (
        <div className="adm-card" style={{ marginBottom: "18px" }}>
          <div className="adm-card-header">
            <div>
              <h3 className="adm-card-title">Shop Counters ({counters.length})</h3>
              <p className="adm-card-desc">Live counter occupancy and open/close status for {shop.name}</p>
            </div>
          </div>
          <div className="adm-card-body">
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
                    <span className={`adm-badge ${c.isOpen ? "adm-badge-success" : "adm-badge-neutral"}`}>{c.status}</span>
                  </div>
                  <div style={{ fontSize: "12px", color: c.isOccupied ? "#b45309" : "#059669", fontWeight: 600 }}>
                    {c.isOccupied ? `Staff: ${c.staffName || `#${c.staffId}`}` : "Unoccupied / Empty"}
                  </div>
                  <div style={{ display: "flex", gap: "6px", marginTop: "4px" }}>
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
                      onClick={() => handleAdminCounterToggle(c)}
                    >
                      {c.isOpen ? "Close" : "Open"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Live Interactive Queue Board Card */}
      <div className="adm-card">
        <div className="adm-card-header">
          <div>
            <h3 className="adm-card-title">Live Counter Token Registry</h3>
            <p className="adm-card-desc">Real-time status of issued queue tickets and counters for {shop.name}</p>
          </div>
        </div>

        <div className="adm-card-body">
          {/* Filters & Search */}
          <div className="adm-filter-bar">
            <div className="adm-search-box">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                type="text"
                className="adm-search-input"
                placeholder="Search token #, visitor name or counter..."
                value={tokenSearch}
                onChange={(e) => setTokenSearch(e.target.value)}
              />
              {tokenSearch && (
                <button type="button" className="adm-search-clear" onClick={() => setTokenSearch("")}>
                  ✕
                </button>
              )}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12px", color: "var(--adm-text-muted)" }}>
                <span>From:</span>
                <input
                  type="date"
                  className="adm-input"
                  style={{ height: "32px", padding: "2px 8px", fontSize: "12px", width: "auto" }}
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value || getQueueDefaultFromDate())}
                />
              </label>
              <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12px", color: "var(--adm-text-muted)" }}>
                <span>To:</span>
                <input
                  type="date"
                  className="adm-input"
                  style={{ height: "32px", padding: "2px 8px", fontSize: "12px", width: "auto" }}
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
              {["All", "Serving", "Waiting", "On Hold", "Completed", "Cancelled"].map((filter) => (
                <button
                  key={filter}
                  type="button"
                  className={`adm-pill-btn ${queueFilter === filter ? "active" : ""}`}
                  onClick={() => setQueueFilter(filter)}
                >
                  {filter}
                </button>
              ))}
            </div>
          </div>

          {tokensError && (
            <div className="adm-alert adm-alert-danger" style={{ marginBottom: "14px" }}>
              <span>⚠️ {tokensError}</span>
            </div>
          )}

          {/* Table */}
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th style={{ width: "120px" }}>Token Code</th>
                  <th>Customer Name</th>
                  <th>Counter Desk</th>
                  <th>Estimated Wait</th>
                  <th>Issue Time</th>
                  <th>Live Status</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {isTokensLoading && liveTokens.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="adm-table-empty">
                      <span>Loading live tokens from database...</span>
                    </td>
                  </tr>
                ) : filteredTokens.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="adm-table-empty">
                      <span style={{ fontSize: "28px" }}>🎟️</span>
                      <h4>No Live Tokens in Queue</h4>
                      <p>There are currently no visitor tokens in queue for {shop.name}.</p>
                    </td>
                  </tr>
                ) : (
                  filteredTokens.map((item) => (
                    <tr key={item.id ?? item.token}>
                      <td>
                        <span className="adm-font-semibold" style={{ color: "#2563eb", fontFamily: "monospace", fontSize: "14px" }}>
                          {item.token}
                        </span>
                      </td>
                      <td>
                        <div style={{ fontWeight: "600", color: "var(--adm-text)" }}>{item.name}</div>
                      </td>
                      <td>
                        <span className="adm-badge adm-badge-neutral">{item.counter}</span>
                      </td>
                      <td className="adm-text-muted">{item.wait}</td>
                      <td className="adm-text-muted">{item.time}</td>
                      <td>
                        <span
                          className={`adm-badge ${item.status === "Serving"
                            ? "adm-badge-success"
                            : item.status === "Waiting"
                              ? "adm-badge-warning"
                              : item.status === "On Hold"
                                ? "adm-badge-warning"
                                : item.status === "Cancelled"
                                  ? "adm-badge-danger"
                                  : "adm-badge-neutral"
                            }`}
                        >
                          {item.status}
                        </span>
                      </td>
                      <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                        {item.status === "Serving" && (
                          <div style={{ display: "inline-flex", gap: "6px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                            <button
                              type="button"
                              className="adm-btn adm-btn-primary adm-btn-sm"
                              disabled={busyTokenId === item.id}
                              onClick={() => handleAdminManageToken(item.id, "COMPLETE")}
                            >
                              Done
                            </button>
                            <button
                              type="button"
                              className="adm-btn adm-btn-secondary adm-btn-sm"
                              disabled={busyTokenId === item.id}
                              onClick={() => handleAdminManageToken(item.id, "RECALL")}
                            >
                              Recall
                            </button>
                            <button
                              type="button"
                              className="adm-btn adm-btn-secondary adm-btn-sm"
                              disabled={busyTokenId === item.id}
                              onClick={() => handleAdminManageToken(item.id, "HOLD")}
                            >
                              Hold
                            </button>
                            <button
                              type="button"
                              className="adm-btn adm-btn-secondary adm-btn-sm"
                              style={{ color: "#dc2626" }}
                              disabled={busyTokenId === item.id}
                              onClick={() => handleAdminManageToken(item.id, "CANCEL")}
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                        {item.status === "Waiting" && (
                          <div style={{ display: "inline-flex", gap: "6px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                            <button
                              type="button"
                              className="adm-btn adm-btn-primary adm-btn-sm"
                              disabled={busyTokenId === item.id}
                              onClick={() => handleAdminManageToken(item.id, "SERVE")}
                            >
                              Serve
                            </button>
                            <button
                              type="button"
                              className="adm-btn adm-btn-secondary adm-btn-sm"
                              disabled={busyTokenId === item.id}
                              onClick={() => handleAdminManageToken(item.id, "HOLD")}
                            >
                              Hold
                            </button>
                            <button
                              type="button"
                              className="adm-btn adm-btn-secondary adm-btn-sm"
                              disabled={busyTokenId === item.id}
                              onClick={() => handleAdminManageToken(item.id, "SKIP")}
                            >
                              Skip
                            </button>
                            <button
                              type="button"
                              className="adm-btn adm-btn-secondary adm-btn-sm"
                              style={{ color: "#dc2626" }}
                              disabled={busyTokenId === item.id}
                              onClick={() => handleAdminManageToken(item.id, "CANCEL")}
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                        {item.status === "On Hold" && (
                          <div style={{ display: "inline-flex", gap: "6px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                            <button
                              type="button"
                              className="adm-btn adm-btn-primary adm-btn-sm"
                              disabled={busyTokenId === item.id}
                              onClick={() => handleAdminManageToken(item.id, "SERVE")}
                            >
                              Serve
                            </button>
                            <button
                              type="button"
                              className="adm-btn adm-btn-secondary adm-btn-sm"
                              style={{ color: "#dc2626" }}
                              disabled={busyTokenId === item.id}
                              onClick={() => handleAdminManageToken(item.id, "CANCEL")}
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

        <div className="adm-table-footer">
          <span>Displaying {filteredTokens.length} visitor tokens in live queue</span>
          <span className="adm-text-muted">Direct counter telemetry</span>
        </div>
      </div>
    </div>
  );
}

