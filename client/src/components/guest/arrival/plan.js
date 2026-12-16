// Rotate the saved plan around its entrance so the camera, doorway and furniture
// share one coordinate system. Positive z points out into the guest corridor.
export function preparePlan(room) {
  const { points, walls = [], amenities = [] } = room;
  const pairs = points.map((p, i) => [p, points[(i + 1) % points.length]]);
  const area = pairs.reduce((s, [a, b]) => s + a.x * b.y - a.y * b.x, 0) / 2;
  const edge = walls.find((w) => w.type === "door" && points[w.fromIndex] && points[w.toIndex]);
  const doorIndex = edge
    ? pairs.findIndex((_, i) =>
        [i, (i + 1) % points.length].every((n) => n === edge.fromIndex || n === edge.toIndex),
      )
    : -1;
  const [a, b] = pairs[doorIndex >= 0 ? doorIndex : 0];
  const origin = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const ang = Math.atan2(a.y - b.y, a.x - b.x) + (area < 0 ? Math.PI : 0);
  const cos = Math.cos(ang),
    sin = Math.sin(ang);
  const map = (p) => ({
    x: (p.x - origin.x) * cos + (p.y - origin.y) * sin,
    z: (p.y - origin.y) * cos - (p.x - origin.x) * sin,
  });
  const outline = points.map(map);
  const x = outline.map((p) => p.x),
    z = outline.map((p) => p.z);
  const left = Math.min(...x),
    right = Math.max(...x),
    front = Math.max(...z),
    back = Math.min(...z);
  const width = right - left,
    depth = front - back;
  const edges = outline.map((p, i) => {
    const q = outline[(i + 1) % outline.length];
    const tag = walls.find((w) =>
      [i, (i + 1) % outline.length].every((n) => n === w.fromIndex || n === w.toIndex),
    );
    return {
      x: (p.x + q.x) / 2,
      z: (p.z + q.z) / 2,
      length: Math.hypot(q.x - p.x, q.z - p.z),
      angle: -Math.atan2(q.z - p.z, q.x - p.x),
      type: tag?.type || "plain",
      entry: i === doorIndex,
    };
  });
  const items = amenities.map((item) => ({
    ...item,
    ...map(item),
    ry: ang + ((item.rotation || 0) * Math.PI) / 180,
  }));
  return {
    outline,
    edges,
    items,
    width,
    depth,
    cx: (left + right) / 2,
    cz: (front + back) / 2,
    height: room.wallHeight || 3,
    key: room.arrival?.key,
    left,
    right,
    front,
    back,
    hasDoor: doorIndex >= 0,
  };
}
