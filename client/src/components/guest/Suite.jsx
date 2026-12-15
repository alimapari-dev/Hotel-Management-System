import { Suspense, useLayoutEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Clone, Environment, OrbitControls, RoundedBox, useGLTF, useTexture } from "@react-three/drei";
import { CatmullRomCurve3, DoubleSide, RepeatWrapping, SRGBColorSpace, Vector3 } from "three";
import earcut from "earcut";
import { AirVent, BedDouble, PlugZap, Refrigerator, Shirt, ShowerHead, Tv, Wifi } from "lucide-react";
import { getRoomBounds } from "../RoomMesh.jsx";
import { seating, templateFor } from "./templates.js";

const root = "/assets/hotel/";
const mobile = matchMedia("(max-width: 720px)").matches;
// Map-style marker glyph for each amenity type.
const glyphs = {
  bed: BedDouble,
  AC: AirVent,
  TV: Tv,
  wardrobe: Shirt,
  minibar: Refrigerator,
  "WiFi router": Wifi,
  socket: PlugZap,
  "washroom unit": ShowerHead,
};
const heights = {
  bed: 1.17,
  AC: 2.53,
  wardrobe: 2.09,
  TV: 1.72,
  minibar: 0.94,
  "WiFi router": 0.94,
  socket: 0.57,
  "washroom unit": 1,
};
function Model({ name, ...props }) {
  const { nodes } = useGLTF(root + "furniture.glb");
  return (
    <group {...props}>
      <Clone object={nodes[name]} castShadow receiveShadow />
    </group>
  );
}

function Floor({ points }) {
  const [map, normal, arm] = useTexture(["diff", "nor_gl", "arm"].map((s) => root + "oak-" + s + ".jpg"));
  const [positions, uv, index] = useMemo(() => {
    const flat = points.flatMap((p) => [p.x, p.y]);
    return [
      new Float32Array(points.flatMap((p) => [p.x, 0, p.y])),
      new Float32Array(flat.map((v) => v / 3)),
      new Uint32Array(earcut(flat).reverse()),
    ];
  }, [points]);
  map.colorSpace = SRGBColorSpace;
  for (const tex of [map, normal, arm]) tex.wrapS = tex.wrapT = RepeatWrapping;
  return (
    <mesh receiveShadow>
      <bufferGeometry onUpdate={(g) => g.computeVertexNormals()}>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-uv" args={[uv, 2]} />
        <bufferAttribute attach="index" args={[index, 1]} />
      </bufferGeometry>
      <meshStandardMaterial
        side={DoubleSide}
        map={map}
        normalMap={normal}
        roughnessMap={arm}
        aoMap={arm}
        color="#a8d8ea"
      />
    </mesh>
  );
}

function Panel({ at, size, color, glass, round = 0 }) {
  const surface = (
    <meshStandardMaterial
      color={color}
      transparent={!!glass}
      opacity={glass ? 0.18 : 1}
      depthWrite={!glass}
      roughness={glass ? 0.14 : 0.65}
    />
  );
  return round ? (
    <RoundedBox radius={round} smoothness={2} args={size} position={at} castShadow receiveShadow>
      {surface}
    </RoundedBox>
  ) : (
    <mesh position={at} castShadow={!glass} receiveShadow>
      <boxGeometry args={size} />
      {surface}
    </mesh>
  );
}

function Wall({ a, b, h, type, wood, winding }) {
  const mesh = useRef();
  const eye = useMemo(() => new Vector3(), []);
  useFrame(({ camera }) => {
    if (!mesh.current || type === "door") return;
    // Cut away near walls as the viewer orbits, keeping the mapped edge visible.
    const depth = mesh.current.worldToLocal(eye.copy(camera.position)).z * winding;
    mesh.current.scale.y = 0.075 + 0.925 * Math.max(0, Math.min(1, depth + 0.5));
  });
  if (!a || !b) return null;
  const dx = b.x - a.x,
    dz = b.y - a.y,
    len = Math.hypot(dx, dz);
  const glazed = type === "window" || type === "balcony side";
  const frame = "#473326";
  return (
    <group ref={mesh} position={[(a.x + b.x) / 2, 0, (a.y + b.y) / 2]} rotation-y={-Math.atan2(dz, dx)}>
      <Panel size={[len, 0.09, 0.15]} at={[0, 0.045, 0]} color={frame} />
      {type !== "door" && (
        <>
          <Panel
            size={[len, h, 0.08]}
            at={[0, h / 2, 0]}
            color={glazed ? "#bee6f0" : "#b8a997"}
            glass={glazed}
          />
          <Panel size={[len, 0.08, 0.16]} at={[0, h, 0.0]} color={wood} />
          {glazed ? (
            <>
              {Array.from({ length: 5 }, (_, i) => (
                <Panel key={i} size={[0.047, h, 0.105]} at={[(i / 4 - 0.5) * len, h / 2, 0]} color={frame} />
              ))}
              {[-1, 1].flatMap((s) =>
                Array.from({ length: mobile ? 3 : 6 }, (_, i) => (
                  <Panel
                    key={s + "-" + i}
                    size={[0.046, h, 0.16]}
                    at={[s * (len / 2 - 0.09 - i * 0.08), h / 2, 0]}
                    color={wood}
                  />
                )),
              )}
            </>
          ) : (
            <>
              <Panel size={[len, h * 0.32, 0.11]} at={[0, h * 0.16, 0]} color={wood} />
              <Panel size={[len, 0.026, 0.14]} at={[0, h * 0.32, 0]} color="#c9ab73" />
            </>
          )}
        </>
      )}
    </group>
  );
}

