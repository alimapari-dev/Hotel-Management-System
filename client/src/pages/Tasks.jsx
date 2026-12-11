import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AuthBar, NavLinks, ReconnectingBanner } from "../components/AuthBar.jsx";
import { useToast } from "../components/ToastProvider.jsx";
import { api, getApiErrorMessage } from "../utils/api.js";
import { useAuth } from "../utils/auth.jsx";
import { useRoomSocket } from "../utils/useRoomSocket.js";

const TEAM_FILTERS = [
  { value: "", label: "All Teams" },
  { value: "housekeeping", label: "Housekeeping" },
  { value: "maintenance", label: "Maintenance" },
  { value: "electrician", label: "Electrician" },
  { value: "it", label: "IT" },
  { value: "plumber", label: "Plumber" },
];

export default function Tasks() {
  const { role, canUpdateStatus } = useAuth();
  const { showSuccess, showError } = useToast();

  const defaultTeam =
    role === "housekeeping" || role === "maintenance" ? role : "";
  const [teamFilter, setTeamFilter] = useState(defaultTeam);
  const [issues, setIssues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    if (role === "housekeeping" || role === "maintenance") {
      setTeamFilter(role);
    }
  }, [role]);

  const loadIssues = useCallback(
    async ({ silent = false } = {}) => {
      try {
        if (!silent) setLoading(true);
        setError("");
        const params = { activeOnly: true };
        if (teamFilter) {
          params.team = teamFilter;
        }
        const { data } = await api.get("/api/issues", { params });
        setIssues(Array.isArray(data) ? data : []);
      } catch (err) {
        const msg = getApiErrorMessage(err, "Could not load tasks.");
        setError(msg);
        if (silent) showError(msg);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [teamFilter, showError],
  );

  useEffect(() => {
    loadIssues();
  }, [loadIssues]);

  const { isReconnecting } = useRoomSocket({
    onIssueCreated: () => loadIssues({ silent: true }),
    onIssueUpdated: () => loadIssues({ silent: true }),
    onIssueEscalated: ({ message }) => {
      showError(message || "An issue was escalated.");
      loadIssues({ silent: true });
    },
    onReconnect: async () => {
      await loadIssues({ silent: true });
      showSuccess("Reconnected. Tasks synced.");
    },
  });

  async function handleAction(issueId, nextStatus) {
    try {
      setBusyId(issueId);
      const { data } = await api.patch(`/api/issues/${issueId}/status`, {
        status: nextStatus,
      });
      if (nextStatus === "resolved") {
        setIssues((prev) => prev.filter((item) => item._id !== issueId));
        showSuccess("Issue resolved.");
      } else {
        setIssues((prev) =>
          prev.map((item) => (item._id === issueId ? data : item)),
        );
        showSuccess(`Issue marked ${nextStatus.replaceAll("_", " ")}.`);
      }
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not update task."));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="page-shell">
      <ReconnectingBanner isReconnecting={isReconnecting} />

      <div className="page-container">
        <header className="page-header">
          <div>
            <h1>Staff Tasks</h1>
            <p className="page-subtitle">
              Accept, start, and resolve open room issues by team.
            </p>
          </div>
          <div className="header-actions">
            <NavLinks dark />
            <AuthBar />
          </div>
        </header>

        {!canUpdateStatus && (
          <div className="editor-error-banner" role="alert">
            Sign in as housekeeping, maintenance, frontdesk, or admin to update tasks.{" "}
            <Link to="/login">Sign in</Link>
          </div>
        )}

        <div className="filter-bar">
          {TEAM_FILTERS.map((opt) => (
            <button
              key={opt.value || "all"}
              type="button"
              className={`editor-btn ${teamFilter === opt.value ? "editor-btn-primary" : ""}`}
              onClick={() => setTeamFilter(opt.value)}
            >
              {opt.label}
            </button>
          ))}
          {role === "maintenance" && (
            <button
              type="button"
              className={`editor-btn ${teamFilter === "maintenance,electrician,plumber,it" ? "editor-btn-primary" : ""}`}
              onClick={() => setTeamFilter("maintenance,electrician,plumber,it")}
            >
              All Technical
            </button>
          )}
        </div>

        {error && (
          <div className="editor-error-banner" role="alert">
            {error}
          </div>
        )}

        {loading ? (
          <p className="rooms-empty">Loading tasks…</p>
        ) : issues.length === 0 ? (
          <div className="rooms-empty-card">
            <p>No open tasks for the selected team.</p>
          </div>
        ) : (
          <div className="tasks-grid">
            {issues.map((item) => (
              <article key={item._id} className="panel-card task-card">
                <div className="room-card-top">
                  <div>
                    <h2 className="room-card-title">
                      {item.room?.name || "Room"} · {item.issue}
                    </h2>
                    <span className="room-card-meta">
                      {item.category} · Team: {item.assignedTeam}
                      {item.amenity ? ` · Amenity: ${item.amenity}` : ""}
                    </span>
                  </div>
                  <div className="task-badges">
                    <span className={`sev-pill sev-${item.severity}`}>
                      {item.severity}
                    </span>
                    {item.escalated && (
                      <span className="sev-pill sev-critical">Escalated</span>
                    )}
                  </div>
                </div>

                <div className="task-meta">
                  <span>Status: {item.status.replaceAll("_", " ")}</span>
                  <span>Reported by: {item.reportedBy}</span>
                  <span>
                    Limit: {item.catalogEntry?.timeLimitMinutes ?? 30} min
                  </span>
                </div>

                {item.note && <p className="task-note">Note: {item.note}</p>}

                <div className="task-actions">
                  <button
                    type="button"
                    className="editor-btn"
                    disabled={
                      !canUpdateStatus ||
                      busyId === item._id ||
                      item.status !== "open"
                    }
                    onClick={() => handleAction(item._id, "accepted")}
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    className="editor-btn editor-btn-primary"
                    disabled={
                      !canUpdateStatus ||
                      busyId === item._id ||
                      item.status === "in_progress"
                    }
                    onClick={() => handleAction(item._id, "in_progress")}
                  >
                    Start
                  </button>
                  <button
                    type="button"
                    className="editor-btn editor-btn-save"
                    disabled={!canUpdateStatus || busyId === item._id}
                    onClick={() => handleAction(item._id, "resolved")}
                  >
                    Resolve
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
