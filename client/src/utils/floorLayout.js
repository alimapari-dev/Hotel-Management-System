import earcut from "earcut";

export function bounds(points) {
  const xs = points.map(p => p.x);
  const ys = points.map(p => p.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

// Test interiors, allowing shared edges and concave rooms that fit together.
function triangles(points) {
  const indices = earcut(points.flatMap(p => [p.x, p.y]));
  const result = [];
  for (let i = 0; i < indices.length; i += 3) {
    result.push(indices.slice(i, i + 3).map(index => points[index]));
  }
  return result;
}

function intersects(a, b) {
  return [a, b].every(t => t.every((p, i) => {
    const q = t[(i + 1) % 3];
    const project = r => (q.y - p.y) * r.x - (q.x - p.x) * r.y;
    const u = a.map(project), v = b.map(project);
    return Math.min(Math.max(...u), Math.max(...v)) - Math.max(Math.min(...u), Math.min(...v)) > 1e-7;
  }));
}

export function hasOverlap(rooms) {
  const parts = rooms.map(room => ({ ...bounds(room.points), faces: triangles(room.points) }));
  return parts.some((a, index) => parts.slice(index + 1).some(b =>
    a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y &&
    a.faces.some(u => b.faces.some(v => intersects(u, v)))));
}

export function translateRoom(room, dx, dy) {
  const shift = p => ({ ...p, x: p.x + dx, y: p.y + dy });
  return { ...room, points: room.points.map(shift), amenities: (room.amenities || []).map(shift) };
}

export function resizeRoom(room, target) {
  const box = bounds(room.points);
  const transform = p => ({
    ...p,
    x: target.x + (p.x - box.x) * target.width / box.width,
    y: target.y + (p.y - box.y) * target.height / box.height,
  });
  return { ...room, points: room.points.map(transform), amenities: (room.amenities || []).map(transform) };
}

export function arrangeRooms(rooms, gap = 0.15, columns = Math.ceil(Math.sqrt(rooms.length * 1.65))) {
  let x = 0, y = 0, rowDepth = 0;
  return rooms.map((room, i) => {
    if (i && i % columns === 0) {
      y += rowDepth + gap;
      x = rowDepth = 0;
    }
    const box = bounds(room.points);
    const moved = translateRoom(room, x - box.x, y - box.y);
    x += box.width + gap;
    rowDepth = Math.max(rowDepth, box.height);
    return moved;
  });
}

export function floorLayout(rooms, spaced = false, wide = false) {
  // Spread centres only. Allow for existing spaces on a mapped floor so a
  // built-in aisle isn't widened a second time in the presentation view.
  let placed = rooms;
  let schematic = hasOverlap(rooms);
  if (spaced && !schematic && rooms.length > 1) {
    const origin = bounds(rooms.flatMap(r => r.points));
    const boxes = rooms.map(room => bounds(room.points));
    const spacing = (axis, size) => {
      const sorted = boxes.slice().sort((a,b)=>a[axis]-b[axis]);
      let gap = Infinity, end = -Infinity;
      for (const box of sorted) {
        if (box[axis]>=end) gap = Math.min(gap,box[axis]-end);
        end = Math.max(end,box[axis]+box[size]);
      }
      return Number.isFinite(gap) ? Math.max(0,.54-gap*.21) : .54;
    };
    const dx = spacing("x","width"), dy = spacing("y","height");
    placed = rooms.map((room,index) => {
      const b = boxes[index];
      return translateRoom(room, dx * (b.x + b.width/2 - origin.x), dy * (b.y + b.height/2 - origin.y));
    });
    schematic = hasOverlap(placed);
  }
  if (schematic) placed = arrangeRooms(rooms, spaced ? 2.75 : .15, spaced && rooms.length===4 ? (wide ? 4 : 2) : undefined);
  return { schematic, rooms: placed, box: bounds(placed.flatMap(r => r.points)) };
}

export const wallHeight = room => room.displayHeight ?? (room.kind === "corridor" ? .12 : (room.wallHeight || 3) * .52);

// Keep a flat overview for the mini plan and 2D. In 3D align the centres of
// each storey and give every surface on it the same world-space elevation.
export function hotelLayout(rooms, floors, floor, spaced, plan, wide = false) {
  const levels = (floor === "all" ? floors : [floor]).map(f =>
    floorLayout(rooms.filter(room => room.floor === f), spaced && !plan, wide && floor !== "all"));
  const stacked = !plan && levels.length > 1;
  const rise = Math.max(...levels.map(level => level.box.height)) * .73 + 1.05 +
    Math.max(...rooms.map(wallHeight));
  let offset = 0;
  const flat = [], placed = [], layers = [];
  for (const [index,level] of levels.entries()) {
    const {x,y,width,height} = level.box;
    const start = placed.length;
    for (const room of level.rooms) {
      const outline = levels.length === 1 ? room : translateRoom(room,-x,offset-y);
      flat.push(outline);
      placed.push(stacked ? { ...translateRoom(room,-x-width/2,-y-height/2), elevation: index * rise } : outline);
    }
    layers.push(placed.slice(start));
    offset += height + 2.75;
  }
  const outline = { rooms:flat, box:bounds(flat.flatMap(r=>r.points)) };
  return { rooms:placed, box:bounds(placed.flatMap(r=>r.points)), outline,
    schematic: levels.some(l=>l.schematic), stacked, rise, levels:layers,
    top: Math.max(...placed.map(room => (room.elevation || 0) + wallHeight(room))) };
}
