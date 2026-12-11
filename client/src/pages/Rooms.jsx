import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AuthBar, NavLinks, ReconnectingBanner } from "../components/AuthBar.jsx";
import { useToast } from "../components/ToastProvider.jsx";
import { api, getApiErrorMessage } from "../utils/api.js";
import { useAuth } from "../utils/auth.jsx";
import {
  ROOM_STATUS_OPTIONS,
  computeAreaSqMeters,
  computePerimeterMeters,
  formatArea,
  formatLength,
  getRoomStatusMeta,
  getWalls,
} from "../utils/roomGeometry.js";
import { useRoomSocket } from "../utils/useRoomSocket.js";

export default function Rooms() {
  const { isAdmin, canUpdateStatus } = useAuth();
  const { showSuccess, showError } = useToast();

  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deletingId, setDeletingId] = useState(null);
  const [updatingStatusId, setUpdatingStatusId] = useState(null);

  const loadRooms = useCallback(async ({ silent = false } = {}) => {
    try {
      if (!silent) {
        setLoading(true);
      }
      setError("");
      const { data } = await api.get("/api/rooms");
      setRooms(Array.isArray(data) ? data : []);
    } catch (err) {
      const msg = getApiErrorMessage(err, "Could not load rooms.");
      setError(msg);
      if (silent) {
        showError(msg);
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, [showError]);

  useEffect(() => {
    loadRooms();
  }, [loadRooms]);

  const { isReconnecting } = useRoomSocket({
    onStatusChanged: ({ roomId, status }) => {
      setRooms((prev) =>
        prev.map((room) =>
          room._id === roomId ? { ...room, status } : room,
        ),
      );
    },
    onReconnect: async () => {
      await loadRooms({ silent: true });
      showSuccess("Reconnected. Rooms synced.");
    },
  });

  async function handleStatusChange(roomId, nextStatus) {
    try {
      setUpdatingStatusId(roomId);
      const { data } = await api.patch(`/api/rooms/${roomId}/status`, {
        status: nextStatus,
      });
      setRooms((prev) =>
        prev.map((room) => (room._id === roomId ? data : room)),
      );
      showSuccess(`Status set to ${getRoomStatusMeta(data.status).label}.`);
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not update status."));
    } finally {
      setUpdatingStatusId(null);
    }
  }

  async function handleDelete(roomId) {
    if (!isAdmin) {
      showError("Only admin can delete rooms.");
      return;
    }

    try {
      setDeletingId(roomId);
      setError("");
      await api.delete(`/api/rooms/${roomId}`);
      setRooms((prev) => prev.filter((room) => room._id !== roomId));
      showSuccess("Room deleted.");
    } catch (err) {
      const msg = getApiErrorMessage(err, "Failed to delete room.");
      setError(msg);
      showError(msg);
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="rooms-page">
      <ReconnectingBanner isReconnecting={isReconnecting} />

      <div className="rooms-container">
        <header className="rooms-header">
          <div>
            <h1>Saved Rooms</h1>
            <p className="rooms-subtitle">
              Manage floorplans, live room status, and 3D views.
            </p>
          </div>
          <div className="rooms-header-actions">
            <NavLinks dark />
            <AuthBar />
            {isAdmin && (
              <Link to="/room-editor" className="status-nav-link">
                + New Room
              </Link>
            )}
          </div>
        </header>

        {error && (
          <div className="editor-error-banner" role="alert">
            {error}
          </div>
        )}

        {loading ? (
          <p className="rooms-empty">Loading rooms…</p>
        ) : rooms.length === 0 ? (
          <div className="rooms-empty-card">
            <p>No rooms saved yet.</p>
            <Link to="/room-editor" className="status-nav-link">
              Create your first room
            </Link>
          </div>
        ) : (
          <div className="rooms-grid">
            {rooms.map((room) => {
              const pts = Array.isArray(room.points) ? room.points : [];
              const wallList = Array.isArray(room.walls) ? room.walls : [];
              const isClosed =
                pts.length >= 3 && wallList.length >= pts.length;
              const derivedWalls = getWalls(pts, isClosed);
              const perimeter = computePerimeterMeters(derivedWalls);
              const area = computeAreaSqMeters(pts);
              const statusMeta = getRoomStatusMeta(room.status);

              return (
                <article key={room._id} className="room-card">
                  <div className="room-card-top">
                    <div>
                      <h2 className="room-card-title">{room.name}</h2>
                      <span className="room-card-meta">
                        Floor {room.floor} · {pts.length} pts ·{" "}
                        {wallList.length || derivedWalls.length} walls
                      </span>
                    </div>
                    <span
                      className="room-status-badge"
                      style={{
                        borderColor: statusMeta.color,
                        color: statusMeta.color,
                      }}
                    >
                      {statusMeta.icon} {statusMeta.label}
                    </span>
                  </div>

                  <dl className="room-card-stats">
                    <div>
                      <dt>Area</dt>
                      <dd>{formatArea(area, "m")}</dd>
                    </div>
                    <div>
                      <dt>Perimeter</dt>
                      <dd>{formatLength(perimeter, "m")}</dd>
                    </div>
                    <div>
                      <dt>Wall Height</dt>
                      <dd>{room.wallHeight ?? 3} m</dd>
                    </div>
                  </dl>

                  <div className="room-status-control">
                    <label className="room-status-label">
                      <span>Room status</span>
                      <select
                        value={room.status || "ready"}
                        disabled={updatingStatusId === room._id}
                        onChange={(e) =>
                          handleStatusChange(room._id, e.target.value)
                        }
                        title={
                          canUpdateStatus
                            ? "Update room status"
                            : "Staff sign-in required to update status"
                        }
                      >
                        {ROOM_STATUS_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.icon} {opt.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="room-card-meta">
                    Amenities: {Array.isArray(room.amenities) ? room.amenities.length : 0}
                  </div>

                  <div className="room-card-actions">
                    <div className="room-card-links">
                      <Link
                        to={`/room-editor/${room._id}`}
                        className="status-nav-link"
                      >
                        Open in Editor
                      </Link>
                      <Link
                        to={`/room-3d/${room._id}`}
                        className="editor-link editor-link-3d"
                      >
                        View 3D
                      </Link>
                    </div>
                    <button
                      type="button"
                      className="editor-btn editor-btn-danger"
                      onClick={() => handleDelete(room._id)}
                      disabled={deletingId === room._id || !isAdmin}
                      title={isAdmin ? "Delete room" : "Admin sign-in required"}
                    >
                      {deletingId === room._id ? "Deleting…" : "Delete"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
