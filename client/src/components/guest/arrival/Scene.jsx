import { Component, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, useGLTF, useTexture } from "@react-three/drei";
import { polishedStone } from "./courtMaterials.js";
import * as T from "three";
import { cameraAt, ease, lensAspect, SKY_END, skyAt } from "./path.js";
import Flight from "./Flight.jsx";
import { finishes, studio } from "./studio.js";
import { arrivalCourt } from "./exterior.js";
import { applyDaylight } from "./daylight.js";
import { gallery, guestDoor, lobby } from "./lobby.js";
import { preparePlan } from "./plan.js";
import Suite from "./Suite.jsx";

const textures = [
  "daybreak",
  "district",
  "court-day",
  "elevation",
  "flats",
  "cloudbank",
  "cloud",
  "treetops",
  "roofscape",
  "evening",
  "windows",
  "ficus",
  "frangipani",
  "bloom",
  "grass",
  ...finishes,
];
const urls = Object.fromEntries(textures.map((id) => [id, "/assets/arrival/" + id + ".webp"]));
// Start the independent downloads together when the guest scene is imported.
useTexture.preload(Object.values(urls));
useGLTF.preload("/assets/arrival/canopy.glb");
useGLTF.preload("/assets/arrival/oasis.glb");
useGLTF.preload("/assets/arrival/court-lantern.glb");
class Recovery extends Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFallback();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
function Building({ motion, room, number, active, pins, report, onReady, setDpr }) {
  const maps = useTexture(urls);
  const { scene: canopy } = useGLTF("/assets/arrival/canopy.glb");
  const { scene: lantern } = useGLTF("/assets/arrival/court-lantern.glb");
  const { scene: oasis } = useGLTF("/assets/arrival/oasis.glb");
  const signature =
    room && JSON.stringify([room.points, room.walls, room.amenities, room.wallHeight, room.arrival]);
  const plan = useMemo(() => (room?.points?.length >= 3 ? preparePlan(room) : null), [signature]);
  const { invalidate, advance, gl, scene, camera, size } = useThree();
  const timing = useRef({ last: 0, frames: 0, avg: 17, busy: false, slow: false });
  const world = useMemo(() => {
    const kit = studio(maps);
    const court = arrivalCourt(kit, lantern, oasis);
    applyDaylight(kit, maps, [court.facade, court.woods, court.portico, court.garden]);
    return { ...court, kit, hall: lobby(kit), passage: gallery(kit) };
  }, [maps, lantern, oasis]);
  const door = useMemo(() => {
    const kit = studio(maps);
    return { kit, mesh: guestDoor(kit, number) };
  }, [maps, number]);
  useEffect(() => () => world.kit.dispose(), [world]);
  useEffect(() => () => door.kit.dispose(), [door]);
  const sun = useRef(),
    ambient = useRef(),
    light = useRef();
  const mirror = useMemo(polishedStone, []);
  useEffect(
    () => () => {
      mirror.geometry.dispose();
      mirror.dispose();
    },
    [mirror],
  );
  useEffect(() => {
    const timer = setTimeout(() => {
      useGLTF.preload("/assets/hotel/furniture.glb");
      useGLTF.preload("/assets/arrival/salon.glb");
    }, 1200);
    return () => clearTimeout(timer);
  }, []);
  useLayoutEffect(() => {
    // Keep the matching sky poster over the canvas until its first frame.
    const firstFrame = requestAnimationFrame(() => onReady(true));
    motion.invalidate = invalidate;
    // GSAP already invokes the follower on an animation frame. Draw that
    // pose on this same tick, avoiding a second frame request per sample.
    motion.draw = () => advance(performance.now(), false);
    camera.layers.enable(1);
    sun.current.shadow.camera.layers.enable(1);
    // Reveal the navigation by shifting the optical centre. Keep the canvas
    // full bleed so no blank strip can appear between the sky and the building.
    timing.current.rail = gl.domElement.closest(".mh-stage").offsetLeft;
    const budget =
      gl.capabilities.maxTextureSize >= 8192 && (navigator.deviceMemory || 4) >= 8
        ? 7680 * 4320
        : 3840 * 2160;
    // Downsample stills on standard-density displays for clean roof and glass edges.
    const native = window.devicePixelRatio || 1;
    const peak = Math.min(
      2.25,
      Math.max(native, Math.min(1.5, Math.sqrt(3300000 / (size.width * size.height)))),
      Math.sqrt(budget / (size.width * size.height)),
    );
    timing.current.peak = peak;
    timing.current.motionDpr = Math.min(peak, native, Math.sqrt(1460000 / (size.width * size.height)));
    timing.current.frames = 0;
    timing.current.busy = timing.current.reduced = timing.current.slow = false;
    setDpr(peak);
    invalidate();
    return () => {
      cancelAnimationFrame(firstFrame);
      delete motion.draw;
      delete motion.invalidate;
      clearTimeout(timing.current.id);
    };
  }, [motion, advance, invalidate, size.width, size.height, setDpr]);
  useFrame(() => {
    const now = performance.now(),
      stats = timing.current,
      dt = now - stats.last;
    stats.last = now;
    // Lower the moving pixel budget on the first gesture.
    // Waiting for six expensive draws here makes the first swipe stutter.
    const moved = stats.pose !== undefined && stats.pose !== motion.p;
    stats.pose = motion.p;
    const pixels = size.width * size.height;
    if (moved && !stats.busy && stats.peak > stats.motionDpr) {
      stats.busy = true;
      setDpr(stats.motionDpr);
    }
    if (moved && dt < 220 && dt > 3) {
      stats.avg = stats.avg * 0.84 + dt * 0.16;
      // Limit actual pixel count. A fixed percentage reduction blurred
      // narrow 1x screens even when already below the lowest budget.
      const flight = motion.p < 0.305;
      if (++stats.frames > 5 && stats.avg > (flight ? 27 : 22) && !stats.reduced) {
        stats.busy = stats.reduced = true;
        setDpr(Math.min(stats.motionDpr, 1.45, Math.sqrt(960000 / pixels)));
      }
      if (stats.frames > 14 && stats.avg > (flight ? 33 : 26) && !stats.slow) {
        stats.slow = true;
        setDpr(Math.min(stats.motionDpr, 1.2, Math.sqrt(640000 / pixels)));
      }
    }
    clearTimeout(stats.id);
    stats.id = setTimeout(() => {
      stats.frames = 0;
      stats.avg = 17;
      stats.reduced = stats.slow = false;
      if (stats.busy) {
        stats.busy = false;
        setDpr(stats.peak);
        invalidate();
      }
    }, 385);
    const p = motion.p,
      inside = ease(0.395, 0.48, p),
      reveal = ease(0.91, 0.956, p);
    const dusk = 0.73 + 0.08 * ease(0.16, 0.36, p);
    world.dusk.value = dusk;
    // A first draw beneath the opaque sky compiles the reflected variants of
    // the materials. Otherwise that work lands at the edge of the garden.
    const warmup = !stats.shadow && p === 0;
    mirror.material.uniforms.strength.value = ease(0.305, 0.344, p) * (1 - ease(0.586, 0.64, p));
    mirror.visible = warmup || mirror.material.uniforms.strength.value > 0;
    const rail = stats.rail * (p >= SKY_END ? 1 : skyAt(p).rail);
    // A sliding rail shifts the principal point only. Recomputing the lens
    // from the animated width made tablet views zoom out mid-descent.
    const pose = cameraAt(
      p,
      lensAspect(size.width, size.height, stats.rail),
      plan || undefined,
      motion.orbit,
      motion.zoom,
    );
    camera.position.fromArray(pose);
    camera.lookAt(pose[3], pose[4], pose[5]);
    camera.fov = pose[6];
    camera.near = 0.035 + 0.78 * (1 - ease(0.26, 0.4, p));
    // Keep the door plaque above the bottom-aligned sign-in sheet on phones.
    const shift =
      size.width > 800 ? 0 : size.height * 0.17 * ease(0.762, 0.82, p) * (1 - ease(0.82, 0.873, p));
    camera.setViewOffset(size.width - rail, size.height, -rail, shift, size.width, size.height);
    // Keep atmospheric contrast as the lens moves hundreds of metres.
    scene.fog.near = 115;
    scene.fog.far = 870;
    scene.fog.color.setRGB(0.31, 0.38, 0.5);
    // Warm all exterior programs on the first frame, but skip geometry
    // while it is completely occluded during the first part of a scroll.
    const aboveClouds = !warmup && p < 0.032;
    // The camera is through the last stand by this point, even on phones.
    world.woods.visible = !aboveClouds && p < 0.331;
    world.facade.visible = !aboveClouds && p < 0.422;
    world.portico.visible = !aboveClouds && p < 0.47;
    world.garden.visible = !aboveClouds && p < 0.391;
    world.slides.forEach((o, i) => {
      o.position.x = (i ? 1 : -1) * (1 + 2.04 * ease(0.401, 0.456, p));
    });
    world.hall.visible = warmup || (p > 0.165 && p < 0.67);
    canopy.visible = warmup || (p > 0.23 && p < 0.526);
    world.passage.visible = warmup || (p > 0.368 && p < 0.922);
    door.mesh.visible = warmup || (p > 0.368 && p < 0.922);
    door.mesh.rotation.y = room ? 1.53 * ease(0.823, 0.864, p) : 0;
    const shadowStage =
      p < 0.34 ? "court" : p < 0.44 ? "canopy" : p < 0.92 ? "inside" : p < 0.976 ? "lift" : "cutaway";
    if (stats.shadow !== shadowStage || stats.shadowPlan !== plan) {
      const outside = p < 0.44,
        radius = shadowStage === "court" ? 115 : 13;
      const source = sun.current;
      const target = source.target;
      target.position.set(0, 0, shadowStage === "court" ? -42 : outside ? 5 : -59);
      target.updateMatrixWorld();
      source.position
        .copy(target.position)
        .add(outside ? new T.Vector3(-116, 99, 59) : new T.Vector3(36, 57, -24));
      Object.assign(source.shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius });
      source.shadow.camera.updateProjectionMatrix();
      gl.shadowMap.autoUpdate = false;
      gl.shadowMap.needsUpdate = true;
      stats.shadow = shadowStage;
      stats.shadowPlan = plan;
    }
    // Skylight is cooler on the high approach, with the warm entry
    // lighting gradually taking over close to the canopy.
    const evening = ease(0.18, 0.39, p) * (1 - inside);
    ambient.current.color.setRGB(0.77 + 0.23 * inside, 0.92 - 0.12 * evening, 1 - 0.17 * inside);
    sun.current.color.setRGB(1, 0.83, 0.72 - 0.069 * inside);
    ambient.current.intensity = 0.94 - 0.3 * evening - inside * 0.29 + reveal * 0.33;
    // Extinguish direct sunlight under the portico before rebasing the
    // shadow camera. The lobby lights take over across the threshold.
    const direct = 1 - ease(0.4, 0.439, p) + ease(0.441, 0.494, p);
    sun.current.intensity = direct * (2.04 - 1.19 * evening - inside * 1.68 + reveal * 1.37);
    light.current.position.set(camera.position.x, 2.8, camera.position.z - 1.4);
    light.current.intensity =
      (1 - reveal) * inside * (7.8 - 4.6 * ease(0.77, 0.818, p) * (1 - ease(0.85, 0.88, p)));
    scene.environmentIntensity = 0.54 - 0.21 * evening - inside * 0.23 + reveal * 0.22;
    gl.toneMappingExposure = 0.86 + inside * 0.21;
    gl.domElement.dataset.progress = p.toFixed(4);
  });
  return (
    <>
      <color attach="background" args={["#e6e2d7"]} />
      <fog attach="fog" args={["#ced4c6", 79, 344]} />
      <Flight motion={motion} timing={timing} maps={maps} />
      <Environment files="/assets/hotel/sunrise.hdr" />
      <hemisphereLight ref={ambient} color="#fff6eb" groundColor="#af896f" />
      <directionalLight
        ref={sun}
        position={[40, 60, 25]}
        color="#ffebd0"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-far={340}
        shadow-normalBias={0.026}
        shadow-bias={-0.00035}
      />
      <primitive object={mirror} />
      <primitive object={canopy} position={[0, 5.85, -7.2]} scale={0.83} />
      <pointLight ref={light} color="#ffd49a" distance={12} />
      <pointLight position={[0, 4.9, -14.6]} color="#ffe6c6" intensity={44} distance={15} />
      <pointLight position={[0, 4.25, -24]} color="#ffdaae" intensity={53} distance={17} />
      <pointLight position={[0, 2.9, -53.8]} color="#ffdb9e" intensity={8} distance={6} />
      {[
        world.woods,
        world.facade,
        world.portico,
        world.garden,
        ...world.slides,
        world.hall,
        world.passage,
        door.mesh,
      ].map((o) => (
        <primitive key={o.uuid} object={o} />
      ))}
      {plan && (
        <Suspense fallback={null}>
          <Suite maps={maps} plan={plan} motion={motion} active={active && pins} report={report} />
        </Suspense>
      )}
    </>
  );
}
export default function Scene(props) {
  const drag = useRef(null);
  // Keep the chosen resolution across chapter changes. A fixed Canvas dpr
  // would override useThree's adaptive value each time the sidebar updates.
  const [dpr, setDpr] = useState(1);
  return (
    <Recovery onFallback={props.onFallback}>
      <div
        className="mh-canvas"
        onPointerDown={(e) => {
          if (!props.active || e.target.tagName !== "CANVAS") return;
          drag.current = [e.clientX, props.motion.orbit];
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!drag.current || !props.active) return;
          props.motion.orbit = drag.current[1] - (e.clientX - drag.current[0]) * 0.009;
          props.motion.invalidate?.();
        }}
        onLostPointerCapture={() => (drag.current = null)}
      >
        <Canvas
          style={{ pointerEvents: props.active ? "auto" : "none" }}
          shadows="soft"
          frameloop="demand"
          dpr={dpr}
          gl={{
            antialias: false,
            powerPreference: "high-performance",
            toneMapping: T.ACESFilmicToneMapping,
          }}
          onCreated={({ gl }) =>
            gl.domElement.addEventListener("webglcontextlost", props.onFallback, { once: true })
          }
          camera={{ position: [0, 50, 110], near: 0.035, far: 860 }}
        >
          <Suspense fallback={null}>
            <Building {...props} setDpr={setDpr} />
          </Suspense>
        </Canvas>
      </div>
    </Recovery>
  );
}
