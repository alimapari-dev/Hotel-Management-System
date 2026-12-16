import { isPointInPolygon } from "./roomGeometry.js";

// Work in the same plan coordinates as the map. Local +Z points into the room
// for both clockwise and counterclockwise imported outlines.
export function entryPath(room) {
  const { points, amenities = [], walls = [] } = room;
  const sides = points.map((p, i) => {
    const q = points[(i+1) % points.length];
    const length = Math.hypot(q.x-p.x, q.y-p.y);
    const x = (p.x+q.x)/2, y = (p.y+q.y)/2;
    let nx = (p.y-q.y)/length, ny = (q.x-p.x)/length;
    if (!isPointInPolygon({ x:x+nx*.01, y:y+ny*.01 }, points)) {
      nx = -nx; ny = -ny;
    }
    const type = walls.find(w=>w.fromIndex===i)?.type || "plain";
    return { x, y, nx, ny, length, yaw:Math.atan2(nx,ny), type };
  }).filter(s=>s.length>.01);
  const bed = amenities.find(a=>a.type==="bed");
  const doors = sides.filter(s=>s.type==="door" && s.length>=.8);
  // Without a mapped doorway, start just inside a clear wall.
  const candidates = doors.length ? doors : sides;
  let best;
  for (const side of candidates) {
    for (const offset of [0,.18,-.18,.3,-.3]) {
      const shift = side.length*offset;
      if (offset && Math.abs(shift)+.65 > side.length/2) continue;
      const x = side.x + shift*side.ny, y = side.y - shift*side.nx;
      let distance = 0;
      for (let i=1;i<=24;i++) {
        const p = { x:x+side.nx*i*.05, y:y+side.ny*i*.05 };
        if (!isPointInPolygon(p,points) || amenities.some(a=>
          Math.hypot(a.x-p.x,a.y-p.y) < (a.type==="bed" ? 1.16 : a.type==="wardrobe" ? .72 : .37))) break;
        distance = i*.05;
      }
      const score = distance - Math.abs(offset)*.55 + (side.type==="plain" ? .04 : 0);
      if (!best || score > best.score) best = { side, x, y, shift, distance, score };
    }
  }
  if (!best || best.distance < .15) return null;
  const { side, x, y } = best;
  // Leave enough foreground in the shot to show the foot of a nearby bed.
  const distance = bed ? Math.min(best.distance,Math.max(.64,Math.hypot(bed.x-x,bed.y-y)-2.15)) : best.distance;
  const tx = x+side.nx*distance, ty = y+side.ny*distance;
  const angle = bed ? Math.atan2(bed.x-tx,bed.y-ty)-side.yaw : 0;
  const turn = Math.atan2(Math.sin(angle),Math.cos(angle));
  return { ...best, distance, sides, turn:Math.max(-1.1,Math.min(1.1,turn)), doorway:!!doors.length };
}
