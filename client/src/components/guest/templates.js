import { isPointInPolygon } from "../../utils/roomGeometry.js";

// These are design references, never sources for operational amenities or dimensions.
const styles = {
  superior: { label: "Superior", wood: "#c99361", fabric: "#847550", seats: 1, yaw: 0.48 },
  deluxe: { label: "Deluxe", wood: "#cdab86", fabric: "#3f6757", seats: 2, yaw: -0.47, bath: true },
  junior: { label: "Junior Suite", wood: "#9b6644", fabric: "#9b5737", seats: 2, yaw: 0.7, lounge: true },
  suite: {
    label: "One Bedroom Suite",
    wood: "#936542",
    fabric: "#556969",
    seats: 3,
    yaw: -0.65,
    lounge: true,
    bath: true,
  },
  samrat: {
    label: "Samrat Presidential",
    wood: "#764b35",
    fabric: "#ab834d",
    seats: 4,
    yaw: 0.34,
    lounge: true,
    bath: true,
    deck: true,
  },
  villa: {
    label: "Four Bedroom Villa",
    wood: "#bc8658",
    fabric: "#527456",
    seats: 5,
    yaw: -0.32,
    lounge: true,
    multi: true,
  },
  mapped: { label: "Mapped room", wood: "#ae7951", fabric: "#806140", seats: 0, yaw: 0.52 },
};

export function templateFor(room) {
  // A named category can be supplied by an explicit HMS room label. Never infer one from room number or area.
  const label = (room.name || "").toLowerCase();
  const named =
    /\b(superior|deluxe|junior suite|samrat|presidential|one[- ]bedroom suite|four[- ]bedroom villa)\b/.test(
      label,
    );
  const type = (room.category || (named ? label : room.roomType) || "").toLowerCase().replace(/[-_]/g, " ");
  const style =
    type.includes("presidential") || type.includes("samrat")
      ? "samrat"
      : type.includes("villa")
        ? "villa"
        : type.includes("one bedroom")
          ? "suite"
          : type.includes("deluxe")
            ? "deluxe"
            : type === "suite" || type.includes("junior")
              ? "junior"
              : type === "standard" || type.includes("superior")
                ? "superior"
                : "mapped";
  const beds = room.amenities?.filter((a) => a.type === "bed").length || 0;
  const twin =
    /twin/i.test(room.bedConfiguration || type + " " + label) || (!styles[style].multi && beds > 1);
  return { ...styles[style], style, twin };
}

// Find decorative seating with clearance from walls, saved furnishings and doorways.
export function seating(room, style) {
  if (!style.seats) return [];
  const { points, amenities } = room;
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y);
  const minX = Math.min(...xs),
    minY = Math.min(...ys);
  const w = Math.max(...xs) - minX,
    h = Math.max(...ys) - minY;
  const candidates = [];
  for (let i = 1; i < 16; i++)
    for (let j = 1; j < 16; j++) {
      const x = minX + (i * w) / 16,
        y = minY + (j * h) / 16;
      if (!isPointInPolygon({ x, y }, points)) continue;
      if (amenities.some((a) => Math.hypot(a.x - x, a.y - y) < (a.type === "bed" ? 1.85 : 1.05))) continue;
      let clearance = Infinity;
      for (let k = 0; k < points.length; k++) {
        const a = points[k],
          b = points[(k + 1) % points.length],
          dx = b.x - a.x,
          dy = b.y - a.y;
        const f = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
        const distance = Math.hypot(a.x + f * dx - x, a.y + f * dy - y);
        clearance = Math.min(clearance, distance - (room.walls?.[k]?.type === "door" ? 0.75 : 0));
      }
      if (clearance > 0.61) candidates.push({ x, y, clearance });
    }
  const result = [];
  for (const p of candidates.sort((a, b) => b.clearance - a.clearance)) {
    if (result.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 1.17)) continue;
    result.push(p);
    if (result.length === style.seats + 1) break;
  }
  return result;
}
