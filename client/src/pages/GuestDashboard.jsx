import { OrbitControls } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import PortalLayout from "../components/PortalLayout.jsx";
import RoomMesh from "../components/RoomMesh.jsx";
import { useToast } from "../components/ToastProvider.jsx";
import { api, getApiErrorMessage } from "../utils/api.js";
import { useAuth } from "../utils/auth.jsx";
import { useRoomSocket } from "../utils/useRoomSocket.js";

const ORDER_STATUS_LABELS = {
  pending: "Requested",
  suggested: "Time Suggested",
  confirmed: "Confirmed",
  preparing: "Preparing",
  ready: "Ready",
  served: "Completed",
  declined: "Unavailable",
};

export default function GuestDashboard() {
  const { user, logout } = useAuth();
  const { showError } = useToast();
  const [room, setRoom] = useState(null);
  const [stay, setStay] = useState(null);
  const [tickets, setTickets] = useState([]);
  const [menus, setMenus] = useState([]);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadOverview = useCallback(async () => {
    try {
      setLoading(true);
      const [roomRes, diningRes] = await Promise.all([
        api.get("/api/guest/my-room"),
        api.get("/api/dining/today"),
      ]);
      const roomData = roomRes.data.room;
      setRoom(roomData);
      setStay(roomRes.data.stay);
      setMenus((diningRes.data.menus || []).filter((m) => m.published));
      setOrders(diningRes.data.preorders || []);

      if (roomData?._id) {
        const ticketRes = await api.get(`/api/issues?room=${roomData._id}`);
        setTickets(ticketRes.data || []);
      }
    } catch (err) {
      if (err?.response?.status === 401) {
        logout();
      }
      showError(getApiErrorMessage(err, "Could not load your stay overview."));
    } finally {
      setLoading(false);
    }
  }, [logout, showError]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const { reconnecting } = useRoomSocket({
    onRoomStatusChanged: (payload) => {
      setRoom((prev) =>
        prev && String(prev._id) === String(payload.roomId)
          ? { ...prev, status: payload.status }
          : prev,
      );
    },
    onIssueCreated: loadOverview,
    onIssueUpdated: loadOverview,
    onDiningMenuUpdated: loadOverview,
    onDiningPreorderUpdated: loadOverview,
    onReconnectSync: loadOverview,
  });

  const activeTickets = tickets.filter((t) => t.status !== "resolved");
  const activeOrders = orders.filter((o) => !["served", "declined"].includes(o.status));

  return (
    <PortalLayout
      panel="guest"
      title={`Welcome, ${stay?.guestName || user?.name || "Guest"}`}
      subtitle={room ? `${room.name} · Floor ${room.floor}` : "Your personal hotel concierge"}
      reconnecting={reconnecting}
    >
      {loading && <div className="skeleton-card">Loading your room concierge…</div>}

      <div className="guest-hero-grid">
        <section className="glass-card guest-summary-card">
          <div className="guest-summary-row">
            <div>
              <span className="portal-kicker">Allotted Suite</span>
              <h2>{room?.name || user?.roomName || "Room"}</h2>
              <p className="muted-text">
                Stay Code: <strong>{stay?.accessCode || "Active"}</strong> · Status:{" "}
                <strong>{(room?.status || "occupied").replaceAll("_", " ")}</strong>
              </p>
            </div>
            <Link to="/guest/report-issue" className="btn-primary-lg">
              + Report an Issue
            </Link>
          </div>

          <div className="guest-kpi-row">
            <Link to="/guest/tickets" className="guest-kpi-box">
              <strong>{activeTickets.length}</strong>
              <span>Active Requests</span>
            </Link>
            <Link to="/guest/dining" className="guest-kpi-box">
              <strong>{menus.length}</strong>
              <span>Published Menus Today</span>
            </Link>
            <Link to="/guest/orders" className="guest-kpi-box">
              <strong>{activeOrders.length}</strong>
              <span>Active Food Orders</span>
            </Link>
          </div>
        </section>

        {room && (
          <section className="glass-card guest-3d-preview">
            <div className="card-header-row">
              <h3>Your Room in 3D</h3>
              <span className="muted-text">Drag to rotate</span>
            </div>
            <div className="guest-3d-box">
              <Canvas camera={{ position: [8, 8, 9], fov: 45 }}>
                <ambientLight intensity={0.7} />
                <directionalLight position={[10, 16, 10]} intensity={0.9} />
                <RoomMesh room={room} offset={[0, 0, 0]} openIssues={activeTickets} />
                <OrbitControls makeDefault />
              </Canvas>
            </div>
          </section>
        )}
      </div>

      <div className="guest-two-col">
        <section className="glass-card">
          <div className="card-header-row">
            <h3>Active Service Requests</h3>
            <Link to="/guest/tickets" className="link-inline">View all</Link>
          </div>
          {activeTickets.length === 0 ? (
            <p className="empty-state">No open requests for your room.</p>
          ) : (
            <ul className="clean-list">
              {activeTickets.slice(0, 4).map((t) => (
                <li key={t._id} className="clean-list-item">
                  <div>
                    <strong>{t.issue}</strong>
                    <small>{t.category} · {t.ticketCode || String(t._id).slice(-6)}</small>
                  </div>
                  <span className={`pill pill-${t.status}`}>
                    {t.status === "open" ? "Submitted" : t.status.replaceAll("_", " ")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="glass-card">
          <div className="card-header-row">
            <h3>Upcoming Dining & Orders</h3>
            <Link to="/guest/dining" className="link-inline">Open Menu</Link>
          </div>
          {orders.length > 0 ? (
            <ul className="clean-list">
              {orders.slice(0, 3).map((o) => (
                <li key={o._id} className="clean-list-item">
                  <div>
                    <strong>{o.dishName} ({o.servings}x)</strong>
                    <small>{o.service.toUpperCase()} · {o.confirmedTime || o.requestedTime}</small>
                  </div>
                  <span className={`pill pill-${o.status}`}>
                    {ORDER_STATUS_LABELS[o.status] || o.status}
                  </span>
                </li>
              ))}
            </ul>
          ) : menus.length > 0 ? (
            <ul className="clean-list">
              {menus.map((m) => (
                <li key={m._id} className="clean-list-item">
                  <div>
                    <strong>{m.service.toUpperCase()} Buffet</strong>
                    <small>{m.serviceStartTime} – {m.serviceEndTime} · {m.dishes?.length || 0} dishes</small>
                  </div>
                  <Link to="/guest/dining" className="btn-ghost-sm">Browse</Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty-state">No buffet menus published yet today.</p>
          )}
        </section>
      </div>
    </PortalLayout>
  );
}
