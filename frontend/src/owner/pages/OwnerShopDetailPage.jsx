import { useState, useEffect } from "react";
import { useParams, useNavigate, Link } from "react-router";
import { useOwner } from "../useOwner";
import { ShopImage } from "../../ShopAvatar";
import { OwnerShopOperationsPanel } from "../components/OwnerShopOperationsPanel";
import { API_BASE_URL, authFetch } from "../../apiClient";
import { formatWktPoint } from "../../locationUtils";

export function OwnerShopDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const {
    shops,
    isShopsLoading,
    queueByShop,
    servicesByShop,
    fetchShopTokens,
    toggleShopQueueOpen,
    togglingShopId,
    deactivateShop,
  } = useOwner();

  const listMatch = shops.find((s) => String(s.id) === String(id)) || null;

  const [apiDetail, setApiDetail] = useState(null);
  const [isDetailLoading, setIsDetailLoading] = useState(false);

  useEffect(() => {
    if (!id) return;
    let active = true;

    const loadDetail = async (silent = false) => {
      if (!active) return;
      if (!silent) setIsDetailLoading(true);
      try {
        const res = await authFetch(`${API_BASE_URL}/shops/${id}`, { method: "GET" });
        if (res.ok) {
          const data = await res.json().catch(() => null);
          const obj = data?.data?.shop || data?.shop || data?.data || data;
          if (active && obj && typeof obj === "object") {
            setApiDetail({ raw: data, shop: obj });
          }
        }
      } catch {
        // Fallback to list data when detail fetch fails
      } finally {
        if (active && !silent) setIsDetailLoading(false);
      }
      if (active) {
        fetchShopTokens(id, { silent: true }).catch(() => {});
      }
    };

    Promise.resolve().then(() => loadDetail(false));

    const syncDetail = () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      loadDetail(true);
    };
    const timerId = setInterval(syncDetail, 10000);
    window.addEventListener("focus", syncDetail);
    document.addEventListener("visibilitychange", syncDetail);

    return () => {
      active = false;
      clearInterval(timerId);
      window.removeEventListener("focus", syncDetail);
      document.removeEventListener("visibilitychange", syncDetail);
    };
  }, [id, fetchShopTokens]);

  const rawDetail = apiDetail?.shop || {};
  const shop = listMatch
    ? {
        ...listMatch,
        description: listMatch.description || rawDetail.description || "",
        phone: listMatch.phone || rawDetail.phone || "",
        email: listMatch.email || rawDetail.email || "",
        address: listMatch.address || rawDetail.address || "",
        city: listMatch.city || rawDetail.city || "",
        state: listMatch.state || rawDetail.state || "",
        pincode: listMatch.pincode || rawDetail.pincode || "",
        latitude: listMatch.latitude !== "" ? listMatch.latitude : rawDetail.latitude ?? "",
        longitude: listMatch.longitude !== "" ? listMatch.longitude : rawDetail.longitude ?? "",
        operatingHours: listMatch.operatingHours || rawDetail.operating_hours || null,
      }
    : rawDetail.shop_id || rawDetail.id
    ? {
        id: rawDetail.shop_id ?? rawDetail.id,
        ownerId: rawDetail.owner_id ?? null,
        name: rawDetail.shop_name || rawDetail.name || "Shop Outlet",
        description: rawDetail.description || "",
        address: rawDetail.address || "",
        city: rawDetail.city || "",
        state: rawDetail.state || "",
        pincode: rawDetail.pincode || "",
        location: [rawDetail.address, rawDetail.city, rawDetail.state, rawDetail.pincode]
          .filter((p) => p && String(p).trim() && String(p).trim() !== "N/A")
          .join(", "),
        phone: rawDetail.phone || "",
        email: rawDetail.email || "",
        latitude: rawDetail.latitude ?? "",
        longitude: rawDetail.longitude ?? "",
        image: rawDetail.shop_image || null,
        maxDailyTokens: rawDetail.max_daily_tokens ?? null,
        operatingHours: rawDetail.operating_hours || null,
        isActive: rawDetail.is_active !== undefined ? Boolean(rawDetail.is_active) : true,
        isQueueOpen:
          rawDetail.is_queue_open !== undefined && rawDetail.is_queue_open !== null
            ? Boolean(rawDetail.is_queue_open)
            : true,
        currentToken: rawDetail.current_token || "--",
        rawShop: rawDetail,
      }
    : null;

  const contextServices = shop?.id ? servicesByShop[String(shop.id)] || [] : [];
  const rawServices =
    contextServices.length > 0
      ? contextServices
      : (Array.isArray(apiDetail?.raw?.data?.services) && apiDetail.raw.data.services) ||
        (Array.isArray(apiDetail?.raw?.services) && apiDetail.raw.services) ||
        (Array.isArray(rawDetail?.services) && rawDetail.services) ||
        [];

  if ((isShopsLoading || isDetailLoading) && !shop) {
    return (
      <div className="adm-page-body">
        <div className="adm-card" style={{ padding: "56px 20px", textAlign: "center" }}>
          <div className="adm-loading-spinner" />
          <p style={{ marginTop: "12px", fontSize: "13px", color: "var(--adm-text-muted)" }}>
            Loading shop details...
          </p>
        </div>
      </div>
    );
  }

  if (!shop) {
    return (
      <div className="adm-page-body">
        <div className="adm-detail-nav" style={{ marginBottom: "14px" }}>
          <button type="button" className="adm-back-link" onClick={() => navigate("/owner/shops")}>
            &larr; Back to My Shops
          </button>
        </div>
        <div className="adm-card" style={{ padding: "56px 20px", textAlign: "center" }}>
          <div style={{ fontSize: "38px", marginBottom: "8px" }}>🏪</div>
          <h2 style={{ margin: "0 0 6px", fontSize: "18px", color: "var(--adm-text)" }}>
            Shop Not Found
          </h2>
          <p style={{ margin: "0 auto 16px", maxWidth: "420px", fontSize: "13px", color: "var(--adm-text-muted)" }}>
            Could not load details for shop ID #{id}.
          </p>
          <button type="button" className="adm-btn adm-btn-primary" onClick={() => navigate("/owner/shops")}>
            Return to My Shops
          </button>
        </div>
      </div>
    );
  }

  const tokens = queueByShop[String(shop.id)] || [];
  const servingToken = tokens.find((t) => t.status === "Serving");
  const waitingCount = tokens.filter((t) => t.status === "Waiting").length;
  const completedCount = tokens.filter((t) => t.status === "Completed").length;
  const wktPoint = formatWktPoint(shop.longitude, shop.latitude);

  return (
    <div className="adm-page-body">
      <div
        className="adm-detail-nav"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "12px",
          flexWrap: "wrap",
          marginBottom: "16px",
        }}
      >
        <button type="button" className="adm-back-link" onClick={() => navigate("/owner/shops")}>
          &larr; Back to My Shops
        </button>

        <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
          <span
            className="adm-badge adm-badge-success"
            style={{ fontSize: "11px", fontWeight: 600 }}
            title="Automatically syncing shop details and live queue every 10 seconds"
          >
            ● Auto Live
          </span>
          <Link to={`/owner/queue?shop=${shop.id}`} className="adm-btn adm-btn-primary adm-btn-sm">
            Manage Live Queue &rarr;
          </Link>
          <button
            type="button"
            className="adm-btn adm-btn-secondary adm-btn-sm"
            onClick={() => navigate(`/owner/shops/${shop.id}/edit`)}
          >
            Edit Shop
          </button>
          <button
            type="button"
            className={`adm-btn adm-btn-sm ${shop.isQueueOpen ? "adm-btn-secondary" : "adm-btn-primary"}`}
            disabled={String(togglingShopId) === String(shop.id)}
            onClick={() => toggleShopQueueOpen(shop)}
          >
            {String(togglingShopId) === String(shop.id)
              ? "Updating..."
              : shop.isQueueOpen
              ? "Close Queue"
              : "Open Queue"}
          </button>
          {shop.isActive && (
            <button
              type="button"
              className="adm-btn adm-btn-sm adm-btn-secondary"
              style={{ color: "#dc2626" }}
              onClick={() => {
                if (window.confirm(`Deactivate ${shop.name}?`)) {
                  deactivateShop(shop.id)
                    .then(() => navigate("/owner/shops"))
                    .catch(() => {});
                }
              }}
            >
              Deactivate
            </button>
          )}
        </div>
      </div>

      {/* Header Card */}
      <div className="adm-card" style={{ padding: "22px", marginBottom: "18px" }}>
        <div style={{ display: "flex", gap: "18px", alignItems: "flex-start", flexWrap: "wrap" }}>
          <div style={{ width: "88px", height: "88px", borderRadius: "14px", overflow: "hidden", flexShrink: 0, border: "1px solid var(--adm-border)", background: "var(--adm-surface-subtle)", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <ShopImage
              shop={shop}
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
              fallback={<span style={{ fontSize: "34px" }}>🏪</span>}
            />
          </div>

          <div style={{ flex: 1, minWidth: "240px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", marginBottom: "6px" }}>
              <h1 className="adm-page-title" style={{ margin: 0 }}>{shop.name}</h1>
              <span className="adm-badge adm-badge-neutral">ID: #{shop.id}</span>
              <span className={`adm-badge ${shop.isQueueOpen ? "adm-badge-success" : "adm-badge-neutral"}`}>
                {shop.isQueueOpen ? "OPEN NOW" : "CLOSED"}
              </span>
              <span className={`adm-badge ${shop.isActive ? "adm-badge-role-admin" : "adm-badge-danger"}`}>
                {shop.isActive ? "✓ Active" : "✕ Inactive"}
              </span>
            </div>

            <p style={{ margin: "0 0 8px", fontSize: "13.5px", color: "var(--adm-text-secondary)" }}>
              {shop.location || "Location not set"}
            </p>
            {shop.description && (
              <p style={{ margin: 0, fontSize: "13px", color: "var(--adm-text-muted)" }}>
                {shop.description}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Live Queue Stats */}
      <div className="adm-stats-grid" style={{ marginBottom: "18px" }}>
        <div className="adm-stat-card">
          <div className="adm-stat-top">
            <span className="adm-stat-label">Now Serving</span>
            <span className="adm-stat-trend">Live</span>
          </div>
          <div className="adm-stat-value" style={{ color: "#2563eb" }}>
            {servingToken?.tokenNumber || shop.currentToken || "--"}
          </div>
          <div className="adm-stat-context">
            {servingToken ? servingToken.customerName : "current counter token"}
          </div>
        </div>

        <div className="adm-stat-card">
          <div className="adm-stat-top">
            <span className="adm-stat-label">Waiting Today</span>
            <span className="adm-stat-trend">Queue</span>
          </div>
          <div className="adm-stat-value">{waitingCount}</div>
          <div className="adm-stat-context">visitors in line</div>
        </div>

        <div className="adm-stat-card">
          <div className="adm-stat-top">
            <span className="adm-stat-label">Completed Today</span>
            <span className="adm-stat-trend">Done</span>
          </div>
          <div className="adm-stat-value">{completedCount}</div>
          <div className="adm-stat-context">served tokens today</div>
        </div>

        <div className="adm-stat-card">
          <div className="adm-stat-top">
            <span className="adm-stat-label">Daily Token Cap</span>
            <span className="adm-stat-trend">Limit</span>
          </div>
          <div className="adm-stat-value">{shop.maxDailyTokens ?? "--"}</div>
          <div className="adm-stat-context">max daily bookings</div>
        </div>
      </div>

      {/* Shop Details & Services */}
      <div className="adm-grid-2-1">
        <div className="adm-card" style={{ padding: "20px" }}>
          <h3 style={{ margin: "0 0 14px", fontSize: "15px", color: "var(--adm-text)" }}>
            Outlet Information &amp; Location
          </h3>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: "14px", fontSize: "13px" }}>
            <div>
              <div style={{ color: "var(--adm-text-muted)", fontSize: "11.5px" }}>Street Address</div>
              <div style={{ fontWeight: 600, color: "var(--adm-text)" }}>{shop.address || "--"}</div>
            </div>
            <div>
              <div style={{ color: "var(--adm-text-muted)", fontSize: "11.5px" }}>City / State</div>
              <div style={{ fontWeight: 600, color: "var(--adm-text)" }}>
                {[shop.city, shop.state].filter(Boolean).join(", ") || "--"}
              </div>
            </div>
            <div>
              <div style={{ color: "var(--adm-text-muted)", fontSize: "11.5px" }}>Pincode</div>
              <div style={{ fontWeight: 600, color: "var(--adm-text)" }}>{shop.pincode || "--"}</div>
            </div>
            <div>
              <div style={{ color: "var(--adm-text-muted)", fontSize: "11.5px" }}>Contact Phone</div>
              <div style={{ fontWeight: 600, color: "var(--adm-text)" }}>{shop.phone || "--"}</div>
            </div>
            <div>
              <div style={{ color: "var(--adm-text-muted)", fontSize: "11.5px" }}>Contact Email</div>
              <div style={{ fontWeight: 600, color: "var(--adm-text)" }}>{shop.email || "--"}</div>
            </div>
            <div>
              <div style={{ color: "var(--adm-text-muted)", fontSize: "11.5px" }}>GPS Coordinates</div>
              <div style={{ fontWeight: 600, color: "var(--adm-text)" }}>
                {wktPoint ? `${shop.latitude}, ${shop.longitude}` : "Not set"}
              </div>
            </div>
          </div>

          {rawServices.length > 0 && (
            <div style={{ marginTop: "18px", paddingTop: "14px", borderTop: "1px solid var(--adm-border)" }}>
              <div style={{ fontSize: "12.5px", fontWeight: 700, color: "var(--adm-text)", marginBottom: "10px" }}>
                Services &amp; Pricing ({rawServices.length})
              </div>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                {rawServices.map((srv, idx) => {
                  const isStr = typeof srv === "string";
                  const label = isStr
                    ? srv
                    : srv?.service_name || srv?.name || srv?.title || `Service #${srv?.service_id ?? srv?.serviceId ?? idx + 1}`;
                  const mins = !isStr ? srv?.estimatedTimeMin ?? srv?.estimated_time_min ?? null : null;
                  const priceRaw = !isStr ? srv?.price ?? srv?.service_price : null;
                  const priceNum = priceRaw !== null && priceRaw !== undefined && String(priceRaw) !== "" ? Number(priceRaw) : null;
                  const priceLabel =
                    priceNum === null || !Number.isFinite(priceNum)
                      ? null
                      : priceNum === 0
                      ? "Free"
                      : `₹${priceNum.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
                  const isPaused = !isStr && (srv?.isActive === false || srv?.is_active === false);

                  return (
                    <span
                      key={srv?.serviceId ?? srv?.service_id ?? srv?.id ?? `srv-${idx}`}
                      className={`adm-badge ${isPaused ? "adm-badge-neutral" : "adm-badge-success"}`}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        padding: "5px 10px",
                        fontSize: "12px",
                        opacity: isPaused ? 0.65 : 1,
                      }}
                    >
                      <strong>{label}</strong>
                      {mins ? <span>• {mins}m</span> : null}
                      {priceLabel ? <span>• {priceLabel}</span> : null}
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="adm-card" style={{ padding: "20px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
            <h3 style={{ margin: 0, fontSize: "15px", color: "var(--adm-text)" }}>
              Today&apos;s Queue ({tokens.length})
            </h3>
            <Link to={`/owner/queue?shop=${shop.id}`} className="adm-card-action-link">
              Full Queue &rarr;
            </Link>
          </div>
          {tokens.length === 0 ? (
            <p style={{ margin: "18px 0", fontSize: "13px", color: "var(--adm-text-muted)" }}>
              No tokens issued for this shop today yet.
            </p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              {tokens.slice(0, 6).map((t, idx) => (
                <div
                  key={t.id ?? `det-tok-${idx}`}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "8px 10px",
                    borderRadius: "8px",
                    border: "1px solid var(--adm-border)",
                    fontSize: "12.5px",
                  }}
                >
                  <div>
                    <strong>{t.tokenNumber}</strong> • {t.customerName}
                  </div>
                  <span className="adm-badge adm-badge-neutral">{t.status}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <OwnerShopOperationsPanel shopId={shop.id} />
    </div>
  );
}
