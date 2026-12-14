import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  BellRing,
  BookOpen,
  ChevronRight,
  CircleUserRound,
  ConciergeBell,
  KeyRound,
  LogOut,
  Menu,
  MapPin,
  Sparkles,
  Utensils,
  X,
  BedDouble,
  ScrollText,
  ClipboardList,
  DoorOpen,
} from "lucide-react";
import { useAuth } from "../../utils/auth.jsx";
import { getApiErrorMessage } from "../../utils/api.js";
import ProtectedRoute from "../ProtectedRoute.jsx";
import { useStay } from "./stay.js";
import Walkthrough from "./Walkthrough.jsx";
import { IssueForm, Tickets } from "./Requests.jsx";
import { Dining, Orders } from "./Dining.jsx";
import Room from "./Room.jsx";
import Explore from "./Explore.jsx";
import Notifications from "./Notifications.jsx";
import { ticketLabels } from "./serviceAdapter.js";
import "@fontsource/cormorant-garamond/latin-400.css";
import "@fontsource/cormorant-garamond/latin-400-italic.css";
import "@fontsource-variable/manrope";
import "./guest.css";
import "./walk.css";

const links = [
  ["stay", "My stay", CircleUserRound],
  ["room", "My room", BedDouble],
  ["dining", "Dining", Utensils],
  ["tickets", "Requests", BellRing],
  ["orders", "My orders", ScrollText],
  ["explore", "Explore hotel", MapPin],
  ["notifications", "Notifications", BellRing],
  ["account", "Account", CircleUserRound],
  ["report-issue", "Request service", ConciergeBell],
];

export function Sheet({ close, children, label, wide = false }) {
  const el = useRef(null);
  useEffect(() => {
    const dialog = el.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      className={wide ? "lr-wide" : ""}
      ref={el}
      aria-label={label}
      onCancel={close}
      onClick={(e) => e.target === el.current && close()}
    >
      <div className="lr-sheet">
        <button className="lr-circle lr-close" aria-label="Close" onClick={close}>
          <X />
        </button>
        {children}
      </div>
    </dialog>
  );
}

function Brand() {
  return (
    <Link to="/guest" className="lr-brand" aria-label="The Living Resort, start journey">
      <svg
        viewBox="0 0 64 54"
        width="57"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M7 36V28a25 25 0 0 1 50 0v8M1 40l18-17 13 12 13-14 18 19M5 44l14-13 10 9 16-12 14 15M14 45q13-7 25 0t19 0M17 50q8-4 18 0t14 0" />
        <circle cx="32" cy="20" r="5" />
        <path d="M32 12V7m-6 7-4-4m16 4 4-4m-18 10h-5m21 0h5" />
      </svg>
      <span>
        The Living Resort<small>Lonavala</small>
      </span>
    </Link>
  );
}

function Access() {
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
      await guestLogin(Object.fromEntries(new FormData(e.currentTarget)));
      navigate("/guest/dashboard", { replace: true });
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not verify your stay."));
    } finally {
      setBusy(false);
    }
  }
  if (isAuthenticated)
    return (
      <>
        <h2>Switch to a stay</h2>
        <p>Sign out of this account to sign in to your stay.</p>
        <div className="lr-row">
          <button className="lr-primary" onClick={logout}>
            Sign out
          </button>
          <Link to={homeRoute}>My account</Link>
        </div>
      </>
    );
  return (
    <form onSubmit={enter}>
      <div className="lr-eyebrow"><KeyRound /> Private entrance</div>
      <h2>Guest <i>access</i></h2>
      <div className="lr-chips">
        <button type="button" disabled={busy} aria-pressed={mode === "credentials"}
          onClick={() => { setMode("credentials"); setError(""); }}>Login ID</button>
        <button type="button" disabled={busy} aria-pressed={mode === "code"}
          onClick={() => { setMode("code"); setError(""); }}>Stay code</button>
      </div>
      {mode === "credentials" ? (
        <>
          <label>Login ID <input name="loginId" required autoComplete="username" maxLength={100} /></label>
          <label>Password <input name="password" type="password" required autoComplete="current-password" /></label>
          <label>Room number <input name="roomNumber" required maxLength={100} /></label>
        </>
      ) : (
        <label>Stay code
          <input className="lr-code" name="accessCode" required autoComplete="one-time-code" minLength={6} maxLength={6} />
        </label>
      )}
      {error && <p role="alert">{error}</p>}
      <button disabled={busy} className="lr-primary">
        {busy ? "Verifying…" : "Enter my stay"} <ArrowRight />
      </button>
      <small>Contact the front desk for help signing in.</small>
    </form>
  );
}

