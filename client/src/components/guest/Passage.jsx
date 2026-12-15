import { Canvas, useThree } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import { CatmullRomCurve3, Object3D, Vector3 } from "three";

// Repeated full-height timber fins between the pool court and reception.
function Screen({ side, z }) {
  const mesh = useRef();
  useLayoutEffect(() => {
    const fin = new Object3D();
    for (let i = 0; i < 22; i++) {
      fin.position.set(side * (1.18 + i * 0.22), 2.1, z);
      fin.rotation.y = side * 0.53;
      fin.updateMatrix();
      mesh.current.setMatrixAt(i, fin.matrix);
    }
    mesh.current.instanceMatrix.needsUpdate = true;
  }, [side, z]);
  return (
    <group>
      <instancedMesh ref={mesh} args={[null, null, 22]}>
        <boxGeometry args={[0.083, 4.2, 0.186]} />
        <meshStandardMaterial color="#925631" roughness={0.48} />
      </instancedMesh>
      {[0.06, 4.13].map((y) => (
        <mesh key={y} position={[side * 3.55, y, z]}>
          <boxGeometry args={[4.96, 0.12, 0.22]} />
          <meshStandardMaterial color="#45281b" />
        </mesh>
      ))}
      <mesh position={[side * 1.095, 2.1, z]}>
        <boxGeometry args={[0.04, 4.18, 0.21]} />
        <meshStandardMaterial color="#b88656" metalness={0.3} />
      </mesh>
    </group>
  );
}

function Dolly({ p }) {
  const { camera, invalidate, size } = useThree();
  const curve = useMemo(
    () =>
      new CatmullRomCurve3([
        new Vector3(0.8, 2.95, 10),
        new Vector3(0.51, 2.18, 6.1),
        new Vector3(0, 1.72, 3.4),
        new Vector3(-0.12, 1.65, 1.76),
        new Vector3(0.24, 1.62, -0.3),
      ]),
    [],
  );
  useLayoutEffect(() => {
    camera.position.copy(curve.getPoint(p));
    camera.lookAt(0, 1.64, -3);
    invalidate();
  }, [camera, p, curve, invalidate, size]);
  return (
    <>
      <hemisphereLight intensity={1.22} groundColor="#713e28" color="#ffefd8" />
      <directionalLight position={[5, 4, 3]} intensity={2 + p * 2} color="#ffdb9d" />
      <pointLight position={[0, 1, 2]} color="#ffc17a" intensity={6} />
      {[-1, 1].map((side) => (
        <group key={side} scale-x={Math.min(1, (size.width / size.height) * 0.66)}>
          <Screen side={side} z={3.5} />
          <Screen side={side} z={0} />
        </group>
      ))}
    </>
  );
}

export default function Passage({ progress }) {
  const p = Math.max(0, Math.min(1, (progress - 1.04) / 0.93));
  return (
    <div
      className="lr-passage"
      style={{ opacity: Math.min(1, Math.sin(p * Math.PI) * 1.3) }}
      aria-hidden="true"
    >
      <Canvas dpr={[1, 1.35]} frameloop="demand" camera={{ fov: 54, near: 0.03 }}>
        <Dolly p={p} />
      </Canvas>
    </div>
  );
}