function Equipment({ type, style, small }) {
  const wood = style.wood;
  if (type === "bed")
    return (
      <>
        <Panel size={[small ? 1.22 : 2.19, 0.02, 2.37]} at={[0, 0.015, 0.14]} color={style.fabric} />
        <Model name={small ? "Twin" : "King"} />
      </>
    );
  if (type === "washroom unit" && style.bath)
    return (
      <group>
        <Panel size={[1.45, 0.54, 0.72]} at={[0, 0.29, 0]} color="#e1dacc" round={0.19} />
        <Panel size={[1.25, 0.08, 0.56]} at={[0, 0.544, 0]} color="#88b6ad" round={0.04} />
        <Panel size={[0.04, 0.82, 0.04]} at={[-0.78, 0.41, 0]} color="#b29662" />
        <Panel size={[0.28, 0.04, 0.04]} at={[-0.66, 0.82, 0]} color="#b29662" />
      </group>
    );
  if (type === "washroom unit")
    return (
      <group>
        <Panel size={[0.73, 0.58, 0.47]} at={[0, 0.31, 0]} color={wood} round={0.05} />
        <Panel size={[0.77, 0.14, 0.51]} at={[0, 0.67, 0]} color="#fff8ec" round={0.06} />
        <mesh position={[0, 0.754, 0]} rotation-x={Math.PI / 2} scale={[1, 0.77, 1]}>
          <torusGeometry args={[0.206, 0.051, 12, 32]} />
          <meshStandardMaterial color="white" />
        </mesh>
        <Panel size={[0.025, 0.22, 0.04]} at={[0, 0.825, -0.195]} color="#d9ad64" />
      </group>
    );
  if (type === "AC")
    return (
      <>
        <Panel size={[0.94, 0.31, 0.24]} at={[0, 2.2, 0]} color="#f7f6ed" round={0.046} />
        <Panel size={[0.83, 0.043, 0.025]} at={[0, 2.13, 0.12]} color="#444440" />
      </>
    );
  if (type === "socket")
    return (
      <>
        <Panel size={[0.23, 0.2, 0.06]} at={[0, 0.4, 0]} color="#fffaf4" round={0.018} />
        {[-1, 1].map((i) => (
          <Panel key={i} size={[0.025, 0.05, 0.02]} at={[i * 0.044, 0.4, 0.03]} color="#38372e" />
        ))}
      </>
    );
  const cabinet = type === "wardrobe" || type === "minibar";
  const h = type === "wardrobe" ? 1.92 : type === "minibar" ? 0.82 : 0.56;
  const width = type === "TV" ? 1.36 : cabinet ? 0.91 : 0.49;
  return (
    <>
      <Panel size={[width, h, 0.46]} at={[0, h / 2, 0]} color={wood} round={0.03} />
      {[-1, 1].map((i) => (
        <Panel key={i} size={[0.019, 0.19, 0.04]} at={[i * 0.055, h * 0.6, 0.239]} color="#dfbe78" />
      ))}
      {type === "TV" && (
        <>
          <Panel size={[1.2, 0.72, 0.065]} at={[0, 1.14, 0]} color="#171e20" round={0.02} />
          <Panel size={[0.055, 0.28, 0.07]} at={[0, 0.69, 0]} color="#282828" />
        </>
      )}
      {type === "WiFi router" && (
        <>
          <Panel size={[0.29, 0.077, 0.18]} at={[0, 0.61, 0]} color="#fffcf4" round={0.035} />
          {[-1, 1].map((i) => (
            <Panel key={i} size={[0.012, 0.21, 0.012]} at={[i * 0.11, 0.75, -0.07]} color="#38372e" />
          ))}
        </>
      )}
    </>
  );
}

