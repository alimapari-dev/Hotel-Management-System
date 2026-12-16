import test from "node:test";
import assert from "node:assert/strict";
import { entryPath } from "../src/utils/entryPath.js";
import { isPointInPolygon } from "../src/utils/roomGeometry.js";

const points = [{x:0,y:0},{x:5,y:0},{x:5,y:4},{x:0,y:4}];
const door = {fromIndex:2,type:"door"};

test("door travel faces inward regardless of plan winding",()=>{
  for(const outline of [points,[points[1],points[0],points[3],points[2]]]){
    const path=entryPath({points:outline,walls:[door]});
    assert.ok(path.doorway);
    assert.equal(path.x,2.5);
    assert.equal(path.y,4);
    assert.equal(path.side.ny,-1);
    assert.ok(path.distance>1);
  }
});

test("a blocked doorway shifts away from the wardrobe and turns toward the bed",()=>{
  const amenities=[{type:"wardrobe",x:2.5,y:3.6},{type:"bed",x:1.2,y:1.1}];
  const path=entryPath({points,walls:[door],amenities});
  assert.ok(Math.abs(path.shift)>.72);
  assert.ok(Math.abs(path.turn)>.01 && Math.abs(path.turn)<=1.1);
  assert.ok(Math.abs(path.shift)+.59<path.side.length/2);
});

test("no entry is offered when furniture blocks every path",()=>{
  const amenities=[1,2.5,4].map(x=>({type:"bed",x,y:3.8}));
  assert.equal(entryPath({points,walls:[door],amenities}),null);
});

test("unmarked concave rooms start inside and stay in the floor outline",()=>{
  const outline=[...points.slice(0,3),{x:4,y:4},{x:4,y:.85},{x:0,y:.85}];
  const path=entryPath({points:outline});
  assert.equal(path.doorway,false);
  for(let i=1;i<=30;i++){
    const d=path.distance*i/30;
    assert.ok(isPointInPolygon({x:path.x+path.side.nx*d,y:path.y+path.side.ny*d},outline));
  }
});
