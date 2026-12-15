import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import PortalLayout from "../components/PortalLayout.jsx";
import { useToast } from "../components/ToastProvider.jsx";
import { api, getApiErrorMessage } from "../utils/api.js";
import { useAuth } from "../utils/auth.jsx";
import { ticketAction } from "../utils/ticketWorkflow.js";
import { ticketLabels } from "../components/guest/serviceAdapter.js";
import { useRoomSocket } from "../utils/useRoomSocket.js";

const departmentLabel = value => ({ it: "IT", frontdesk: "Front desk", all: "All departments" })[value] || (value && value.charAt(0).toUpperCase() + value.slice(1));

const DEPARTMENTS = [
  "all",
  "housekeeping",
  "maintenance",
  "electrician",
  "plumber",
  "it",
  "frontdesk",
  "kitchen",
];

export default function AdminStaff({ portal = "admin" }) {
  const { isAdmin, user } = useAuth();
  const { showSuccess, showError } = useToast();
  const [staff, setStaff] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [deptFilter, setDeptFilter] = useState("all");
  const [resolution, setResolution] = useState({});
  const [busy, setBusy] = useState("");

  const loadStaffAndTasks = useCallback(async () => {
    try {
      const reqs = [api.get("/api/issues?activeOnly=true&view=dispatch")];
      if (isAdmin) {
        reqs.push(api.get("/api/admin/staff"));
      }
      const [issueRes, staffRes] = await Promise.all(reqs);
      setTasks(issueRes.data || []);
      if (staffRes) {
        setStaff(staffRes.data || []);
      }
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to load staff operations."));
    }
  }, [isAdmin, showError]);

  useEffect(() => {
    loadStaffAndTasks();
  }, [loadStaffAndTasks]);

  const { isReconnecting } = useRoomSocket({
    onIssueCreated: loadStaffAndTasks,
    onIssueUpdated: loadStaffAndTasks,
    onIssueQueueChanged: loadStaffAndTasks,
    onStaffChanged: loadStaffAndTasks,
    onReconnect: loadStaffAndTasks,
  });

  const filteredStaff = useMemo(() => {
    if (deptFilter === "all") return staff;
    return staff.filter((s) => s.department === deptFilter);
  }, [staff, deptFilter]);

  const myTeamTasks = tasks;

  async function updateAvailability(member, availability) {
    try {
      await api.patch(`/api/admin/staff/${member._id}/availability`, { availability, version: member.__v });
      showSuccess("Staff availability updated.");
      loadStaffAndTasks();
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not update staff availability."));
    }
  }

  async function updateTaskStatus(ticket, status) {
    try {
      setBusy(ticket._id);
      await api.patch("/api/issues/" + ticket._id + "/status", {
        status, expectedStatus: ticket.status, version: ticket.__v,
        ...(status === "resolved" && (ticket.stay || ticket.isGuestReport) ? { guestResolution: resolution[ticket._id] || "" } : {}),
      });
      showSuccess(status === "accepted" ? "Task accepted." : "Task updated.");
      loadStaffAndTasks();
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not update task."));
      loadStaffAndTasks();
    } finally {
      setBusy("");
    }
  }

  return (
    <PortalLayout
      panel={portal}
      title={portal === "admin" ? "Staff" : "Staff Management & Team Tasks"}
      subtitle={portal !== "admin" && "Workforce directory, workload balance, and live team assignments"}
      reconnecting={isReconnecting}
    >
      {isAdmin && (
        <section className="glass-card" style={{ marginBottom: "20px" }}>
          <div className="card-header-row">
            <h3>Directory</h3>
            <select
              aria-label="Department"
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
            >
              {DEPARTMENTS.map((d) => (
                <option key={d} value={d}>
                  {departmentLabel(d)}
                </option>
              ))}
            </select>
          </div>

          <div className="staff-grid">
            {filteredStaff.map((member) => (
              <div key={member._id} className="staff-card">
                <div className="card-header-row">
                  <strong>{member.name}</strong>
                  <span className="role-chip">{departmentLabel(member.department)}</span>
                </div>
                <small className="muted-text">{member.email}</small>
                <div className="staff-metrics">
                  <span>Active: <strong>{member.activeAssignments}</strong></span>
                  <span>Resolved: <strong>{member.resolvedTickets}</strong></span>
                </div>
                <label className="inline-select">
                  <span>Availability</span>
                  <select
                    value={member.availability || "available"}
                    onChange={(e) => updateAvailability(member, e.target.value)}
                  >
                    <option value="available">Available</option>
                    <option value="busy">Busy</option>
                    <option value="off_duty">Off Duty</option>
                  </select>
                </label>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="glass-card">
        <div className="card-header-row">
          <h3>Team tasks</h3>
          <span className="count-badge">{myTeamTasks.length} open</span>
        </div>

        {myTeamTasks.length === 0 ? (
          <p className="empty-state">No open tasks in queue.</p>
        ) : (
          <div className="card-stack">
            {myTeamTasks.map((ticket) => {
              const next = ticketAction(ticket, user, isAdmin);
              return (
                <div key={ticket._id} className="clean-list-item">
                  <div>
                    <strong>{ticket.location?.name || ticket.room?.name || "Room"} · {ticket.issue}</strong>
                    <small className="block-muted">
                      {ticket.ticketCode} · {ticketLabels[ticket.status]} · {ticket.assignedTeam} · {ticket.assignedTo?.name || "Unassigned"}
                    </small>
                    {ticket.note && <p>{ticket.note}</p>}
                    {ticket.imageUrl && /^data:image\/(webp|jpeg|png);base64,/.test(ticket.imageUrl) &&
                      <a href={ticket.imageUrl} download="ticket-photo">Download photo</a>}
                  </div>
                  <div className="row-actions">
                    {portal === "admin" && (isAdmin || user.role === "frontdesk") && <Link className="btn-ghost-sm"
                      to={"/admin/tickets?ticket=" + ticket._id}>{ticket.assignedTo ? "Assignment" : "Assign staff"}</Link>}
                    {next && <>
                    {next[0] === "resolved" && (ticket.stay || ticket.isGuestReport) && <label>
                      Guest-visible resolution
                      <textarea maxLength={2000} value={resolution[ticket._id] || ""} onChange={(event) =>
                        setResolution((previous) => ({ ...previous, [ticket._id]: event.target.value }))} />
                    </label>}
                    <button type="button" className="btn-primary-sm" disabled={Boolean(busy)}
                      onClick={() => updateTaskStatus(ticket, next[0])}>{next[1]}</button>
                    </>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </PortalLayout>
  );
}
