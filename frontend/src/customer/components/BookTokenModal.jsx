import { useState, useEffect } from "react";
import { useCustomer } from "../CustomerContext";
import { fetchShopServiceDetails } from "../customerApi";

export function BookTokenModal() {
  const {
    bookModalOpen,
    setBookModalOpen,
    selectedShopForBooking,
    shops,
    handleConfirmBooking,
    customerProfile,
  } = useCustomer();

  const [shopId, setShopId] = useState("");
  const [service, setService] = useState("");
  const [serviceId, setServiceId] = useState(null);
  const [shopServicesList, setShopServicesList] = useState([]);
  const [counter, setCounter] = useState("");
  const [queueInfo, setQueueInfo] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const currentShop = shops.find((s) => s.id === Number(shopId)) || shops[0] || null;

  useEffect(() => {
    if (selectedShopForBooking) {
      setShopId(selectedShopForBooking.id);
      if (selectedShopForBooking.services && selectedShopForBooking.services[0]) {
        setService(selectedShopForBooking.services[0]);
      }
      if (selectedShopForBooking.counters && selectedShopForBooking.counters[0]) {
        setCounter(selectedShopForBooking.counters[0]);
      }
      setQueueInfo({
        waitingCount: Number(selectedShopForBooking.waitingCount ?? 0),
        currentServing: selectedShopForBooking.currentToken || "--",
        estWaitMins: Number(String(selectedShopForBooking.avgWaitTime || "").replace(/\D+/g, "")) || null,
      });
    }
  }, [selectedShopForBooking, bookModalOpen]);

  useEffect(() => {
    if (!bookModalOpen || !currentShop?.id) return;
    let active = true;
    fetchShopServiceDetails(currentShop.id, { fresh: true }).then((detail) => {
      if (!active || !detail) return;
      if (detail.queue) {
        setQueueInfo(detail.queue);
      }
      if (Array.isArray(detail.services) && detail.services.length > 0) {
        setShopServicesList(detail.services);
        setService(detail.services[0].name);
        setServiceId(detail.services[0].id);
      } else if (detail.serviceId !== null) {
        setServiceId(detail.serviceId);
      }
    });
    return () => {
      active = false;
    };
  }, [bookModalOpen, currentShop?.id]);

  if (!bookModalOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      await handleConfirmBooking({
        shopId,
        serviceId,
        service,
        counter,
        queueInfo,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="cst-modal-backdrop" onClick={() => setBookModalOpen(false)}>
      <div className="cst-modal-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="cst-modal-header">
          <h3 className="cst-modal-title">Book New Queue Token</h3>
          <button
            type="button"
            className="cst-modal-close-btn"
            onClick={() => setBookModalOpen(false)}
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="cst-modal-body">
            {/* Shop Selector */}
            <div>
              <label className="cst-panel-section-title">Select Shop / Destination</label>
              <select
                className="cst-shop-select-box"
                value={shopId}
                onChange={(e) => {
                  const sId = Number(e.target.value);
                  setShopId(sId);
                  const s = shops.find((item) => item.id === sId);
                  if (s) {
                    setService(s.services[0]);
                    setServiceId(s.serviceId ?? null);
                    setShopServicesList([]);
                    setCounter(s.counters[0]);
                  }
                }}
              >
                {shops.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.icon} {s.name} ({s.categoryLabel})
                  </option>
                ))}
              </select>
            </div>

            {/* Live Queue Status (No Time Slots — Instant Token) */}
            <div
              style={{
                background: "#eff6ff",
                border: "1px solid #bfdbfe",
                borderRadius: "var(--cst-radius)",
                padding: "12px 14px",
              }}
            >
              <div style={{ fontSize: "11.5px", fontWeight: 700, color: "#1d4ed8", textTransform: "uppercase", marginBottom: "8px" }}>
                Live Queue Status (Instant Token)
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "8px", textAlign: "center" }}>
                <div style={{ background: "var(--cst-surface)", borderRadius: "8px", padding: "8px" }}>
                  <div style={{ fontSize: "11px", color: "var(--cst-text-muted)" }}>Now Serving</div>
                  <div style={{ fontSize: "16px", fontWeight: 800, color: "var(--cst-text)" }}>
                    {queueInfo?.currentServing || "--"}
                  </div>
                </div>
                <div style={{ background: "var(--cst-surface)", borderRadius: "8px", padding: "8px" }}>
                  <div style={{ fontSize: "11px", color: "var(--cst-text-muted)" }}>People Ahead</div>
                  <div style={{ fontSize: "16px", fontWeight: 800, color: "var(--cst-primary)" }}>
                    {queueInfo?.waitingCount ?? currentShop?.waitingCount ?? 0}
                  </div>
                </div>
                <div style={{ background: "var(--cst-surface)", borderRadius: "8px", padding: "8px" }}>
                  <div style={{ fontSize: "11px", color: "var(--cst-text-muted)" }}>Est. Wait</div>
                  <div style={{ fontSize: "16px", fontWeight: 800, color: "var(--cst-green-text)" }}>
                    {queueInfo?.estWaitMins ? `~${queueInfo.estWaitMins}m` : currentShop?.avgWaitTime || "--"}
                  </div>
                </div>
              </div>
            </div>

            {/* Service & Counter */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
              <div>
                <label className="cst-panel-section-title">Service Type</label>
                <select
                  className="cst-shop-select-box"
                  value={service}
                  onChange={(e) => {
                    const nextName = e.target.value;
                    setService(nextName);
                    const found = shopServicesList.find((s) => s.name === nextName);
                    setServiceId(found ? found.id : currentShop?.serviceId ?? null);
                  }}
                >
                  {(shopServicesList.length > 0
                    ? shopServicesList.map((s) => s.name)
                    : currentShop?.services || ["General Service"]
                  ).map((srv) => (
                    <option key={srv} value={srv}>
                      {srv}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="cst-panel-section-title">Counter</label>
                <select
                  className="cst-shop-select-box"
                  value={counter}
                  onChange={(e) => setCounter(e.target.value)}
                >
                  {(currentShop?.counters || ["Main Counter #01"]).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Customer Details info */}
            <div
              style={{
                padding: "10px 14px",
                borderRadius: "var(--cst-radius)",
                background: "var(--cst-surface-subtle)",
                fontSize: "12.5px",
                color: "var(--cst-text-muted)",
              }}
            >
              Booking for: <strong style={{ color: "var(--cst-text)" }}>{customerProfile.name || "Customer"}</strong>
              {customerProfile.phone ? ` (${customerProfile.phone})` : ""}
            </div>
          </div>

          <div className="cst-modal-footer">
            <button
              type="button"
              className="cst-btn-modal-cancel"
              onClick={() => setBookModalOpen(false)}
            >
              Cancel
            </button>
            <button type="submit" className="cst-btn-modal-submit" disabled={isSubmitting}>
              {isSubmitting ? "Generating Token..." : "Confirm & Generate Token"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

