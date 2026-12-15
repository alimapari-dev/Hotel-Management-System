import test from "node:test";
import assert from "node:assert/strict";
import { hotelLayout, hasOverlap } from "../src/utils/floorLayout.js";
import { homeCamera, pickRoom, projectView, roomAnchor, zoomAt } from "../src/utils/mapCamera.js";
import { buildMesh } from "../src/components/glassGPU.js";

const rooms = Array.from({length:6},(_,index)=>({
  _id:String(index),floor:index<3 ? 1 : 3,
  points:[{x:0,y:0},{x:5,y:0},{x:5,y:4},{x:0,y:4}],
  amenities:[{x:2.5,y:2,type:"bed",rotation:90},{x:3,y:3.5,type:"TV"}],
  walls:[{fromIndex:2,type:"door"}]
}));
const stacked=hotelLayout(rooms,[1,3],"all",true,false);

test("wide schematic floors fill the map without clipping rooms or changing saved points",()=>{
  const floor=rooms.slice(0,4).map(room=>({...room,floor:1}));
  const compact=hotelLayout(floor,[1],1,true,false);
  const wide=hotelLayout(floor,[1],1,true,false,true);
  assert.ok(wide.box.width>compact.box.width);
  const view=projectView(wide,920,260,homeCamera(wide,false),false);
  assert.ok(view.scale>projectView(compact,920,260,homeCamera(compact,false),false).scale);
  for (const room of wide.rooms) {
    for (const point of room.points) {
      for (const z of [-.24,wide.top]) {
        const [x,y]=view.screen(point,z);
        assert.ok(x>0 && x<920 && y>0 && y<260);
      }
    }
    assert.equal(pickRoom(wide.rooms,view,...view.screen(roomAnchor(room)),false),room._id);
  }
  assert.ok(floor.every(room=>room.points[0].x===0 && room.points[0].y===0));
});

test("storeys align vertically, remain separated and preserve the flat overview",()=>{
  const [a,b]=stacked.levels;
  assert.ok(b[0].elevation>a[0].elevation+4);
  assert.deepEqual(a[0].points,b[0].points);
  assert.ok(a[1].points[0].x-a[0].points[1].x>2.5);
  assert.equal(hasOverlap(stacked.outline.rooms),false);
  assert.equal(rooms[0].elevation,undefined);
  const flat=hotelLayout(rooms,[1,3],"all",true,true);
  assert.equal(hasOverlap(flat.rooms),false);
  assert.equal(flat.stacked,false);
});

test("orbit holds scale, stacked floor hits select the right room and zoom is pointer anchored",()=>{
  const camera=homeCamera(stacked,false);
  const project=()=>projectView(stacked,950,540,camera,false);
  const view=project();
  for (const room of stacked.rooms) {
    const point=view.screen(roomAnchor(room),room.elevation);
    assert.equal(pickRoom(stacked.rooms,view,...point,false),room._id);
  }
  camera.yaw+=1.7;
  assert.equal(project().scale,view.scale);
  const target=roomAnchor(stacked.rooms[0]), [x,y]=project().screen(target);
  zoomAt(camera,2,x-475,y-270);
  const [u,v]=project().screen(target);
  assert.ok(Math.hypot(u-x,v-y)<1e-6);
});

test("the GPU buffer contains complete finite triangles at both heights",()=>{
  const {vertices,solidCount,glassCount}=buildMesh(stacked,"0",new Map([["3",[{}]]]));
  assert.ok(solidCount>0 && glassCount>0);
  assert.equal(vertices.length,(solidCount+glassCount)*9);
  assert.equal(solidCount%3+glassCount%3,0);
  assert.ok(vertices.every(Number.isFinite));
  assert.ok(vertices.some((v,i)=>i%9===2 && v>stacked.rise));
});
