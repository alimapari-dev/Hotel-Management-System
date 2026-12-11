import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { io } from "socket.io-client";
import { api, serverUrl } from "../utils/api.js";

export default function ConnectionStatus() {
  const [apiStatus, setApiStatus] = useState("Checking…");
  const [socketStatus, setSocketStatus] = useState("Connecting…");

  useEffect(() => {
    const request = new AbortController();
    api.get("/api/health", { signal: request.signal, timeout: 5000 })
      .then(({ data }) => setApiStatus(data.status === "ok" ? "Connected" : "Unexpected response"))
      .catch(() => {
        if (!request.signal.aborted) setApiStatus("Could not reach the API");
      });

    const socket = io(serverUrl);
    socket.on("connect", () => setSocketStatus("Connected"));
    socket.on("disconnect", () => setSocketStatus("Reconnecting…"));
    socket.on("connect_error", () => setSocketStatus("Could not connect. Retrying…"));

    return () => {
      request.abort();
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, []);

  return (
    <div className="status-page">
      <main>
        <h1>Hotel 3D Operations Map</h1>
        <dl aria-live="polite">
          <div><dt>Express API</dt><dd>{apiStatus}</dd></div>
          <div><dt>Socket.IO</dt><dd>{socketStatus}</dd></div>
        </dl>
        <div className="status-actions">
          <Link to="/login" className="status-nav-link">
            Sign in
          </Link>
          <Link to="/import" className="status-nav-link">
            Import Floor Plan
          </Link>
          <Link to="/map-editor" className="status-nav-link">
            2D Map Editor
          </Link>
          <Link to="/room-3d" className="status-nav-link">
            3D Map
          </Link>
          <Link to="/super-admin" className="status-nav-link">
            Super Admin
          </Link>
          <Link to="/dashboard" className="status-nav-link">
            Dashboard
          </Link>
          <Link to="/rooms" className="status-nav-link">
            Saved Rooms
          </Link>
          <Link to="/frontdesk" className="status-nav-link">
            Front Desk
          </Link>
          <Link to="/kitchen" className="status-nav-link">
            Kitchen
          </Link>
          <Link to="/tasks" className="status-nav-link">
            Staff Tasks
          </Link>
          <Link to="/catalog" className="status-nav-link">
            Issue Catalog
          </Link>
          <Link to="/guest" className="status-nav-link">
            Guest Portal
          </Link>
          <Link to="/dining" className="status-nav-link">
            Dining
          </Link>
        </div>
      </main>
    </div>
  );
}
