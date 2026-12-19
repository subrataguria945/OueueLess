import { useState, useEffect } from "react";
import { ShopAvatar } from "../../ShopAvatar";
import { fetchShopServiceDetails } from "../customerApi";
import { formatDistanceLabel, getShopDistanceKm } from "../../locationUtils";
import { buildGoogleMapsDirectionsUrl } from "../../mapConfig";

export function ShopDetailsModal({
  isOpen,
  shop,
  userLocation = null,
  onClose,
  onBookToken,
}) {
  const [detailData, setDetailData] = useState(null);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!isOpen || !shop?.id) return;
    let active = true;
    Promise.resolve().then(async () => {
      if (!active) return;
      setDetailData(null);
      setIsLoading(true);
      const res = await fetchShopServiceDetails(shop.id);
      if (!active) return;
      setDetailData(res || null);
      setIsLoading(false);
    });
    return () => {
      active = false;
    };
  }, [isOpen, shop?.id]);

  if (!isOpen || !shop) return null;

  const raw = detailData?.shop || shop.rawShop || {};
  const displayName = raw.shop_name || raw.name || shop.name || "Shop";
  const description = raw.description || shop.description || "";
  const address =
    [raw.address, raw.city, raw.state, raw.pincode]
      .filter((p) => p && typeof p !== "object" && String(p).trim() && String(p).trim() !== "N/A")
      .join(", ") ||
    shop.location ||
    "Location not set";
  const phone = raw.phone || shop.phone || "";
  const email = raw.email || shop.email || "";
  const ownerName = raw.owner_name || shop.owner || "";
  const maxDailyTokens = raw.max_daily_tokens ?? shop.maxDailyTokens ?? null;
  const distLabel = formatDistanceLabel(getShopDistanceKm(userLocation, shop));
  const directionsUrl = buildGoogleMapsDirectionsUrl({
    latitude: raw.latitude ?? shop.latitude,
    longitude: raw.longitude ?? shop.longitude,
    address,
    name: displayName,
  });

  const servicesList =
    Array.isArray(detailData?.services) && detailData.services.length > 0
      ? detailData.services.map((s) => s.name)
      : Array.isArray(shop.services) && shop.services.length > 0
      ? shop.services
      : ["General Service"];

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1200,
        background: "rgba(15, 23, 42, 0.55)",
        backdropFilter: "blur(3px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "16px",
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: "100%",
          maxWidth: "560px",
          maxHeight: "90vh",
          overflowY: "auto",
          background: "#ffffff",
          borderRadius: "18px",
          border: "1px solid #e2e8f0",
          boxShadow: "0 24px 50px rgba(15, 23, 42, 0.22)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            padding: "18px 20px",
            borderBottom: "1px solid #e2e8f0",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: "12px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <ShopAvatar shop={shop} className="ql-shop-avatar-icon" />
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <h3 style={{ margin: 0, fontSize: "18px", fontWeight: 800, color: "#0f172a" }}>
                  {displayName}
                </h3>
                <span className={`ql-shop-status-badge ${shop.status}`}>
                  <span>●</span> <span>{shop.statusLabel}</span>
                </span>
              </div>
              <div style={{ fontSize: "12.5px", color: "#64748b", marginTop: "3px" }}>
                {shop.categoryLabel || "General"}
                {ownerName ? ` • Owner: ${ownerName}` : ""}
                {distLabel ? ` • ${distLabel}` : ""}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close shop details"
            style={{
              background: "#f1f5f9",
              border: "none",
              borderRadius: "8px",
              width: "32px",
              height: "32px",
              fontSize: "15px",
              fontWeight: 700,
              color: "#475569",
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            ✕
          </button>
        </div>

        <div style={{ padding: "18px 20px", display: "flex", flexDirection: "column", gap: "16px" }}>
          {description && (
            <p style={{ margin: 0, fontSize: "13.5px", color: "#475569", lineHeight: 1.55 }}>
              {description}
            </p>
          )}

          {/* Live Queue Strip */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(3, 1fr)",
              gap: "10px",
              background: "#f8fafc",
              border: "1px solid #e2e8f0",
              borderRadius: "12px",
              padding: "12px",
              textAlign: "center",
            }}
          >
            <div>
              <div style={{ fontSize: "11px", color: "#64748b", fontWeight: 600 }}>Now Serving</div>
              <div style={{ fontSize: "16px", fontWeight: 800, color: "#1665d8", marginTop: "2px" }}>
                {shop.currentServing || "--"}
              </div>
            </div>
            <div>
              <div style={{ fontSize: "11px", color: "#64748b", fontWeight: 600 }}>In Line</div>
              <div style={{ fontSize: "16px", fontWeight: 800, color: "#0f172a", marginTop: "2px" }}>
                {shop.peopleInQueue ?? 0}
              </div>
            </div>
            <div>
              <div style={{ fontSize: "11px", color: "#64748b", fontWeight: 600 }}>Est. Wait</div>
              <div style={{ fontSize: "16px", fontWeight: 800, color: "#059669", marginTop: "2px" }}>
                {shop.estWait || "--"}
              </div>
            </div>
          </div>

          {/* Info Grid */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
              gap: "12px",
              fontSize: "13px",
            }}
          >
            <div>
              <div style={{ fontSize: "11.5px", color: "#64748b" }}>Address</div>
              <div style={{ fontWeight: 600, color: "#0f172a", marginTop: "2px" }}>{address}</div>
            </div>
            {phone && (
              <div>
                <div style={{ fontSize: "11.5px", color: "#64748b" }}>Phone</div>
                <div style={{ fontWeight: 600, color: "#0f172a", marginTop: "2px" }}>{phone}</div>
              </div>
            )}
            {email && (
              <div>
                <div style={{ fontSize: "11.5px", color: "#64748b" }}>Email</div>
                <div style={{ fontWeight: 600, color: "#0f172a", marginTop: "2px" }}>{email}</div>
              </div>
            )}
            {maxDailyTokens && (
              <div>
                <div style={{ fontSize: "11.5px", color: "#64748b" }}>Daily Token Limit</div>
                <div style={{ fontWeight: 600, color: "#0f172a", marginTop: "2px" }}>{maxDailyTokens}</div>
              </div>
            )}
          </div>

          {/* Services */}
          <div>
            <div style={{ fontSize: "12px", fontWeight: 700, color: "#0f172a", marginBottom: "8px" }}>
              Available Services {isLoading ? "(Updating...)" : ""}
            </div>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              {servicesList.map((srv, idx) => (
                <span
                  key={`${srv}-${idx}`}
                  style={{
                    fontSize: "12px",
                    fontWeight: 600,
                    padding: "4px 10px",
                    borderRadius: "999px",
                    background: "#eff6ff",
                    color: "#1d4ed8",
                    border: "1px solid #bfdbfe",
                  }}
                >
                  {srv}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div
          style={{
            padding: "14px 20px",
            borderTop: "1px solid #e2e8f0",
            display: "flex",
            justifyContent: "flex-end",
            gap: "10px",
            background: "#f8fafc",
            borderBottomLeftRadius: "18px",
            borderBottomRightRadius: "18px",
          }}
        >
          {directionsUrl && (
            <a
              href={directionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="ql-btn-modal-cancel"
              style={{ textDecoration: "none", display: "inline-flex", alignItems: "center", gap: "6px" }}
            >
              🧭 Directions
            </a>
          )}
          <button
            type="button"
            className="ql-btn-modal-cancel"
            onClick={onClose}
          >
            Close
          </button>
          <button
            type="button"
            className="ql-btn-modal-submit"
            onClick={() => {
              onClose?.();
              onBookToken?.(shop);
            }}
          >
            Book Token →
          </button>
        </div>
      </div>
    </div>
  );
}
