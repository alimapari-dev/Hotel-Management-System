// Preview set geometry. Project the painted materials onto walls, ceiling, floor and
// furniture in a single perspective. The opening is a real hole between two spaces.
export function enclosure({ width, height, vanish, back, opening, relief }) {
  const [cx, cy] = vanish;
  const [left, top, right, bottom] = back;
  const grid = (size, steps, extra) =>
    [...new Set([...Array.from({ length: steps + 1 }, (_, i) => (size * i) / steps), ...extra])].sort(
      (a, b) => a - b,
    );
  const [l, t, r, b] = opening || back;
  const xs = grid(width, 80, [l, r, left, right]),
    ys = grid(height, 48, [t, b, top, bottom]);
  const vertices = [],
    indices = [];
  for (let j = 0; j < ys.length; j++)
    for (let i = 0; i < xs.length; i++) {
      const x = xs[i],
        y = ys[j];
      const depth =
        1 /
        Math.max(
          1,
          (x - cx) / (left - cx),
          (x - cx) / (right - cx),
          (y - cy) / (top - cy),
          (y - cy) / (bottom - cy),
        );
      const d = relief ? relief(x / width, y / height, depth) : depth;
      const n = vertices.length;
      vertices.push([((x - cx) * d) / height, ((y - cy) * d) / height, d, x / width, y / height]);
      if (!i || !j || (opening && x > l && x <= r && y > t && y <= b)) continue;
      indices.push(n - xs.length - 1, n - xs.length, n, n, n - 1, n - xs.length - 1);
    }
  return { vertices, indices };
}

export const categories = [
  "superior-king",
  "superior-twin",
  "deluxe-king",
  "deluxe-twin",
  "junior",
  "suite",
  "samrat",
  "villa",
];
export function roomSet(category) {
  const broad = category.startsWith("deluxe");
  const height = category === "deluxe-twin" ? 445 : 508;
  const side = broad ? 390 : 448;
  const floor = broad ? height * 0.77 : height * 0.7;
  return enclosure({
    width: 1536,
    height,
    vanish: [768, height * 0.48],
    back: [side, height * 0.18, 1536 - side, floor],
    relief(x, y, d) {
      // Bed, writing ledge and edge of the upholstered bench sit forward of the walls.
      const ease = (t) => Math.max(0, Math.min(1, t));
      const bed = ease((x - 0.49) * 8) * ease((y - 0.55) * 14);
      return Math.min(d, 1 - 0.17 * bed);
    },
  });
}

export const roomLens = 1.08;
export function roomCamera(t) {
  const k = 1 - (1 - t) ** 2;
  return {
    x: 0.025 * Math.sin(k * Math.PI) - 0.045 * k,
    y: 0.002 * k,
    z: 0.047 * k,
    yaw: k * 0.154,
    pitch: 0.017 * k,
    lens: roomLens,
  };
}
