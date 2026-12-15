import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import PortalLayout from "../components/PortalLayout.jsx";
import { useToast } from "../components/ToastProvider.jsx";
import { api, getApiErrorMessage } from "../utils/api.js";
import { useRoomSocket } from "../utils/useRoomSocket.js";

const STATUS_LABELS = {
  open: "Submitted",
  assigned: "Assigned",
  accepted: "Accepted",
  in_progress: "In Progress",
  resolved: "Resolved",
};

export default function GuestTickets() {
  const { showError } = useToast();
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadTickets = useCallback(async () => {
    try {
      setLoading(true);
      const { data } = await api.get("/api/issues");
      setTickets(data || []);
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to load your tickets."));
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const { reconnecting } = useRoomSocket({
    onIssueCreated: loadTickets,
    onIssueUpdated: loadTickets,
    onReconnectSync: loadTickets,
  });

  return (
    <PortalLayout
      panel="guest"
      title="My Tickets"
      subtitle="Live status of service requests for your room"
      reconnecting={reconnecting}
      actions={
        <Link to="/guest/report-issue" className="btn-primary-sm">
          + New Request
        </Link>
      }
    >
      {loading ? (
        <div className="skeleton-card">Loading your requests…</div>
      ) : tickets.length === 0 ? (
        <div className="glass-card empty-state">
          <p>You have not reported any issues during this stay.</p>
          <Link to="/guest/report-issue" className="btn-primary-sm">
            Report an Issue
          </Link>
        </div>
      ) : (
        <div className="card-stack">
          {tickets.map((t) => (
            <article key={t._id} className="glass-card ticket-card-guest">
              <div className="card-header-row">
                <div>
                  <span className="ticket-code">{t.ticketCode || String(t._id).slice(-6)}</span>
                  <h3>{t.issue}</h3>
                  <small className="muted-text">
                    {t.category} · Submitted {new Date(t.createdAt).toLocaleString()}
                  </small>
                </div>
                <span className={`pill pill-${t.status}`}>
                  {STATUS_LABELS[t.status] || t.status}
                </span>
              </div>
              {t.note && <p className="ticket-note">{t.note}</p>}
              {t.resolutionNotes && t.status === "resolved" && (
                <p className="ticket-resolution">
                  <strong>Resolution:</strong> {t.resolutionNotes}
                </p>
              )}
            </article>
          ))}
        </div>
      )}
    </PortalLayout>
  );
}
