import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AuthBar, NavLinks, ReconnectingBanner } from "../components/AuthBar.jsx";
import { useToast } from "../components/ToastProvider.jsx";
import { api, getApiErrorMessage } from "../utils/api.js";
import { useAuth } from "../utils/auth.jsx";
import { useRoomSocket } from "../utils/useRoomSocket.js";

function formatDuration(ms) {
  if (ms === null || ms === undefined || Number.isNaN(ms)) return "—";
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return hrs > 0 ? `${hrs}h ${pad(mins)}m ${pad(secs)}s` : `${pad(mins)}m ${pad(secs)}s`;
}

export default function SuperAdmin() {
  const { isAdmin } = useAuth();
  const { showSuccess, showError } = useToast();

  const [issues, setIssues] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [resolvingId, setResolvingId] = useState(null);

  const [floorFilter, setFloorFilter] = useState("");
  const [roomFilter, setRoomFilter] = useState("");
  const [topicFilter, setTopicFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [dateFilter, setDateFilter] = useState("");

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const loadTickets = useCallback(
    async ({ silent = false } = {}) => {
      try {
        if (!silent) setLoading(true);
        setError("");
        const [issuesRes, roomsRes] = await Promise.all([
          api.get("/api/issues"),
          api.get("/api/rooms"),
        ]);
        setIssues(Array.isArray(issuesRes.data) ? issuesRes.data : []);
        setRooms(Array.isArray(roomsRes.data) ? roomsRes.data : []);
      } catch (err) {
        const msg = getApiErrorMessage(err, "Could not load Super Admin tickets.");
        setError(msg);
        if (silent) showError(msg);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [showError],
  );

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const { isReconnecting } = useRoomSocket({
    onIssueCreated: () => loadTickets({ silent: true }),
    onIssueUpdated: () => loadTickets({ silent: true }),
    onIssueEscalated: ({ message }) => {
      showError(message || "A ticket was escalated!");
      loadTickets({ silent: true });
    },
    onReconnect: async () => {
      await loadTickets({ silent: true });
      showSuccess("Reconnected. Ticket log synced.");
    },
  });

  async function handleResolve(issueId) {
    try {
      setResolvingId(issueId);
      const { data } = await api.patch(`/api/issues/${issueId}/status`, {
        status: "resolved",
      });
      setIssues((prev) =>
        prev.map((item) => (item._id === issueId ? data : item)),
      );
      showSuccess("Ticket marked resolved.");
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to resolve ticket."));
    } finally {
      setResolvingId(null);
    }
  }

  const floors = useMemo(() => {
    const set = new Set(rooms.map((r) => Number(r.floor) || 1));
    return Array.from(set).sort((a, b) => a - b);
  }, [rooms]);

  const topics = useMemo(() => {
    const set = new Set(issues.map((i) => i.issue).filter(Boolean));
    return Array.from(set).sort();
  }, [issues]);

  const filteredIssues = useMemo(() => {
    return issues.filter((item) => {
      const roomObj = item.room;
      if (floorFilter !== "" && Number(item.location?.floor ?? roomObj?.floor) !== Number(floorFilter)) {
        return false;
      }
      if (roomFilter && String(roomObj?._id || item.room) !== roomFilter) {
        return false;
      }
      if (topicFilter && item.issue !== topicFilter) {
        return false;
      }
      if (statusFilter && item.status !== statusFilter) {
        return false;
      }
      if (dateFilter) {
        const startIso = new Date(item.startedAt || item.createdAt)
          .toISOString()
          .slice(0, 10);
        if (startIso !== dateFilter) return false;
      }
      return true;
    });
  }, [issues, floorFilter, roomFilter, topicFilter, statusFilter, dateFilter]);

  const activeCount = filteredIssues.filter((i) => i.status !== "resolved").length;
  const resolvedTickets = filteredIssues.filter((i) => i.status === "resolved");
  const avgResolutionMs =
    resolvedTickets.length > 0
      ? resolvedTickets.reduce((sum, i) => {
          const dur =
            i.resolutionDurationMs ??
            Math.max(
              0,
              new Date(i.resolvedAt).getTime() -
                new Date(i.startedAt || i.createdAt).getTime(),
            );
          return sum + dur;
        }, 0) / resolvedTickets.length
      : null;

  return (
    <div className="page-shell">
      <ReconnectingBanner isReconnecting={isReconnecting} />

      <div className="page-container">
        <header className="page-header">
          <div>
            <h1>Super Admin — Ticket & SLA Log</h1>
            <p className="page-subtitle">
              Track active elapsed timers, completed resolution durations, and filter across floors, rooms, topics, statuses, and dates.
            </p>
          </div>
          <div className="header-actions">
            <NavLinks dark />
            <AuthBar />
          </div>
        </header>

        {!isAdmin && (
          <div className="editor-error-banner" role="alert">
            Owner / Admin sign-in recommended to manage tickets.{" "}
            <Link to="/login">Sign in</Link>
          </div>
        )}

        <section className="metric-grid">
          <div className="metric-card">
            <span className="metric-label">Filtered Tickets</span>
            <strong className="metric-value">{filteredIssues.length}</strong>
          </div>
          <div className="metric-card" style={{ borderTopColor: "#ef4444" }}>
            <span className="metric-label">Active (Timing Live)</span>
            <strong className="metric-value">{activeCount}</strong>
          </div>
          <div className="metric-card" style={{ borderTopColor: "#22c55e" }}>
            <span className="metric-label">Completed / Retained</span>
            <strong className="metric-value">{resolvedTickets.length}</strong>
          </div>
          <div className="metric-card" style={{ borderTopColor: "#3b82f6" }}>
            <span className="metric-label">Avg Resolution Duration</span>
            <strong className="metric-value">
              {avgResolutionMs !== null ? formatDuration(avgResolutionMs) : "—"}
            </strong>
          </div>
        </section>

        <section className="panel-card form-grid">
          <div className="login-header">
            <h2>Filters</h2>
            <button
              type="button"
              className="editor-btn"
              onClick={() => {
                setFloorFilter("");
                setRoomFilter("");
                setTopicFilter("");
                setStatusFilter("");
                setDateFilter("");
              }}
            >
              Clear Filters
            </button>
          </div>

          <div className="form-fields-row">
            <label className="form-field">
              <span>Floor</span>
              <select
                value={floorFilter}
                onChange={(e) => setFloorFilter(e.target.value)}
              >
                <option value="">All Floors</option>
                {floors.map((fl) => (
                  <option key={fl} value={fl}>
                    Floor {fl}
                  </option>
                ))}
              </select>
            </label>

            <label className="form-field">
              <span>Room</span>
              <select
                value={roomFilter}
                onChange={(e) => setRoomFilter(e.target.value)}
              >
                <option value="">All Rooms</option>
                {rooms.map((r) => (
                  <option key={r._id} value={r._id}>
                    {r.name} (Floor {r.floor})
                  </option>
                ))}
              </select>
            </label>

            <label className="form-field">
              <span>Issue Topic</span>
              <select
                value={topicFilter}
                onChange={(e) => setTopicFilter(e.target.value)}
              >
                <option value="">All Topics</option>
                {topics.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>

            <label className="form-field">
              <span>Status</span>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="">All Statuses</option>
                <option value="open">open</option>
                <option value="accepted">accepted</option>
                <option value="on_the_way">on the way</option>
                <option value="in_progress">in_progress</option>
                <option value="resolved">resolved</option>
              </select>
            </label>

            <label className="form-field">
              <span>Date</span>
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
              />
            </label>
          </div>
        </section>

        {error && (
          <div className="editor-error-banner" role="alert">
            {error}
          </div>
        )}

        {loading ? (
          <p className="rooms-empty">Loading ticket history…</p>
        ) : (
          <div className="panel-card table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Room</th>
                  <th>Floor</th>
                  <th>Issue Topic</th>
                  <th>Status</th>
                  <th>Start Time</th>
                  <th>Resolution Time</th>
                  <th>Total Duration</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredIssues.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: "center" }}>
                      No tickets match the current filters.
                    </td>
                  </tr>
                ) : (
                  filteredIssues.map((item) => {
                    const startMs = new Date(
                      item.startedAt || item.createdAt,
                    ).getTime();
                    const isResolved = item.status === "resolved";
                    const durationMs = isResolved
                      ? (item.resolutionDurationMs ??
                        (item.resolvedAt
                          ? new Date(item.resolvedAt).getTime() - startMs
                          : 0))
                      : nowMs - startMs;

                    return (
                      <tr key={item._id}>
                        <td>
                          {item.room ? <Link to="/admin/map" style={{ color: "#93c5fd" }}>
                            {item.location?.name || item.room?.name || "Room"}
                          </Link> : item.location?.name || "Location unavailable"}
                        </td>
                        <td>Floor {item.location?.floor ?? item.room?.floor ?? "-"}</td>
                        <td>
                          <strong>{item.issue}</strong>{" "}
                          <span className="room-card-meta">({item.category})</span>
                        </td>
                        <td>
                          <span
                            className={`sev-pill ${isResolved ? "sev-low" : `sev-${item.severity}`}`}
                          >
                            {item.status.replaceAll("_", " ")}
                          </span>
                        </td>
                        <td>{new Date(startMs).toLocaleString()}</td>
                        <td>
                          {item.resolvedAt
                            ? new Date(item.resolvedAt).toLocaleString()
                            : "Active"}
                        </td>
                        <td>
                          <code className={isResolved ? "" : "live-timer-pill"}>
                            {formatDuration(durationMs)}
                          </code>
                        </td>
                        <td>
                          {!isResolved && isAdmin && !item.stay ? (
                            <button
                              type="button"
                              className="editor-btn editor-btn-save"
                              disabled={resolvingId === item._id}
                              onClick={() => handleResolve(item._id)}
                            >
                              {resolvingId === item._id ? "…" : "Resolve"}
                            </button>
                          ) : (
                            <span className="room-card-meta">
                              {isResolved ? "Completed" : "Active"}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
