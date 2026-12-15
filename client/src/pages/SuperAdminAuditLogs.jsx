import { useCallback, useEffect, useState } from "react";
import PortalLayout from "../components/PortalLayout.jsx";
import { useToast } from "../components/ToastProvider.jsx";
import { api, getApiErrorMessage } from "../utils/api.js";

export default function SuperAdminAuditLogs() {
  const { showError } = useToast();
  const [logs, setLogs] = useState([]);
  const [actionFilter, setActionFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");

  const loadLogs = useCallback(async () => {
    try {
      const { data } = await api.get(
        `/api/super-admin/audit-logs?actionType=${encodeURIComponent(actionFilter)}&actorRole=${encodeURIComponent(roleFilter)}`,
      );
      setLogs(data || []);
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to load audit logs."));
    }
  }, [actionFilter, roleFilter, showError]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  return (
    <PortalLayout
      panel="super_admin"
      title="Audit Logs"
      subtitle="Immutable trail of architectural, security, account, and override events"
    >
      <div className="filter-bar glass-card">
        <select value={actionFilter} onChange={(e) => setActionFilter(e.target.value)}>
          <option value="all">All Action Types</option>
          <option value="LAYOUT_PUBLISHED">LAYOUT_PUBLISHED</option>
          <option value="ROOM_CREATED">ROOM_CREATED</option>
          <option value="ROOM_UPDATED">ROOM_UPDATED</option>
          <option value="ROOM_ARCHIVED">ROOM_ARCHIVED</option>
          <option value="ROOM_DELETED">ROOM_DELETED</option>
          <option value="USER_CREATED">USER_CREATED</option>
          <option value="USER_UPDATED">USER_UPDATED</option>
          <option value="ROLE_PERMISSION_UPDATED">ROLE_PERMISSION_UPDATED</option>
          <option value="SETTINGS_UPDATED">SETTINGS_UPDATED</option>
          <option value="TICKET_OVERRIDDEN">TICKET_OVERRIDDEN</option>
        </select>
        <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
          <option value="all">All Actor Roles</option>
          <option value="super_admin">super_admin</option>
          <option value="admin">admin</option>
        </select>
      </div>

      <div className="glass-card table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Time</th>
              <th>Actor</th>
              <th>Action</th>
              <th>Resource</th>
              <th>Summary & Reason</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((log) => (
              <tr key={log._id}>
                <td>{new Date(log.createdAt).toLocaleString()}</td>
                <td>
                  <strong>{log.actorName}</strong>
                  <small className="block-muted">{log.actorRole}</small>
                </td>
                <td><span className="role-chip">{log.actionType}</span></td>
                <td>{log.resourceType}</td>
                <td>
                  <span>{log.summary}</span>
                  {log.reason && <small className="block-muted">Reason: {log.reason}</small>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </PortalLayout>
  );
}
