import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import PortalLayout from "../components/PortalLayout.jsx";
import { useToast } from "../components/ToastProvider.jsx";
import { api, getApiErrorMessage } from "../utils/api.js";
import { useRoomSocket } from "../utils/useRoomSocket.js";

export default function SuperAdminDashboard() {
  const { showError } = useToast();
  const [analytics, setAnalytics] = useState(null);
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadExecutive = useCallback(async () => {
    try {
      setLoading(true);
      const [anaRes, dashRes] = await Promise.all([
        api.get("/api/super-admin/analytics"),
        api.get("/api/dashboard/summary"),
      ]);
      setAnalytics(anaRes.data);
      setActivities(dashRes.data.activities || []);
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to load Executive Dashboard."));
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    loadExecutive();
  }, [loadExecutive]);

  const { reconnecting } = useRoomSocket({
    onIssueCreated: loadExecutive,
    onIssueUpdated: loadExecutive,
    onIssueEscalated: loadExecutive,
    onRoomStatusChanged: loadExecutive,
    onDiningPreorderCreated: loadExecutive,
    onDiningPreorderUpdated: loadExecutive,
    onActivityNew: (entry) => setActivities((prev) => [entry, ...prev].slice(0, 30)),
    onReconnectSync: loadExecutive,
  });

  return (
    <PortalLayout
      panel="super_admin"
      title="Executive Command Center"
      subtitle="Owner-level hotel occupancy, SLA compliance, infrastructure & live operations"
      reconnecting={reconnecting}
      actions={
        <div className="row-actions">
          <Link to="/super-admin/ai-floorplan" className="btn-ghost-sm">
            AI Floor Plan
          </Link>
          <Link to="/super-admin/hotel-builder" className="btn-primary-sm">
            Open Hotel Builder
          </Link>
        </div>
      }
    >
      {loading && !analytics && <div className="skeleton-card">Loading executive metrics…</div>}

      {analytics && (
        <>
          <div className="kpi-grid">
            <div className="kpi-card glass-card">
              <span className="kpi-label">Occupancy Rate</span>
              <strong className="kpi-value">{analytics.occupancyRate}%</strong>
              <small className="muted-text">
                {analytics.occupiedRooms} / {analytics.totalRooms} rooms
              </small>
            </div>
            <div className="kpi-card glass-card">
              <span className="kpi-label">Active / Resolved Tickets</span>
              <strong className="kpi-value">
                {analytics.activeTickets} / {analytics.resolvedTickets}
              </strong>
              <small className="muted-text">Total: {analytics.totalTickets}</small>
            </div>
            <div className="kpi-card glass-card">
              <span className="kpi-label">Avg Resolution Time</span>
              <strong className="kpi-value">{analytics.avgResolutionMinutes} min</strong>
              <small className="muted-text">
                Avg Assign: {analytics.avgAssignmentMinutes} min
              </small>
            </div>
            <div className="kpi-card glass-card">
              <span className="kpi-label">SLA Compliance</span>
              <strong className="kpi-value">{analytics.slaComplianceRate}%</strong>
              <small className="muted-text">
                Overdue: {analytics.overduePercentage}%
              </small>
            </div>
            <div className="kpi-card glass-card">
              <span className="kpi-label">Dining Requests</span>
              <strong className="kpi-value">{analytics.diningStats?.total ?? 0}</strong>
              <small className="muted-text">
                Pending: {analytics.diningStats?.pending ?? 0} · Served:{" "}
                {analytics.diningStats?.served ?? 0}
              </small>
            </div>
          </div>

          <div className="two-col-grid">
            <section className="glass-card">
              <div className="card-header-row">
                <h3>Department Performance</h3>
                <Link to="/super-admin/analytics" className="link-inline">
                  Full Analytics
                </Link>
              </div>
              <div className="bar-list">
                {(analytics.departmentPerformance || []).map((d) => {
                  const pct =
                    d.total > 0 ? Math.round((d.resolved / d.total) * 100) : 0;
                  return (
                    <div key={d.department} className="bar-item">
                      <div className="bar-head">
                        <strong>{d.department.toUpperCase()}</strong>
                        <span>
                          {d.resolved}/{d.total} resolved · {d.avgMinutes}m avg
                        </span>
                      </div>
                      <div className="bar-track">
                        <div className="bar-fill" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="glass-card">
              <h3>Recurring Rooms & Top Issues</h3>
              <div className="split-mini-grid">
                <div>
                  <h4>Rooms with Most Issues</h4>
                  <ul className="clean-list">
                    {(analytics.recurringRooms || []).map((r) => (
                      <li key={r.room} className="clean-list-item">
                        <span>{r.room}</span>
                        <strong>{r.count}</strong>
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4>Top Issue Topics</h4>
                  <ul className="clean-list">
                    {(analytics.topIssues || []).map((t) => (
                      <li key={t.topic} className="clean-list-item">
                        <span>{t.topic}</span>
                        <strong>{t.count}</strong>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </section>
          </div>

          <div className="two-col-grid" style={{ marginTop: "16px" }}>
            <section className="glass-card">
              <h3>Staff Efficiency</h3>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Staff</th>
                    <th>Assigned</th>
                    <th>Resolved</th>
                    <th>Avg Time</th>
                  </tr>
                </thead>
                <tbody>
                  {(analytics.staffEfficiency || []).map((s) => (
                    <tr key={s.staffId}>
                      <td>{s.name}</td>
                      <td>{s.total}</td>
                      <td>{s.resolved}</td>
                      <td>{s.avgMinutes}m</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section className="glass-card">
              <h3>Live Hotel Activity</h3>
              {activities.length === 0 ? (
                <p className="empty-state">No live events yet.</p>
              ) : (
                <ul className="clean-list">
                  {activities.slice(0, 8).map((act) => (
                    <li key={act.id} className="clean-list-item">
                      <span>{act.message}</span>
                      <small className="muted-text">
                        {new Date(act.createdAt).toLocaleTimeString()}
                      </small>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </PortalLayout>
  );
}
