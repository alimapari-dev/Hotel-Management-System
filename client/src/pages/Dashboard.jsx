import { useCallback, useEffect, useState } from "react";
import PortalLayout from "../components/PortalLayout.jsx";
import { useToast } from "../components/ToastProvider.jsx";
import { api, getApiErrorMessage } from "../utils/api.js";
import { useAuth } from "../utils/auth.jsx";
import { ROOM_STATUS_OPTIONS } from "../utils/roomGeometry.js";
import { useRoomSocket } from "../utils/useRoomSocket.js";

function formatTimeAgo(isoString) {
  const diffSec = Math.max(
    0,
    Math.floor((Date.now() - new Date(isoString).getTime()) / 1000),
  );
  if (diffSec < 10) return "just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ago`;
}

export default function Dashboard() {
  const { isAdmin } = useAuth();
  const { showSuccess, showError } = useToast();

  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [togglingSim, setTogglingSim] = useState(false);
  const [, setTick] = useState(0);

  const loadSummary = useCallback(
    async ({ silent = false } = {}) => {
      try {
        if (!silent) setLoading(true);
        setError("");
        const { data } = await api.get("/api/dashboard/summary");
        setSummary(data);
      } catch (err) {
        const msg = getApiErrorMessage(err, "Could not load dashboard.");
        setError(msg);
        if (silent) showError(msg);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [showError],
  );

  useEffect(() => {
    loadSummary();
    const timer = setInterval(() => setTick((n) => n + 1), 15000);
    return () => clearInterval(timer);
  }, [loadSummary]);

  const { isReconnecting } = useRoomSocket({
    onStatusChanged: () => loadSummary({ silent: true }),
    onIssueCreated: () => loadSummary({ silent: true }),
    onIssueUpdated: () => loadSummary({ silent: true }),
    onIssueEscalated: ({ message }) => {
      showError(message || "Issue escalated!");
      loadSummary({ silent: true });
    },
    onActivityNew: (entry) => {
      setSummary((prev) =>
        prev
          ? {
              ...prev,
              activities: [
                entry,
                ...(prev.activities || []).filter((a) => a.id !== entry.id),
              ].slice(0, 40),
            }
          : prev,
      );
    },
    onReconnect: async () => {
      await loadSummary({ silent: true });
      showSuccess("Reconnected. Dashboard synced.");
    },
  });

  async function handleToggleSimulation() {
    const running = Boolean(summary?.simulationRunning);
    try {
      setTogglingSim(true);
      const endpoint = running
        ? "/api/dashboard/simulation/stop"
        : "/api/dashboard/simulation/start";
      const { data } = await api.post(endpoint);
      setSummary((prev) =>
        prev ? { ...prev, simulationRunning: Boolean(data.running) } : prev,
      );
      showSuccess(
        data.running ? "Simulation mode started." : "Simulation mode stopped.",
      );
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not toggle simulation."));
    } finally {
      setTogglingSim(false);
    }
  }

  return (
    <PortalLayout
      panel="admin"
      title="Operations Dashboard"
      subtitle="Real-time hotel occupancy, ticket queues, staff readiness, and dining alerts"
      reconnecting={isReconnecting}
      actions={
        isAdmin && (
          <button
            type="button"
            className={`editor-btn ${summary?.simulationRunning ? "editor-btn-danger" : ""}`}
            disabled={togglingSim}
            onClick={handleToggleSimulation}
          >
            {summary?.simulationRunning ? "Stop Simulation" : "Simulation Mode"}
          </button>
        )
      }
    >
      <div className="page-container">
        {error && (
          <div className="editor-error-banner" role="alert">
            {error}
          </div>
        )}

        {loading || !summary ? (
          <p className="rooms-empty">Loading dashboard…</p>
        ) : (
          <>
            <section className="kpi-grid">
              <div className="kpi-card glass-card">
                <span className="kpi-label">Total Rooms</span>
                <strong className="kpi-value">{summary.totalRooms ?? 0}</strong>
              </div>
              <div className="kpi-card glass-card">
                <span className="kpi-label">Occupied Rooms</span>
                <strong className="kpi-value">{summary.occupiedRooms ?? 0}</strong>
              </div>
              <div className="kpi-card glass-card">
                <span className="kpi-label">Available Rooms</span>
                <strong className="kpi-value">{summary.availableRooms ?? 0}</strong>
              </div>
              <div className="kpi-card glass-card">
                <span className="kpi-label">Rooms Needing Attention</span>
                <strong className="kpi-value">{summary.roomsRequiringAttention ?? 0}</strong>
              </div>
              <div className="kpi-card glass-card">
                <span className="kpi-label">Active Tickets</span>
                <strong className="kpi-value">{summary.totalOpenIssues ?? 0}</strong>
              </div>
              <div className="kpi-card glass-card">
                <span className="kpi-label">Unassigned Tickets</span>
                <strong className="kpi-value">{summary.unassignedTickets ?? 0}</strong>
              </div>
              <div className="kpi-card glass-card">
                <span className="kpi-label">Overdue Tickets</span>
                <strong className="kpi-value">{summary.overdueTickets ?? 0}</strong>
              </div>
              <div className="kpi-card glass-card">
                <span className="kpi-label">Resolved Tickets</span>
                <strong className="kpi-value">{summary.resolvedCount ?? 0}</strong>
              </div>
              <div className="kpi-card glass-card">
                <span className="kpi-label">Available Staff</span>
                <strong className="kpi-value">
                  {summary.availableStaff ?? 0} / {summary.totalStaff ?? 0}
                </strong>
              </div>
              <div className="kpi-card glass-card">
                <span className="kpi-label">Pending Food Orders</span>
                <strong className="kpi-value">{summary.pendingFoodOrders ?? 0}</strong>
              </div>
            </section>

            <section className="panel-card">
              <h2>Rooms by Status ({summary.totalRooms} total)</h2>
              <div className="metric-grid">
                {ROOM_STATUS_OPTIONS.map((opt) => (
                  <div
                    key={opt.value}
                    className="metric-card"
                    style={{ borderTopColor: opt.color }}
                  >
                    <span className="metric-label">
                      <opt.Icon size={15} aria-hidden="true" /> {opt.label}
                    </span>
                    <strong className="metric-value">
                      {summary.roomCountsByStatus?.[opt.value] ?? 0}
                    </strong>
                  </div>
                ))}
              </div>
            </section>

            <section className="dashboard-split">
              <div className="panel-card">
                <h2>Open Issues by Severity ({summary.totalOpenIssues})</h2>
                <div className="metric-grid severity-grid">
                  {["low", "medium", "high", "critical"].map((sev) => (
                    <div key={sev} className="metric-card">
                      <span className={`sev-pill sev-${sev}`}>{sev}</span>
                      <strong className="metric-value">
                        {summary.openIssuesBySeverity?.[sev] ?? 0}
                      </strong>
                    </div>
                  ))}
                </div>
                <div className="resolution-kpi">
                  <span>Average Resolution Time</span>
                  <strong>
                    {summary.averageResolutionMinutes !== null
                      ? `${summary.averageResolutionMinutes} min (${summary.resolvedCount} resolved)`
                      : "No resolved issues yet"}
                  </strong>
                </div>
              </div>

              <div className="panel-card">
                <h2>Live Activity Feed & Notifications</h2>
                {(!summary.activities || summary.activities.length === 0) ? (
                  <p className="page-subtitle">
                    No activity recorded yet. Change a status, check in a guest, or start Simulation mode.
                  </p>
                ) : (
                  <ul className="activity-feed">
                    {summary.activities.map((entry) => (
                      <li key={entry.id} className="activity-item">
                        <span className="activity-msg">{entry.message}</span>
                        <span className="activity-time">
                          {formatTimeAgo(entry.createdAt)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          </>
        )}
      </div>
    </PortalLayout>
  );
}
