import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link, Navigate, NavLink, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, BedDouble, Bell, BellRing, Box, Compass, KeyRound, LogOut, Map, MapPin, Utensils, X } from "lucide-react";
import { useAuth } from "../../utils/auth.jsx";
import { getApiErrorMessage } from "../../utils/api.js";
import ProtectedRoute from "../ProtectedRoute.jsx";
import { useStay } from "./stay.js";
import { IssueForm, Tickets, topics } from "./Requests.jsx";
import Explore from "./Explore.jsx";
import Notifications from "./Notifications.jsx";
import { submissionFor, ticketLabels } from "./serviceAdapter.js";
import { Dining, Orders } from "./Dining.jsx";
import { RoomView, webGL } from "./Room.jsx";
import { IssueSymbolIcon, getIssueIconKind } from "../IssueSymbol.jsx";
import { useToast } from "../ToastProvider.jsx";
import "@fontsource-variable/manrope";
import "./app.css";

// The scroll film is heavy (2,600 frames), so it only loads when a guest opens the tour.
const Walkthrough = lazy(() => import("./Walkthrough.jsx"));

const tabs = [
  ["", "My room", BedDouble],
  ["tickets", "Requests", BellRing],
  ["dining", "Dining", Utensils],
  ["explore", "Explore", MapPin],
];

// Old URLs (from the walkthrough, toasts and earlier links) that now point at a tab.
const aliases = { room: "", stay: "", dashboard: "", concierge: "" };
const pages = ["", "tickets", "dining", "orders", "report-issue", "arrival", "explore", "notifications", "account"];

const statusText = (s) => ticketLabels[s] || s.replaceAll("_", " ");

function Login() {
  const { guestLogin, isAuthenticated, logout, homeRoute } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mode, setMode] = useState("credentials");
  const navigate = useNavigate();

  async function enter(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const fields = Object.fromEntries(new FormData(e.currentTarget));
      if (fields.accessCode) fields.accessCode = fields.accessCode.trim().toUpperCase();
      await guestLogin(fields);
      navigate("/guest", { replace: true });
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not verify your stay code."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="ga ga-login">
      <section className="ga-card">
        <span className="ga-icon">
          <KeyRound />
        </span>
        {isAuthenticated ? (
          <>
            <h1>You are signed in as staff</h1>
            <p>Sign out to enter a guest stay code.</p>
            <div className="ga-row">
              <button className="ga-btn" onClick={logout}>
                Sign out
              </button>
              <Link className="ga-ghost" to={homeRoute}>
                Back to work
              </Link>
            </div>
          </>
        ) : (
          <form onSubmit={enter}>
            <h1>Guest access</h1>
            <div className="ga-seg" role="group" aria-label="Sign-in method">
              <button type="button" aria-pressed={mode === "credentials"} onClick={() => { setMode("credentials"); setError(""); }}>
                Login ID
              </button>
              <button type="button" aria-pressed={mode === "code"} onClick={() => { setMode("code"); setError(""); }}>
                Stay code
              </button>
            </div>
            {mode === "credentials" ? (
              <>
                <label htmlFor="ga-id">Login ID</label>
                <input id="ga-id" name="loginId" required autoComplete="username" maxLength={100} />
                <label htmlFor="ga-pass">Password</label>
                <input id="ga-pass" name="password" type="password" required autoComplete="current-password" />
                <label htmlFor="ga-room">Room number</label>
                <input id="ga-room" name="roomNumber" required maxLength={100} />
              </>
            ) : (
              <>
                <label htmlFor="ga-code">Stay code</label>
                <input
                  id="ga-code"
                  className="ga-code"
                  name="accessCode"
                  required
                  autoFocus
                  autoComplete="one-time-code"
                  autoCapitalize="characters"
                  spellCheck={false}
                  minLength={6}
                  maxLength={6}
                />
              </>
            )}
            {error && (
              <p className="ga-error" role="alert">
                {error}
              </p>
            )}
            <button disabled={busy} className="ga-btn ga-wide">
              {busy ? "Checking..." : "Open my stay"} <ArrowRight />
            </button>
            <small>Need help signing in? Ask the front desk.</small>
          </form>
        )}
      </section>
    </main>
  );
}

