import { lazy, memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import AdminMap from "../components/AdminMap.jsx";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AuthBar, NavLinks, ReconnectingBanner } from "../components/AuthBar.jsx";
import { getRoomBounds } from "../utils/roomBounds.js";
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

const OwnerRoomScene = lazy(() => import("../components/OwnerRoomScene.jsx"));

function formatElapsed(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

function boxesOverlap(a, b) {
  return (
    a.minX < b.maxX - 0.15 &&
    a.maxX > b.minX + 0.15 &&
    a.minZ < b.maxZ - 0.15 &&
    a.maxZ > b.minZ + 0.15
  );
}

function computeHotelLayout(rooms, floorFilter) {
  const filtered =
    floorFilter === "all"
      ? rooms
      : rooms.filter((r) => Number(r.floor) === Number(floorFilter));

  const byFloor = new Map();
  for (const room of filtered) {
    const floor = Number(room.floor) || 1;
    if (!byFloor.has(floor)) byFloor.set(floor, []);
    byFloor.get(floor).push(room);
  }

  const positioned = [];
  const floors = Array.from(byFloor.keys()).sort((a, b) => a - b);

  floors.forEach((floorNum, floorIdx) => {
    const floorRooms = byFloor.get(floorNum);
    const boundsList = floorRooms.map((r) => ({ room: r, b: getRoomBounds(r) }));

    // Check if rooms on this floor already have non-overlapping architectural coordinates
    let hasOverlap = false;
    for (let i = 0; i < boundsList.length && !hasOverlap; i += 1) {
      for (let j = i + 1; j < boundsList.length; j += 1) {
        if (boxesOverlap(boundsList[i].b, boundsList[j].b)) {
          hasOverlap = true;
          break;
        }
      }
    }

    const yOffset = floorFilter === "all" ? floorIdx * 4.6 : 0;

    if (!hasOverlap && boundsList.length > 0) {
      const minX = Math.min(...boundsList.map((item) => item.b.minX));
      const maxX = Math.max(...boundsList.map((item) => item.b.maxX));
      const minZ = Math.min(...boundsList.map((item) => item.b.minZ));
      const maxZ = Math.max(...boundsList.map((item) => item.b.maxZ));
      const floorCx = (minX + maxX) / 2;
      const floorCz = (minZ + maxZ) / 2;

      for (const { room, b } of boundsList) {
        positioned.push({
          room,
          position: [b.cx - floorCx, yOffset, b.cz - floorCz],
        });
      }
    } else {
      const cols = Math.ceil(Math.sqrt(floorRooms.length));
      const spacingX = 9.5;
      const spacingZ = 8.5;
      const offsetX = ((cols - 1) * spacingX) / 2;
      const rows = Math.ceil(floorRooms.length / cols);
      const offsetZ = ((rows - 1) * spacingZ) / 2;

      floorRooms.forEach((room, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        positioned.push({
          room,
          position: [col * spacingX - offsetX, yOffset, row * spacingZ - offsetZ],
        });
      });
    }
  });

  return positioned;
}

export default memo(Room3D);

function Room3D({ adminView = false, onSummaryChange }) {
  const { id: roomId } = useParams();
  const navigate = useNavigate();
  const { isAdmin, isStrictAdmin, canUpdateStatus, isAuthenticated } = useAuth();
  const canReport = isAuthenticated && !isStrictAdmin;
  const canResolve = isAdmin && !isStrictAdmin;
  const { showSuccess, showError } = useToast();

  const [buildings, setBuildings] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [issues, setIssues] = useState([]);
  const [catalog, setCatalog] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [floorFilter, setFloorFilter] = useState("all");
  const [selectedRoomId, setSelectedRoomId] = useState(roomId || null);
  const [selectedIssue, setSelectedIssue] = useState(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [resolvingId, setResolvingId] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [showReportModal, setShowReportModal] = useState(false);
  const [reportRoomId, setReportRoomId] = useState("");
  const [reportCatalogId, setReportCatalogId] = useState("");
  const [reportAmenity, setReportAmenity] = useState("");
  const [reportNote, setReportNote] = useState("");
  const [submittingIssue, setSubmittingIssue] = useState(false);

  const [simulationRunning, setSimulationRunning] = useState(false);
  const [togglingSim, setTogglingSim] = useState(false);

  const ticking = !adminView || issues.some(issue => issue.status !== "resolved" &&
    (issue.room?._id || issue.room) === selectedRoomId);
  useEffect(() => {
    if (!ticking) return;
    setNowMs(Date.now());
    const timer = setInterval(() => { if (!document.hidden) setNowMs(Date.now()); }, 1000);
    return () => clearInterval(timer);
  }, [ticking]);

  const loadData = useCallback(
    async ({ silent = false } = {}) => {
      try {
        if (!silent) setLoading(true);
        setError("");

        const [roomsRes, issuesRes, catalogRes, simRes, buildingsRes] = await Promise.all([
          api.get("/api/rooms"),
          api.get("/api/issues", { params: { view: "map", activeOnly: true } }),
          api.get("/api/catalog", { params: { view: "map", activeOnly: true } }),
          adminView ? null : api.get("/api/dashboard/simulation/status").catch(() => ({
            data: { running: false },
          })),
          adminView ? api.get("/api/rooms/buildings") : null,
        ]);

        const roomList = Array.isArray(roomsRes.data) ? roomsRes.data : [];
        const issueList = Array.isArray(issuesRes.data) ? issuesRes.data : [];
        const catalogList = Array.isArray(catalogRes.data) ? catalogRes.data : [];

        setRooms(roomList);
        if (buildingsRes) setBuildings(buildingsRes.data);
        setIssues(issueList);
        setCatalog(catalogList);
        setSimulationRunning(Boolean(simRes?.data?.running));

        if (roomId) {
          setSelectedRoomId(roomId);
          setReportRoomId(roomId);
        } else if (roomList.length > 0) {
          setReportRoomId((prev) =>
            prev && roomList.some((r) => r._id === prev)
              ? prev
              : roomList[0]._id,
          );
        }

        if (catalogList.length > 0) {
          setReportCatalogId((prev) =>
            prev && catalogList.some((c) => c._id === prev)
              ? prev
              : catalogList[0]._id,
          );
        }
      } catch (err) {
        const msg = getApiErrorMessage(err, "Could not load 3D map.");
        setError(msg);
        if (silent) showError(msg);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [adminView, roomId, showError],
  );

  useEffect(() => {
    setSelectedRoomId(roomId || null);
    setSelectedIssue(null);
    loadData();
  }, [roomId, loadData]);

  const alertRequest = useRef(null);
  useEffect(() => () => alertRequest.current?.abort(), []);
  async function refreshRoomAlerts() {
    alertRequest.current?.abort();
    const request = new AbortController();
    alertRequest.current = request;
    try {
      const { data } = await api.get("/api/issues", { signal: request.signal, params: { view: "map" } });
      if (request.signal.aborted) return;
      setIssues(data);
      setSelectedIssue((previous) => previous ? data.find((item) => item._id === previous._id) || null : null);
    } catch (error) {
      if (!request.signal.aborted) setError(getApiErrorMessage(error, "Could not refresh room alerts."));
    }
  }

  const { isConnected, isReconnecting } = useRoomSocket({
    onActivityNew: (activity) => {
      onSummaryChange?.();
      if (adminView && ["room_created", "room_updated", "amenity_status"].includes(activity?.type)) {
        loadData({ silent: true });
      }
    },
    onSessionReady: onSummaryChange,
    onStaffChanged: onSummaryChange,
    onIssueQueueChanged: onSummaryChange,
    onStayChanged: () => {
      onSummaryChange?.();
      if (adminView) loadData({ silent: true });
    },
    onStatusChanged: ({ roomId: changedId, status }) => {
      onSummaryChange?.();
      setRooms((prev) =>
        prev.map((item) =>
          item._id === changedId ? { ...item, status } : item,
        ),
      );
    },
    onIssueCreated: (newIssue) => {
      if (!newIssue.room) return;
      setIssues((prev) => {
        if (prev.some((item) => item._id === newIssue._id)) return prev;
        return [newIssue, ...prev];
      });
    },
    onIssueUpdated: (updatedIssue) => {
      if (!updatedIssue.room) return;
      setIssues((prev) => {
        if (updatedIssue.status === "resolved") {
          return prev.filter((item) => item._id !== updatedIssue._id);
        }
        const exists = prev.some((item) => item._id === updatedIssue._id);
        return exists
          ? prev.map((item) =>
              item._id === updatedIssue._id ? updatedIssue : item,
            )
          : [updatedIssue, ...prev];
      });
      setSelectedIssue((prev) =>
        prev && prev._id === updatedIssue._id
          ? updatedIssue.status === "resolved"
            ? null
            : updatedIssue
          : prev,
      );
    },
    onIssueEscalated: ({ message }) => {
      showError(message || "An issue was escalated!");
    },
    onRoomIssuesChanged: () => { refreshRoomAlerts(); onSummaryChange?.(); },
    onFloorplanUpdated: () => {
      onSummaryChange?.();
      loadData({ silent: true });
    },
    onReconnect: async () => {
      onSummaryChange?.();
      await loadData({ silent: true });
      showSuccess("Reconnected. Map synced.");
    },
  });

  useEffect(() => {
    if (!adminView) return;
    // Some room edits (e.g. archiving) do not emit a floorplan event.
    const refresh = () => {
      if (!document.hidden) loadData({ silent: true });
    };
    const timer = setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [adminView, loadData]);

  const floorsAvailable = useMemo(() => {
    const set = new Set(rooms.map((r) => Number(r.floor) || 1));
    return Array.from(set).sort((a, b) => a - b);
  }, [rooms]);

  const activeRoom = useMemo(() => {
    if (roomId) {
      return rooms.find((r) => r._id === roomId) || null;
    }
    if (selectedRoomId) {
      return rooms.find((r) => r._id === selectedRoomId) || null;
    }
    return null;
  }, [rooms, roomId, selectedRoomId]);

  const visibleLayout = useMemo(() => {
    if (adminView) return [];
    if (roomId) {
      return activeRoom ? [{ room: activeRoom, position: [0, 0, 0] }] : [];
    }
    return computeHotelLayout(rooms, floorFilter);
  }, [adminView, roomId, activeRoom, rooms, floorFilter]);

  const openIssuesByRoom = useMemo(() => {
    const map = new Map();
    for (const issue of issues) {
      if (issue.status === "resolved") continue;
      if (!issue.room) continue;
      const rId = String(issue.room?._id || issue.room);
      if (!map.has(rId)) map.set(rId, []);
      map.get(rId).push(issue);
    }
    return map;
  }, [issues]);

  async function handleStatusChange(nextStatus) {
    if (!activeRoom?._id) return;

    try {
      setUpdatingStatus(true);
      const { data } = await api.patch(`/api/rooms/${activeRoom._id}/status`, {
        status: nextStatus,
      });
      setRooms((prev) =>
        prev.map((item) => (item._id === data._id ? data : item)),
      );
      showSuccess(`Status updated to ${getRoomStatusMeta(data.status).label}.`);
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not update status."));
    } finally {
      setUpdatingStatus(false);
    }
  }

  async function handleResolveTicket(issueId) {
    try {
      setResolvingId(issueId);
      await api.patch(`/api/issues/${issueId}/status`, { status: "resolved" });
      setIssues((prev) => prev.filter((item) => item._id !== issueId));
      setSelectedIssue((prev) => (prev && prev._id === issueId ? null : prev));
      showSuccess("Ticket resolved.");
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not resolve ticket."));
    } finally {
      setResolvingId(null);
    }
  }

  async function handleReportSubmit(event) {
    event.preventDefault();
    try {
      setSubmittingIssue(true);
      const { data } = await api.post("/api/issues", {
        roomId: reportRoomId,
        catalogEntryId: reportCatalogId,
        amenity: reportAmenity,
        note: reportNote,
      });
      setReportNote("");
      setShowReportModal(false);
      setIssues((prev) => {
        const exists = prev.some((item) => item._id === data._id);
        return exists
          ? prev.map((item) => (item._id === data._id ? data : item))
          : [data, ...prev];
      });
      showSuccess(`Ticket raised on ${data.room?.name || "room"}.`);
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not report issue."));
    } finally {
      setSubmittingIssue(false);
    }
  }

  async function handleToggleSimulation() {
    try {
      setTogglingSim(true);
      const endpoint = simulationRunning
        ? "/api/dashboard/simulation/stop"
        : "/api/dashboard/simulation/start";
      const { data } = await api.post(endpoint);
      setSimulationRunning(Boolean(data.running));
      showSuccess(
        data.running ? "Simulation mode started." : "Simulation mode stopped.",
      );
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not toggle simulation."));
    } finally {
      setTogglingSim(false);
    }
  }

  const activeRoomIssues = activeRoom
    ? openIssuesByRoom.get(String(activeRoom._id)) || []
    : [];
  const points = Array.isArray(activeRoom?.points) ? activeRoom.points : [];
  const wallCount = Array.isArray(activeRoom?.walls) ? activeRoom.walls.length : 0;
  const isClosed = points.length >= 3 && wallCount >= points.length;
  const derivedWalls = getWalls(points, isClosed);
  const areaSqMeters = computeAreaSqMeters(points);
  const perimeterMeters = computePerimeterMeters(derivedWalls);
  const statusMeta = getRoomStatusMeta(activeRoom?.status);

  const reportTargetRoom = rooms.find((r) => r._id === reportRoomId) || null;
  const reportRoomAmenities = Array.isArray(reportTargetRoom?.amenities)
    ? reportTargetRoom.amenities
    : [];

  const reportForm = canReport && showReportModal && (
        <form className="report-drawer panel-card" onSubmit={handleReportSubmit}>
          <div className="login-header">
            <h3>Raise Room Ticket</h3>
            <button
              type="button"
              className="wall-popover-close"
              onClick={() => setShowReportModal(false)}
            >
              ×
            </button>
          </div>
          <label className="form-field">
            <span>Room</span>
            <select
              value={reportRoomId}
              onChange={(e) => {
                setReportRoomId(e.target.value);
                setReportAmenity("");
              }}
            >
              {rooms.map((r) => (
                <option key={r._id} value={r._id}>
                  {buildings.length > 1 && buildings.find(b => b._id === (r.buildingId || "main"))?.name + " · "}{r.name} (Floor {r.floor})
                </option>
              ))}
            </select>
          </label>
          <label className="form-field">
            <span>Issue Topic</span>
            <select
              value={reportCatalogId}
              onChange={(e) => setReportCatalogId(e.target.value)}
            >
              {catalog.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.category} — {c.issue} ({c.severity})
                </option>
              ))}
            </select>
          </label>
          <label className="form-field">
            <span>Amenity (optional)</span>
            <select
              value={reportAmenity}
              onChange={(e) => setReportAmenity(e.target.value)}
            >
              <option value="">General room issue</option>
              {reportRoomAmenities.map((a, i) => (
                <option key={`${a.type}-${i}`} value={a.type}>
                  {a.type}
                </option>
              ))}
            </select>
          </label>
          <label className="form-field">
            <span>Note</span>
            <input
              type="text"
              placeholder="Optional note…"
              value={reportNote}
              onChange={(e) => setReportNote(e.target.value)}
            />
          </label>
          <button
            type="submit"
            className="status-nav-link"
            disabled={submittingIssue || !reportRoomId || !reportCatalogId}
          >
            {submittingIssue ? "Submitting…" : "Raise Ticket"}
          </button>
        </form>
      );

  if (adminView) return <AdminMap dashboard={Boolean(onSummaryChange)}
    buildings={buildings} rooms={rooms} alerts={openIssuesByRoom} connected={isConnected}
    loading={loading} error={error} reload={() => loadData()}
    activeId={selectedRoomId} select={setSelectedRoomId}
    changeStatus={handleStatusChange} updating={updatingStatus}
    resolve={handleResolveTicket} resolving={resolvingId}
    elapsed={ticket => formatElapsed(nowMs - Date.parse(ticket.startedAt || ticket.createdAt))}
    reportForm={reportForm} report={id => {
      if (id) {
        setReportRoomId(id);
        setReportAmenity("");
      }
      setShowReportModal(Boolean(id));
    }}
  />;

  const cameraPos = roomId
    ? (() => {
        const b = getRoomBounds(activeRoom);
        const dist = Math.max(b.width, b.depth, 6) * 1.4;
        return [dist, dist * 0.9, dist];
      })()
    : [18, 16, 22];

  return (
    <div className="room-3d-page">
      <ReconnectingBanner isReconnecting={isReconnecting} />

      <header className="editor-toolbar">
        <div className="editor-toolbar-group">
          <NavLinks />
          <span className="editor-title">
            {roomId ? activeRoom?.name || "3D Room" : "Hotel 3D Map"}
          </span>

          {!roomId && floorsAvailable.length > 0 && (
            <div className="unit-toggle" role="group" aria-label="Floor filter">
              <button
                type="button"
                className={`unit-btn ${floorFilter === "all" ? "is-active" : ""}`}
                onClick={() => setFloorFilter("all")}
              >
                All Floors
              </button>
              {floorsAvailable.map((fl) => (
                <button
                  key={fl}
                  type="button"
                  className={`unit-btn ${floorFilter === fl ? "is-active" : ""}`}
                  onClick={() => setFloorFilter(fl)}
                >
                  F{fl}
                </button>
              ))}
            </div>
          )}

          {rooms.length > 0 && (
            <select
              className="wall-type-select"
              aria-label="Select room view"
              value={roomId || ""}
              onChange={(e) => {
                const nextId = e.target.value;
                navigate(nextId ? `/room-3d/${nextId}` : "/room-3d");
              }}
            >
              <option value="">All Rooms ({rooms.length})</option>
              {rooms.map((item) => (
                <option key={item._id} value={item._id}>
                  {item.name} (Floor {item.floor})
                </option>
              ))}
            </select>
          )}
          {activeRoom && (
            <Link
              to={`/room-editor/${activeRoom._id}`}
              className="editor-link"
            >
              Edit 2D
            </Link>
          )}
        </div>

        <div className="editor-toolbar-group">
          <AuthBar />
          {canReport && (
            <button
              type="button"
              className="editor-btn editor-btn-primary"
              onClick={() => {
                if (activeRoom?._id) setReportRoomId(activeRoom._id);
                setShowReportModal((prev) => !prev);
              }}
            >
              + Raise Ticket
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              className={`editor-btn ${simulationRunning ? "editor-btn-danger" : "editor-btn-active"}`}
              disabled={togglingSim}
              onClick={handleToggleSimulation}
            >
              {simulationRunning ? "Stop Simulation" : "Simulation Mode"}
            </button>
          )}
          {activeRoom && (
            <select
              className="wall-type-select"
              aria-label="Active room status"
              value={activeRoom.status || "ready"}
              disabled={updatingStatus}
              onChange={(e) => handleStatusChange(e.target.value)}
              title={
                canUpdateStatus
                  ? `Change status for ${activeRoom.name}`
                  : "Staff sign-in required to change status"
              }
            >
              {ROOM_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          )}
        </div>
      </header>

      {reportForm}

      {loading ? (
        <div className="room-3d-state">Loading 3D map…</div>
      ) : error ? (
        <div className="room-3d-state">
          <div className="editor-error-banner" role="alert">
            {error}
          </div>
        </div>
      ) : visibleLayout.length === 0 ? (
        <div className="room-3d-state">
          <div className="rooms-empty-card">
            <p>No saved rooms found to render in 3D.</p>
            <Link to="/import" className="status-nav-link">
              Import Floor Plan
            </Link>
          </div>
        </div>
      ) : (
        <>
          <OwnerRoomScene {...{cameraPos, roomId, visibleLayout, activeRoom, selectedRoomId,
            openIssuesByRoom, setSelectedRoomId, setSelectedIssue}} />

          <aside className="room-3d-legend" aria-label="Room status colors">
            <span className="legend-item room-3d-legend-item">
              <span className="legend-swatch" style={{ backgroundColor: "#ef4444" }} />
              Active Ticket (Red)
            </span>
            {ROOM_STATUS_OPTIONS.map((opt) => (
              <span key={opt.value} className="legend-item room-3d-legend-item">
                <span
                  className="legend-swatch"
                  style={{ backgroundColor: opt.color }}
                />
                {opt.label}
              </span>
            ))}
          </aside>

          {(selectedIssue || (activeRoom && (selectedRoomId || roomId))) && (
            <aside className="room-3d-inspector" aria-label="Details">
              {selectedIssue ? (
                <>
                  <div className="login-header">
                    <div className="inspector-title">
                      {selectedIssue.room?.name || "Room"} — {selectedIssue.issue}
                    </div>
                    <button
                      type="button"
                      className="wall-popover-close"
                      onClick={() => setSelectedIssue(null)}
                    >
                      ×
                    </button>
                  </div>
                  <div className="room-3d-meta">
                    Category: {selectedIssue.category} · Severity:{" "}
                    <strong>{selectedIssue.severity}</strong>
                    {selectedIssue.escalated ? " (Escalated)" : ""}
                  </div>
                  <div className="room-3d-meta">
                    Status: {selectedIssue.status.replaceAll("_", " ")} · Elapsed:{" "}
                    <strong>
                      {formatElapsed(
                        nowMs -
                          new Date(
                            selectedIssue.startedAt || selectedIssue.createdAt,
                          ).getTime(),
                      )}
                    </strong>
                  </div>
                  <div className="room-3d-meta">
                    {selectedIssue.assignedTeam && <>Team: {selectedIssue.assignedTeam}</>}
                    {selectedIssue.reportedBy && <> · Reported by: {selectedIssue.reportedBy}</>}
                  </div>
                  {canResolve && !selectedIssue.stay && (
                    <button
                      type="button"
                      className="editor-btn editor-btn-save"
                      style={{ marginTop: 8 }}
                      disabled={resolvingId === selectedIssue._id}
                      onClick={() => handleResolveTicket(selectedIssue._id)}
                    >
                      {resolvingId === selectedIssue._id ? "Resolving…" : "Resolve Ticket"}
                    </button>
                  )}
                </>
              ) : (
                <>
                  <div className="login-header">
                    <div className="inspector-title">{activeRoom.name}</div>
                    {canReport && (
                      <button
                        type="button"
                        className="editor-btn editor-btn-primary"
                        onClick={() => {
                          setReportRoomId(activeRoom._id);
                          setShowReportModal(true);
                        }}
                      >
                        + Ticket
                      </button>
                    )}
                  </div>
                  <div className="room-3d-meta">
                    Floor {activeRoom.floor} · {statusMeta.label}
                  </div>
                  <div className="room-3d-meta">
                    Area: {formatArea(areaSqMeters, "m")} · Perimeter:{" "}
                    {formatLength(perimeterMeters, "m")}
                  </div>
                  <div className="inspector-tickets-head">
                    Active Tickets ({activeRoomIssues.length})
                  </div>
                  {activeRoomIssues.length === 0 ? (
                    <div className="room-3d-meta">No active tickets.</div>
                  ) : (
                    <ul className="room-3d-ticket-list">
                      {activeRoomIssues.map((ticket) => {
                        const elapsed = formatElapsed(
                          nowMs -
                            new Date(
                              ticket.startedAt || ticket.createdAt,
                            ).getTime(),
                        );
                        return (
                          <li key={ticket._id} className="room-3d-ticket-item">
                            <div>
                              <strong>{ticket.issue}</strong> ({ticket.category})
                              <div className="room-3d-meta">
                                {ticket.status.replaceAll("_", " ")} · Timer:{" "}
                                <code>{elapsed}</code>
                              </div>
                            </div>
                            {canResolve && !ticket.stay && (
                              <button
                                type="button"
                                className="editor-btn editor-btn-save"
                                disabled={resolvingId === ticket._id}
                                onClick={() => handleResolveTicket(ticket._id)}
                              >
                                Resolve
                              </button>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </>
              )}
            </aside>
          )}
        </>
      )}
    </div>
  );
}
