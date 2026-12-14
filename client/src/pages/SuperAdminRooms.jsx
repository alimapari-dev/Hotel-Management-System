import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import PortalLayout from "../components/PortalLayout.jsx";
import { useToast } from "../components/ToastProvider.jsx";
import { api, getApiErrorMessage } from "../utils/api.js";

export default function SuperAdminRooms() {
  const { showSuccess, showError } = useToast();
  const [rooms, setRooms] = useState([]);
  const [includeArchived, setIncludeArchived] = useState(false);

  const loadRooms = useCallback(async () => {
    try {
      const { data } = await api.get(
        `/api/rooms?includeArchived=${includeArchived ? "true" : "false"}`,
      );
      setRooms(data || []);
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to load rooms."));
    }
  }, [includeArchived, showError]);

  useEffect(() => {
    loadRooms();
  }, [loadRooms]);

  async function duplicateRoom(room) {
    try {
      await api.post(`/api/rooms/${room._id}/duplicate`, {
        name: `${room.name} Copy`,
        floor: room.floor,
      });
      showSuccess(`Duplicated ${room.name}.`);
      loadRooms();
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not duplicate room."));
    }
  }

  async function toggleArchive(room) {
    try {
      await api.patch(`/api/rooms/${room._id}/archive`, {
        archived: !room.archived,
      });
      showSuccess(room.archived ? `${room.name} restored.` : `${room.name} archived.`);
      loadRooms();
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not change archive status."));
    }
  }

  async function deleteRoom(room) {
    if (!window.confirm(`Permanently delete ${room.name}?`)) return;
    try {
      await api.delete(`/api/rooms/${room._id}`);
      showSuccess(`${room.name} deleted.`);
      loadRooms();
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not delete room."));
    }
  }

  return (
    <PortalLayout
      panel="super_admin"
      title="Room Configuration"
      subtitle="Owner-only room creation, duplication, archiving, and geometry controls"
      actions={
        <div className="row-actions">
          <label className="checkbox-inline">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
            />
            Show Archived
          </label>
          <Link to="/super-admin/hotel-builder" className="btn-primary-sm">
            + Draw New Room
          </Link>
        </div>
      }
    >
      <div className="glass-card table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Room</th>
              <th>Floor</th>
              <th>Type</th>
              <th>Status</th>
              <th>Vertices / Amenities</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rooms.map((r) => (
              <tr key={r._id} style={r.archived ? { opacity: 0.55 } : undefined}>
                <td>
                  <strong>{r.name}</strong>
                  {r.archived && <small className="block-muted">Archived</small>}
                </td>
                <td>Floor {r.floor}</td>
                <td>{r.roomType || r.kind}</td>
                <td>
                  <span className={`pill pill-${r.status}`}>
                    {r.status.replaceAll("_", " ")}
                  </span>
                </td>
                <td>
                  {r.points?.length || 0} pts · {r.amenities?.length || 0} amenities
                </td>
                <td>
                  <div className="row-actions">
                    <Link
                      to={`/super-admin/hotel-builder?roomId=${r._id}`}
                      className="btn-ghost-sm"
                    >
                      Edit Geometry
                    </Link>
                    <button
                      type="button"
                      className="btn-ghost-sm"
                      onClick={() => duplicateRoom(r)}
                    >
                      Duplicate
                    </button>
                    <button
                      type="button"
                      className="btn-ghost-sm"
                      onClick={() => toggleArchive(r)}
                    >
                      {r.archived ? "Restore" : "Archive"}
                    </button>
                    <button
                      type="button"
                      className="btn-danger-sm"
                      onClick={() => deleteRoom(r)}
                    >
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </PortalLayout>
  );
}
