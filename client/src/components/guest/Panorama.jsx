import { Component, Suspense, useEffect, useRef, useState } from "react";
import { Canvas, useLoader, useThree } from "@react-three/fiber";
import { BackSide, SRGBColorSpace, TextureLoader } from "three";

const fallback = <p>The interactive view is unavailable on this device. Browse the gallery below.</p>;

class PanoramaBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? fallback : this.props.children; }
}

function View({ url, aim, fail }) {
  const texture = useLoader(TextureLoader, url);
  texture.colorSpace = SRGBColorSpace;
  const { gl, camera, invalidate } = useThree();
  useEffect(() => {
    const contextLost = (event) => {
      event.preventDefault();
      fail();
    };
    const element = gl.domElement;
    element.addEventListener("webglcontextlost", contextLost);
    return () => element.removeEventListener("webglcontextlost", contextLost);
  }, [gl, fail]);
  useEffect(() => {
    camera.rotation.order = "YXZ";
    camera.rotation.set(aim.pitch, aim.yaw, 0);
    camera.fov = aim.fov;
    camera.updateProjectionMatrix();
    invalidate();
  }, [aim, camera, invalidate]);
  return (
    <mesh>
      <sphereGeometry args={[20, 48, 32]} />
      <meshBasicMaterial map={texture} side={BackSide} toneMapped={false} />
    </mesh>
  );
}

export default function Panorama({ url, zoomable }) {
  const [failed, setFailed] = useState(false);
  const [aim, setAim] = useState({ yaw: 0, pitch: 0, fov: 70 });
  const drag = useRef(null);
  function rotate(x, y) {
    setAim((prev) => ({
      ...prev,
      yaw: prev.yaw + x, pitch: Math.max(-1.45, Math.min(1.45, prev.pitch + y)),
    }));
  }
  return failed ? fallback : (
    <PanoramaBoundary key={url}>
      <div
        className="hotel-map-panorama"
        role="group"
        tabIndex={0}
        aria-label="Photographic 360° view. Drag or use arrow keys to look around."
        onKeyDown={(event) => {
          const directions = { ArrowLeft: [0.15, 0], ArrowRight: [-0.15, 0], ArrowUp: [0, 0.15], ArrowDown: [0, -0.15] };
          if (directions[event.key]) {
            event.preventDefault();
            rotate(...directions[event.key]);
          }
        }}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = [event.clientX, event.clientY];
        }}
        onPointerMove={(event) => {
          if (!drag.current) return;
          rotate((event.clientX - drag.current[0]) / 220, (event.clientY - drag.current[1]) / 220);
          drag.current = [event.clientX, event.clientY];
        }}
        onLostPointerCapture={() => { drag.current = null; }}
      >
        <Canvas frameloop="demand" dpr={[1, 1.5]} camera={{ position: [0, 0, 0], fov: 70 }} fallback={fallback}>
          <Suspense fallback={null}><View url={url} aim={aim} fail={() => setFailed(true)} /></Suspense>
        </Canvas>
      </div>
      <small>Drag or use arrow keys to look around.</small>
      {zoomable && <label>Zoom
        <input type="range" min="0" max="52" value={82-aim.fov}
          onChange={e=>setAim({...aim,fov:82-Number(e.target.value)})} />
      </label>}
    </PanoramaBoundary>
  );
}
