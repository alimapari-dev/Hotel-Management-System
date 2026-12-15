import { bounds } from "./floorLayout.js";

export function groupBuildings(buildings, rooms) {
  const groups = new Map(buildings.map(b => [b._id, { ...b, rooms: [], floors: [] }]));
  for (const room of rooms) {
    const id = room.buildingId || "main";
    if (!groups.has(id)) groups.set(id, { _id: id, name: id === "main" ? "Main building" : "Building", rooms: [] });
    groups.get(id).rooms.push(room);
  }
  return Array.from(groups.values(), group => {
    const floors = new Map();
    for (const room of group.rooms) {
      const n = Number(room.floor ?? 1);
      if (!floors.has(n)) floors.set(n, { _id: "floor:" + n, name: "Floor " + n, floor: n, rooms: [] });
      floors.get(n).rooms.push(room);
    }
    group.floors = [...floors.values()].sort((a,b) => a.floor - b.floor);
    return group;
  });
}

export function propertyLayout(groups, building) {
  const stacked = Boolean(building);
  const items = building?.floors || groups;
  if (!items.length) return null;
  const cols = items.length <= 3 ? items.length : Math.ceil(Math.sqrt(items.length));
  const rooms = items.map((item, i) => {
    const row = Math.floor(i / cols);
    const rowSize = Math.min(cols, items.length - row * cols);
    const x = stacked ? 0 : (i % cols + (cols - rowSize)/2) * 8.65;
    const y = stacked ? 0 : row * 8 + (i % cols === 1 && cols === 3 ? -1 : 0);
    const w = stacked ? Math.min(18,9+items.length*1.5) : 5.6, d = stacked ? 4.6 : 3.8;
    const stories = stacked ? 1 : item.floors.length;
    return {
      _id: item._id, name: item.name, floor: item.floor, members: item.rooms,
      roomCount: item.rooms.filter(r => r.kind !== "corridor").length,
      stories, summaryType: stacked ? "floor" : "building",
      displayHeight: stacked ? .91 : stories ? 1.84 + Math.min(10,stories) * .90 : 1.3,
      elevation: stacked ? i * (3.04 + (w-9)*.075) : 0,
      points: [{x,y},{x:x+w,y},{x:x+w,y:y+d},{x,y:y+d}],
    };
  });
  return { rooms, stacked, overview: stacked ? "floors" : "buildings",
    levels: stacked ? rooms.map(r => [r]) : [rooms],
    box: bounds(rooms.flatMap(r => r.points)),
    top: Math.max(...rooms.map(r => r.elevation + r.displayHeight)) };
}

export function propertyAlerts(layout, alerts) {
  if (!layout?.overview) return alerts;
  return new Map(layout.rooms.map(r => [r._id, r.members.flatMap(m => alerts.get(m._id) || [])]));
}
