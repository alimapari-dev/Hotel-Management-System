import { Ban, SprayCan, CircleCheck, Hourglass, User, Wrench } from "lucide-react";

export const PIXELS_PER_METER = 50;
export const FEET_PER_METER = 1 / 0.3048;
export const SQ_FEET_PER_SQ_METER = FEET_PER_METER * FEET_PER_METER;
export const MINOR_GRID_PX = 25;
export const MAJOR_GRID_PX = 100;
export const GRID_STEP_METERS = MINOR_GRID_PX / PIXELS_PER_METER; // 0.5 m
export const MIN_AMENITY_SPACING_METERS = 0.5;

export const WALL_TYPE_OPTIONS = [
  { type: "plain", label: "plain", color: "#2563eb" },
  { type: "window", label: "window", color: "#06b6d4" },
  { type: "door", label: "door", color: "#f59e0b" },
  { type: "washroom side", label: "washroom side", color: "#8b5cf6" },
  { type: "back side", label: "back side", color: "#475569" },
  { type: "balcony side", label: "balcony side", color: "#10b981" },
];

export const WALL_COLOR_MAP = Object.fromEntries(
  WALL_TYPE_OPTIONS.map((item) => [item.type, item.color]),
);

export const AMENITY_CATALOG = [
  { type: "bed", icon: "🛏", color: "#6366f1" },
  { type: "AC", icon: "❄", color: "#0ea5e9" },
  { type: "TV", icon: "📺", color: "#334155" },
  { type: "wardrobe", icon: "🗄", color: "#b45309" },
  { type: "minibar", icon: "🧊", color: "#0d9488" },
  { type: "WiFi router", icon: "📶", color: "#06b6d4" },
  { type: "socket", icon: "🔌", color: "#eab308" },
  { type: "washroom unit", icon: "🚿", color: "#8b5cf6" },
];

export const AMENITY_STATUS_OPTIONS = [
  { value: "working", label: "Working", color: "#10b981" },
  { value: "needs_attention", label: "Needs attention", color: "#f59e0b" },
  { value: "not_working", label: "Not working", color: "#ef4444" },
];

export const ROOM_STATUS_OPTIONS = [
  { value: "ready", label: "Ready", color: "#22c55e", Icon: CircleCheck },
  { value: "occupied", label: "Occupied", color: "#3b82f6", Icon: User },
  {
    value: "cleaning_requested",
    label: "Cleaning requested",
    color: "#f97316",
    Icon: SprayCan,
  },
  {
    value: "cleaning_in_progress",
    label: "Cleaning in progress",
    color: "#eab308",
    Icon: Hourglass,
  },
  { value: "maintenance", label: "Maintenance", color: "#ef4444", Icon: Wrench },
  {
    value: "do_not_disturb",
    label: "Do not disturb",
    color: "#a855f7",
    Icon: Ban,
  },
];

export function getRoomStatusMeta(status) {
  return (
    ROOM_STATUS_OPTIONS.find((item) => item.value === status) ||
    ROOM_STATUS_OPTIONS[0]
  );
}

export function getWallColor(type) {
  return WALL_COLOR_MAP[type] || WALL_COLOR_MAP.plain;
}

export function getWallKey(startIndex, endIndex) {
  return `${startIndex}-${endIndex}`;
}

export function getAmenityMeta(type) {
  return (
    AMENITY_CATALOG.find((item) => item.type === type) || {
      type,
      icon: "•",
      color: "#64748b",
    }
  );
}

export function isPointInPolygon(point, polygon) {
  if (!Array.isArray(polygon) || polygon.length < 3) {
    return false;
  }

  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;

    const intersects =
      yi > point.y !== yj > point.y &&
      point.x < ((xj - xi) * (point.y - yi)) / (yj - yi) + xi;
    if (intersects) {
      inside = !inside;
    }
  }

  return inside;
}

export function isOverlappingAmenity(
  point,
  amenities,
  ignoreIndex = -1,
  minDistance = MIN_AMENITY_SPACING_METERS,
) {
  return amenities.some(
    (item, idx) =>
      idx !== ignoreIndex &&
      Math.hypot(item.x - point.x, item.y - point.y) < minDistance,
  );
}

export function snapMeters(value, step = GRID_STEP_METERS) {
  return step ? Number((Math.round(value / step) * step).toFixed(6)) : value;
}

export function metersToDisplay(meters, unit) {
  return unit === "ft" ? meters * FEET_PER_METER : meters;
}

export function displayToMeters(value, unit) {
  return unit === "ft" ? value / FEET_PER_METER : value;
}

export function sqMetersToDisplay(sqMeters, unit) {
  return unit === "ft" ? sqMeters * SQ_FEET_PER_SQ_METER : sqMeters;
}

export function formatLength(meters, unit) {
  const value = metersToDisplay(meters, unit);
  return `${value.toFixed(2)} ${unit}`;
}

export function formatArea(sqMeters, unit) {
  const value = sqMetersToDisplay(sqMeters, unit);
  return `${value.toFixed(2)} ${unit === "ft" ? "ft²" : "m²"}`;
}

