import { useCallback, useEffect, useMemo, useState } from "react";
import PortalLayout from "../components/PortalLayout.jsx";
import { useToast } from "../components/ToastProvider.jsx";
import { api, getApiErrorMessage } from "../utils/api.js";
import { useAuth } from "../utils/auth.jsx";
import { useRoomSocket } from "../utils/useRoomSocket.js";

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
  const { isAdmin, role } = useAuth();
  const { showSuccess, showError } = useToast();
  const [staff, setStaff] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [deptFilter, setDeptFilter] = useState("all");

  const loadStaffAndTasks = useCallback(async () => {
    try {
      const reqs = [api.get("/api/issues?activeOnly=true")];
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

  const { reconnecting } = useRoomSocket({
    onIssueCreated: loadStaffAndTasks,
    onIssueUpdated: loadStaffAndTasks,
    onReconnectSync: loadStaffAndTasks,
  });

  const filteredStaff = useMemo(() => {
    if (deptFilter === "all") return staff;
    return staff.filter((s) => s.department === deptFilter);
  }, [staff, deptFilter]);

  const myTeamTasks = useMemo(() => {
    if (role === "housekeeping") {
      return tasks.filter((t) => t.assignedTeam === "housekeeping");
    }
    if (role === "maintenance") {
      return tasks.filter((t) => t.assignedTeam !== "housekeeping");
    }
    return tasks;
  }, [tasks, role]);

  async function updateAvailability(userId, availability) {
    try {
      await api.patch(`/api/admin/staff/${userId}/availability`, { availability });
      showSuccess("Staff availability updated.");
      loadStaffAndTasks();
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not update staff availability."));
    }
  }

  async function updateTaskStatus(issueId, status) {
    try {
      await api.patch(`/api/issues/${issueId}/status`, { status });
      showSuccess(`Task moved to ${status.replaceAll("_", " ")}.`);
      loadStaffAndTasks();
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not update task."));
    }
  }

  return (
    <PortalLayout
      panel={portal}
      title="Staff Management & Team Tasks"
      subtitle="Workforce directory, workload balance, and live team assignments"
      reconnecting={reconnecting}
    >
      {isAdmin && (
        <section className="glass-card" style={{ marginBottom: "20px" }}>
          <div className="card-header-row">
            <h3>Staff Directory</h3>
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
            >
              {DEPARTMENTS.map((d) => (
                <option key={d} value={d}>
                  {d === "all" ? "All Departments" : d.toUpperCase()}
                </option>
              ))}
            </select>
          </div>

          <div className="staff-grid">
            {filteredStaff.map((member) => (
              <div key={member._id} className="staff-card">
                <div className="card-header-row">
                  <strong>{member.name}</strong>
                  <span className="role-chip">{member.department}</span>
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
                    onChange={(e) => updateAvailability(member._id, e.target.value)}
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
          <h3>Active Team Task Queue</h3>
          <span className="count-badge">{myTeamTasks.length} open</span>
        </div>

        {myTeamTasks.length === 0 ? (
          <p className="empty-state">No open tasks in queue.</p>
        ) : (
          <div className="card-stack">
            {myTeamTasks.map((t) => (
              <div key={t._id} className="clean-list-item">
                <div>
                  <strong>{t.room?.name || "Room"} — {t.issue}</strong>
                  <small className="block-muted">
                    Team: {t.assignedTeam} · Priority: {t.severity} · Assigned:{" "}
                    {t.assignedTo?.name || t.assignedToName || "Unassigned"}
                  </small>
                </div>
                <div className="row-actions">
                  {(t.status === "open" || t.status === "assigned") && (
                    <button
                      type="button"
                      className="btn-ghost-sm"
                      onClick={() => updateTaskStatus(t._id, "accepted")}
                    >
                      Accept
                    </button>
                  )}
                  {t.status !== "in_progress" && t.status !== "resolved" && (
                    <button
                      type="button"
                      className="btn-ghost-sm"
                      onClick={() => updateTaskStatus(t._id, "in_progress")}
                    >
                      Start
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-primary-sm"
                    onClick={() => updateTaskStatus(t._id, "resolved")}
                  >
                    Resolve
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </PortalLayout>
  );
}
