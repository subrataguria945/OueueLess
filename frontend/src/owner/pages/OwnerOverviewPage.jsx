import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router";
import { useOwner } from "../useOwner";
import { ShopImage } from "../../ShopAvatar";
import { OwnerShopModal } from "../components/OwnerShopModal";

export function OwnerOverviewPage() {
  const navigate = useNavigate();
  const {
    ownerProfile,
    shops,
    isShopsLoading,
    shopsError,
    fetchOwnerShops,
    fetchShopTokens,
    createShop,
    queueByShop,
    toggleShopQueueOpen,
  } = useOwner();

  const [addModalOpen, setAddModalOpen] = useState(false);

  useEffect(() => {
    fetchOwnerShops({ silent: true });
  }, [fetchOwnerShops]);

  const shopIdsKey = shops.map((s) => s.id).filter(Boolean).join(",");
  useEffect(() => {
    if (!shopIdsKey) return;
    shopIdsKey
      .split(",")
      .filter(Boolean)
      .forEach((id) => {
        fetchShopTokens(id, { silent: true });
      });
  }, [shopIdsKey, fetchShopTokens]);

  const totalShops = shops.length;
  const openShops = shops.filter((s) => s.isQueueOpen).length;
  const allTokens = Object.values(queueByShop).flat();
  const waitingTokens = allTokens.filter((t) => t.status === "Waiting").length;
  const servedTokens = allTokens.filter((t) => t.status === "Completed").length;

  return (
    <div className="adm-page-body">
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
          <h1 className="adm-page-title">Welcome, {ownerProfile.name}</h1>
          <p className="adm-page-desc">
            Manage your shop outlets, counter queues, and store locations in real time.
          </p>
        </div>
        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
          <button
            type="button"
            className="adm-btn adm-btn-secondary"
            onClick={() => setAddModalOpen(true)}
          >
            + Add Shop
          </button>
          <Link to="/owner/queue" className="adm-btn adm-btn-primary">
            Open Live Queue &rarr;
          </Link>
        </div>
      </div>

      <div className="adm-stats-grid" style={{ marginBottom: "22px" }}>
        <div className="adm-stat-card">
          <div className="adm-stat-top">
            <span className="adm-stat-label">My Shops</span>
            <span className="adm-stat-trend">Outlets</span>
          </div>
          <div className="adm-stat-value">{totalShops}</div>
          <div className="adm-stat-context">registered store locations</div>
        </div>

        <div className="adm-stat-card">
          <div className="adm-stat-top">
            <span className="adm-stat-label">Open Counters</span>
            <span
              className="adm-stat-trend"
              style={{ backgroundColor: "#ecfdf5", color: "#059669", borderColor: "#a7f3d0" }}
            >
              Live
            </span>
          </div>
          <div className="adm-stat-value" style={{ color: "#059669" }}>
            {openShops}
          </div>
          <div className="adm-stat-context">accepting queue tokens</div>
        </div>

        <div className="adm-stat-card">
          <div className="adm-stat-top">
            <span className="adm-stat-label">Waiting Queue</span>
            <span className="adm-stat-trend">Active</span>
          </div>
          <div className="adm-stat-value" style={{ color: "#2563eb" }}>
            {waitingTokens}
          </div>
          <div className="adm-stat-context">customers waiting across shops</div>
        </div>

        <div className="adm-stat-card">
          <div className="adm-stat-top">
            <span className="adm-stat-label">Tokens Served</span>
            <span className="adm-stat-trend">Done</span>
          </div>
          <div className="adm-stat-value">{servedTokens}</div>
          <div className="adm-stat-context">completed today</div>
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

      <div className="adm-card" style={{ padding: "20px" }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: "16px",
            flexWrap: "wrap",
            gap: "10px",
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: "16px", color: "var(--adm-text)" }}>
              Your Store Outlets
            </h2>
            <p style={{ margin: "2px 0 0", fontSize: "12.5px", color: "var(--adm-text-muted)" }}>
              Quick status overview and one-click queue open/close controls.
            </p>
          </div>
          <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
            <span
              className="adm-badge adm-badge-success"
              style={{ fontSize: "11px", fontWeight: 600 }}
              title="Automatically refreshing your outlets & live queues"
            >
              ● Auto Live
            </span>
            <Link to="/owner/shops" className="adm-btn adm-btn-sm adm-btn-secondary">
              View All Shops
            </Link>
          </div>
        </div>

        {isShopsLoading && shops.length === 0 ? (
          <div style={{ textAlign: "center", padding: "40px 16px" }}>
            <div className="adm-loading-spinner" />
            <p style={{ marginTop: "12px", fontSize: "13px", color: "var(--adm-text-muted)" }}>
              Loading your store outlets...
            </p>
          </div>
        ) : shops.length === 0 ? (
          <div style={{ textAlign: "center", padding: "36px 16px" }}>
            <div style={{ fontSize: "34px", marginBottom: "8px" }}>🏪</div>
            <h3 style={{ margin: "0 0 6px", fontSize: "16px", color: "var(--adm-text)" }}>
              No Shops Added Yet
            </h3>
            <p
              style={{
                margin: "0 auto 14px",
                maxWidth: "420px",
                fontSize: "13px",
                color: "var(--adm-text-muted)",
              }}
            >
              Create your first shop outlet to start accepting customer queue tokens.
            </p>
            <button
              type="button"
              className="adm-btn adm-btn-primary"
              onClick={() => setAddModalOpen(true)}
            >
              + Add Your First Shop
            </button>
          </div>
        ) : (
          <div className="adm-shops-grid">
            {shops.map((shop) => {
              const shopTokens = queueByShop[String(shop.id)] || [];
              const waiting = shopTokens.filter((t) => t.status === "Waiting").length;
              const serving =
                shopTokens.find((t) => t.status === "Serving")?.tokenNumber ||
                shop.currentToken ||
                "--";

              return (
                <div
                  key={shop.id ?? `ov-shop-${shop.name}`}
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
                      className={`adm-badge ${shop.isQueueOpen ? "adm-badge-success" : "adm-badge-neutral"
                        } adm-shop-status-badge`}
                    >
                      {shop.isQueueOpen ? "OPEN NOW" : "CLOSED"}
                    </span>
                  </div>
                  <div className="adm-shop-card-body">
                    <h3 className="adm-shop-title">{shop.name}</h3>
                    <div className="adm-shop-sub">{shop.location}</div>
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
                    <div className="own-shop-actions">
                      <div className="own-shop-actions-row">
                        <Link
                          to={`/owner/queue?shop=${shop.id}`}
                          className="adm-btn adm-btn-secondary adm-btn-sm"
                          onClick={(e) => e.stopPropagation()}
                        >
                          Manage Queue
                        </Link>
                        <button
                          type="button"
                          className={`adm-btn adm-btn-sm ${shop.isQueueOpen ? "adm-btn-secondary" : "adm-btn-primary"
                            }`}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleShopQueueOpen(shop);
                          }}
                        >
                          {shop.isQueueOpen ? "Close" : "Open"}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {addModalOpen && (
        <OwnerShopModal
          key="overview-new-shop"
          isOpen={addModalOpen}
          onClose={() => setAddModalOpen(false)}
          editingShop={null}
          onSave={createShop}
        />
      )}
    </div>
  );
}
