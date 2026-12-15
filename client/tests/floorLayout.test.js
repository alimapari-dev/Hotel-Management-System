import test from "node:test";
import assert from "node:assert/strict";
import { arrangeRooms, bounds, floorLayout, hasOverlap, resizeRoom, translateRoom } from "../src/utils/floorLayout.js";
import { computeAreaSqMeters, snapMeters } from "../src/utils/roomGeometry.js";

const room = {
  points: [{x:0,y:0},{x:5,y:0},{x:5,y:4},{x:0,y:4}],
  amenities: [{type:"bed",x:2.5,y:1,rotation:90,status:"working"}],
};

test("shared walls and nested concave outlines retain architectural coordinates", () => {
  const l = {points:[{x:0,y:0},{x:10,y:0},{x:10,y:4},{x:5,y:4},{x:5,y:8},{x:0,y:8}]};
  const plan = [l,translateRoom(room,5,4),translateRoom(room,-5,0)];
  assert.equal(floorLayout(plan).rooms,plan);
  assert.equal(hasOverlap([l,translateRoom(room,4.99,4)]),true);
});

test("overlapping room templates get a temporary layout without altering saved geometry", () => {
  const plan = [room,room,room,room,room,room,room];
  const view = floorLayout(plan);
  assert.equal(view.schematic,true);
  assert.equal(hasOverlap(view.rooms),false);
  assert.equal(hasOverlap(arrangeRooms(plan,.5)),false);
  for (const placed of view.rooms) {
    assert.ok(Math.abs(computeAreaSqMeters(placed.points)-20) < 1e-9);
    assert.ok(Math.abs(placed.amenities[0].x - placed.points[0].x - 2.5) < 1e-9);
  }
  assert.deepEqual(room.points[0],{x:0,y:0});
});

test("dashboard spacing moves rooms and fixtures together while leaving the plan intact", () => {
  const plan = [room, translateRoom(room,5,0)];
  for (const input of [plan, [room, room]]) {
    const [left,right] = floorLayout(input,true).rooms;
    assert.ok(right.points[0].x - left.points[1].x > 1);
    assert.equal(right.amenities[0].x - right.points[0].x, 2.5);
    assert.equal(bounds(right.points).width,5);
  }
  assert.equal(floorLayout(plan).rooms[1].points[0].x,5);
});

test("exact dimensions scale the amenity position and keep its rotation and status", () => {
  const target = { x:-2.25,y:1,width:6.5,height:8 };
  const resized = resizeRoom(room,target);
  assert.deepEqual(bounds(resized.points),target);
  assert.deepEqual(resized.amenities,[{...room.amenities[0],x:1,y:3}]);
  assert.equal(snapMeters(.36),.5);
  assert.equal(snapMeters(.36,.05),.35);
  assert.equal(snapMeters(-1.36,.1),-1.4);
  assert.equal(snapMeters(.367,0),.367);
});