function Camera({ bounds, room, focus, progress, interactive, reset, style }) {
  const { camera, size, invalidate } = useThree();
  const control = useRef();
  const span = Math.max(bounds.width, bounds.depth, room.wallHeight * 1.3);
  const fit = span * Math.max(1, size.height / size.width);
  const target = room.amenities[focus];
  const { cx, cz } = bounds;
  useLayoutEffect(() => {
    const y = style.yaw;
    const path = new CatmullRomCurve3(
      [y - 1.54, y - 0.91, y - 0.25, y].map(
        (angle, i) => new Vector3(Math.sin(angle), [0.43, 0.68, 1.28, 1.12][i], Math.cos(angle)),
      ),
    );
    const aim = target
      ? new Vector3(target.x - cx, (heights[target.type] || 1) * 0.65, target.y - cz)
      : new Vector3(0, room.wallHeight * 0.41, 0);
    const view = path.getPoint(progress).normalize();
    // Fit every mapped corner in perspective, including tall walls and portrait screens.
    const right = new Vector3(view.z, 0, -view.x).normalize();
    const up = new Vector3().crossVectors(view, right);
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    let distance = 1;
    for (const p of room.points)
      for (const h of [0, room.wallHeight]) {
        const offset = new Vector3(p.x - cx, h, p.y - cz).sub(aim);
        const sizeNeeded =
          Math.max(Math.abs(offset.dot(right)) / camera.aspect, Math.abs(offset.dot(up))) / tan;
        distance = Math.max(distance, offset.dot(view) + sizeNeeded * 1.02);
      }
    camera.position
      .copy(aim)
      .add(
        target
          ? new Vector3(1.85, 2.24, 2.85)
          : view.multiplyScalar(distance * (1 + 0.48 * (1 - progress) ** 2)),
      );
    camera.lookAt(aim);
    if (control.current) {
      control.current.target.copy(aim);
      control.current.update();
    }
    invalidate();
  }, [
    progress,
    interactive,
    reset,
    target?.x,
    target?.y,
    target?.type,
    camera,
    fit,
    span,
    style.yaw,
    cx,
    cz,
    room.wallHeight,
    invalidate,
  ]);
  return interactive ? (
    <OrbitControls
      ref={control}
      makeDefault
      enablePan={false}
      enableDamping
      minDistance={1.3}
      maxDistance={fit * 3}
      maxPolarAngle={Math.PI * 0.48}
    />
  ) : null;
}

// Keep accessible hotspot buttons in the existing React tree while the camera moves.
function ProjectMarkers({ room, bounds, markers }) {
  const point = useMemo(() => new Vector3(), []);
  // The canvas only redraws on demand, so a newly mounted marker asks for a frame to get placed.
  const { invalidate } = useThree();
  markers.current.invalidate = invalidate;
  useFrame(({ camera, size }) => {
    camera.updateMatrixWorld();
    const placed = [];
    room.amenities.forEach((a, i) => {
      const el = markers.current[i];
      if (!el) return;
      point.set(a.x - bounds.cx, (heights[a.type] || 1) + 0.21, a.y - bounds.cz).project(camera);
      el.hidden = Math.abs(point.z) > 1;
      if (el.hidden) return;
      const x = ((point.x + 1) * size.width) / 2;
      let y = ((1 - point.y) * size.height) / 2;
      // Move only the label when two nearby amenities project to the same screen position.
      for (const prev of placed.sort((a, b) => b.y - a.y)) {
        if (Math.abs(prev.x - x) < 42 && Math.abs(prev.y - y) < 42) y = prev.y - 44;
      }
      placed.push({ x, y });
      el.style.transform = "translate(-50%,-50%) translate(" + x + "px," + y + "px)";
    });
  });
  return null;
}

