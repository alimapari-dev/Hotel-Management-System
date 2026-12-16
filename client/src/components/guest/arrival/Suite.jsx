import { useEffect, useMemo, useRef } from "react";
import { Html, useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { Vector3 } from "three";
import { Equipment, Floor } from "../../roomAssets.jsx";
import { studio } from "./studio.js";
import { furnish } from "./furnish.js";
import { ease, roomAngle } from "./path.js";

const style = { wood: "#865233", fabric: "#ab9472", bath: false };
const height = {
  bed: 1,
  TV: 1.56,
  wardrobe: 2,
  minibar: 1,
  AC: 2.45,
  "washroom unit": 1,
  "WiFi router": 0.94,
};

// Place labels after projecting the furniture. Nudge crowded pairs apart equally.
function arrangePins(plan, camera, size) {
  const spacing = size.width < 800 ? 36 : 46;
  camera.updateMatrixWorld();
  const pins = plan.items.map(({ type, x, z }) => {
    const v = new Vector3(x, height[type] || 0.9, z - 55).project(camera);
    return [((v.x + 1) * size.width) / 2, ((1 - v.y) * size.height) / 2];
  });
  for (let pass = 0; pass < 5; pass++)
    for (let i = 0; i < pins.length; i++) {
      const a = pins[i];
      for (let k = 0; k < i; k++) {
        const b = pins[k],
          dx = a[0] - b[0] || 0.001,
          dy = a[1] - b[1];
        const d = Math.hypot(dx, dy);
        if (d >= spacing) continue;
        const shift = (spacing - d) / (2 * d);
        a[0] += dx * shift;
        a[1] += dy * shift;
        b[0] -= dx * shift;
        b[1] -= dy * shift;
      }
      a[0] = Math.max(20, Math.min(size.width - 20, a[0]));
      a[1] = Math.max(20, Math.min(size.height - 20, a[1]));
    }
  return pins;
}
export default function Suite({ plan, maps, motion, active, report }) {
  const { scene: chair } = useGLTF("/assets/arrival/salon.glb");
  const ceiling = useRef();
  const projected = useRef([]);
  const objects = useMemo(() => {
    const kit = studio(maps);
    return { kit, ...furnish(kit, plan, chair) };
  }, [maps, plan, chair]);
  useEffect(() => () => objects.kit.dispose(), [objects]);
  const floor = useMemo(() => plan.outline.map((p) => ({ x: p.x, y: p.z })), [plan]);
  useFrame(({ camera, size }) => {
    if (active) projected.current = arrangePins(plan, camera, size);
    objects.cut.scale.y = 1 - 0.735 * ease(0.91, 0.975, motion.p);
    const angle = roomAngle(motion.p, motion.orbit);
    for (const edge of objects.perimeter) {
      const face =
        (edge.x * Math.sin(angle) + edge.z * Math.cos(angle)) / Math.hypot(edge.x, edge.z || 0.001);
      edge.layer.scale.y = 1 - 0.81 * ease(0.915, 0.973, motion.p) * ease(-0.24, 0.23, face);
    }
    objects.roof.visible = motion.p < 0.92;
    if (ceiling.current) ceiling.current.visible = motion.p < 0.92;
    objects.kit.m.city.opacity = 1 - ease(0.924, 0.949, motion.p);
    objects.outside.visible = motion.p < 0.949;
  });
  return (
    <group position={[0, 0, -55]}>
      <Floor points={floor} />
      {objects.perimeter.map(({ layer }) => (
        <primitive key={layer.uuid} object={layer} />
      ))}
      {[objects.base, objects.cut, objects.roof, objects.outside].map((o) => (
        <primitive key={o.uuid} object={o} />
      ))}
      <pointLight position={[plan.cx, 2.62, plan.cz]} color="#ffe0b6" intensity={14} distance={8} />
      {plan.items.map(({ type, x, z, ry, status }, i) => (
        <group key={i} position={[x, 0, z]} rotation-y={ry}>
          <group ref={plan.key && type === "AC" ? ceiling : undefined}>
            <Equipment
              type={type}
              small={plan.key === "twin" || plan.items.filter((a) => a.type === "bed").length > 1}
              style={style}
            />
          </group>
          {active && (
            <Html
              center
              position={[0, height[type] || 0.9, 0]}
              zIndexRange={[2, 1]}
              calculatePosition={(_, camera, size) =>
                projected.current[i] || arrangePins(plan, camera, size)[i]
              }
            >
              <button
                className={"mh-pin" + (status === "working" ? "" : " mh-needs")}
                onClick={() => report(type)}
                aria-label={"Report " + type + " issue"}
                title={type + " · " + status.replaceAll("_", " ")}
              >
                <span>+</span>
                <em>{type}</em>
              </button>
            </Html>
          )}
        </group>
      ))}
    </group>
  );
}
