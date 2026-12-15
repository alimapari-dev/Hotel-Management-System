import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AuthBar, NavLinks, ReconnectingBanner } from "../components/AuthBar.jsx";
import { useToast } from "../components/ToastProvider.jsx";
import { api, getApiErrorMessage } from "../utils/api.js";
import { useAuth } from "../utils/auth.jsx";
import { useBuildingNames } from "../utils/useBuildingNames.js";
import { useRoomSocket } from "../utils/useRoomSocket.js";

function GuestCredentials({ stay, onCreated }) {
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function provision(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post("/api/stays/" + stay._id + "/guest-login", Object.fromEntries(new FormData(event.currentTarget)));
      onCreated("Guest login " + data.loginId + " created for " + stay.room?.name + ".");
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not create guest login."));
    } finally {
      setBusy(false);
    }
  }
  if (stay.guestAccount || stay.demoGuest) return <small>Guest login configured</small>;
  return expanded ? (
    <form onSubmit={provision}>
      <label className="form-field">Guest login ID
        <input name="loginId" required minLength={3} maxLength={100} pattern="[a-zA-Z0-9._-]+" autoComplete="off" />
      </label>
      <label className="form-field">Guest password
        <input name="password" type="password" required minLength={8} autoComplete="new-password" />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="row-actions">
        <button className="btn-primary-sm" disabled={busy}>Create login</button>
        <button className="btn-ghost-sm" type="button" disabled={busy} onClick={() => setExpanded(false)}>Cancel</button>
      </div>
    </form>
  ) : <button type="button" className="btn-ghost-sm" onClick={() => setExpanded(true)}>Set up guest login</button>;
}

