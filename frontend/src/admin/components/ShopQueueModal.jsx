import { useState, useEffect } from "react";
import { useAdmin } from "../AdminContext";
import { fetchShopTokensFromApi, getQueueDefaultFromDate } from "../../shopUtils";

export function ShopQueueModal() {
  const { selectedShopDetail, setSelectedShopDetail, queueModalFilter, setQueueModalFilter } = useAdmin();
  const [tokens, setTokens] = useState([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const shopId = selectedShopDetail?.id;
    let active = true;
    if (!shopId) {
      Promise.resolve().then(() => {
        if (active) setTokens([]);
      });
      return () => {
        active = false;
      };
    }
    Promise.resolve().then(async () => {
      if (!active) return;
      setIsLoading(true);
      const res = await fetchShopTokensFromApi(shopId, { fromDate: getQueueDefaultFromDate() });
      if (!active) return;
      setTokens(res.ok && Array.isArray(res.tokens) ? res.tokens : []);
      setIsLoading(false);
    });
    return () => {
      active = false;
    };
  }, [selectedShopDetail?.id]);

  if (!selectedShopDetail) return null;

  const filtered = tokens.filter(
    (t) => queueModalFilter === "All" || t.status === queueModalFilter
  );

  return (
    <div className="adm-modal-backdrop" onClick={() => setSelectedShopDetail(null)}>
      <div className="adm-modal-dialog adm-modal-xl" onClick={(e) => e.stopPropagation()}>
        <div className="adm-modal-header">
          <div>
            <h3 className="adm-modal-title">{selectedShopDetail.name} — Live Queue</h3>
            <p className="adm-modal-subtitle">
              {selectedShopDetail.category} • Operated by {selectedShopDetail.owner}
            </p>
          </div>
          <button
            type="button"
            className="adm-modal-close"
            onClick={() => setSelectedShopDetail(null)}
          >
            ✕
          </button>
        </div>

        <div className="adm-modal-body">
          <div className="adm-stats-strip">
            <div className="adm-stat-mini">
              <span className="adm-stat-mini-label">Now Serving</span>
              <span className="adm-stat-mini-val" style={{ color: "#2563eb" }}>
                {tokens.find((t) => t.status === "Serving")?.tokenNumber || selectedShopDetail.currentServing || "--"}
              </span>
            </div>
            <div className="adm-stat-mini">
              <span className="adm-stat-mini-label">Waiting Visitors</span>
              <span className="adm-stat-mini-val">
                {tokens.length > 0 ? tokens.filter((t) => t.status === "Waiting").length : selectedShopDetail.waitingCount ?? 0}
              </span>
            </div>
            <div className="adm-stat-mini">
              <span className="adm-stat-mini-label">Average Wait</span>
              <span className="adm-stat-mini-val">{selectedShopDetail.avgWaitTime || "--"}</span>
            </div>
            <div className="adm-stat-mini">
              <span className="adm-stat-mini-label">Daily Tokens</span>
              <span className="adm-stat-mini-val">{tokens.length || selectedShopDetail.dailyTokens || 0}</span>
            </div>
          </div>

          <div style={{ marginTop: "16px" }}>
            <div className="adm-filter-bar" style={{ padding: "8px 0" }}>
              <div className="adm-pill-filters">
                {["All", "Serving", "Waiting", "Completed"].map((filter) => (
                  <button
                    key={filter}
                    type="button"
                    className={`adm-pill-btn ${queueModalFilter === filter ? "active" : ""}`}
                    onClick={() => setQueueModalFilter(filter)}
                  >
                    {filter}
                  </button>
                ))}
              </div>
            </div>

            <div className="adm-table-wrap" style={{ maxHeight: "380px", overflowY: "auto" }}>
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>Token #</th>
                    <th>Customer Name</th>
                    <th>Counter</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {isLoading ? (
                    <tr>
                      <td colSpan="4" className="adm-table-empty">
                        Loading live queue tokens from database...
                      </td>
                    </tr>
                  ) : filtered.length === 0 ? (
                    <tr>
                      <td colSpan="4" className="adm-table-empty">
                        No live queue tokens found for today.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((t, idx) => (
                      <tr key={t.id ?? `modal-tok-${idx}`}>
                        <td className="adm-font-semibold">{t.tokenNumber}</td>
                        <td>{t.customerName}</td>
                        <td>{t.counter}</td>
                        <td>
                          <span
                            className={`adm-badge ${
                              t.status === "Serving"
                                ? "adm-badge-success"
                                : t.status === "Waiting"
                                ? "adm-badge-warning"
                                : "adm-badge-neutral"
                            }`}
                          >
                            {t.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="adm-modal-footer">
          <button
            type="button"
            className="adm-btn adm-btn-secondary"
            onClick={() => setSelectedShopDetail(null)}
          >
            Close Queue View
          </button>
        </div>
      </div>
    </div>
  );
}

