import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Edges, Html } from "@react-three/drei";
import earcut from "earcut";
import * as THREE from "three";
import { getRoomStatusMeta } from "../utils/roomGeometry.js";
import {
  IssueSymbolIcon,
  SEVERITY_COLORS,
  getHighestSeverity,
  getIssueIconKind,
} from "./IssueSymbol.jsx";

const WALL_THICKNESS = 0.14;

const AMENITY_3D_SHAPES = {
  bed: { shape: "box", size: [1.4, 0.55, 2.0], y: 0.275, color: "#6366f1" },
  AC: { shape: "box", size: [0.9, 0.28, 0.24], y: 2.2, color: "#0ea5e9" },
  TV: { shape: "box", size: [1.1, 0.65, 0.1], y: 1.15, color: "#1e293b" },
  wardrobe: { shape: "box", size: [1.0, 1.9, 0.6], y: 0.95, color: "#b45309" },
  minibar: { shape: "box", size: [0.55, 0.85, 0.55], y: 0.425, color: "#0d9488" },
  "WiFi router": {
    shape: "cylinder",
    args: [0.16, 0.16, 0.12, 20],
    y: 0.06,
    color: "#06b6d4",
  },
  socket: { shape: "box", size: [0.2, 0.2, 0.1], y: 0.45, color: "#eab308" },
  "washroom unit": {
    shape: "cylinder",
    args: [0.35, 0.35, 0.85, 24],
    y: 0.425,
    color: "#8b5cf6",
  },
};

function getAmenityStatusTint(status) {
  if (status === "not_working") return "#ef4444";
  if (status === "needs_attention") return "#f59e0b";
  return "#10b981";
}

export function getRoomBounds(room) {
  const pts = Array.isArray(room?.points) ? room.points : [];
  if (pts.length === 0) {
    return { minX: 0, maxX: 4, minZ: 0, maxZ: 4, width: 4, depth: 4, cx: 2, cz: 2 };
  }
  const xs = pts.map((p) => Number(p.x));
  const zs = pts.map((p) => Number(p.y));
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minZ = Math.min(...zs);
  const maxZ = Math.max(...zs);
  return {
    minX,
    maxX,
    minZ,
    maxZ,
    width: Math.max(2, maxX - minX),
    depth: Math.max(2, maxZ - minZ),
    cx: (minX + maxX) / 2,
    cz: (minZ + maxZ) / 2,
  };
}

