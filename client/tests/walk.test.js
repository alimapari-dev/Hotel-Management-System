import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  assignment,
  chapterAt,
  frameAt,
  source,
  neighborhood,
  branchFrame,
  endFrame,
} from "../src/components/guest/walkManifest.js";
import { categories, roomSet } from "../src/components/guest/walkSet.js";

test("scroll boundaries, reverse and stop use the same frame clock", () => {
  const stops = [0, 0.15, 0.25, 0.4, 0.55, 0.7, 0.85, 1];
  assert.deepEqual(stops.map(chapterAt), [0, 1, 2, 3, 4, 5, 6, 6]);
  assert.deepEqual(stops.map(frameAt), [0, 48, 80, 128, 176, 224, 272, 320]);
  assert.deepEqual([-0.3, 0.625, 0.625, 0.5, 1.2].map(frameAt), [0, 200, 200, 160, 320]);
  for (let i = 0; i <= endFrame; i++)
    for (const d of [-1, 1]) {
      const list = neighborhood(i, d, 16);
      assert.equal(list[0], i);
      assert.equal(new Set(list).size, 16);
      assert.ok(list.every((n) => n >= 0 && n <= endFrame));
    }
});
test("all eight category branches preserve the assigned room, walls and amenities", () => {
  const labels = [
    "Superior",
    "Superior twin",
    "Deluxe",
    "Deluxe twin",
    "Junior Suite",
    "One Bedroom Suite",
    "Samrat Presidential Suite",
    "Four Bedroom Villa",
  ];
  for (const [i, category] of labels.entries()) {
    const room = {
      category,
      _id: "assigned",
      points: [],
      walls: [],
      amenities: [{ type: "AC", x: 3, y: 4 }],
    };
    const a = assignment(room);
    assert.equal(a.roomId, room._id);
    assert.equal(a.reel, categories[i]);
    for (const key of ["points", "walls", "amenities"]) assert.equal(a.model[key], room[key]);
    const mesh = roomSet(a.reel);
    assert.ok(mesh.vertices.every((v) => v.every(Number.isFinite)));
    assert.ok(mesh.indices.every((j) => j >= 0 && j < mesh.vertices.length));
  }
  assert.equal(
    assignment({ roomType: "standard", amenities: [{ type: "bed" }, { type: "bed" }] }).reel,
    "superior-twin",
  );
  assert.equal(assignment({ roomType: "suite" }).reel, "junior");
  assert.ok(assignment({ name: "401" }).generic);
  assert.equal(source("junior", branchFrame - 1, false), source("villa", branchFrame - 1, false));
  assert.notEqual(source("junior", branchFrame, true), source("villa", branchFrame, true));
});
test("every responsive WebP exists, has a complete container and a distinct room ending", () => {
  const read = (path) => {
    const data = readFileSync(new URL("../public" + path, import.meta.url));
    assert.equal(data.toString("ascii", 0, 4), "RIFF", path);
    assert.equal(data.toString("ascii", 8, 12), "WEBP", path);
    assert.equal(data.readUInt32LE(4) + 8, data.length, path);
    return data;
  };
  for (const compact of [true, false]) {
    const endings = new Set();
    for (const [i, reel] of categories.entries()) {
      for (let j = i === 0 ? 0 : branchFrame; j <= endFrame; j++) {
        const bytes = read(source(reel, j, compact));
        if (j === endFrame) endings.add(createHash("sha256").update(bytes).digest("hex"));
      }
      read("/assets/hotel/walk/materials/" + reel + ".webp");
    }
    assert.equal(endings.size, 8);
  }
});
