import { useAdmin } from "../AdminContext";
import { isRegularUser } from "../adminData";

export function ReportsPage() {
  const { dateRange, setDateRange, ownersData, shopsData, usersData } = useAdmin();

  const realOwners = ownersData || [];
  const realShops = shopsData || [];
  const realCustomers = (usersData || []).filter((u) => isRegularUser(u, realOwners));
  const openShopsCount = realShops.filter((s) => s.isOpen !== false && s.openStatus !== "Closed").length;
  const totalWaiting = realShops.reduce((sum, s) => sum + (Number(s.waitingCount) || 0), 0);

  const cityGroups = Object.values(
    realShops.reduce((acc, s) => {
      const city = String(s.city || "Other").trim() || "Other";
      if (!acc[city]) acc[city] = { city, count: 0, open: 0 };
      acc[city].count += 1;
      if (s.isOpen !== false && s.openStatus !== "Closed") acc[city].open += 1;
      return acc;
    }, {})
  ).sort((a, b) => b.count - a.count);

  const maxCityCount = cityGroups.reduce((m, c) => Math.max(m, c.count), 1);

  return (
    <div className="adm-page-body">
      <div className="adm-page-header">
        <div>
          <h1 className="adm-page-title">Analytics & Operations Reports</h1>
          <p className="adm-page-desc">Live operational metrics derived directly from registered merchants, shops, and queues.</p>
        </div>
        <div className="adm-header-actions">
          <select
            className="adm-select"
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value)}
          >
            <option value="Today">Today's Realtime Stats</option>
            <option value="Last 7 Days">Last 7 Days</option>
            <option value="Month to Date">Month to Date</option>
            <option value="Year to Date">Year to Date</option>
          </select>
        </div>
      </div>

      {/* Live Database KPI Cards */}
      <div className="adm-stats-grid">
        <div className="adm-stat-card">
          <div className="adm-stat-top">
            <span className="adm-stat-label">Registered Shops</span>
            <span className="adm-stat-trend">Live</span>
          </div>
          <div className="adm-stat-value">{realShops.length}</div>
          <div className="adm-stat-context">{openShopsCount} currently open for queues</div>
        </div>
        <div className="adm-stat-card">
          <div className="adm-stat-top">
            <span className="adm-stat-label">Active Visitors Waiting</span>
            <span className="adm-stat-trend">Live</span>
          </div>
          <div className="adm-stat-value">{totalWaiting}</div>
          <div className="adm-stat-context">across all registered shop counters</div>
        </div>
        <div className="adm-stat-card">
          <div className="adm-stat-top">
            <span className="adm-stat-label">Merchants &amp; Customers</span>
            <span className="adm-stat-trend">Live</span>
          </div>
          <div className="adm-stat-value">{realOwners.length + realCustomers.length}</div>
          <div className="adm-stat-context">{realOwners.length} owners • {realCustomers.length} customers</div>
        </div>
      </div>

      {/* Analytics Breakdown Grid */}
      <div className="adm-grid-2-1" style={{ marginTop: "24px" }}>
        <div className="adm-card">
          <div className="adm-card-header">
            <div>
              <h3 className="adm-card-title">Registered Shops by City</h3>
              <p className="adm-card-desc">Live distribution of outlets across cities</p>
            </div>
          </div>
          <div className="adm-card-body">
            {cityGroups.length === 0 ? (
              <div style={{ padding: "40px 16px", textAlign: "center", color: "var(--adm-text-muted)", fontSize: "13px" }}>
                No registered shops in the database yet.
              </div>
            ) : (
              <div className="adm-bar-chart">
                {cityGroups.slice(0, 7).map((c) => (
                  <div key={c.city} className="adm-bar-col">
                    <div className="adm-bar-tooltip">
                      <strong>{c.count}</strong> shops
                    </div>
                    <div className="adm-bar-track">
                      <div className="adm-bar-fill" style={{ height: `${Math.round((c.count / maxCityCount) * 100)}%` }} />
                    </div>
                    <span className="adm-bar-label">{c.city}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="adm-card">
          <div className="adm-card-header">
            <div>
              <h3 className="adm-card-title">Live Outlet Breakdown</h3>
              <p className="adm-card-desc">Current queue status by city</p>
            </div>
          </div>
          <div className="adm-card-body">
            {cityGroups.length === 0 ? (
              <div style={{ padding: "32px 12px", textAlign: "center", color: "var(--adm-text-muted)", fontSize: "13px" }}>
                No outlet telemetry recorded yet.
              </div>
            ) : (
              <div className="adm-list-group">
                {cityGroups.slice(0, 5).map((c) => (
                  <div key={c.city} className="adm-list-item">
                    <div className="adm-list-item-info">
                      <div className="adm-list-item-title">{c.city}</div>
                      <div className="adm-list-item-sub">{c.open} open • {c.count - c.open} closed</div>
                    </div>
                    <div className="adm-list-item-metric">{c.count} shops</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

