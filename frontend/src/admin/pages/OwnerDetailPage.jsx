import React, { useState, useEffect } from "react";
import { useParams, useNavigate, Link } from "react-router";
import { useAdmin } from "../AdminContext";
import { getRoleBadgeClass } from "../adminData";
import { authFetch } from "../../apiClient";
import { getCategoryIcon } from "../../shopUtils";
import { ShopImage } from "../../ShopAvatar";

export function OwnerDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  const {
    ownersData,
    isOwnersLoading,
    handleToggleOwnerStatus,
    updatingOwnerStatusId,
    shopsData,
    detailModalOwner,
    fetchOwners,
    handleOpenEditOwner,
    handleDeleteOwner,
    deletingOwnerId,
  } = useAdmin();

  // Find owner by ID or OwnerCode
  const owner =
    ownersData.find((o) => String(o.id) === String(id) || String(o.ownerCode) === String(id)) ||
    (detailModalOwner && (String(detailModalOwner.id) === String(id) || String(detailModalOwner.ownerCode) === String(id))
      ? detailModalOwner
      : null);

  // Real backend shops for this owner
  const [ownerShops, setOwnerShops] = useState(() => {
    if (Array.isArray(owner?.parsedShopDetails) && owner.parsedShopDetails.length > 0) {
      return owner.parsedShopDetails;
    }
    return [];
  });
  const [isLoadingShops, setIsLoadingShops] = useState(false);

  useEffect(() => {
    if (!owner?.id) return;
    let isMounted = true;

    const fetchOwnerShops = async () => {
      setIsLoadingShops(true);
      try {
        let fetchedList = [];

        // 1. Try GET /owners/shops?owner_id=${owner.id}
        try {
          const ownerShopsBase = import.meta.env.VITE_OWNER_SHOPS_API_URL || `${import.meta.env.VITE_API_URL || "https://queueless-backend-b2qh.onrender.com"}/owners/shops`;
          const res1 = await authFetch(
            `${ownerShopsBase}?owner_id=${owner.id}&page=1&limit=50`,
            { method: "GET" }
          );
          if (res1.ok) {
            const data1 = await res1.json().catch(() => null);
            const list1 = Array.isArray(data1)
              ? data1
              : Array.isArray(data1?.shops)
              ? data1.shops
              : Array.isArray(data1?.data)
              ? data1.data
              : [];
            if (list1.length > 0) fetchedList = list1;
          }
        } catch (_) {}

        // 2. Fallback to owner's embedded shop details if returned with owner profile
        if (
          fetchedList.length === 0 &&
          Array.isArray(owner.parsedShopDetails) &&
          owner.parsedShopDetails.length > 0
        ) {
          fetchedList = owner.parsedShopDetails;
        }

        // 3. Fallback: match from global shopsData or fetch /admin/shops
        if (fetchedList.length === 0) {
          let sourceShops = Array.isArray(shopsData) && shopsData.length > 0 ? shopsData : [];
          if (sourceShops.length === 0) {
            try {
              const allShopsUrl = import.meta.env.VITE_SHOPS_API_URL || `${import.meta.env.VITE_API_URL || "https://queueless-backend-b2qh.onrender.com"}/admin/shops`;
              const resAll = await authFetch(`${allShopsUrl}?page=1&limit=100`, { method: "GET" });
              if (resAll.ok) {
                const dataAll = await resAll.json().catch(() => null);
                sourceShops = Array.isArray(dataAll)
                  ? dataAll
                  : Array.isArray(dataAll?.shops)
                  ? dataAll.shops
                  : Array.isArray(dataAll?.data)
                  ? dataAll.data
                  : [];
              }
            } catch (_) {}
          }

          const oId = Number(owner.id);
          const oUserId = Number(owner.userId || owner.user_id || 0);
          const oEmail = (owner.email || "").toLowerCase().trim();
          const oName = (owner.name || "").toLowerCase().trim();

          const matched = sourceShops.filter((s) => {
            const sOwnerId = s.ownerId ?? s.owner_id ?? s.rawShop?.owner_id;
            const sOwnerUserId = s.ownerUserId ?? s.owner_user_id ?? s.rawShop?.owner_user_id;
            const sEmail = (s.ownerEmail || s.owner_email || s.rawShop?.owner_email || "").toLowerCase().trim();
            const sName = (s.owner || s.owner_name || s.rawShop?.owner_name || "").toLowerCase().trim();

            return (
              (sOwnerId !== undefined && sOwnerId !== null && Number(sOwnerId) === oId) ||
              (oUserId > 0 && sOwnerUserId !== undefined && sOwnerUserId !== null && Number(sOwnerUserId) === oUserId) ||
              (sEmail && oEmail && sEmail === oEmail) ||
              (sName && oName && sName === oName)
            );
          });

          if (matched.length > 0) {
            fetchedList = matched;
          }
        }

        if (isMounted) {
          setOwnerShops(fetchedList);
        }
      } catch (err) {
        console.warn("Could not fetch owner shops:", err);
      } finally {
        if (isMounted) setIsLoadingShops(false);
      }
    };

    fetchOwnerShops();
    return () => {
      isMounted = false;
    };
  }, [owner?.id, owner?.userId, owner?.email, owner?.name, owner?.parsedShopDetails, shopsData]);

  if (isOwnersLoading && !owner) {
    return (
      <div className="adm-page-body">
        <div className="adm-card" style={{ padding: "60px 20px", textAlign: "center" }}>
          <div className="adm-loading-spinner" />
          <h3 style={{ marginTop: "12px", fontSize: "16px", color: "var(--adm-text)" }}>Loading Merchant Profile...</h3>
          <p style={{ color: "var(--adm-text-muted)", fontSize: "13px" }}>Connecting with shop owner database</p>
        </div>
      </div>
    );
  }

  if (!owner) {
    return (
      <div className="adm-page-body">
        <div className="adm-detail-nav">
          <button type="button" className="adm-back-link" onClick={() => navigate("/admin/owners")}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
              <line x1="19" y1="12" x2="5" y2="12" />
              <polyline points="12 19 5 12 12 5" />
            </svg>
            <span>Back to Shop Owners</span>
          </button>
        </div>
        <div className="adm-card" style={{ padding: "60px 20px", textAlign: "center" }}>
          <span style={{ fontSize: "40px" }}>🏢</span>
          <h3 style={{ margin: "14px 0 6px", fontSize: "18px", color: "var(--adm-text)" }}>Merchant Not Found</h3>
          <p style={{ color: "var(--adm-text-muted)", fontSize: "13px", maxWidth: "420px", margin: "0 auto 20px" }}>
            The business owner record with ID <code>{id}</code> could not be found.
          </p>
          <button type="button" className="adm-btn adm-btn-primary" onClick={() => navigate("/admin/owners")}>
            Return to Shop Owners
          </button>
        </div>
      </div>
    );
  }

  const isActive = owner.status === "Active";
  const isUpdating = updatingOwnerStatusId === owner.id;
  // Real active outlets count: strictly 0 if no outlets exist
  const activeShopsCount = ownerShops.length > 0 ? ownerShops.length : (owner.shops ?? 0);
  const maxShopsCount = owner.maxShops !== undefined && owner.maxShops !== null ? owner.maxShops : 0;

  return (
    <div className="adm-page-body">
      {/* Top Back Navigation */}
      <div className="adm-detail-nav">
        <button type="button" className="adm-back-link" onClick={() => navigate("/admin/owners")}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
            <line x1="19" y1="12" x2="5" y2="12" />
            <polyline points="12 19 5 12 12 5" />
          </svg>
          <span>Back to Shop Owners</span>
        </button>
      </div>

      {/* Hero Banner Card */}
      <div className="adm-hero-card">
        <div className="adm-hero-left">
          <div className="adm-hero-avatar">
            {owner.avatarImg ? (
              <img src={owner.avatarImg} alt={owner.name} />
            ) : (
              owner.initial || (owner.name ? owner.name.charAt(0).toUpperCase() : "O")
            )}
          </div>
          <div className="adm-hero-meta">
            <div className="adm-hero-title-row">
              <h1 className="adm-hero-title">{owner.name}</h1>
              <span className={getRoleBadgeClass("Owner")}>Shop Owner</span>
              <span className={`adm-badge ${isActive ? "adm-badge-success" : "adm-badge-danger"}`}>
                {owner.status}
              </span>
            </div>
            <p className="adm-hero-subtitle">
              <span>{owner.email || "No email registered"}</span>
              <span>•</span>
              <span>Code: <strong style={{ color: "var(--adm-text)" }}>{owner.ownerCode || `OWN-${String(owner.id).padStart(4, "0")}`}</strong></span>
              <span>•</span>
              <span>Contact: {owner.phone || "—"}</span>
              <span>•</span>
              <span>Joined: {owner.joinedOn || "Recently"}</span>
            </p>
          </div>
        </div>

        <div className="adm-hero-actions">
          <button
            type="button"
            className={`adm-btn adm-btn-sm ${isActive ? "adm-btn-secondary" : "adm-btn-primary"}`}
            disabled={isUpdating}
            onClick={() => handleToggleOwnerStatus(owner.id)}
          >
            {isUpdating
              ? "Updating..."
              : isActive
              ? "Suspend Account"
              : "Reactivate Account"}
          </button>
          <button
            type="button"
            className="adm-btn adm-btn-sm adm-btn-secondary"
            onClick={() => handleOpenEditOwner(owner)}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
            </svg>
            <span>Edit Owner</span>
          </button>
        </div>
      </div>

      {/* 4 Highlight Stat Cards - 100% Real DB Data */}
      <div className="adm-stats-grid">
        <div className="adm-stat-card">
          <div className="adm-stat-top">
            <span className="adm-stat-label">Outlets Capacity</span>
            <span className="adm-stat-trend" style={{ backgroundColor: "#eff6ff", color: "#2563eb", borderColor: "#bfdbfe" }}>Quota</span>
          </div>
          <div className="adm-stat-value">
            <span>{maxShopsCount}</span>
            <span className="adm-stat-unit">Stores</span>
          </div>
          <div className="adm-stat-context">Maximum permitted counter stores</div>
        </div>

        <div className="adm-stat-card">
          <div className="adm-stat-top">
            <span className="adm-stat-label">Active Outlets</span>
            <span className="adm-stat-trend" style={{ backgroundColor: "#f0fdf4", color: "#15803d", borderColor: "#bbf7d0" }}>Live</span>
          </div>
          <div className="adm-stat-value">
            <span style={{ color: "#2563eb" }}>{activeShopsCount}</span>
            <span className="adm-stat-unit">Outlets Active</span>
          </div>
          <div className="adm-stat-context">Currently configured stores</div>
        </div>

        <div className="adm-stat-card">
          <div className="adm-stat-top">
            <span className="adm-stat-label">Business Location</span>
          </div>
          <div className="adm-stat-value" style={{ fontSize: "15px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={owner.address || ""}>
            {owner.address && owner.address !== "N/A" ? owner.address : "Not Specified"}
          </div>
          <div className="adm-stat-context">Registered business address</div>
        </div>

        <div className="adm-stat-card">
          <div className="adm-stat-top">
            <span className="adm-stat-label">Member Since</span>
          </div>
          <div className="adm-stat-value" style={{ fontSize: "15px" }}>
            {owner.joinedOn || "Recently"}
          </div>
          <div className="adm-stat-context">Initial merchant onboarding</div>
        </div>
      </div>

      {/* Registered Outlets Section Header */}
      <div className="adm-detail-section-header" style={{ margin: "26px 0 16px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div>
          <h3 style={{ fontSize: "16.5px", fontWeight: "700", margin: 0, color: "var(--adm-text)" }}>
            🏪 Registered Outlets ({activeShopsCount})
          </h3>
          <p style={{ margin: "3px 0 0", fontSize: "12.5px", color: "var(--adm-text-muted)" }}>
            Counter stores and queue desks registered under this merchant
          </p>
        </div>
      </div>

      {/* Outlets Grid / Real State */}
      <div>
        {isLoadingShops ? (
          <div className="adm-card" style={{ padding: "40px 20px", textAlign: "center" }}>
            <div className="adm-loading-spinner" />
            <p style={{ color: "var(--adm-text-muted)", fontSize: "13px", marginTop: "12px" }}>
              Checking merchant outlets...
            </p>
          </div>
        ) : ownerShops.length > 0 ? (
          <div className="adm-shops-grid">
            {ownerShops.map((shop, idx) => {
              const shopId = shop.shop_id || shop.id || `shop-${idx}`;
              const shopName = shop.shop_name || shop.name || "Counter Store";
              const shopCategory = shop.category || "General";
              const addressParts = [shop.address, shop.city, shop.state].filter(
                (p) => p && String(p).trim() && String(p).trim() !== "N/A"
              );
              const shopLocation =
                shop.location ||
                (addressParts.length > 0 ? Array.from(new Set(addressParts)).join(", ") : "Store Location");
              const shopCode = shop.shop_code || shop.code || "";
              const isShopActive =
                shop.is_active !== undefined
                  ? Boolean(shop.is_active)
                  : shop.account_status !== undefined
                  ? Boolean(shop.account_status)
                  : shop.isActive !== undefined
                  ? Boolean(shop.isActive)
                  : shop.status === "Suspended" || shop.status === "Inactive"
                  ? false
                  : true;

              const isShopOpen =
                shop.is_queue_open !== undefined && shop.is_queue_open !== null
                  ? Boolean(shop.is_queue_open)
                  : shop.is_open !== undefined
                  ? Boolean(shop.is_open)
                  : shop.isOpen !== undefined
                  ? Boolean(shop.isOpen)
                  : shop.openStatus !== undefined
                  ? String(shop.openStatus).toLowerCase() === "open"
                  : shop.open_status !== undefined
                  ? shop.open_status === true || String(shop.open_status).toLowerCase() === "open"
                  : shop.status === "Closed"
                  ? false
                  : isShopActive;

              const currentToken = shop.current_token || shop.currentServing || shop.current_serving || "--";
              const waitingCount = shop.waiting_count ?? shop.waitingCount ?? 0;
              const avgWait = shop.average_wait_time ? `${shop.average_wait_time} mins` : (shop.avgWaitTime || "--");

              return (
                <div
                  key={shopId}
                  className="adm-shop-card"
                  onClick={() => navigate(`/admin/shops/${shopId}`)}
                  style={{ cursor: "pointer" }}
                  title={`Click to view details & live queue for ${shopName}`}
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
                            fontSize: "40px",
                            background: "var(--adm-surface-subtle)",
                          }}
                        >
                          {getCategoryIcon(shop.category)}
                        </div>
                      }
                    />

                    {/* Open / Closed Live Badge (Top-Right) */}
                    <span
                      className={`adm-badge ${isShopOpen ? "adm-badge-success" : "adm-badge-neutral"} adm-shop-status-badge`}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "5px",
                        fontWeight: 700,
                        fontSize: "11px",
                        padding: "3px 8px",
                        backdropFilter: "blur(6px)",
                      }}
                    >
                      <span
                        style={{
                          width: "6px",
                          height: "6px",
                          borderRadius: "50%",
                          backgroundColor: isShopOpen ? "#10b981" : "#94a3b8",
                          boxShadow: isShopOpen ? "0 0 6px #10b981" : "none",
                        }}
                      />
                      <span>{isShopOpen ? "OPEN NOW" : "CLOSED"}</span>
                    </span>

                    {/* Active / Inactive Registration Badge (Top-Left) */}
                    <span
                      className={`adm-badge ${isShopActive ? "adm-badge-role-admin" : "adm-badge-danger"}`}
                      style={{
                        position: "absolute",
                        top: "8px",
                        left: "8px",
                        fontSize: "10.5px",
                        fontWeight: 600,
                        padding: "2px 7px",
                        backdropFilter: "blur(6px)",
                      }}
                    >
                      {isShopActive ? "✓ Active" : "✕ Inactive"}
                    </span>
                  </div>
                  <div className="adm-shop-card-body">
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "2px" }}>
                      <span className="adm-shop-cat">{shopCategory}</span>
                      {shopCode && (
                        <span className="adm-code-pill" style={{ fontSize: "10px", padding: "1px 6px" }}>
                          {shopCode}
                        </span>
                      )}
                    </div>
                    <h3 className="adm-shop-title" title={shopName}>{shopName}</h3>
                    <div className="adm-shop-sub" title={shopLocation}>
                      <span>📍 {shopLocation}</span>
                      {shop.phone && <span> • 📞 {shop.phone}</span>}
                    </div>

                    <div className="adm-shop-metrics">
                      <div className="adm-shop-metric-item">
                        <span className="adm-shop-metric-label">Serving</span>
                        <span className="adm-shop-metric-val" style={{ color: "#2563eb" }}>{currentToken}</span>
                      </div>
                      <div className="adm-shop-metric-item">
                        <span className="adm-shop-metric-label">Waiting</span>
                        <span className="adm-shop-metric-val">{waitingCount}</span>
                      </div>
                      <div className="adm-shop-metric-item">
                        <span className="adm-shop-metric-label">Avg Wait</span>
                        <span className="adm-shop-metric-val">{avgWait}</span>
                      </div>
                    </div>

                    <div className="adm-shop-card-actions">
                      <Link
                        to={`/admin/shops/${shopId}`}
                        className="adm-btn adm-btn-secondary adm-btn-sm"
                        style={{ flex: 1, textAlign: "center", textDecoration: "none" }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        View Live Queue &rarr;
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="adm-card" style={{ padding: "50px 20px", textAlign: "center" }}>
            <span style={{ fontSize: "36px" }}>🏪</span>
            <h4 style={{ margin: "12px 0 4px", fontSize: "16px", color: "var(--adm-text)" }}>No Outlets Registered</h4>
            <p style={{ color: "var(--adm-text-muted)", fontSize: "13px", maxWidth: "420px", margin: "0 auto" }}>
              This merchant has not registered any store counter or outlet yet.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

