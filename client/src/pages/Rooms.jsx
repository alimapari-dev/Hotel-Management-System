import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import PortalLayout from "../components/PortalLayout.jsx";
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
import { useBuildingNames } from "../utils/useBuildingNames.js";
import { useRoomSocket } from "../utils/useRoomSocket.js";

export default function Rooms() {
  const { canBuildStructure, canUpdateStatus } = useAuth();
  const { showSuccess, showError } = useToast();

  const { prefix, reloadNames } = useBuildingNames();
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
    onFloorplanUpdated: () => { reloadNames(); loadRooms({ silent: true }); },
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

  async function handleAmenityCondition(roomId, amenityIndex, status) {
    try {
      const { data } = await api.patch(`/api/rooms/${roomId}/amenities-status`, {
        amenityIndex,
        status,
      });
      setRooms((prev) => prev.map((r) => (r._id === roomId ? data : r)));
      showSuccess("Amenity condition updated.");
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not update amenity condition."));
    }
  }

  async function handleDelete(roomId) {
    if (!canBuildStructure) {
      showError("Only Super Admin can delete rooms.");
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
    <PortalLayout
      panel="admin"
      title="Rooms"
      reconnecting={isReconnecting}
      actions={
        canBuildStructure && (
          <Link to="/super-admin/hotel-builder" className="status-nav-link">
            + New Room
          </Link>
        )
      }
    >
      <div className="rooms-container">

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

              const amenities = Array.isArray(room.amenities) ? room.amenities : [];
              const faults = amenities.filter(item => item.status && item.status !== "working").length;

              return (
                <article key={room._id} className="room-card">
                  <div className="room-card-top">
                    <div>
                      <h2 className="room-card-title">{room.name}</h2>
                      <span className="room-card-meta">
                        {prefix(room)}Floor {room.floor}
                      </span>
                    </div>
                    <div className="room-status-control">
                      <label className="room-status-label">
                        <statusMeta.Icon size={16} color={statusMeta.color} aria-hidden="true" />
                        <select
                          aria-label={room.name + " status"}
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
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  </div>

                  <details className="room-measurements">
                    <summary>Dimensions</summary>
                    <small className="block-muted">{pts.length} points &middot; {wallList.length || derivedWalls.length} walls</small>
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
                  </details>

                  {amenities.length > 0 ? (
                    <details>
                      <summary>Amenities ({amenities.length})
                        {faults > 0 && <span className="amenity-warning">{faults} {faults === 1 ? "needs" : "need"} attention</span>}
                      </summary>
                      <div className="amenity-status-list">
                        {amenities.map((am, idx) => (
                          <div key={`${am.type}-${idx}`} className="amenity-status-row">
                            <span>{am.type}</span>
                            <select
                              aria-label={am.type + " condition"}
                              value={am.status || "working"}
                              disabled={!canUpdateStatus}
                              onChange={(e) =>
                                handleAmenityCondition(room._id, idx, e.target.value)
                              }
                            >
                              <option value="working">Working</option>
                              <option value="needs_attention">Needs Attention</option>
                              <option value="not_working">Not Working</option>
                            </select>
                          </div>
                        ))}
                      </div>
                    </details>
                  ) : <small className="block-muted">No amenities</small>}

                  <div className="room-card-actions">
                    <div className="room-card-links">
                      {canBuildStructure && (
                        <Link
                          to={`/super-admin/hotel-builder?roomId=${room._id}`}
                          className="status-nav-link"
                        >
                          Edit Structure
                        </Link>
                      )}
                      <Link
                        to={`/admin/map?roomId=${room._id}`}
                        className="editor-link editor-link-3d"
                      >
                        View 3D
                      </Link>
                    </div>
                    {canBuildStructure && (
                      <button
                        type="button"
                        className="editor-btn editor-btn-danger"
                        onClick={() => handleDelete(room._id)}
                        disabled={deletingId === room._id}
                      >
                        {deletingId === room._id ? "Deleting…" : "Delete"}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </PortalLayout>
  );
}