export default function FrontDesk() {
  const { role } = useAuth();
  const { showSuccess, showError } = useToast();
  const canManageStays = ["super_admin", "admin", "frontdesk"].includes(role);

  const { prefix, reloadNames } = useBuildingNames();
  const [rooms, setRooms] = useState([]);
  const [stays, setStays] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [guestName, setGuestName] = useState("");
  const [selectedRoomId, setSelectedRoomId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [checkingOutId, setCheckingOutId] = useState(null);
  const [lastIssuedStay, setLastIssuedStay] = useState(null);

  const loadData = useCallback(
    async ({ silent = false } = {}) => {
      try {
        if (!silent) setLoading(true);
        setError("");
        const roomsReq = api.get("/api/rooms");
        const staysReq = canManageStays
          ? api.get("/api/stays")
          : Promise.resolve({ data: [] });

        const [roomsRes, staysRes] = await Promise.all([roomsReq, staysReq]);
        const roomList = Array.isArray(roomsRes.data) ? roomsRes.data : [];
        setRooms(roomList);
        setStays(Array.isArray(staysRes.data) ? staysRes.data : []);

        const firstReady = roomList.find((r) => r.status === "ready");
        setSelectedRoomId((prev) =>
          prev && roomList.some((r) => r._id === prev)
            ? prev
            : firstReady?._id || roomList[0]?._id || "",
        );
      } catch (err) {
        const msg = getApiErrorMessage(err, "Could not load front desk data.");
        setError(msg);
        if (silent) showError(msg);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [canManageStays, showError],
  );

  useEffect(() => {
    loadData();
  }, [loadData]);

  const { isReconnecting } = useRoomSocket({
    onFloorplanUpdated: () => { reloadNames(); loadData({ silent: true }); },
    onStayChanged: () => loadData({ silent: true }),
    onStatusChanged: ({ roomId, status }) => {
      setRooms((prev) =>
        prev.map((r) => (r._id === roomId ? { ...r, status } : r)),
      );
    },
    onReconnect: async () => {
      await loadData({ silent: true });
      showSuccess("Reconnected. Front desk synced.");
    },
  });

  async function handleCheckIn(event) {
    event.preventDefault();
    if (!canManageStays) {
      showError("Sign in as frontdesk or admin to check in guests.");
      return;
    }

    try {
      setSubmitting(true);
      const { data } = await api.post("/api/stays/checkin", {
        guestName: guestName.trim(),
        roomId: selectedRoomId,
      });
      setLastIssuedStay(data.stay);
      setStays((prev) => [data.stay, ...prev]);
      setRooms((prev) =>
        prev.map((r) => (r._id === data.room._id ? data.room : r)),
      );
      setGuestName("");
      showSuccess(
        `Checked in ${data.stay.guestName} to ${data.room.name} (Code: ${data.stay.accessCode}).`,
      );
    } catch (err) {
      showError(getApiErrorMessage(err, "Check-in failed."));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCheckOut(stayId) {
    try {
      setCheckingOutId(stayId);
      const { data } = await api.post(`/api/stays/${stayId}/checkout`);
      setStays((prev) =>
        prev.map((s) => (s._id === stayId ? data.stay : s)),
      );
      if (data.room) {
        setRooms((prev) =>
          prev.map((r) => (r._id === data.room._id ? data.room : r)),
        );
      }
      showSuccess(
        `Checked out ${data.stay.guestName}. Room set to cleaning requested.`,
      );
    } catch (err) {
      showError(getApiErrorMessage(err, "Check-out failed."));
    } finally {
      setCheckingOutId(null);
    }
  }

  const readyRooms = rooms.filter((room) => room.status === "ready");
  const activeStays = stays.filter((stay) => stay.active);

  return (
    <div className="page-shell">
      <ReconnectingBanner isReconnecting={isReconnecting} />

      <div className="page-container">
        <header className="page-header">
          <div>
            <h1>Front Desk — Check-In & Check-Out</h1>
            <p className="page-subtitle">
              Allot ready rooms, issue 6-character guest access codes, and check guests out.
            </p>
          </div>
          <div className="header-actions">
            <NavLinks dark />
            <AuthBar />
          </div>
        </header>

        {!canManageStays && (
          <div className="editor-error-banner" role="alert">
            Sign in as frontdesk or admin to manage guest stays.{" "}
            <Link to="/login">Sign in</Link>
          </div>
        )}

        {error && (
          <div className="editor-error-banner" role="alert">
            {error}
          </div>
        )}

        <form className="panel-card form-grid guest-checkin" onSubmit={handleCheckIn}>
          <h2>Check in</h2>
          <div className="form-fields-row">
            <label className="form-field">
              <span>Guest name</span>
              <input
                type="text"
                required
                placeholder="e.g. Alex Rivera"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
              />
            </label>

            <label className="form-field">
              <span>Room ({readyRooms.length} ready)</span>
              <select
                value={selectedRoomId}
                onChange={(e) => setSelectedRoomId(e.target.value)}
              >
                {rooms.map((room) => (
                  <option key={room._id} value={room._id}>
                    {prefix(room)}{room.name} (Floor {room.floor}) — {room.status.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="form-actions">
            <button
              type="submit"
              className="status-nav-link"
              disabled={!canManageStays || submitting || !selectedRoomId}
            >
              {submitting ? "Checking in…" : "Check in"}
            </button>
          </div>

          {lastIssuedStay && (
            <div className="access-code-callout" role="status">
              Guest <strong>{lastIssuedStay.guestName}</strong> checked into{" "}
              <strong>{prefix(rooms.find(r => r._id === lastIssuedStay.room?._id))}{lastIssuedStay.room?.name}</strong> · Access Code:{" "}
              <code className="access-code-pill">{lastIssuedStay.accessCode}</code>
            </div>
          )}
        </form>

        {loading ? (
          <p className="rooms-empty">Loading stays…</p>
        ) : (
          <div className="panel-card">
            <h2>Active stays ({activeStays.length})</h2>
            {activeStays.length === 0 ? (
              <p className="page-subtitle">No guests currently checked in.</p>
            ) : (
              <div className="tasks-grid">
                {activeStays.map((stay) => (
                  <article key={stay._id} className="stay-card">
                    <div>
                      <h3 className="room-card-title">{stay.guestName}</h3>
                      <div className="room-card-meta">
                        {prefix(rooms.find(r => r._id === stay.room?._id))}{stay.room?.name || "Room"} · Checked in{" "}
                        {new Date(stay.checkIn).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
                      </div>
                    </div>
                    <div className="stay-card-right">
                      <code className="access-code-pill">{stay.accessCode}</code>
                      {canManageStays && <GuestCredentials stay={stay} onCreated={(message) => {
                        showSuccess(message);
                        setStays((items) => items.map((item) => item._id === stay._id ? { ...item, guestAccount: true } : item));
                      }} />}
                      <button
                        type="button"
                        className="editor-btn editor-btn-danger"
                        disabled={!canManageStays || checkingOutId === stay._id}
                        onClick={() => handleCheckOut(stay._id)}
                      >
                        {checkingOutId === stay._id ? "Checking out…" : "Check out"}
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
