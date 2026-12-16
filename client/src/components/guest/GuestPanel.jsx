import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowDown,
  ArrowRight,
  Bell,
  ChevronRight,
  KeyRound,
  LogOut,
  Menu,
  RefreshCw,
  X,
} from "lucide-react";
import { useAuth } from "../../utils/auth.jsx";
import { useStay } from "./stay.js";
import Sky, { Mark } from "./arrival/Sky.jsx";
import { DOOR, chapters, SKY_END } from "./arrival/path.js";
import { useJourney } from "./arrival/motion.js";
import DoorLogin from "./arrival/DoorLogin.jsx";
import RoomPlan from "./arrival/RoomPlan.jsx";
import "./app.css";
import "./arrival/sky.css";
import "./arrival/journey.css";

const Scene = lazy(() => import("./arrival/Scene.jsx"));
const IssueForm = lazy(() => import("./Requests.jsx").then((m) => ({ default: m.IssueForm })));
const Tickets = lazy(() => import("./Requests.jsx").then((m) => ({ default: m.Tickets })));
const Explore = lazy(() => import("./Explore.jsx"));
const Notifications = lazy(() => import("./Notifications.jsx"));
const Dining = lazy(() => import("./Dining.jsx").then((m) => ({ default: m.Dining })));
const Orders = lazy(() => import("./Dining.jsx").then((m) => ({ default: m.Orders })));
const services = {
  room: "My room",
  "report-issue": "Report an issue",
  tickets: "Requests",
  dining: "Dining",
  orders: "My orders",
  explore: "Hotel map",
  notifications: "Notifications",
  account: "My stay",
};
const aliases = { stay: "account", dashboard: "room", concierge: "room" };
const roomLabel = (name) => name?.replace(/^room\s+/i, "");

// This subtree alone opens a stay socket. Keep the public camera mounted across login.
function StayFeed({ publish, session }) {
  const data = useStay();
  const { home, food, inbox, offline, errors, isReconnecting, mapRevision } = data;
  useEffect(() => {
    publish({ ...data, session });
  }, [session, publish, home, food, inbox, offline, errors, isReconnecting, mapRevision]);
  return null;
}
function Service({ page, data, initial }) {
  const { home } = data;
  switch (page) {
    case "report-issue":
      return <IssueForm {...data} initial={initial || {}} />;
    case "tickets":
      return <Tickets home={home} />;
    case "dining":
      return <Dining {...data} />;
    case "orders":
      return <Orders {...data} />;
    case "explore":
      return <Explore mapRevision={data.mapRevision} />;
    case "notifications":
      return <Notifications {...data} />;
    case "account":
      return (
        <section className="lr-record">
          <h2>My stay</h2>
          <p>{home.guestName}</p>
          <p>
            {home.room.name} · Floor {home.room.floor}
          </p>
          <p>Checked in {new Date(home.checkIn).toLocaleDateString()}</p>
        </section>
      );
  }
}

