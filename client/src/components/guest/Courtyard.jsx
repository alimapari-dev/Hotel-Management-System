import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { Clone, Environment, OrbitControls, useGLTF } from "@react-three/drei";
import { CatmullRomCurve3, Vector3 } from "three";
import { RotateCcw } from "lucide-react";

function Grounds({ progress, reset }) {
  const model = useGLTF("/assets/hotel/courtyard.glb");
  const controls = useRef(null);
  const { camera, size, invalidate } = useThree();
  const curve = useMemo(
    () =>
      new CatmullRomCurve3([
        new Vector3(15, 16, 24),
        new Vector3(7, 10, 22),
        new Vector3(0.2, 5, 16),
        new Vector3(-3, 2.2, 8.9),
        new Vector3(-0.3, 2.1, 3.2),
      ]),
    [],
  );
  useLayoutEffect(() => {
    const point = curve.getPoint(progress);
    const aim = new Vector3(0, 2, -2.5 * progress);
    point.lerpVectors(aim, point, 1 + Math.max(0, 1.4 - size.width / size.height) * (1 - progress));
    camera.position.copy(point);
    camera.lookAt(aim);
    controls.current.target.copy(aim);
    controls.current.update();
    invalidate();
  }, [camera, progress, reset, size, curve, invalidate]);
  return (
    <>
      <hemisphereLight intensity={1.55} groundColor="#bd967a" />
      <Environment files="/assets/hotel/sunrise.hdr" environmentIntensity={0.55} />
      <directionalLight
        castShadow
        intensity={2.2}
        color="#ffe6c1"
        position={[-12, 17, 10]}
        shadow-normalBias={0.03}
        shadow-camera-left={-17}
        shadow-camera-right={17}
        shadow-camera-top={17}
        shadow-camera-bottom={-17}
        shadow-mapSize={[1024, 1024]}
      />
      <Clone object={model.scene} castShadow receiveShadow />
      <OrbitControls
        ref={controls}
        enablePan={false}
        enableZoom={false}
        minPolarAngle={0.15}
        maxPolarAngle={1.5}
      />
    </>
  );
}

export default function Courtyard() {
  const [value, set] = useState(0);
  const [reset, bump] = useState(0);
  return (
    <div className="lr-model">
      <div className="lr-orbit" onWheel={(e) => set((p) => Math.max(0, Math.min(1, p + e.deltaY * 0.0009)))}>
        <Canvas
          shadows={innerWidth > 720}
          frameloop="demand"
          dpr={[1, 1.45]}
          camera={{ fov: 46, near: 0.05 }}
        >
          <Grounds progress={value} reset={reset} />
        </Canvas>
      </div>
      <div className="lr-row">
        <label>
          Scroll to approach · Drag to orbit
          <input
            type="range"
            min="0"
            max="1"
            step=".005"
            value={value}
            onChange={(e) => set(Number(e.target.value))}
          />
        </label>
        <button
          className="lr-chip"
          onClick={() => {
            set(0);
            bump((n) => n + 1);
          }}
        >
          <RotateCcw />
          Reset
        </button>
      </div>
    </div>
  );
}
