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
