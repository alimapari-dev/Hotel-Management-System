import { lazy, Suspense, useRef, useLayoutEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowDown,
  BellRing,
  BedDouble,
  ConciergeBell,
  Wifi,
  Sparkles,
  Wind,
  Plug,
  Utensils,
  CircleUserRound,
  RotateCcw,
  Droplets,
  Tv,
} from "lucide-react";
import { SceneBoundary, useMotion, webGL } from "./Room.jsx";
import "@fontsource/cormorant-garamond/latin-400.css";
import "@fontsource/cormorant-garamond/latin-400-italic.css";
import "./guest.css";
import "./walk.css";
import { Sound } from "./Journey.jsx";
import { topics } from "./Requests.jsx";
import { playhead } from "./playhead.js";
import { assignment, chapters, chapterAt, endFrame } from "./walkManifest.js";

const LookAround = lazy(() => import("./LookAround.jsx"));
const dock = [
  ["stay", "My stay", CircleUserRound],
  ["room", "My room", BedDouble],
  ["report-issue", "Services", ConciergeBell],
  ["dining", "Dining", Utensils],
  ["tickets", "Requests", BellRing],
];
// Visual anchors on the category set only. The room plan carries the live coordinates.
const anchors = [
  ["bed", "Housekeeping", Sparkles, 67, 69],
  ["WiFi router", "Wi-Fi", Wifi, 14, 50],
  ["AC", "Air conditioning", Wind, 52, 18],
  ["socket", "Power", Plug, 16, 68],
  ["TV", "Television", Tv, 15, 40],
];
function Inside({ home, asset, back, reduced, frame }) {
  const [look, pan] = useState(0);
  const down = useRef(null);
  const enabled =
    frame === endFrame &&
    !reduced &&
    !navigator.connection?.saveData &&
    !(navigator.deviceMemory <= 2) &&
    webGL();
  const reveal = frame === endFrame || frame < 300 ? 1 : Math.min(1, (frame - 299) / 12);
  const pins = anchors.filter(
    ([type]) =>
      asset.model.amenities.some((a) => a.type === type) &&
      home.catalog.some((c) => c.category === topics[type]),
  );
  return (
    <>
      {enabled && (
        <div
          className="lr-interior"
          onPointerDown={(e) => {
            down.current = { x: e.clientX, start: look };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerUp={() => (down.current = null)}
          onPointerCancel={() => (down.current = null)}
          onPointerMove={(e) => {
            if (down.current)
              pan(
                Math.min(
                  1,
                  Math.max(
                    -1,
                    down.current.start + ((down.current.x - e.clientX) * 2) / e.currentTarget.clientWidth,
                  ),
                ),
              );
          }}
        >
          <SceneBoundary fallback={null}>
            <Suspense fallback={null}>
              <LookAround asset={asset} look={look} />
            </Suspense>
          </SceneBoundary>
        </div>
      )}
      {enabled && (
        <button className="lr-orient" onClick={() => pan(look ? 0 : -0.72)}>
          {look ? "Center view" : "Drag to look around"}
        </button>
      )}
      <div className="lr-pins" style={{ "--look": look, opacity: reveal }}>
        {pins.map(([type, label, Icon, x, y]) => (
          <Link
            className="lr-pin"
            key={type}
            style={{ left: x + "%", top: y + "%" }}
            to="/guest/report-issue"
            state={{ amenity: type }}
            aria-label={label}
          >
            <Icon />
            <span>{label}</span>
          </Link>
        ))}
      </div>
      <div className="lr-arrived" style={{ opacity: reveal }}>
        <div className="lr-your-room">
          <strong>{home.room.name}</strong>
          <span>{asset.generic ? "Illustrative room" : asset.style.label + " preview"}</span>
        </div>
        <nav aria-label="Concierge">
          {dock.map(([slug, label, Icon]) => (
            <Link key={slug} to={"/guest/" + slug}>
              <Icon />
              {label}
            </Link>
          ))}
        </nav>
        <button
          className="lr-circle"
          onClick={look ? () => pan(0) : back}
          aria-label={look ? "Center room" : "Replay walkthrough"}
          title={look ? "Center room" : "Replay walkthrough"}
        >
          <RotateCcw />
        </button>
      </div>
    </>
  );
}

export default function Walkthrough({ home, page, routeKey, children }) {
  const asset = assignment(home.room);
  const track = useRef(),
    canvas = useRef(),
    engine = useRef();
  const reduced = useMotion();
  const [frame, show] = useState(-1);
  const [failure, error] = useState(false);
  const entry = ["", "dashboard", "arrival"].includes(page);
  useLayoutEffect(() => {
    show(-1);
    error(false);
    const reel = playhead({
      scroller: track.current,
      canvas: canvas.current,
      reel: asset.reel,
      reduced,
      startAtEnd: !entry || reduced,
      notify: show,
      error,
    });
    engine.current = reel;
    return () => reel.dispose();
  }, [asset.reel, reduced]);
  useLayoutEffect(() => {
    if (!entry) engine.current.seek(1);
    else engine.current.seek(reduced && page !== "arrival" ? 1 : 0);
  }, [routeKey, entry, page, reduced, asset.reel]);
  const progress = Math.max(0, frame / endFrame);
  const chapter = chapterAt(progress);
  const finish = frame >= 300 || (failure && !entry);
  const bath =
    frame >= 222 &&
    frame <= 242 &&
    home.room.amenities.some((a) => a.type === "washroom unit") &&
    home.catalog.some((c) => c.category === topics["washroom unit"]);
  const welcome = progress < 0.15;
  const sanctuary = progress >= 0.4 && progress < 0.55;
  const seek = (n) => engine.current.seek(n);
  function key(e) {
    if (e.target.closest("a,button")) return;
    const dest = {
      Home: 0,
      End: 1,
      ArrowDown: Math.min(1, progress + 0.015),
      ArrowUp: Math.max(0, progress - 0.015),
    };
    if (e.key in dest) {
      e.preventDefault();
      seek(dest[e.key]);
    }
  }
  return (
    <main
      className="lr-walk"
      aria-label="Resort walkthrough"
      tabIndex={0}
      ref={track}
      onKeyDown={key}
      data-reel={asset.reel}
    >
      <div className="lr-stage">
        <canvas ref={canvas} aria-label={chapters[chapter][1] + " · architectural preview"} />
        <div className="lr-grading" />
        {bath && (
          <Link
            className="lr-pin lr-bath"
            aria-label="Bathroom assistance"
            to="/guest/report-issue"
            state={{ amenity: "washroom unit" }}
          >
            <Droplets />
            <span>Bathroom</span>
          </Link>
        )}
        {finish && <Inside frame={frame} asset={asset} home={home} reduced={reduced} back={() => seek(0)} />}
        {children(finish)}
        {failure ? (
          <div className="lr-wait" role="alert">
            Preview unavailable{" "}
            <button className="lr-link" onClick={() => engine.current.retry()}>
              Retry
            </button>
          </div>
        ) : frame === -1 ? (
          <div className="lr-wait" role="status">
            Preparing your visit…
          </div>
        ) : (
          !finish &&
          (welcome || sanctuary) && (
            <div
              className="lr-greeting"
              style={{
                opacity: welcome
                  ? Math.min(1, (0.15 - progress) * 18)
                  : Math.min(1, (progress - 0.4) * 24, (0.55 - progress) * 24),
              }}
            >
              <div className="lr-eyebrow">
                {welcome ? home.hotelName : "Your private sanctuary awaits."}
              </div>
              <h1 className={(welcome ? home.guestName : home.room.name).length > 22 ? "lr-long" : undefined}>
                {welcome ? (
                  <>
                    Welcome, <i>{home.guestName}.</i>
                  </>
                ) : (
                  <i>{/^room\b/i.test(home.room.name) ? home.room.name : "Room " + home.room.name}.</i>
                )}
              </h1>
              {welcome && <p>Your experience begins here.</p>}
            </div>
          )
        )}
        {!finish && (
          <footer className="lr-walk-foot">
            <button onClick={() => seek(chapters[chapter + 1]?.[0] ?? 1)} className="lr-forward">
              <span className="lr-circle">
                <ArrowDown />
              </span>
              <span>{progress === 0 ? "Scroll to begin" : "Continue"}</span>
            </button>
            <div className="lr-chapters">
              <span>
                {String(chapter + 1).padStart(2, "0")} <em>/ 07</em>
              </span>
              <div>
                {chapters.map(([start, label], i) => (
                  <button
                    aria-label={label}
                    title={label}
                    key={label}
                    aria-current={i === chapter ? "step" : undefined}
                    onClick={() => seek(i === 6 ? 1 : start)}
                    style={{
                      "--progress":
                        Math.min(1, Math.max(0, (progress - start) / ((chapters[i + 1]?.[0] || 1) - start))) *
                          100 +
                        "%",
                    }}
                  />
                ))}
              </div>
              <span>{chapters[chapter][1]}</span>
            </div>
            <Sound />
          </footer>
        )}
        <small className="lr-disclosure">Architectural preview · Placeholder</small>
      </div>
      <div aria-hidden="true" style={{ height: "max(6800px, 920dvh)" }} />
    </main>
  );
}