export default function Suite({ room, focus, select, interactive, progress, reset, onLost, alerts }) {
  const b = getRoomBounds(room),
    style = templateFor(room);
  const seats = useMemo(() => seating(room, style), [room]);
  const h = room.wallHeight;
  const winding = Math.sign(
    room.points.reduce((sum, p, i, points) => {
      const next = points[(i + 1) % points.length];
      return sum + p.x * next.y - next.x * p.y;
    }, 0),
  );
  const walls = room.walls.length
    ? room.walls
    : room.points.map((_, i) => ({ fromIndex: i, toIndex: (i + 1) % room.points.length }));
  const small = style.twin || (!style.multi && room.amenities.filter((a) => a.type === "bed").length > 1);
  const markers = useRef([]);
  return (
    <>
      <Canvas
        shadows={!mobile}
        frameloop="demand"
        dpr={[1, mobile ? 1.15 : 1.65]}
        camera={{ fov: 45, near: 0.035, far: 1000 }}
        onCreated={({ gl }) => gl.domElement.addEventListener("webglcontextlost", onLost, { once: true })}
      >
        <hemisphereLight intensity={0.85} color="#fff5e1" groundColor="#9e826e" />
        <directionalLight
          position={[4, 9, -3]}
          color="#ffdda2"
          intensity={1.8}
          castShadow={!mobile}
          shadow-bias={-0.0008}
          shadow-normalBias={0.016}
          shadow-mapSize={[1024, 1024]}
        />
        <Suspense fallback={null}>
          <Environment files={root + "sunrise.hdr"} environmentIntensity={0.4} />
        </Suspense>
        <Camera {...{ bounds: b, room, focus, progress, interactive, reset, style }} />
        {interactive && select && <ProjectMarkers markers={markers} room={room} bounds={b} />}
        <group position={[-b.cx, 0, -b.cz]}>
          <Floor points={room.points} />
          {walls.map((w, i) => (
            <Wall
              key={i}
              winding={winding}
              a={room.points[w.fromIndex]}
              b={room.points[w.toIndex]}
              h={h}
              type={w.type}
              wood={style.wood}
            />
          ))}
          {style.deck &&
            walls
              .filter((w) => w.type === "balcony side" && w.length >= 3.6)
              .slice(0, 1)
              .map((w) => {
                const a = room.points[w.fromIndex],
                  b = room.points[w.toIndex];
                const dx = b.x - a.x,
                  dz = b.y - a.y;
                const side =
                  room.points.reduce((sum, p, i) => {
                    const q = room.points[(i + 1) % room.points.length];
                    return sum + p.x * q.y - p.y * q.x;
                  }, 0) > 0
                    ? -1
                    : 1;
                return (
                  <group
                    key="terrace"
                    position={[(a.x + b.x) / 2, 0, (a.y + b.y) / 2]}
                    rotation-y={-Math.atan2(dz, dx)}
                  >
                    <Panel
                      at={[0, -0.08, side * 1.22]}
                      size={[Math.hypot(dx, dz), 0.16, 2.44]}
                      color={style.wood}
                    />
                    <mesh position={[0, 0.35, side * 1.2]}>
                      <cylinderGeometry args={[1, 0.9, 0.68, 48]} />
                      <meshStandardMaterial color="#eae1cb" />
                    </mesh>
                    <mesh position={[0, 0.695, side * 1.2]} rotation-x={-Math.PI / 2}>
                      <circleGeometry args={[0.91, 48]} />
                      <meshStandardMaterial color="#479e98" roughness={0.12} />
                    </mesh>
                    <mesh position={[0, 0.715, side * 1.2]} rotation-x={-Math.PI / 2}>
                      <torusGeometry args={[0.94, 0.074, 12, 48]} />
                      <meshStandardMaterial color="#fff4de" />
                    </mesh>
                  </group>
                );
              })}
          <group>
            {seats.map(({ x, y }, i) => (
              <group key={i} position={[x, 0, y]} rotation-y={Math.atan2(b.cx - x, b.cz - y)}>
                <Model name={i === 1 ? "Table" : i === 2 && !style.lounge ? "Lamp" : "Cane"} />
                {i === 0 && style.lounge && <Model name="Lamp" position={[0.42, 0, -0.24]} />}
              </group>
            ))}
            {room.amenities.map((a, i) => (
              <group
                key={i}
                position={[a.x, 0, a.y]}
                rotation-y={(-a.rotation * Math.PI) / 180 || 0}
                onClick={(e) => {
                  if (interactive) {
                    e.stopPropagation();
                    select?.(i);
                  }
                }}
              >
                <Equipment type={a.type} style={style} small={small} />
              </group>
            ))}
          </group>
        </group>
      </Canvas>
      {interactive &&
        select &&
        room.amenities.map((a, i) => (
          <button
            key={i}
            ref={(el) => {
              markers.current[i] = el;
              if (el) markers.current.invalidate?.();
            }}
            className="lr-spot"
            data-status={a.status}
            data-alert={alerts?.includes(a.type) || undefined}
            title={a.type}
            aria-label={"Inspect " + a.type}
            aria-pressed={focus === i}
            onClick={() => select(i)}
          >
            {(() => {
              const Glyph = glyphs[a.type] || PlugZap;
              return <Glyph aria-hidden="true" />;
            })()}
            {focus === i && <span>{a.type}</span>}
          </button>
        ))}
    </>
  );
}
