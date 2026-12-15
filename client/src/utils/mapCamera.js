import { bounds, wallHeight } from "./floorLayout.js";
import { isPointInPolygon } from "./roomGeometry.js";

export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi,n));
export function homeCamera(layout, plan) {
  if (layout.overview) return { yaw: layout.stacked ? -.22 : -.42, pitch: layout.stacked ? .27 : .375, zoom: 1, x: 0, y: 0 };
  const single = layout.rooms.length===1;
  const bed = single && layout.rooms[0].amenities?.find(item=>item.type==="bed");
  const yaw = plan ? 0 : layout.stacked ? -.065 : single ? -.29-(bed?.rotation || 0)*Math.PI/180 : -.115;
  const pitch = plan ? Math.PI/2 : layout.stacked ? .49 : single ? .84 : .745;
  return { yaw, pitch, zoom:1, x:0, y:0 };
}

// Fit at the home angle only. Turning around the pivot must not change zoom.
export function projectView(layout, width, height, camera, plan) {
  const {box, top} = layout;
  const home = homeCamera(layout,plan);
  const cw = Math.abs(Math.cos(home.yaw)), sw = Math.abs(Math.sin(home.yaw));
  const w = box.width*cw + box.height*sw;
  const h = (box.width*sw + box.height*cw)*Math.sin(home.pitch) + (top+.24)*Math.cos(home.pitch);
  // Keep a narrow edge for the glass rim and room labels.
  const inset = clamp(Math.min(width,height)*.025, 6, 12);
  const scale = camera.zoom * Math.min(Math.max(1,width-2*inset)/Math.max(.1,w),
    Math.max(1,height-2*inset)/Math.max(.1,h));
  const c = Math.cos(camera.yaw), s = Math.sin(camera.yaw);
  const tilt = Math.sin(camera.pitch), lift = Math.cos(camera.pitch);
  const ox = box.x+box.width/2, oy = box.y+box.height/2;
  const cx = width/2+camera.x, cy = height/2+camera.y + scale*lift*(top-.24)/2;
  const depth = p => (p.x-ox)*s + (p.y-oy)*c;
  const screen = (p,z=0) => [cx+scale*((p.x-ox)*c-(p.y-oy)*s),cy+scale*(depth(p)*tilt-z*lift)];
  return {scale,c,s,tilt,lift,ox,oy,cx,cy,depth,screen,width,height};
}

export function roomAnchor(room) {
  const b = bounds(room.points);
  const mid = {x:b.x+b.width/2,y:b.y+b.height/2};
  const point = isPointInPolygon(mid,room.points) ? mid : room.points.map((p,i) => {
    const q = room.points[(i+1)%room.points.length];
    return {x:(p.x+q.x+mid.x)/3,y:(p.y+q.y+mid.y)/3};
  }).find(p=>isPointInPolygon(p,room.points)) || mid;
  return {...point, offset:Math.min(b.height*.32,1.5)};
}

// Intersect the camera ray with each floor and wall. Ignore transparent
// ceilings and resolve overlapping floors in camera-depth order.
export function pickRoom(rooms, view, x, y, plan) {
  const {scale,c,s,tilt,lift,ox,oy,cx,cy} = view;
  const u = (x-cx)/scale, v = (y-cy)/scale;
  let closest = -Infinity, id;
  function hit(room,z) {
    const distance = (v*lift+z)/tilt;
    if (distance > closest) { closest = distance; id = room._id; }
  }
  for (const room of rooms) {
    const base = room.elevation || 0;
    const d = (v+base*lift)/tilt;
    if (isPointInPolygon({x:ox+u*c+d*s,y:oy-u*s+d*c},room.points)) hit(room,base);
    if (room.summaryType) {
      const roof = base + wallHeight(room);
      const depth = (v + roof*lift)/tilt;
      if (isPointInPolygon({ x:ox+u*c+depth*s, y:oy-u*s+depth*c },room.points)) hit(room,roof);
    }
    if (plan || lift<.0001) continue;
    room.points.forEach((p,i) => {
      const q = room.points[(i+1)%room.points.length];
      const dx = (q.x-p.x)*c-(q.y-p.y)*s;
      if (Math.abs(dx)<1e-7) return;
      const t = (u-(p.x-ox)*c+(p.y-oy)*s)/dx;
      if (t<0 || t>1) return;
      const z = ((view.depth(p)*(1-t)+view.depth(q)*t)*tilt-v)/lift;
      if (z>=base && z<=base+wallHeight(room)) hit(room,z);
    });
  }
  return id;
}

export function zoomAt(camera, factor, dx, dy) {
  const zoom = clamp(camera.zoom*factor, .28, 10);
  const ratio = zoom/camera.zoom;
  camera.x = dx+(camera.x-dx)*ratio;
  camera.y = dy+(camera.y-dy)*ratio;
  camera.zoom = zoom;
}