function StayHome({ home, food }) {
  const active = home.tickets.filter((t) => t.status !== "resolved");
  const orders = food?.orders.filter((o) => !["served", "declined"].includes(o.status));
  const towels = home.catalog.find((c) => /towel/i.test(c.issue));
  return (
    <>
      <section className="lr-banner">
        <div className="lr-eyebrow">My stay · Floor {home.room.floor}</div>
        <h1>
          Welcome, <i>{home.guestName}.</i>
        </h1>
        <p>
          {home.room.name} · {home.room.status.replaceAll("_", " ")} · Checked in{" "}
          {new Date(home.checkIn).toLocaleDateString()}
        </p>
        <div className="lr-row">
          <Link className="lr-primary" to="/guest/room">
            Explore my room <DoorOpen />
          </Link>
          <Link className="lr-link" to="/guest/arrival">
            Replay walkthrough <ArrowRight />
          </Link>
        </div>
      </section>
      <section className="lr-split">
        <div>
          <div className="lr-eyebrow">Concierge</div>
          <h2>How can we help?</h2>
          <Link className="lr-item" to="/guest/report-issue">
            <ConciergeBell />
            Report an issue <ChevronRight />
          </Link>
          {home.catalog.some((c) => c.category === "Cleaning") && (
            <Link className="lr-item" to="/guest/report-issue" state={{ category: "Cleaning" }}>
              <Sparkles />
              Housekeeping <ChevronRight />
            </Link>
          )}
          {towels && (
            <Link className="lr-item" to="/guest/report-issue" state={{ entry: towels._id }}>
              <ScrollText />
              Fresh towels <ChevronRight />
            </Link>
          )}
          <Link className="lr-item" to="/guest/dining">
            <Utensils />
            Dining {food && "· " + food.menus.length + " menus today"}
            <ChevronRight />
          </Link>
          <Link className="lr-item" to="/guest/explore"><MapPin /> Explore hotel <ChevronRight /></Link>
        </div>
        <div>
          <div className="lr-eyebrow">Stay updates</div>
          <h2>In progress</h2>
          <Link className="lr-item" to="/guest/tickets">
            <BellRing />
            Active requests · {active.length}
            <ChevronRight />
          </Link>
          {active.slice(0, 4).map((t) => (
            <Link className="lr-detail" to="/guest/tickets" key={t._id}>
              {t.issue}
              <span>{ticketLabels[t.status] || t.status}</span>
            </Link>
          ))}
          <Link className="lr-item" to="/guest/orders">
            <ClipboardList />
            Active orders {food && "· " + orders.length}
            <ChevronRight />
          </Link>
          {orders?.slice(0, 3).map((o) => (
            <Link className="lr-detail" key={o._id} to="/guest/orders">
              {o.dishName}
              <span>{o.status}</span>
            </Link>
          ))}
          {!active.length && orders?.length === 0 && <p>You have no active requests or meal orders.</p>}
        </div>
      </section>
    </>
  );
}

