import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { ReconnectingBanner } from "../components/AuthBar.jsx";
import RoomMesh from "../components/RoomMesh.jsx";
import { useToast } from "../components/ToastProvider.jsx";
import { api, getApiErrorMessage } from "../utils/api.js";
import { useAuth } from "../utils/auth.jsx";
import { useRoomSocket } from "../utils/useRoomSocket.js";

export default function GuestView() {
  const { user, isGuestStay, guestLogin, logout } = useAuth();
  const { showSuccess, showError } = useToast();

  const [accessCode, setAccessCode] = useState("");
  const [signingIn, setSigningIn] = useState(false);

  const [stay, setStay] = useState(null);
  const [room, setRoom] = useState(null);
  const [issues, setIssues] = useState([]);
  const [catalog, setCatalog] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [selectedCatalogId, setSelectedCatalogId] = useState("");
  const [selectedAmenity, setSelectedAmenity] = useState("");
  const [note, setNote] = useState("");
  const [submittingIssue, setSubmittingIssue] = useState(false);

  const loadGuestRoom = useCallback(
    async ({ silent = false } = {}) => {
      if (!isGuestStay) return;
      try {
        if (!silent) setLoading(true);
        setError("");
        const { data } = await api.get("/api/guest/my-room");
        setStay(data.stay);
        setRoom(data.room);
        setIssues(Array.isArray(data.issues) ? data.issues : []);
        const cat = Array.isArray(data.catalog) ? data.catalog : [];
        setCatalog(cat);
        setSelectedCatalogId((prev) =>
          prev && cat.some((c) => c._id === prev) ? prev : cat[0]?._id || "",
        );
      } catch (err) {
        const status = err?.response?.status;
        const msg = getApiErrorMessage(err, "Could not load your room.");
        setError(msg);
        if (status === 401) {
          logout();
          showError(msg);
        } else if (silent) {
          showError(msg);
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [isGuestStay, logout, showError],
  );

  useEffect(() => {
    if (isGuestStay) {
      loadGuestRoom();
    }
  }, [isGuestStay, loadGuestRoom]);

  const { isReconnecting } = useRoomSocket({
    onStatusChanged: ({ roomId, status }) => {
      setRoom((prev) =>
        prev && prev._id === roomId ? { ...prev, status } : prev,
      );
      if (room && room._id === roomId && status === "cleaning_requested") {
        // Stay may have just been checked out; re-verify session.
        loadGuestRoom({ silent: true });
      }
    },
    onIssueCreated: (issue) => {
      if (room && String(issue.room?._id || issue.room) === String(room._id)) {
        loadGuestRoom({ silent: true });
      }
    },
    onIssueUpdated: (issue) => {
      if (room && String(issue.room?._id || issue.room) === String(room._id)) {
        loadGuestRoom({ silent: true });
      }
    },
    onReconnect: async () => {
      if (isGuestStay) {
        await loadGuestRoom({ silent: true });
        showSuccess("Reconnected. Requests synced.");
      }
    },
  });

  async function handleGuestLogin(event) {
    event.preventDefault();
    try {
      setSigningIn(true);
      setError("");
      const signedIn = await guestLogin(accessCode);
      showSuccess(`Welcome, ${signedIn.name} (${signedIn.roomName}).`);
      setAccessCode("");
    } catch (err) {
      const msg = getApiErrorMessage(err, "Invalid access code.");
      setError(msg);
      showError(msg);
    } finally {
      setSigningIn(false);
    }
  }

  async function submitIssue(catalogEntryId, amenityValue = "", noteValue = "") {
    if (!room?._id || !catalogEntryId) return;

    try {
      setSubmittingIssue(true);
      await api.post("/api/issues", {
        roomId: room._id,
        catalogEntryId,
        amenity: amenityValue,
        note: noteValue,
      });
      setNote("");
      await loadGuestRoom({ silent: true });
      showSuccess("Request submitted to hotel staff.");
    } catch (err) {
      const status = err?.response?.status;
      const msg = getApiErrorMessage(err, "Could not submit request.");
      showError(msg);
      if (status === 401) {
        logout();
      }
    } finally {
      setSubmittingIssue(false);
    }
  }

  function handleQuickService(keyword) {
    const match = catalog.find((item) =>
      item.issue.toLowerCase().includes(keyword),
    );
    if (!match) {
      showError(`No "${keyword}" service option found in catalog.`);
      return;
    }
    submitIssue(match._id, "", `Guest requested ${keyword}`);
  }

  if (!isGuestStay) {
    return (
      <div className="guest-page">
        <div className="guest-shell">
          <div className="login-card">
            <div className="login-header">
              <h1>Guest Room Portal</h1>
              <Link to="/" className="editor-link">
                Home
              </Link>
            </div>
            <p className="page-subtitle">
              Enter the 6-character access code given at Front Desk check-in.
            </p>
            {error && (
              <div className="editor-error-banner" role="alert">
                {error}
              </div>
            )}
            <form className="login-form" onSubmit={handleGuestLogin}>
              <label className="login-field">
                <span>Access Code</span>
                <input
                  type="text"
                  required
                  maxLength={6}
                  placeholder="e.g. A7K9P2"
                  style={{ textTransform: "uppercase", letterSpacing: "0.14em" }}
                  value={accessCode}
                  onChange={(e) => setAccessCode(e.target.value.toUpperCase())}
                />
              </label>
              <button
                type="submit"
                className="status-nav-link login-submit"
                disabled={signingIn}
              >
                {signingIn ? "Verifying…" : "Enter My Room"}
              </button>
            </form>
            <div className="login-footer-links">
              <Link to="/login">Staff Login</Link>
              <Link to="/frontdesk">Front Desk</Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const openIssues = issues.filter((item) => item.status !== "resolved");
  const roomAmenities = Array.isArray(room?.amenities) ? room.amenities : [];

  return (
    <div className="guest-page">
      <ReconnectingBanner isReconnecting={isReconnecting} />

      <div className="guest-shell">
        <header className="guest-header">
          <div>
            <h1>{room?.name || user?.roomName || "Your Room"}</h1>
            <p className="page-subtitle">
              Welcome, {stay?.guestName || user?.name} · Floor {room?.floor ?? "-"}
            </p>
          </div>
          <div className="header-actions">
            <Link to="/dining" className="status-nav-link">
              Dining
            </Link>
            <button
              type="button"
              className="editor-btn editor-btn-danger"
              onClick={() => {
                logout();
                setRoom(null);
                setStay(null);
              }}
            >
              Sign out
            </button>
          </div>
        </header>

        {error && (
          <div className="editor-error-banner" role="alert">
            {error}
          </div>
        )}

        {loading && !room ? (
          <p className="rooms-empty">Loading your room…</p>
        ) : room ? (
          <>
            <div className="guest-canvas-box">
              <Canvas shadows camera={{ position: [6, 6, 8], fov: 45 }}>
                <color attach="background" args={["#0f172a"]} />
                <ambientLight intensity={0.65} />
                <directionalLight position={[8, 14, 8]} intensity={1.1} />
                <RoomMesh room={room} openIssues={openIssues} />
                <OrbitControls
                  makeDefault
                  enableDamping
                  enableRotate
                  enableZoom
                  target={[0, (Number(room.wallHeight) || 3) / 2, 0]}
                />
              </Canvas>
            </div>

            <section className="panel-card guest-section">
              <h2>Quick Service Requests</h2>
              <div className="guest-quick-btns">
                <button
                  type="button"
                  className="editor-btn editor-btn-primary"
                  disabled={submittingIssue}
                  onClick={() => handleQuickService("bed")}
                >
                  🧹 Request Cleaning
                </button>
                <button
                  type="button"
                  className="editor-btn editor-btn-primary"
                  disabled={submittingIssue}
                  onClick={() => handleQuickService("towels")}
                >
                  🛁 Request Towels
                </button>
              </div>
            </section>

            <form
              className="panel-card guest-section"
              onSubmit={(e) => {
                e.preventDefault();
                submitIssue(selectedCatalogId, selectedAmenity, note);
              }}
            >
              <h2>Report an Issue</h2>
              <label className="form-field">
                <span>Issue</span>
                <select
                  value={selectedCatalogId}
                  onChange={(e) => setSelectedCatalogId(e.target.value)}
                >
                  {catalog.map((item) => (
                    <option key={item._id} value={item._id}>
                      {item.category} — {item.issue}
                    </option>
                  ))}
                </select>
              </label>

              {roomAmenities.length > 0 && (
                <label className="form-field">
                  <span>Amenity (optional)</span>
                  <select
                    value={selectedAmenity}
                    onChange={(e) => setSelectedAmenity(e.target.value)}
                  >
                    <option value="">General room issue</option>
                    {roomAmenities.map((item, idx) => (
                      <option key={`${item.type}-${idx}`} value={item.type}>
                        {item.type}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className="form-field">
                <span>Note (optional)</span>
                <input
                  type="text"
                  placeholder="Any extra detail…"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>

              <button
                type="submit"
                className="status-nav-link"
                disabled={submittingIssue || !selectedCatalogId}
              >
                {submittingIssue ? "Sending…" : "Submit Request"}
              </button>
            </form>

            <section className="panel-card guest-section">
              <h2>Your Requests ({issues.length})</h2>
              {issues.length === 0 ? (
                <p className="page-subtitle">No requests submitted yet.</p>
              ) : (
                <ul className="guest-request-list">
                  {issues.map((item) => (
                    <li key={item._id} className="guest-request-item">
                      <div>
                        <strong>{item.issue}</strong>
                        <span className="room-card-meta">
                          {" "}
                          · {item.category}
                        </span>
                      </div>
                      <span className={`sev-pill sev-${item.severity}`}>
                        {item.status.replaceAll("_", " ")}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        ) : null}
      </div>
    </div>
  );
}
