import { Component, lazy, Suspense, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowUpRight, RotateCcw, Map, Box, Plus } from "lucide-react";
import { topics } from "./Requests.jsx";
import { templateFor } from "./templates.js";
import { getRoomBounds } from "../RoomMesh.jsx";

const Suite = lazy(() => import("./Suite.jsx"));
export function useMotion() {
  const [reduced, set] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const m = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => set(m.matches);
    m.addEventListener("change", update);
    return () => m.removeEventListener("change", update);
  }, []);
  return reduced;
}

let enabled;
export function webGL() {
  if (enabled === undefined) {
    try {
      const gl = document.createElement("canvas").getContext("webgl2");
      enabled = Boolean(gl);
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      enabled = false;
    }
  }
  return enabled;
}

export class SceneBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed || !webGL() ? this.props.fallback : this.props.children;
  }
}

function FloorPlan({ room, select, focus }) {
  const b = getRoomBounds(room);
  const r = Math.max(b.width, b.depth) * 0.036;
  return (
    <svg
      className="lr-plan"
      viewBox={[b.minX - r * 2, b.minZ - r * 2, b.width + r * 4, b.depth + r * 4].join(" ")}
      aria-label="Room plan"
    >
      <polygon
        points={room.points.map((p) => p.x + "," + p.y).join(" ")}
        fill="#85664a"
        stroke="#f7f4ea"
        strokeWidth={r / 5}
      />
      {room.walls.map((w, i) => {
        const a = room.points[w.fromIndex],
          c = room.points[w.toIndex];
        return (
          a &&
          c && (
            <line
              key={i}
              x1={a.x}
              y1={a.y}
              x2={c.x}
              y2={c.y}
              strokeWidth={r / 4}
              stroke={{ door: "#071710", window: "#8bd3ff" }[w.type] || "#f7f4ea"}
            />
          )
        );
      })}
      {room.amenities.map((a, i) => (
        <g key={i} onClick={() => select?.(i)} style={{ cursor: "pointer" }}>
          <circle cx={a.x} cy={a.y} r={r} fill={focus === i ? "#65D9A2" : "#F7F4EA"} />
          <text x={a.x} y={a.y} dy=".35em" fill="#071710" textAnchor="middle" fontSize={r}>
            {i + 1}
          </text>
        </g>
      ))}
    </svg>
  );
}

export function RoomView({ home, interactive = true, focus, select, progress = 1, reset, flat, alerts }) {
  const fallback = <FloorPlan room={home.room} select={select} focus={focus} />;
  const [lost, lose] = useState(false);
  if (flat || lost || !home.room.points?.length) return fallback;
  return (
    <SceneBoundary fallback={fallback}>
      <Suspense fallback={fallback}>
        <Suite
          room={home.room}
          focus={focus}
          select={select}
          interactive={interactive}
          progress={progress}
          reset={reset}
          alerts={alerts}
          onLost={() => lose(true)}
        />
      </Suspense>
    </SceneBoundary>
  );
}

export default function Room({ home }) {
  const { room, tickets } = home;
  const [focus, select] = useState(null);
  const [reset, refresh] = useState(0);
  const [flat, toggle] = useState(() => !webGL());
  const template = templateFor(room);
  const amenity = room.amenities[focus];
  const supported = amenity && home.catalog.some((c) => c.category === topics[amenity.type]);
  const active = tickets.filter((t) => t.status !== "resolved" && t.amenity === amenity?.type);
  return (
    <>
      <Link className="lr-link" to="/guest/stay">
        <ArrowLeft /> My stay
      </Link>
      <div className="lr-between">
        <h1>{room.name}</h1>
        <span>
          Floor {room.floor} · {room.roomType}
        </span>
      </div>
      <div className="lr-room">
        <section>
          <div className="lr-view">
            <RoomView home={home} focus={focus} select={select} reset={reset} flat={flat} />
            <div className="lr-row">
              {webGL() && (
                <button className="lr-chip" onClick={() => toggle(!flat)}>
                  {flat ? <Box /> : <Map />}
                  {flat ? "3D room" : "Floor plan"}
                </button>
              )}
              <button
                className="lr-chip"
                onClick={() => {
                  select(null);
                  refresh((n) => n + 1);
                }}
              >
                <RotateCcw /> Reset
              </button>
            </div>
          </div>
          <p>
            {template.label} styling · Approximate reconstruction.{" "}
            {flat ? "Numbers match the amenity list." : "Drag to rotate, pinch or scroll to zoom."}
          </p>
        </section>
        <section>
          <h2>Amenities</h2>
          {!room.amenities.length && <p>No amenities have been mapped for this room.</p>}
          {room.amenities.map((a, i) => (
            <button key={i} className="lr-item" aria-pressed={focus === i} onClick={() => select(i)}>
              {i + 1}. {a.type}
              <small>{a.status.replaceAll("_", " ")}</small>
            </button>
          ))}
          {amenity && (
            <div aria-live="polite">
              <p>
                {amenity.type} · {amenity.status.replaceAll("_", " ")}
              </p>
              {active.map((t) => (
                <Link key={t._id} className="lr-item" to="/guest/tickets">
                  {t.issue} · {t.status.replaceAll("_", " ")} <ArrowUpRight />
                </Link>
              ))}
            </div>
          )}
          <Link
            className="lr-primary"
            to="/guest/report-issue"
            state={{ from: "/guest/room", amenity: supported ? amenity.type : undefined }}
          >
            <Plus />
            Report an issue{supported && " · " + amenity.type}
          </Link>
        </section>
      </div>
    </>
  );
}