function Shell({ page, data }) {
  const { logout } = useAuth();
  const signed = Boolean(data);
  const panel = links.find(([slug]) => slug === page);
  const navigate = useNavigate();
  const [menu, setMenu] = useState(false);
  const { state, key } = useLocation();
  const { home, food, inbox, errors, offline, isReconnecting } = data || {};

  useEffect(() => {
    setMenu(false);
  }, [key]);
  function close() {
    navigate(["/guest/room", "/guest/tickets", "/guest/explore"].includes(state?.from) ? state.from : "/guest/concierge", {
      replace: true,
    });
  }
  if (!signed)
    return (
      <main className="lr lr-entry">
        <Brand />
        <section className="lr-sheet">
          <Access />
        </section>
        <small>Radisson Resort &amp; Spa Lonavala · Independent architectural preview</small>
      </main>
    );
  return (
    <div className="lr lr-cinema">
      {home ? (
        <Walkthrough key={home.room._id} home={home} page={page} routeKey={key}>
          {(finish) => (
            <header className="lr-head">
              <Brand />
              <div className="lr-row">
                <span className="lr-room-identity">{home.room.name}</span>
                {!finish && <Link to="/guest/concierge" className="lr-access" aria-label="Skip walkthrough">
                  <span>Skip walkthrough</span> <ArrowRight />
                </Link>}
                <Link to="/guest/notifications" className="lr-circle lr-bell"
                  aria-label={"Notifications" + (inbox?.unreadCount ? ", " + inbox.unreadCount + " unread" : "")}>
                  <BellRing />
                  {inbox?.unreadCount > 0 && <span>{inbox.unreadCount}</span>}
                </Link>
                <button aria-label="Open menu" onClick={() => setMenu(true)} className="lr-circle">
                  <Menu />
                </button>
              </div>
            </header>
          )}
        </Walkthrough>
      ) : (
        <>
          <div className="lr-wait" role="status">
            {errors.home || "Opening your stay…"}
          </div>
          <header className="lr-head">
            <Brand />
            <button aria-label="Open menu" onClick={() => setMenu(true)} className="lr-circle">
              <Menu />
            </button>
          </header>
        </>
      )}
      {menu && (
        <Sheet close={() => setMenu(false)} label="Guest menu">
          <h2>Your concierge</h2>
          {home && <p>{home.room.name} · Floor {home.room.floor}</p>}
          <Link className="lr-item" to="/guest">
            <BookOpen />
            Resort journey
          </Link>
          <Link className="lr-item" to="/guest/concierge">
            <KeyRound /> Room concierge
          </Link>
          {home?.catalog.some((c) => c.category === "Cleaning") && (
            <Link className="lr-item" to="/guest/report-issue" state={{ category: "Cleaning" }}>
              <Sparkles />
              Housekeeping
            </Link>
          )}
          {links.map(([slug, title, Icon]) => (
            <Link className="lr-item" key={slug} to={"/guest/" + slug}>
              <Icon />
              {title}
              <ChevronRight />
            </Link>
          ))}
          {signed && (
            <button
              className="lr-item"
              onClick={() => {
                logout();
                navigate("/guest", { replace: true });
              }}
            >
              <LogOut />
              Sign out
            </button>
          )}
          <p>
            Independent academic demo inspired by Radisson Resort &amp; Spa Lonavala. The architecture is
            illustrative. This experience is unaffiliated with the hotel.
          </p>
        </Sheet>
      )}
      {signed && (offline || isReconnecting || errors.home || errors.food) && (
        <div className="lr-alert" role="status">
          {offline
            ? "Offline · Showing last available information"
            : errors.home || errors.food || "Reconnecting to live updates…"}
          <button onClick={data.sync}>Retry</button>
        </div>
      )}
      {home && panel && page !== "report-issue" && (
        <Sheet key={key} wide close={close} label={panel[1]}>
          <div className="lr-content">
            {page === "stay" && <StayHome home={home} food={food} />}
            {page === "room" && <Room home={home} />}
            {page === "tickets" && <Tickets home={home} />}
            {page === "dining" && <Dining {...data} />}
            {page === "orders" && <Orders {...data} />}
            {page === "explore" && <Explore mapRevision={data.mapRevision} />}
            {page === "notifications" && <Notifications {...data} />}
            {page === "account" && <div className="lr-record">
              <h1>My account</h1>
              <p>{home.guestName} · {home.room.name} · Floor {home.room.floor}</p>
              <p>Checked in {new Date(home.checkIn).toLocaleDateString()}</p>
              <button className="lr-primary" onClick={() => { logout(); navigate("/guest", { replace: true }); }}>
                <LogOut /> Sign out
              </button>
            </div>}
          </div>
        </Sheet>
      )}
      {home && page === "report-issue" && (
        <Sheet close={close} label="Request service">
          <IssueForm {...data} initial={state || {}} />
        </Sheet>
      )}
    </div>
  );
}

function Active({ page }) {
  const data = useStay();
  return <Shell page={page} data={data} />;
}

export default function GuestPanel() {
  const { isGuestStay, token, isAuthenticated } = useAuth();
  const page = useLocation().pathname.split("/")[2] || "";
  useEffect(() => {
    const title = document.title;
    document.title = "The Living Resort · Lonavala";
    const icon =
      document.querySelector('link[href="/assets/hotel/crest.svg"]') || document.createElement("link");
    icon.rel = "icon";
    icon.href = "/assets/hotel/crest.svg";
    document.head.append(icon);
    function check(e) {
      if (!e.key || e.key === "hotel3d.auth") window.location.reload();
    }
    window.addEventListener("storage", check);
    return () => {
      document.title = title;
      icon.remove();
      window.removeEventListener("storage", check);
    };
  }, []);
  if (
    page &&
    !["arrival", "dashboard", "concierge"].includes(page) &&
    !links.some(([key]) => page === key)
  )
    return <Navigate to="/guest" replace />;
  return isGuestStay && isAuthenticated ? (
    <ProtectedRoute allowedRoles={["guest_stay"]}>
      <Active page={page} key={token} />
    </ProtectedRoute>
  ) : (
    <Shell page={page} />
  );
}
