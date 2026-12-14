import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { matchesStay, ownTickets } from "../src/components/guest/scope.js";
import { seating, templateFor } from "../src/components/guest/templates.js";
import { isPointInPolygon } from "../src/utils/roomGeometry.js";

const user = { stayId: "active", roomId: "assigned" };
const room = {
  _id: user.roomId,
  roomType: "suite",
  points: [
    [9, 1],
    [18, 1],
    [18, 5],
    [13, 5],
    [13, 9],
    [9, 9],
  ].map(([x, y]) => ({ x, y })),
  amenities: [{ type: "bed", x: 11, y: 3 }],
};
const stay = { _id: user.stayId, room: user.roomId, active: true };

test("only an active matching room or dining response is accepted", () => {
  assert.ok(matchesStay({ stay, room }, user));
  assert.ok(matchesStay({ stay: { _id: user.stayId, roomId: user.roomId } }, user));
  assert.ok(!matchesStay({ stay: { ...stay, active: false }, room }, user));
  assert.ok(!matchesStay({ stay, room: { _id: "other" } }, user));
  assert.ok(!matchesStay({ stay: { ...stay, _id: "expired" }, room }, user));
  assert.ok(!matchesStay({ stay: { _id: "expired", roomId: user.roomId } }, user));
});

test("discard prior stay, unowned or other-room issues, staff details and history notes", () => {
  const t = {
    stay: stay._id,
    room: room._id,
    issue: "no signal",
    internalNotes: "private",
    assignedTo: { email: "private" },
    history: [{ status: "accepted", timestamp: 1, note: "private" }],
  };
  const issues = [t, { ...t, stay: null }, { ...t, stay: "earlier" }, { ...t, room: "elsewhere" }];
  const result = ownTickets({ room, stay, issues }, user);
  assert.equal(result.length, 1);
  assert.equal(result[0].issue, "no signal");
  assert.equal(JSON.stringify(result).includes("private"), false);
  assert.deepEqual(result[0].history, [{ status: "accepted", timestamp: 1 }]);
});

test("styling follows explicit categories and never maps a number to a property room", () => {
  const list = [
    "Superior",
    "Deluxe",
    "Junior Suite",
    "One Bedroom Suite",
    "Samrat Presidential",
    "Four Bedroom Villa",
  ];
  for (const label of list) assert.equal(templateFor({ category: label }).label, label);
  assert.equal(templateFor({ ...room, name: "One-Bedroom Suite 41" }).label, "One Bedroom Suite");
  assert.ok(templateFor({ category: "Superior", bedConfiguration: "twin" }).twin);
  assert.equal(templateFor({ name: "Room 201" }).label, "Mapped room");
  assert.equal(templateFor(room).label, "Junior Suite");
});

test("decorative seating respects a concave translated room and saved bed", () => {
  const original = structuredClone(room);
  const seats = seating(room, templateFor(room));
  assert.ok(seats.length > 0);
  for (const p of seats) {
    assert.ok(isPointInPolygon(p, room.points));
    assert.ok(Math.hypot(p.x - 11, p.y - 3) >= 1.85);
  }
  assert.deepEqual(room, original);
});

test("the local Meshopt assets contain the nodes used in the scene", () => {
  for (const [file, names] of [
    ["furniture", ["Cane", "King", "Twin", "Lamp", "Table"]],
    ["courtyard", ["Courtyard"]],
  ]) {
    const bytes = readFileSync(new URL("../public/assets/hotel/" + file + ".glb", import.meta.url));
    assert.equal(bytes.toString("ascii", 0, 4), "glTF");
    assert.equal(bytes.readUInt32LE(8), bytes.length);
    const gltf = JSON.parse(bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12)));
    assert.ok(gltf.extensionsUsed.includes("EXT_meshopt_compression"));
    for (const name of names) assert.ok(gltf.nodes.some((n) => n.name === name));
  }
});
