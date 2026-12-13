import { useState, useEffect } from "react";
import { useNavigate } from "react-router";
import { useOwner } from "../useOwner";
import { ShopImage } from "../../ShopAvatar";
import { OwnerShopModal } from "../components/OwnerShopModal";

export function OwnerShopsPage() {
  const navigate = useNavigate();
  const {
    shops,
    isShopsLoading,
    shopsError,
    fetchOwnerShops,
    createShop,
    updateShop,
    toggleShopQueueOpen,
    togglingShopId,
    deactivateShop,
    queueByShop,
  } = useOwner();

  useEffect(() => {
    fetchOwnerShops({ silent: true });
  }, [fetchOwnerShops]);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [viewMode, setViewMode] = useState(() => localStorage.getItem("ql_owner_shops_view") || "grid");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingShop, setEditingShop] = useState(null);

  const handleSetViewMode = (mode) => {
    setViewMode(mode);
    try {
      localStorage.setItem("ql_owner_shops_view", mode);
    } catch {
      // Ignore storage errors
    }
  };

  const openCount = shops.filter((s) => s.isQueueOpen).length;
  const closedCount = shops.length - openCount;
  const activeCount = shops.filter((s) => s.isActive).length;

  const filtered = shops.filter((s) => {
    if (!s) return false;
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      String(s.name || "").toLowerCase().includes(q) ||
      String(s.location || "").toLowerCase().includes(q) ||
      String(s.city || "").toLowerCase().includes(q);

    let matchesStatus = true;
    if (statusFilter === "Open Now") matchesStatus = s.isQueueOpen;
    else if (statusFilter === "Closed") matchesStatus = !s.isQueueOpen;
    else if (statusFilter === "Active") matchesStatus = s.isActive;

    return matchesSearch && matchesStatus;
  });

  const handleSaveModal = async (form) => {
    if (editingShop) {
      await updateShop(editingShop.id, form);
    } else {
      await createShop(form);
    }
  };

  return (
    <div className={`adm-page-body ${viewMode === "table" ? "adm-table-page-body" : ""}`}>
      <div
        className="adm-page-header"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: "12px",
          flexWrap: "wrap",
        }}
      >
        <div>
          <h1 className="adm-page-title">My Shops &amp; Outlets</h1>
          <p className="adm-page-desc">
            Add new outlets, set GPS location coordinates, and toggle counter queue availability.
          </p>
        </div>
        <button
          type="button"
          className="adm-btn adm-btn-primary"
          onClick={() => {
            setEditingShop(null);
            setModalOpen(true);
          }}
        >
          + Add New Shop
        </button>
      </div>

      <div className="adm-shops-toolbar" style={{ marginBottom: "18px" }}>
        <div className="adm-shops-toolbar-row">
          <div className="adm-search-box" style={{ maxWidth: "420px", flex: 1 }}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="text"
              className="adm-search-input"
              placeholder="Search your shops by name or city..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <span
              className="adm-badge adm-badge-success"
              style={{ fontSize: "11px", fontWeight: 600 }}
              title="Automatically refreshing your outlets & live queues"
            >
              ● Auto Live
            </span>

            <div className="adm-view-toggle" role="group" aria-label="View mode">
              <button
                type="button"
                className={`adm-view-btn ${viewMode === "grid" ? "active" : ""}`}
                onClick={() => handleSetViewMode("grid")}
                title="Grid View"
              >
                Grid
              </button>
              <button
                type="button"
                className={`adm-view-btn ${viewMode === "table" ? "active" : ""}`}
                onClick={() => handleSetViewMode("table")}
                title="Table View"
              >
                Table
              </button>
            </div>
          </div>
        </div>

        <div className="adm-shops-toolbar-row" style={{ marginTop: "10px" }}>
          <div className="adm-pill-filters">
            {[
              { id: "All", label: `All (${shops.length})` },
              { id: "Open Now", label: `Open Now (${openCount})` },
              { id: "Closed", label: `Closed (${closedCount})` },
              { id: "Active", label: `Active (${activeCount})` },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                className={`adm-pill-btn ${statusFilter === pill.id ? "active" : ""}`}
                onClick={() => setStatusFilter(pill.id)}
              >
                {pill.label}
              </button>
            ))}
          </div>

          <div className="adm-toolbar-meta">
            <span>
              Showing <strong>{filtered.length}</strong> of <strong>{shops.length}</strong> shops
            </span>
          </div>
        </div>
      </div>

      {shopsError && (
        <div className="adm-alert adm-alert-danger" style={{ marginBottom: "16px" }}>
          <span>⚠️ {shopsError}</span>
          <button
            type="button"
            className="adm-btn adm-btn-sm adm-btn-secondary"
            onClick={() => fetchOwnerShops()}
          >
            Retry
          </button>
        </div>
      )}

      {isShopsLoading && shops.length === 0 ? (
        <div className="adm-card" style={{ padding: "50px 20px", textAlign: "center" }}>
          <div className="adm-loading-spinner" />
          <p style={{ marginTop: "12px", color: "var(--adm-text-muted)", fontSize: "13px" }}>
            Loading your shop outlets...
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="adm-card" style={{ padding: "60px 20px", textAlign: "center" }}>
          <span style={{ fontSize: "40px" }}>🏪</span>
          <h3 style={{ margin: "12px 0 6px", fontSize: "18px", color: "var(--adm-text)" }}>
            {search || statusFilter !== "All" ? "No Matching Shops" : "No Shops Registered Yet"}
          </h3>
          <p style={{ color: "var(--adm-text-muted)", fontSize: "13px", maxWidth: "420px", margin: "0 auto 16px" }}>
            {search || statusFilter !== "All"
              ? "Try a different search keyword or reset the status filter."
              : "Click Add New Shop to register your counter location and GPS coordinates."}
          </p>
          {search || statusFilter !== "All" ? (
            <button
              type="button"
              className="adm-btn adm-btn-secondary"
              onClick={() => {
                setSearch("");
                setStatusFilter("All");
              }}
            >
              Reset Filters
            </button>
          ) : (
            <button
              type="button"
              className="adm-btn adm-btn-primary"
              onClick={() => {
                setEditingShop(null);
                setModalOpen(true);
              }}
            >
              + Add Your First Shop
            </button>
          )}
        </div>
      ) : viewMode === "table" ? (
        <div className="adm-card adm-table-card">
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th style={{ width: "36px", textAlign: "center" }}>#</th>
                  <th>Shop</th>
                  <th>Location</th>
                  <th style={{ textAlign: "center" }}>Queue</th>
                  <th style={{ textAlign: "center" }}>Waiting</th>
                  <th style={{ textAlign: "center" }}>Status</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((shop, idx) => {
                  const shopTokens = queueByShop[String(shop.id)] || [];
                  const waiting = shopTokens.filter((t) => t.status === "Waiting").length;
                  return (
                    <tr
                      key={shop.id ?? `shop-row-${idx}`}
                      style={{ cursor: "pointer" }}
                      onClick={() => navigate(`/owner/shops/${shop.id}`)}
                    >
                      <td style={{ textAlign: "center", color: "var(--adm-text-faint)" }}>{idx + 1}</td>
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                          <ShopImage
                            shop={shop}
                            style={{
                              width: "36px",
                              height: "36px",
                              borderRadius: "8px",
                              objectFit: "cover",
                              border: "1px solid var(--adm-border)",
                            }}
                            fallback={
                              <div
                                style={{
                                  width: "36px",
                                  height: "36px",
                                  borderRadius: "8px",
                                  background: "var(--adm-surface-subtle)",
                                  border: "1px solid var(--adm-border)",
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  fontSize: "18px",
                                  flexShrink: 0,
                                }}
                              >
                                🏪
                              </div>
                            }
                          />
                          <div>
                            <div style={{ fontWeight: 600, color: "var(--adm-text)" }}>{shop.name}</div>
                            <div style={{ fontSize: "11px", color: "var(--adm-text-muted)" }}>ID: #{shop.id}</div>
                          </div>
                        </div>
                      </td>
                      <td style={{ fontSize: "12.5px", color: "var(--adm-text-secondary)" }}>
                        {shop.location}
                      </td>
                      <td style={{ textAlign: "center" }}>
                        <span className={`adm-badge ${shop.isQueueOpen ? "adm-badge-success" : "adm-badge-neutral"}`}>
                          {shop.isQueueOpen ? "Open" : "Closed"}
                        </span>
                      </td>
                      <td style={{ textAlign: "center", fontWeight: 600 }}>{waiting}</td>
                      <td style={{ textAlign: "center" }}>
                        <span className={`adm-badge ${shop.isActive ? "adm-badge-role-admin" : "adm-badge-danger"}`}>
                          {shop.isActive ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td style={{ textAlign: "right", whiteSpace: "nowrap" }} onClick={(e) => e.stopPropagation()}>
                        <div style={{ display: "inline-flex", gap: "6px" }}>
                          <button
                            type="button"
                            className="adm-btn adm-btn-sm adm-btn-secondary"
                            onClick={() => navigate(`/owner/queue?shop=${shop.id}`)}
                          >
                            Queue
                          </button>
                          <button
                            type="button"
                            className="adm-btn adm-btn-sm adm-btn-secondary"
                            onClick={() => {
                              setEditingShop(shop);
                              setModalOpen(true);
                            }}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className={`adm-btn adm-btn-sm ${shop.isQueueOpen ? "adm-btn-secondary" : "adm-btn-primary"}`}
                            disabled={String(togglingShopId) === String(shop.id)}
                            onClick={() => toggleShopQueueOpen(shop)}
                          >
                            {String(togglingShopId) === String(shop.id)
                              ? "..."
                              : shop.isQueueOpen
                              ? "Close"
                              : "Open"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="adm-shops-grid">
          {filtered.map((shop, idx) => {
            const shopTokens = queueByShop[String(shop.id)] || [];
            const waiting = shopTokens.filter((t) => t.status === "Waiting").length;
            const serving =
              shopTokens.find((t) => t.status === "Serving")?.tokenNumber ||
              shop.currentToken ||
              "--";

            return (
              <div
                key={shop.id ?? `shop-card-${idx}`}
                className="adm-shop-card"
                style={{ cursor: "pointer" }}
                onClick={() => navigate(`/owner/shops/${shop.id}`)}
              >
                <div className="adm-shop-card-image-wrap">
                  <ShopImage
                    shop={shop}
                    className="adm-shop-card-img"
                    fallback={
                      <div
                        className="adm-shop-card-img"
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: "38px",
                          background: "var(--adm-surface-subtle)",
                        }}
                      >
                        🏪
                      </div>
                    }
                  />
                  <span
                    className={`adm-badge ${
                      shop.isQueueOpen ? "adm-badge-success" : "adm-badge-neutral"
                    } adm-shop-status-badge`}
                  >
                    {shop.isQueueOpen ? "OPEN NOW" : "CLOSED"}
                  </span>
                  <span
                    className={`adm-badge ${shop.isActive ? "adm-badge-role-admin" : "adm-badge-danger"}`}
                    style={{ position: "absolute", top: "8px", left: "8px", fontSize: "10.5px" }}
                  >
                    {shop.isActive ? "✓ Active" : "✕ Inactive"}
                  </span>
                </div>

                <div className="adm-shop-card-body">
                  <div className="adm-shop-cat-row">
                    <span className="adm-shop-cat">{shop.city || "OUTLET"}</span>
                    <span style={{ fontSize: "11px", color: "var(--adm-text-faint)" }}>ID: #{shop.id}</span>
                  </div>
                  <h3 className="adm-shop-title">{shop.name}</h3>
                  <div className="adm-shop-sub">{shop.location}</div>
                  {shop.latitude && shop.longitude && (
                    <div style={{ fontSize: "11px", color: "var(--adm-text-muted)", marginBottom: "8px" }}>
                      GPS: {shop.latitude}, {shop.longitude}
                    </div>
                  )}

                  <div className="adm-shop-metrics">
                    <div className="adm-shop-metric-item">
                      <span className="adm-shop-metric-label">Serving</span>
                      <span className="adm-shop-metric-val">{serving}</span>
                    </div>
                    <div className="adm-shop-metric-item">
                      <span className="adm-shop-metric-label">Waiting</span>
                      <span className="adm-shop-metric-val">{waiting}</span>
                    </div>
                    <div className="adm-shop-metric-item">
                      <span className="adm-shop-metric-label">Daily Cap</span>
                      <span className="adm-shop-metric-val">{shop.maxDailyTokens || "--"}</span>
                    </div>
                  </div>

                  <div className="own-shop-actions" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className="adm-btn adm-btn-secondary adm-btn-sm"
                      style={{ width: "100%", justifyContent: "center" }}
                      onClick={() => navigate(`/owner/queue?shop=${shop.id}`)}
                    >
                      Manage Live Queue &rarr;
                    </button>
                    <div className="own-shop-actions-row">
                      <button
                        type="button"
                        className="adm-btn adm-btn-secondary adm-btn-sm"
                        onClick={() => {
                          setEditingShop(shop);
                          setModalOpen(true);
                        }}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className={`adm-btn adm-btn-sm ${
                          shop.isQueueOpen ? "adm-btn-secondary" : "adm-btn-primary"
                        }`}
                        disabled={String(togglingShopId) === String(shop.id)}
                        onClick={() => toggleShopQueueOpen(shop)}
                      >
                        {String(togglingShopId) === String(shop.id)
                          ? "..."
                          : shop.isQueueOpen
                          ? "Close"
                          : "Open"}
                      </button>
                      {shop.isActive && (
                        <button
                          type="button"
                          className="adm-btn adm-btn-sm adm-btn-secondary"
                          style={{ color: "#dc2626" }}
                          title="Deactivate shop"
                          onClick={() => {
                            if (window.confirm(`Deactivate ${shop.name}?`)) {
                              deactivateShop(shop.id).catch(() => {});
                            }
                          }}
                        >
                          Deactivate
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <OwnerShopModal
          key={editingShop?.id || "new-shop"}
          isOpen={modalOpen}
          onClose={() => setModalOpen(false)}
          editingShop={editingShop}
          onSave={handleSaveModal}
        />
      )}
    </div>
  );
}