// The room is the whole screen: tap an item, then tap what is wrong. No forms.
function Visual({ home, post, offline }) {
  const [focus, select] = useState(null);
  const [flat, setFlat] = useState(() => !webGL());
  const [busy, setBusy] = useState("");
  const attempts = useRef({});
  const { showSuccess, showError } = useToast();
  const amenity = home.room.amenities[focus];
  const category = amenity ? topics[amenity.type] : "Cleaning";
  const options = home.catalog.filter((c) => c.category === category);
  const open = home.tickets.filter((t) => t.status !== "resolved");
  const pending = (c) => open.find((t) => t.issue === c.issue && t.category === c.category);

  async function send(c) {
    setBusy(c._id);
    try {
      // One key per option, so a retry of the same tap is recognised and not filed twice.
      attempts.current[c._id] ||= { current: null };
      const where = amenity ? `the ${amenity.type}` : "the room";
      const payload = submissionFor(attempts.current[c._id], {
        title: c.issue,
        description: `Reported from the room view: ${c.issue} (${where}).`,
        ...(amenity ? { amenity: amenity.type } : {}),
        ...(c.allowsCustomTitle ? {} : { catalogEntryId: c._id }),
      });
      const res = await post("/api/guest/requests", payload, "home");
      if (res) showSuccess(`Sent: ${c.issue}. The team has been notified.`);
    } catch (err) {
      showError(err.message);
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="ga-visual">
      <div className="ga-stage">
        <RoomView home={home} focus={focus} select={select} flat={flat} alerts={open.map((t) => t.amenity)} />
      </div>

      <div className="ga-float ga-float-top">
        {open.length > 0 && (
          <Link to="/guest/tickets" className="ga-chip">
            <BellRing /> {open.length} open
          </Link>
        )}
        <Link to="/guest/arrival" className="ga-chip" title="Guided walk to your room (large download)">
          <Compass /> Tour
        </Link>
        {webGL() && (
          <button className="ga-chip" onClick={() => setFlat(!flat)}>
            {flat ? <Box /> : <Map />} {flat ? "3D" : "Plan"}
          </button>
        )}
      </div>

      <section className={amenity ? "ga-panel" : "ga-panel ga-compact"} aria-live="polite">
        <div className="ga-between">
          <strong className={amenity ? "ga-cap" : ""}>{amenity ? amenity.type : "Tap anything in your room"}</strong>
          {amenity && (
            <button className="ga-iconbtn" aria-label="Clear selection" onClick={() => select(null)}>
              <X />
            </button>
          )}
        </div>
        <small>{amenity ? "What is wrong?" : "Or ask housekeeping"}</small>
        {options.length ? (
          <div className="ga-options">
            {options.map((c) => {
              const sent = pending(c);
              return (
                <button key={c._id} disabled={Boolean(sent) || busy || offline} onClick={() => send(c)}>
                  <IssueSymbolIcon kind={getIssueIconKind({ category: c.category })} />
                  {busy === c._id ? "Sending..." : c.issue}
                  {sent && <em>{statusText(sent.status)}</em>}
                </button>
              );
            })}
          </div>
        ) : (
          <small>Nothing to report for this item. Call the front desk if you need help.</small>
        )}
      </section>
    </div>
  );
}

function App({ page }) {
  const data = useStay();
  const { logout } = useAuth();
  const navigate = useNavigate();
  const { state } = useLocation();
  const { home, errors, offline, isReconnecting, sync } = data;

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page]);

  if (page === "arrival" && home)
    return (
      <Suspense fallback={<div className="ga ga-loading">Loading the tour...</div>}>
        <div className="lr lr-cinema">
          <Walkthrough key={home.room._id} home={home} page={page}>
            {() => (
              <header className="lr-head">
                <Link to="/guest" className="lr-access">
                  Back to my stay <ArrowRight />
                </Link>
              </header>
            )}
          </Walkthrough>
        </div>
      </Suspense>
    );

  return (
    <div className="ga ga-app">
      <header className="ga-top">
        <Link to="/guest/account" className="ga-who" aria-label="My account">
          <strong>{home?.hotelName || "Guest services"}</strong>
          {home && <small>{home.room.name}</small>}
        </Link>
        <div className="ga-row">
          <Link
            to="/guest/notifications"
            className="ga-iconbtn ga-bell"
            aria-label={"Notifications" + (data.inbox?.unreadCount ? `, ${data.inbox.unreadCount} unread` : "")}
          >
            <Bell />
            {data.inbox?.unreadCount > 0 && <span>{data.inbox.unreadCount}</span>}
          </Link>
          <button
            className="ga-iconbtn"
            aria-label="Sign out"
            title="Sign out"
            onClick={() => {
              logout();
              navigate("/guest", { replace: true });
            }}
          >
            <LogOut />
          </button>
        </div>
      </header>

      <nav className="ga-tabs" aria-label="Guest sections">
        {tabs.map(([slug, label, Icon]) => (
          <NavLink key={label} to={"/guest/" + slug} end>
            <Icon />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      {(offline || isReconnecting || errors.home || errors.food) && (
        <div className="ga-alert" role="status">
          {offline ? "You are offline. Showing the last update." : errors.home || errors.food || "Reconnecting..."}
          <button onClick={sync}>Retry</button>
        </div>
      )}

      <main className={page === "" ? "ga-main ga-full" : "ga-main"}>
        {!home ? (
          errors.home ? (
            <p className="ga-empty">{errors.home}</p>
          ) : (
            <div className="ga-skeleton" aria-label="Loading your stay" role="status">
              <span />
              <span />
              <span />
            </div>
          )
        ) : (
          <>
            {page === "" && <Visual {...data} />}
            {page === "tickets" && <Tickets home={home} />}
            {page === "dining" && <Dining {...data} />}
            {page === "orders" && <Orders {...data} />}
            {page === "report-issue" && <IssueForm {...data} initial={state || {}} />}
            {page === "explore" && <Explore mapRevision={data.mapRevision} />}
            {page === "notifications" && <Notifications {...data} />}
            {page === "account" && (
              <section className="lr-record">
                <h1>My account</h1>
                <p>
                  {home.guestName} · {home.room.name} · Floor {home.room.floor}
                </p>
                <p>Checked in {new Date(home.checkIn).toLocaleDateString()}</p>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}

export default function GuestPanel() {
  const { isGuestStay, token, isAuthenticated } = useAuth();
  const raw = useLocation().pathname.split("/")[2] || "";

  useEffect(() => {
    const title = document.title;
    document.title = "Guest services";
    // Another tab signing in or out swaps the stored token, so reload to stay in sync.
    function check(e) {
      if (!e.key || e.key === "hotel3d.auth") window.location.reload();
    }
    window.addEventListener("storage", check);
    return () => {
      document.title = title;
      window.removeEventListener("storage", check);
    };
  }, []);

  if (raw in aliases) return <Navigate to={"/guest/" + aliases[raw]} replace />;
  if (!pages.includes(raw)) return <Navigate to="/guest" replace />;
  if (!(isGuestStay && isAuthenticated)) return <Login />;
  return (
    <ProtectedRoute allowedRoles={["guest_stay"]}>
      <App page={raw} key={token} />
    </ProtectedRoute>
  );
}
