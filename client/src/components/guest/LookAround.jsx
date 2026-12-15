import { Canvas, useThree } from "@react-three/fiber";
import { useTexture } from "@react-three/drei";
import { useLayoutEffect, useMemo, useState } from "react";
import { BufferGeometry, Float32BufferAttribute, DoubleSide, SRGBColorSpace } from "three";
import { cropCenter, endFrame } from "./walkManifest.js";
import { roomSet } from "./walkSet.js";

function Interior({ asset, look }) {
  const { camera, size, invalidate } = useThree();
  const material = useTexture(asset.material);
  const geometry = useMemo(() => {
    const { vertices, indices } = roomSet(asset.reel);
    const g = new BufferGeometry();
    g.setAttribute(
      "position",
      new Float32BufferAttribute(
        vertices.flatMap(([x, y, z]) => [x, -y, -z]),
        3,
      ),
    );
    g.setAttribute(
      "uv",
      new Float32BufferAttribute(
        vertices.flatMap(([, , , u, v]) => [u, 1 - v]),
        2,
      ),
    );
    g.setIndex(indices);
    return g;
  }, [asset.reel]);
  useLayoutEffect(() => {
    const { x, y, z, yaw, pitch, lens } = asset.camera;
    const ratio = size.width / size.height;
    const wide = Math.min(1, 16 / 9 / ratio);
    material.colorSpace = SRGBColorSpace;
    camera.position.set(x, -y, -z);
    const offset = look * (ratio < 1 ? 0.26 : 0.135);
    camera.rotation.set(-pitch, -yaw - offset, 0, "YXZ");
    camera.fov = (360 / Math.PI) * Math.atan((0.5 * wide) / lens);
    camera.near = 0.01;
    const extra = Math.max(0, (size.height * 16) / 9 - size.width);
    camera.setViewOffset(
      size.width + extra,
      size.height,
      extra * cropCenter(endFrame, ratio),
      0,
      size.width,
      size.height,
    );
    camera.updateProjectionMatrix();
    invalidate();
  }, [asset, look, size, material, invalidate, camera]);
  return (
    <mesh geometry={geometry}>
      <meshBasicMaterial side={DoubleSide} map={material} toneMapped={false} />
    </mesh>
  );
}

export default function LookAround({ asset, look }) {
  const [lost, setLost] = useState(false);
  if (lost) return null;
  return (
    <Canvas
      frameloop="demand"
      dpr={[1, 1.5]}
      gl={{ alpha: true, antialias: true }}
      onCreated={({ gl }) =>
        gl.domElement.addEventListener("webglcontextlost", () => setLost(true), { once: true })
      }
    >
      <Interior asset={asset} look={look} />
    </Canvas>
  );
}