function Arrival({ page }) {
  const { isGuestStay, token, logout } = useAuth();
  const navigate = useNavigate(),
    location = useLocation();
  const [feed, publish] = useState(null);
  const data = isGuestStay && feed?.session === token ? feed : null;
  const home = data?.home,
    room = home?.room;
  const [menu, setMenu] = useState(false);
  const [pins, setPins] = useState(true);
  const [ready, setReady] = useState(false);
  const [fallback, setFallback] = useState(false);
  const restored = useRef(isGuestStay);
  const [hint] = useState(() => {
    const n = new URLSearchParams(location.search).get("room");
    return /^\d{1,6}$/.test(n) ? n : import.meta.env.VITE_ARRIVAL_DEMO === "true" ? "201" : "";
  });
  const number = roomLabel(room?.name) || hint;
  const { surface, distance, state, controls, ui } = useJourney(
    !!room,
    restored.current && !!room,
    ready || fallback,
  );
  const go = (p, d) => {
    setMenu(false);
    controls.current.go(p, d);
  };
  const serviceOpen = room && !!page && page !== "room";
  const door = ui.atDoor && !room;
  const showServices = room && (ui.inRoom || serviceOpen);
  const rail = !ui.showSky || menu || serviceOpen;
  const busy = isGuestStay && !room;
  const report = (amenity) => navigate("/guest/report-issue", { state: { amenity } });
  const dialog = useRef(null);
  useEffect(() => {
    if (!isGuestStay) {
      restored.current = false;
      publish(null);
    }
  }, [isGuestStay]);
  useEffect(() => {
    if (serviceOpen) {
      dialog.current?.showModal();
      dialog.current?.scrollTo(0, 0);
    } else dialog.current?.close();
    setMenu(false);
  }, [serviceOpen, page]);
  useEffect(() => {
    function esc(e) {
      if (e.key === "Escape") setMenu(false);
    }
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);
  const chapter = chapters[ui.chapter];
  return (
    <div className="mh-scroll" style={{ height: "calc(100% + " + distance + "px)" }}>
      <div
        ref={surface}
        className={
          "mh" + (ui.inRoom ? " mh-inside" : "") + (menu ? " mh-menu-open" : "") + (door ? " mh-door" : "")
        }
      >
        {isGuestStay && token && <StayFeed key={token} publish={publish} session={token} />}
        <div className="mh-stage">
          {!fallback && (
            <Suspense fallback={null}>
              <Scene
                motion={state.current}
                room={room}
                number={number}
                active={ui.inRoom}
                pins={pins}
                report={report}
                onReady={setReady}
                onFallback={() => setFallback(true)}
              />
            </Suspense>
          )}
          {!ready && !fallback && !ui.showSky && !door && !busy && (
            <div className="mh-loading" role="status">
              Preparing the 3D view…
            </div>
          )}
          {fallback && room?.points?.length >= 3 && ui.inRoom ? (
            <RoomPlan room={room} report={report} />
          ) : (
            fallback && (
              <div className="mh-fallback">
                <Mark />
                <h2>{room ? room.name : chapter[1]}</h2>
                <p>3D view unavailable on this device.</p>
                {!room && !door && <button onClick={() => go(DOOR, 0)}>Continue to door</button>}
              </div>
            )
          )}
          {ui.inRoom && room && (
            <div className="mh-room-title">
              <div className="mh-small">
                {room.name} · Floor {room.floor}
              </div>
              <h2>{room.arrival?.title || "Your room"}</h2>
              <span>
                {room.arrival ? "Illustrative layout" : "Your stay"}
                {!fallback && " · Drag to rotate"}
              </span>
              {!fallback && (
                <div className="mh-views">
                  <button onClick={() => go(0.901)}>Step inside</button>
                  <button aria-pressed={pins} onClick={() => setPins(!pins)}>
                    {pins ? "Hide" : "Show"} markers
                  </button>
                </div>
              )}
            </div>
          )}
          {ui.inRoom && room && (
            <div className="mh-help">
              <select
                aria-label="Report an amenity issue"
                value=""
                onChange={(e) => e.target.value && report(e.target.value)}
              >
                <option value="" disabled>
                  Room amenities
                </option>
                {(room.amenities || []).map((a, i) => (
                  <option key={i} value={a.type}>
                    {a.type} · {a.status?.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
              <Link to="/guest/report-issue">
                Report an issue <ArrowRight size={17} />
              </Link>
            </div>
          )}
          {door && !busy && <DoorLogin number={hint} />}
          {busy && (
            <div className="mh-busy" role="status">
              {data?.errors?.home || "Verifying your stay…"}
              {data?.errors?.home && (
                <>
                  <button onClick={data.sync}>Retry</button>
                  <button onClick={logout}>Sign out</button>
                </>
              )}
            </div>
          )}
          {room && (data.offline || data.errors.home || data.errors.food || data.isReconnecting) && (
            <div className="mh-network" role="status">
              {data.offline ? "Offline" : data.errors.home || data.errors.food || "Reconnecting…"}{" "}
              <button onClick={data.sync}>Retry</button>
            </div>
          )}
          {!ui.showSky && !ui.inRoom && !door && !busy && !fallback && (
            <div className={"mh-guide" + (ui.unlocked ? " mh-unlocked" : "")}>
              <span className="mh-location">{ui.unlocked ? "Room " + number + " unlocked" : chapter[1]}</span>
              <button
                aria-label="Next view"
                onClick={() => go(chapters[Math.min(chapters.length - 1, ui.chapter + 1)][0])}
              >
                <ArrowDown size={17} strokeWidth={1.5} />
                {ui.unlocked
                  ? "Scroll to open"
                  : ui.chapter >= 6
                    ? "Scroll to reveal your room"
                    : "Scroll to walk"}
              </button>
              <div className="mh-meter" aria-hidden="true" />
            </div>
          )}
        </div>
        {!ui.showSky && (
          <button
            className="mh-toggle"
            aria-label="Guest menu"
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            {menu ? <X /> : <Menu />}
          </button>
        )}
        {menu && <button className="mh-dismiss" aria-label="Close menu" onClick={() => setMenu(false)} />}
        <aside className="mh-rail" inert={!rail || undefined}>
          <div className="mh-brand">
            <Mark />
            <strong>Grand Hyatt</strong>
            <span>Mumbai</span>
          </div>
          <nav aria-label={showServices ? "Guest services" : "Journey"}>
            <div className="mh-small">{showServices ? room.name : "The journey"}</div>
            {showServices
              ? Object.entries(services).map(([key, label]) => (
                  <Link
                    key={key}
                    to={"/guest/" + key}
                    onClick={() => setMenu(false)}
                    aria-current={(page || "room") === key ? "page" : undefined}
                  >
                    {label}
                    {key === "notifications" && data.inbox?.unreadCount > 0 ? (
                      <Bell size={15} />
                    ) : (
                      <ChevronRight size={14} />
                    )}
                  </Link>
                ))
              : chapters.slice(0, room ? chapters.length : 6).map(([t, name], i) => (
                  <button
                    key={name}
                    onClick={() => go(t)}
                    aria-current={i === ui.chapter ? "step" : undefined}
                  >
                    <em>0{i + 1}</em>
                    {name}
                  </button>
                ))}
          </nav>
          <div className="mh-bottom">
            {showServices ? (
              <>
                <button
                  onClick={() => {
                    navigate("/guest/room");
                    go(0);
                  }}
                >
                  <RefreshCw /> Replay arrival
                </button>
                <button
                  onClick={() => {
                    logout();
                    navigate("/guest", { replace: true });
                  }}
                >
                  <LogOut /> Sign out
                </button>
              </>
            ) : (
              <button onClick={() => go(door ? 0 : room ? 1 : DOOR, door ? undefined : 0.7)}>
                <KeyRound />
                {door ? "Start again" : room ? "My room" : "Go to door"}
              </button>
            )}
          </div>
        </aside>
        {ui.showSky && (
          <Sky
            poster={!ready || fallback}
            hidden={ui.skyPassed}
            number={number}
            onDoor={() => go(room ? 1 : DOOR, 0.72)}
            onScroll={() => go(SKY_END, 5.6)}
          />
        )}
        {serviceOpen && (
          <dialog
            ref={dialog}
            className="ga mh-drawer"
            aria-label={services[page]}
            onCancel={() => navigate("/guest/room")}
            onClick={(e) => {
              if (e.target === dialog.current) navigate("/guest/room");
            }}
          >
            <div>
              <button
                className="ga-iconbtn mh-close"
                aria-label="Close panel"
                onClick={() => navigate("/guest/room")}
              >
                <X />
              </button>
              <div className="ga-main">
                <Suspense fallback={<p role="status">Loading…</p>}>
                  <Service key={location.key} page={page} data={data} initial={location.state} />
                </Suspense>
              </div>
            </div>
          </dialog>
        )}
      </div>
    </div>
  );
}
export default function GuestPanel() {
  const slug = useLocation().pathname.split("/")[2] || "";
  useEffect(() => {
    const title = document.title;
    document.title = "Grand Hyatt Mumbai · Arrival";
    const check = (e) => {
      if (!e.key || e.key === "hotel3d.auth") window.location.reload();
    };
    window.addEventListener("storage", check);
    return () => {
      document.title = title;
      window.removeEventListener("storage", check);
    };
  }, []);
  if (Object.hasOwn(aliases, slug)) return <Navigate to={"/guest/" + aliases[slug]} replace />;
  if (slug && !Object.hasOwn(services, slug)) return <Navigate to="/guest" replace />;
  return <Arrival page={slug} />;
}