function buildFloorGeometry(centeredPoints) {
  if (centeredPoints.length < 3) {
    return null;
  }

  const flatCoords = centeredPoints.flatMap((pt) => [pt.x, pt.z]);
  const rawIndices = earcut(flatCoords);
  if (!rawIndices || rawIndices.length < 3) {
    return null;
  }

  // Ensure upward (+Y) triangle normals regardless of clockwise or counter-clockwise draw order.
  let signedArea = 0;
  for (let i = 0; i < centeredPoints.length; i += 1) {
    const a = centeredPoints[i];
    const b = centeredPoints[(i + 1) % centeredPoints.length];
    signedArea += a.x * b.z - b.x * a.z;
  }

  const indices = [...rawIndices];
  if (signedArea > 0) {
    for (let i = 0; i < indices.length; i += 3) {
      const tmp = indices[i + 1];
      indices[i + 1] = indices[i + 2];
      indices[i + 2] = tmp;
    }
  }

  const positions = new Float32Array(centeredPoints.length * 3);
  centeredPoints.forEach((pt, idx) => {
    positions[idx * 3] = pt.x;
    positions[idx * 3 + 1] = 0;
    positions[idx * 3 + 2] = pt.z;
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export default function RoomMesh({
  room,
  position = [0, 0, 0],
  selected = false,
  openIssues = [],
  onToggleSelect,
  onSelectIssue,
}) {
  const baseWallHeight = Number(room.wallHeight) > 0 ? Number(room.wallHeight) : 3;
  const isCorridor = room.kind === "corridor";
  const wallHeight = isCorridor ? 0.35 : baseWallHeight;
  const rawPoints = Array.isArray(room.points) ? room.points : [];
  const statusMeta = getRoomStatusMeta(room.status);
  const hasActiveIssues = openIssues.length > 0;
  const displayColor = hasActiveIssues
    ? "#ef4444"
    : isCorridor
      ? "#475569"
      : statusMeta.color;
  const isPulsing = !hasActiveIssues && room.status === "cleaning_requested";

  const highestSeverity = getHighestSeverity(openIssues);
  const ringColor = highestSeverity ? SEVERITY_COLORS[highestSeverity] : null;

  const floorMaterialRef = useRef(null);
  const wallMaterialRefs = useRef([]);

  useFrame((state) => {
    const pulse = isPulsing
      ? 0.45 + 0.35 * Math.sin(state.clock.elapsedTime * 3.5)
      : selected
        ? 0.8
        : 0.42;

    if (floorMaterialRef.current) {
      floorMaterialRef.current.emissiveIntensity = pulse;
    }

    const wallPulse = isPulsing
      ? 0.35 + 0.3 * Math.sin(state.clock.elapsedTime * 3.5)
      : selected
        ? 0.6
        : 0.3;

    for (const mat of wallMaterialRefs.current) {
      if (mat) {
        mat.emissiveIntensity = wallPulse;
      }
    }
  });

  const { centeredPoints, centerX, centerZ, span } = useMemo(() => {
    if (rawPoints.length === 0) {
      return { centeredPoints: [], centerX: 0, centerZ: 0, span: 6 };
    }
    const bounds = getRoomBounds(room);
    return {
      centeredPoints: rawPoints.map((pt) => ({
        x: Number(pt.x) - bounds.cx,
        z: Number(pt.y) - bounds.cz,
      })),
      centerX: bounds.cx,
      centerZ: bounds.cz,
      span: Math.max(bounds.width, bounds.depth, 4),
    };
  }, [rawPoints, room]);

  const floorGeometry = useMemo(
    () => buildFloorGeometry(centeredPoints),
    [centeredPoints],
  );

  useEffect(() => {
    return () => {
      if (floorGeometry) {
        floorGeometry.dispose();
      }
    };
  }, [floorGeometry]);

  const wallSegments = useMemo(() => {
    if (centeredPoints.length < 2) return [];

    const savedWalls = Array.isArray(room.walls) ? room.walls : [];
    const sourceWalls =
      savedWalls.length > 0
        ? savedWalls
        : centeredPoints.map((_, idx) => ({
            fromIndex: idx,
            toIndex: (idx + 1) % centeredPoints.length,
            type: "plain",
          }));

    return sourceWalls
      .map((wall, idx) => {
        const a = centeredPoints[wall.fromIndex];
        const b = centeredPoints[wall.toIndex];
        if (!a || !b) return null;

        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const length = Math.hypot(dx, dz);
        if (length <= 1e-6) return null;

        return {
          key: `${wall.fromIndex}-${wall.toIndex}-${idx}`,
          midX: (a.x + b.x) / 2,
          midZ: (a.z + b.z) / 2,
          length,
          angle: -Math.atan2(dz, dx),
          type: wall.type || "plain",
        };
      })
      .filter(Boolean);
  }, [centeredPoints, room.walls]);

  const amenities = Array.isArray(room.amenities) ? room.amenities : [];
  wallMaterialRefs.current = [];

  return (
    <group
      position={position}
      onClick={(e) => {
        e.stopPropagation();
        onToggleSelect?.(room);
      }}
    >
      {floorGeometry && (
        <mesh geometry={floorGeometry} receiveShadow>
          <meshStandardMaterial
            ref={floorMaterialRef}
            color="#2a2230"
            emissive={displayColor}
            emissiveIntensity={0.16}
            roughness={0.78}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}

      {wallSegments.map((wall, idx) => {
        if (wall.type === "door") {
          return (
            <mesh
              key={wall.key}
              position={[wall.midX, 0.02, wall.midZ]}
              rotation={[0, wall.angle, 0]}
            >
              <boxGeometry args={[wall.length, 0.04, WALL_THICKNESS]} />
              <meshStandardMaterial color="#f59e0b" />
            </mesh>
          );
        }

        if (wall.type === "window") {
          return (
            <mesh
              key={wall.key}
              position={[wall.midX, wallHeight / 2, wall.midZ]}
              rotation={[0, wall.angle, 0]}
            >
              <boxGeometry args={[wall.length, wallHeight, WALL_THICKNESS]} />
              <meshStandardMaterial
                color="#7dd3fc"
                transparent
                opacity={0.36}
                roughness={0.15}
                depthWrite={false}
              />
            </mesh>
          );
        }

        return (
          <mesh
            key={wall.key}
            position={[wall.midX, wallHeight / 2, wall.midZ]}
            rotation={[0, wall.angle, 0]}
          >
            <boxGeometry args={[wall.length, wallHeight, WALL_THICKNESS]} />
            {/* Glass walls tinted by status, with a crisp outline so the room shape stays readable */}
            <meshStandardMaterial
              ref={(el) => {
                wallMaterialRefs.current[idx] = el;
              }}
              color={displayColor}
              emissive={displayColor}
              emissiveIntensity={0.3}
              transparent
              opacity={0.24}
              roughness={0.2}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
            <Edges color={displayColor} />
          </mesh>
        );
      })}

      {amenities.map((amenity, idx) => {
        const spec =
          AMENITY_3D_SHAPES[amenity.type] || AMENITY_3D_SHAPES.minibar;
        const posX = Number(amenity.x) - centerX;
        const posZ = Number(amenity.y) - centerZ;
        const posY = Math.min(spec.y, Math.max(0.25, wallHeight - 0.2));
        const rotY = -((Number(amenity.rotation || 0) * Math.PI) / 180);
        const statusColor = getAmenityStatusTint(amenity.status);
        const amenityHeight =
          spec.shape === "cylinder" ? spec.args[2] : spec.size[1];
        const statusDotY = posY + amenityHeight / 2 + 0.14;

        return (
          <group
            key={`amenity-3d-${idx}-${amenity.type}`}
            position={[posX, 0, posZ]}
            rotation={[0, rotY, 0]}
          >
            <mesh position={[0, posY, 0]} castShadow receiveShadow>
              {spec.shape === "cylinder" ? (
                <cylinderGeometry args={spec.args} />
              ) : (
                <boxGeometry args={spec.size} />
              )}
              <meshStandardMaterial color={spec.color} roughness={0.5} />
            </mesh>
            <mesh position={[0, statusDotY, 0]}>
              <sphereGeometry args={[0.07, 12, 12]} />
              <meshStandardMaterial color={statusColor} />
            </mesh>
          </group>
        );
      })}

      <Html
        position={[0, wallHeight + 0.85, 0]}
        center
        distanceFactor={Math.max(12, span * 1.6)}
      >
        <div className="room-3d-overlay-stack">
          {openIssues.length > 0 && (
            <div
              className={`issue-warning-ring ${highestSeverity === "critical" ? "is-critical" : ""}`}
              style={{ borderColor: ringColor }}
              title={`Highest severity: ${highestSeverity}`}
            >
              {openIssues.map((issueItem) => (
                <button
                  key={issueItem._id}
                  type="button"
                  className="issue-symbol-btn"
                  title={`${issueItem.issue} (${issueItem.severity})`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectIssue?.(issueItem);
                  }}
                >
                  <IssueSymbolIcon kind={getIssueIconKind(issueItem)} size={15} />
                </button>
              ))}
            </div>
          )}

          <div
            className={`room-3d-label ${selected ? "is-selected" : ""}`}
            onClick={(e) => {
              e.stopPropagation();
              onToggleSelect?.(room);
            }}
          >
            <span
              className="room-3d-status-icon"
              style={{ backgroundColor: statusMeta.color }}
              title={statusMeta.label}
            >
              <statusMeta.Icon size={11} strokeWidth={2.6} aria-hidden="true" />
            </span>
            <span>{room.name}</span>
            {selected && <span className="room-3d-selected-tag">Selected</span>}
          </div>
        </div>
      </Html>
    </group>
  );
}
