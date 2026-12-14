import { useCallback, useEffect, useMemo, useState } from "react";
import PortalLayout from "../components/PortalLayout.jsx";
import { useToast } from "../components/ToastProvider.jsx";
import { api, getApiErrorMessage } from "../utils/api.js";
import { useAuth } from "../utils/auth.jsx";
import { useRoomSocket } from "../utils/useRoomSocket.js";

const KANBAN_COLUMNS = [
  { key: "open", label: "Submitted" },
  { key: "assigned", label: "Assigned" },
  { key: "accepted", label: "Accepted" },
  { key: "in_progress", label: "In Progress" },
  { key: "resolved", label: "Resolved" },
];

function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms < 0) return "00:00";
  const totalSec = Math.floor(ms / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, "0")}m`;
  }
  return `${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`;
}

export default function AdminTickets({ portal = "admin" }) {
  const { isAdmin } = useAuth();
  const { showSuccess, showError } = useToast();
  const [tickets, setTickets] = useState([]);
  const [staff, setStaff] = useState([]);
  const [viewMode, setViewMode] = useState("table");
  const [nowMs, setNowMs] = useState(Date.now());
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [resolutionNotes, setResolutionNotes] = useState("");
  const [internalNotes, setInternalNotes] = useState("");

  const [filters, setFilters] = useState({
    room: "",
    floor: "",
    category: "",
    priority: "",
    status: "",
    team: "",
  });

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const loadData = useCallback(async () => {
    try {
      const requests = [api.get("/api/issues")];
      if (isAdmin) {
        requests.push(api.get("/api/admin/staff"));
      }
      const [issueRes, staffRes] = await Promise.all(requests);
      setTickets(issueRes.data || []);
      if (staffRes) {
        setStaff(staffRes.data || []);
      }
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to load tickets."));
    }
  }, [isAdmin, showError]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const { reconnecting } = useRoomSocket({
    onIssueCreated: loadData,
    onIssueUpdated: loadData,
    onIssueEscalated: loadData,
    onReconnectSync: loadData,
  });

  const filteredTickets = useMemo(() => {
    return tickets.filter((t) => {
      if (filters.room && !(t.room?.name || "").toLowerCase().includes(filters.room.toLowerCase())) {
        return false;
      }
      if (filters.floor !== "" && String(t.room?.floor) !== filters.floor) {
        return false;
      }
      if (filters.category && t.category !== filters.category) {
        return false;
      }
      if (filters.priority && t.severity !== filters.priority) {
        return false;
      }
      if (filters.status && t.status !== filters.status) {
        return false;
      }
      if (filters.team && t.assignedTeam !== filters.team) {
        return false;
      }
      return true;
    });
  }, [tickets, filters]);

  const categories = useMemo(
    () => Array.from(new Set(tickets.map((t) => t.category).filter(Boolean))),
    [tickets],
  );
  const floors = useMemo(
    () => Array.from(new Set(tickets.map((t) => t.room?.floor).filter((f) => f !== undefined))).sort((a, b) => a - b),
    [tickets],
  );

  async function patchTicket(ticketId, payload, successMsg) {
    try {
      const { data } = await api.patch(`/api/issues/${ticketId}`, payload);
      showSuccess(successMsg);
      setTickets((prev) => prev.map((t) => (t._id === ticketId ? data : t)));
      if (selectedTicket?._id === ticketId) {
        setSelectedTicket(data);
      }
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not update ticket."));
    }
  }

  async function updateStatus(ticketId, status, extra = {}) {
    try {
      const { data } = await api.patch(`/api/issues/${ticketId}/status`, {
        status,
        ...extra,
      });
      showSuccess(`Ticket marked ${status.replaceAll("_", " ")}.`);
      setTickets((prev) => prev.map((t) => (t._id === ticketId ? data : t)));
      if (selectedTicket?._id === ticketId) {
        setSelectedTicket(data);
      }
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not update status."));
    }
  }

  function openInspector(ticket) {
    setSelectedTicket(ticket);
    setInternalNotes(ticket.internalNotes || "");
    setResolutionNotes(ticket.resolutionNotes || "");
  }

  return (
    <PortalLayout
      panel={portal}
      title="Ticket Management"
      subtitle="Assign staff, track SLAs, and monitor live resolution timers"
      reconnecting={reconnecting}
      actions={
        <div className="segmented-toggle">
          <button
            type="button"
            className={viewMode === "table" ? "is-active" : ""}
            onClick={() => setViewMode("table")}
          >
            Table View
          </button>
          <button
            type="button"
            className={viewMode === "kanban" ? "is-active" : ""}
            onClick={() => setViewMode("kanban")}
          >
            Kanban View
          </button>
        </div>
      }
    >
      <div className="filter-bar glass-card">
        <input
          type="text"
          placeholder="Filter room..."
          value={filters.room}
          onChange={(e) => setFilters((f) => ({ ...f, room: e.target.value }))}
        />
        <select
          value={filters.floor}
          onChange={(e) => setFilters((f) => ({ ...f, floor: e.target.value }))}
        >
          <option value="">All Floors</option>
          {floors.map((fl) => (
            <option key={fl} value={fl}>Floor {fl}</option>
          ))}
        </select>
        <select
          value={filters.category}
          onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}
        >
          <option value="">All Categories</option>
          {categories.map((cat) => (
            <option key={cat} value={cat}>{cat}</option>
          ))}
        </select>
        <select
          value={filters.priority}
          onChange={(e) => setFilters((f) => ({ ...f, priority: e.target.value }))}
        >
          <option value="">All Priorities</option>
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
          <option value="critical">Critical</option>
        </select>
        <select
          value={filters.team}
          onChange={(e) => setFilters((f) => ({ ...f, team: e.target.value }))}
        >
          <option value="">All Departments</option>
          <option value="electrician">Electrician</option>
          <option value="plumber">Plumber</option>
          <option value="it">IT</option>
          <option value="housekeeping">Housekeeping</option>
          <option value="maintenance">Maintenance</option>
        </select>
        <select
          value={filters.status}
          onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
        >
          <option value="">All Statuses</option>
          {KANBAN_COLUMNS.map((c) => (
            <option key={c.key} value={c.key}>{c.label}</option>
          ))}
        </select>
      </div>

      {viewMode === "table" ? (
        <div className="glass-card table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Ticket</th>
                <th>Room</th>
                <th>Issue</th>
                <th>Priority</th>
                <th>Department & Staff</th>
                <th>Status</th>
                <th>Timer</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredTickets.map((t) => {
                const startMs = new Date(t.startedAt || t.createdAt).getTime();
                const elapsed =
                  t.status === "resolved"
                    ? t.resolutionDurationMs ?? (t.resolvedAt ? new Date(t.resolvedAt).getTime() - startMs : 0)
                    : Math.max(0, nowMs - startMs);
                return (
                  <tr key={t._id}>
                    <td>
                      <strong>{t.ticketCode || String(t._id).slice(-6)}</strong>
                      <small className="block-muted">{t.reportedBy}</small>
                    </td>
                    <td>
                      <strong>{t.room?.name || "Room"}</strong>
                      <small className="block-muted">F{t.room?.floor ?? "-"}</small>
                    </td>
                    <td>
                      <strong>{t.issue}</strong>
                      <small className="block-muted">{t.category}</small>
                    </td>
                    <td>
                      {isAdmin ? (
                        <select
                          value={t.severity}
                          onChange={(e) =>
                            patchTicket(t._id, { priority: e.target.value }, "Priority updated.")
                          }
                        >
                          <option value="low">low</option>
                          <option value="medium">medium</option>
                          <option value="high">high</option>
                          <option value="critical">critical</option>
                        </select>
                      ) : (
                        <span className={`pill pill-${t.severity}`}>{t.severity}</span>
                      )}
                    </td>
                    <td>
                      <small className="block-muted">{t.assignedTeam}</small>
                      {isAdmin ? (
                        <select
                          value={t.assignedTo?._id || t.assignedTo || ""}
                          onChange={(e) =>
                            patchTicket(
                              t._id,
                              { assignedTo: e.target.value || null },
                              "Staff assignment updated.",
                            )
                          }
                        >
                          <option value="">Unassigned</option>
                          {staff.map((s) => (
                            <option key={s._id} value={s._id}>
                              {s.name} ({s.department})
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span>{t.assignedTo?.name || t.assignedToName || "Unassigned"}</span>
                      )}
                    </td>
                    <td>
                      <span className={`pill pill-${t.status}`}>
                        {t.status.replaceAll("_", " ")}
                      </span>
                    </td>
                    <td className="mono-cell">{formatDuration(elapsed)}</td>
                    <td>
                      <div className="row-actions">
                        <button
                          type="button"
                          className="btn-ghost-sm"
                          onClick={() => openInspector(t)}
                        >
                          Inspect
                        </button>
                        {t.status !== "resolved" && (
                          <button
                            type="button"
                            className="btn-primary-sm"
                            onClick={() => updateStatus(t._id, "resolved")}
                          >
                            Resolve
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="kanban-board">
          {KANBAN_COLUMNS.map((col) => {
            const colItems = filteredTickets.filter((t) => t.status === col.key);
            return (
              <div key={col.key} className="kanban-col glass-card">
                <div className="kanban-col-head">
                  <strong>{col.label}</strong>
                  <span className="count-badge">{colItems.length}</span>
                </div>
                <div className="kanban-cards">
                  {colItems.map((t) => (
                    <div
                      key={t._id}
                      className="kanban-card"
                      onClick={() => openInspector(t)}
                    >
                      <div className="card-header-row">
                        <span className="ticket-code">{t.room?.name || "Room"}</span>
                        <span className={`pill pill-${t.severity}`}>{t.severity}</span>
                      </div>
                      <strong>{t.issue}</strong>
                      <small className="block-muted">
                        {t.assignedTo?.name || t.assignedToName || t.assignedTeam}
                      </small>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {selectedTicket && (
        <div className="modal-backdrop" onClick={() => setSelectedTicket(null)}>
          <div className="modal-card glass-card" onClick={(e) => e.stopPropagation()}>
            <div className="card-header-row">
              <div>
                <span className="ticket-code">
                  {selectedTicket.ticketCode || String(selectedTicket._id).slice(-6)}
                </span>
                <h2>
                  {selectedTicket.room?.name} — {selectedTicket.issue}
                </h2>
              </div>
              <button type="button" className="btn-ghost-sm" onClick={() => setSelectedTicket(null)}>
                Close
              </button>
            </div>

            <p className="muted-text">
              Guest/Reporter: <strong>{selectedTicket.reportedBy}</strong> · Team:{" "}
              <strong>{selectedTicket.assignedTeam}</strong>
            </p>
            {selectedTicket.note && <p className="ticket-note">Guest note: {selectedTicket.note}</p>}

            {isAdmin && (
              <div className="modal-form-grid">
                <label>
                  <span>Internal Notes</span>
                  <textarea
                    rows={2}
                    value={internalNotes}
                    onChange={(e) => setInternalNotes(e.target.value)}
                  />
                </label>
                <label>
                  <span>Resolution Notes</span>
                  <textarea
                    rows={2}
                    value={resolutionNotes}
                    onChange={(e) => setResolutionNotes(e.target.value)}
                  />
                </label>
                <div className="row-actions">
                  <button
                    type="button"
                    className="btn-ghost-sm"
                    onClick={() =>
                      patchTicket(
                        selectedTicket._id,
                        { internalNotes, resolutionNotes },
                        "Notes saved.",
                      )
                    }
                  >
                    Save Notes
                  </button>
                  {selectedTicket.status !== "resolved" && (
                    <button
                      type="button"
                      className="btn-primary-sm"
                      onClick={() =>
                        updateStatus(selectedTicket._id, "resolved", { resolutionNotes })
                      }
                    >
                      Mark Resolved
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="history-section">
              <h4>Status History</h4>
              <ul className="clean-list">
                {(selectedTicket.history || []).map((h, idx) => (
                  <li key={idx} className="clean-list-item">
                    <div>
                      <strong>{h.status}</strong> · {h.actorName} ({h.actorRole})
                      <small className="block-muted">{h.note}</small>
                    </div>
                    <small>{new Date(h.timestamp).toLocaleTimeString()}</small>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </PortalLayout>
  );
}