export function getWalls(points, isClosed, pixelsPerMeter = PIXELS_PER_METER) {
  if (points.length < 2) {
    return [];
  }

  const walls = [];
  const segmentCount = isClosed && points.length >= 3 ? points.length : points.length - 1;

  for (let i = 0; i < segmentCount; i += 1) {
    const startIndex = i;
    const endIndex = (i + 1) % points.length;
    const start = points[startIndex];
    const end = points[endIndex];
    const dx = end.x - start.x;
    const dy = end.y - start.y;

    walls.push({
      index: i,
      startIndex,
      endIndex,
      start,
      end,
      lengthMeters: Math.hypot(dx, dy),
      midPx: {
        x: ((start.x + end.x) / 2) * pixelsPerMeter,
        y: ((start.y + end.y) / 2) * pixelsPerMeter,
      },
    });
  }

  return walls;
}

export function computePerimeterMeters(walls) {
  return walls.reduce((total, wall) => total + wall.lengthMeters, 0);
}

export function computeAreaSqMeters(points) {
  if (points.length < 3) {
    return 0;
  }

  let sum = 0;
  for (let i = 0; i < points.length; i += 1) {
    const current = points[i];
    const next = points[(i + 1) % points.length];
    sum += current.x * next.y - next.x * current.y;
  }

  return Math.abs(sum) / 2;
}

export function resizeWall(points, startIndex, endIndex, newLengthMeters) {
  const pointA = points[startIndex];
  const pointB = points[endIndex];
  const dx = pointB.x - pointA.x;
  const dy = pointB.y - pointA.y;
  const currentLength = Math.hypot(dx, dy);

  const ux = currentLength > 1e-6 ? dx / currentLength : 1;
  const uy = currentLength > 1e-6 ? dy / currentLength : 0;

  const updatedB = {
    x: pointA.x + ux * newLengthMeters,
    y: pointA.y + uy * newLengthMeters,
  };

  return points.map((point, index) => (index === endIndex ? updatedB : point));
}

function orientation(p, q, r) {
  const value = (q.y - p.y) * (r.x - q.x) - (q.x - p.x) * (r.y - q.y);
  if (Math.abs(value) < 1e-9) return 0;
  return value > 0 ? 1 : 2;
}

function onSegment(p, q, r) {
  return (
    q.x <= Math.max(p.x, r.x) + 1e-9 &&
    q.x >= Math.min(p.x, r.x) - 1e-9 &&
    q.y <= Math.max(p.y, r.y) + 1e-9 &&
    q.y >= Math.min(p.y, r.y) - 1e-9
  );
}

// Checks whether two line segments (a-b and c-d) cross or overlap each other.
export function segmentsIntersect(a, b, c, d) {
  const o1 = orientation(a, b, c);
  const o2 = orientation(a, b, d);
  const o3 = orientation(c, d, a);
  const o4 = orientation(c, d, b);

  if (o1 !== o2 && o3 !== o4) return true;
  if (o1 === 0 && onSegment(a, c, b)) return true;
  if (o2 === 0 && onSegment(a, d, b)) return true;
  if (o3 === 0 && onSegment(c, a, d)) return true;
  if (o4 === 0 && onSegment(c, b, d)) return true;
  return false;
}

// Returns indices of non-adjacent walls that cross each other (self-intersection).
export function findSelfIntersectingWalls(walls) {
  const intersecting = new Set();

  for (let i = 0; i < walls.length; i += 1) {
    for (let j = i + 1; j < walls.length; j += 1) {
      const w1 = walls[i];
      const w2 = walls[j];
      const sharesVertex =
        w1.startIndex === w2.startIndex ||
        w1.startIndex === w2.endIndex ||
        w1.endIndex === w2.startIndex ||
        w1.endIndex === w2.endIndex;

      if (!sharesVertex && segmentsIntersect(w1.start, w1.end, w2.start, w2.end)) {
        intersecting.add(w1.index);
        intersecting.add(w2.index);
      }
    }
  }

  return Array.from(intersecting);
}

export function validatePolygon(points, isClosed) {
  const walls = getWalls(points, isClosed);
  const errors = [];
  const invalidWallIndices = new Set();
  const duplicatePointIndices = new Set();

  if (points.length < 3) {
    errors.push(`Polygon must have at least 3 points (currently ${points.length}).`);
  }

  for (const wall of walls) {
    if (!Number.isFinite(wall.lengthMeters) || wall.lengthMeters <= 1e-6) {
      invalidWallIndices.add(wall.index);
      if (!errors.includes("Walls cannot have zero or negative length.")) {
        errors.push("Walls cannot have zero or negative length.");
      }
    }
  }

  for (let i = 0; i < points.length; i += 1) {
    for (let j = i + 1; j < points.length; j += 1) {
      if (Math.hypot(points[j].x - points[i].x, points[j].y - points[i].y) <= 1e-6) {
        duplicatePointIndices.add(i);
        duplicatePointIndices.add(j);
        for (const wall of walls) {
          if (
            wall.startIndex === i ||
            wall.endIndex === i ||
            wall.startIndex === j ||
            wall.endIndex === j
          ) {
            invalidWallIndices.add(wall.index);
          }
        }
      }
    }
  }

  if (duplicatePointIndices.size > 0) {
    errors.push("Duplicate points are not allowed.");
  }

  const crossingWalls = findSelfIntersectingWalls(walls);
  if (crossingWalls.length > 0) {
    for (const index of crossingWalls) {
      invalidWallIndices.add(index);
    }
    errors.push("Walls must not cross each other (self-intersecting shape).");
  }

  return {
    valid: errors.length === 0,
    errors,
    message: errors.join(" "),
    invalidWallIndices: Array.from(invalidWallIndices),
    duplicatePointIndices: Array.from(duplicatePointIndices),
  };
}
