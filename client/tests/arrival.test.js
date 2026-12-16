import assert from "node:assert/strict";
import test from "node:test";
import { PerspectiveCamera, Vector3 } from "three";
import { demoPlans } from "../../server/src/utils/arrivalPlans.js";
import { preparePlan } from "../src/components/guest/arrival/plan.js";
import { hotel, site } from "../src/components/guest/arrival/hotel.js";
import {
  cameraAt,
  DOOR,
  followScroll,
  lensAspect,
  roomAngle,
  skyAt,
  SKY_END,
  TITLE_END,
} from "../src/components/guest/arrival/path.js";

test("two wings and a rear block enclose the water garden behind the bowed entrance", () => {
  const boxes = [];
  const group = {
    box(id, x, y, z, width, height, depth) {
      boxes.push({ id, x, y, z, width, height, depth });
    },
    foot() {},
    panel() {},
    cyl() {},
    print() {},
  };
  hotel(group, group, group);
  const walls = boxes.filter((b) => b.id === "hotelStone" && b.height > 15);
  const rear = walls.find((b) => b.x === 0 && b.width >= site.court && b.z < -100);
  assert.ok(rear);
  assert.equal(rear.z - rear.depth / 2, -site.depth);
  for (const side of [-1, 1]) {
    const arms = walls.filter((b) => side * b.x - b.width / 2 === site.court / 2);
    // A continuous wall from the front shoulder down to the rear wing.
    for (let z = -20; z > rear.z + rear.depth / 2; z -= 0.5)
      assert.ok(arms.some((b) => Math.abs(b.z - z) <= b.depth / 2), "open courtyard at " + z);
  }
  const pools = boxes.filter((b) => b.id === "water");
  assert.equal(pools.length, 2);
  for (const pool of pools) {
    assert.equal(pool.x, 0);
    assert.ok(pool.width < site.court && pool.z - pool.depth / 2 > rear.z + rear.depth / 2);
  }
  assert.ok(site.pool[0] > site.court / 2 + site.wing);
  const glass = boxes.filter((b) => b.id === "guestGlass" && b.z > -2 && b.y > 7);
  const middle = glass.find((b) => Math.abs(b.x) < 0.01);
  assert.ok(glass.some((b) => b.x > 32 && middle.z - b.z > 3));
  assert.ok(glass.some((b) => b.x < -32 && middle.z - b.z > 3));
});

test("the full roof and water garden fit inside the cloud opening on desktop and phone", () => {
  for (const aspect of [390 / 844, 0.88, 1.65, 2.3]) {
    const pose = cameraAt(0.125, aspect);
    const camera = new PerspectiveCamera(pose[6], aspect, 0.1, 860);
    camera.position.fromArray(pose);
    camera.lookAt(...pose.slice(3, 6));
    camera.updateMatrixWorld();
    for (const sign of [-1, 1])
      for (const [x, y, z] of [[site.front / 2, 27, 0], [47, 28, -site.depth], [13, 4.5, -100]]) {
        const point = new Vector3(x * sign, y, z).project(camera);
        assert.ok(Math.max(Math.abs(point.x), Math.abs(point.y)) < 0.97);
      }
    const pool = new Vector3(0, 4.5, -100).project(camera);
    const rim = new Vector3(0, 27, -21).project(camera);
    assert.ok(pool.y > rim.y, "the front roof occludes the rear pool");
  }
});

test("the cloud opening frames a small hotel below centre before the approach levels out", () => {
  assert.equal(skyAt(0).title, 1);
  assert.equal(skyAt(TITLE_END).title, 0);
  assert.equal(skyAt(0.14).rail, 0);
  assert.equal(skyAt(SKY_END).rail, 1);
  for (const aspect of [0.46, 0.88, 1.65, 2.3]) {
    let width = 0;
    let height = 1;
    const camera = new PerspectiveCamera(60, aspect, 0.035, 550);
    for (let i = 60; i <= SKY_END * 1000; i++) {
      const pose = cameraAt(i / 1000, aspect);
      camera.position.fromArray(pose);
      camera.lookAt(...pose.slice(3, 6));
      camera.fov = pose[6];
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      const project = (x) => new Vector3(x, 12, -7).project(camera);
      const nextWidth = (project(61).x - project(-61).x) / 2;
      const centre = 0.5 - project(0).y / 2;
      if (i === 60) assert.ok(centre > 0.59 && nextWidth < 0.46);
      assert.ok(nextWidth > width && centre < height);
      assert.ok(Math.abs(project(0).x) < 0.01 && Math.abs(project(0).z) < 1);
      width = nextWidth;
      height = centre;
    }
    assert.ok(Math.abs(height - 0.5) < 0.025 && width > 0.5 && width < 0.98);
  }
});

test("the drone loses height and the projected facade grows as the rail slides in", () => {
  for (const [width, height, rail] of [
    [1918, 835, 310],
    [1366, 768, 232],
    [1024, 810, 203],
    [835, 1024, 203],
    [390, 844, 0],
  ]) {
    const camera = new PerspectiveCamera();
    let span = 0,
      altitude = Infinity;
    for (let i = 60; i <= 330; i++) {
      const p = i / 1000;
      const pose = cameraAt(p, lensAspect(width, height, rail));
      camera.position.fromArray(pose);
      camera.lookAt(...pose.slice(3, 6));
      camera.fov = pose[6];
      const slide = skyAt(p).rail * rail;
      camera.setViewOffset(width - slide, height, -slide, 0, width, height);
      camera.updateMatrixWorld();
      const frame = (x) => new Vector3(x, 12, -7).project(camera);
      const projected = (frame(61).x - frame(-61).x) / 2;
      assert.ok(Math.abs(frame(0).x - slide / width) < 1e-6);
      assert.ok(projected > span && pose[1] < altitude, "keep descending without a zoom reversal");
      if (span > 0) assert.ok(projected / span < 1.023, "bound the apparent speed");
      if (i === 120 && width === 1918)
        assert.ok(projected > 0.38, "keep the hotel legible on a wide display");
      span = projected;
      altitude = pose[1];
    }
  }
});

test("scrolling follows the page on a continuous reversible path at different refresh rates", () => {
  for (const hz of [24, 30, 60, 90, 120]) {
    let p = 0;
    for (const goal of [0.34, 0.255, DOOR, 0.867, 1, 0]) {
      for (let i = 0; i < hz * 4; i++) {
        const next = followScroll(p, goal, 1000 / hz);
        assert.ok(Math.abs(next - p) < 0.021);
        assert.ok(next >= Math.min(p, goal) && next <= Math.max(p, goal));
        p = next;
      }
      assert.equal(p, goal);
    }
  }
  assert.equal(followScroll(DOOR, DOOR, 600), DOOR);
  assert.ok(followScroll(0, DOOR, 800) < 0.021);
});

test("the camera stays on axis from the cloud deck through both doors", () => {
  for (const aspect of [0.4, 0.88, 1.4, 2.3]) {
    let previous;
    for (let frame = 60; frame <= 870; frame++) {
      const [x, y, z, tx, ty, tz] = cameraAt(frame / 1000, aspect);
      assert.equal(x, 0);
      assert.equal(tx, 0);
      const direction = new Vector3(tx - x, ty - y, tz - z).normalize();
      if (previous) {
        assert.ok(z < previous.z, "no backward lurch as the camera levels out");
        assert.ok(direction.angleTo(previous.direction) < 0.01, "no sudden change of aim");
      }
      if (z > 0 && z < 15) {
        const crossing = x + ((tx - x) * z) / (z - tz);
        assert.ok(Math.abs(crossing) < 0.1, "the sightline should meet the centre of the opening");
        assert.ok(y < 3 && Math.abs(x) < 0.7, "pass under the canopy between its piers");
      }
      previous = { z, direction };
    }
  }
});

test("the approach clears the entrance, side displays and planters in either direction", () => {
  for (const aspect of [0.46, 1.35, 2.1]) {
    for (let frame = 300; frame < 820; frame++) {
      const [x, y, z] = cameraAt(frame / 1000, aspect);
      if (z > 16 && z < 35 && y < 10.5) assert.ok(Math.abs(x) < 2.5, "clear the palms");
      if (z > 44 && z < 82 && y < 13) assert.ok(Math.abs(x) < 5.5, "stay over the drive");
      if (Math.abs(z) < 0.8) assert.ok(Math.abs(x) < 1 && y < 3);
      if (z < -23 && z > -30) assert.ok(Math.abs(x) < 2.4);
      if (z <= -30) assert.ok(Math.abs(x) < 1.45);
      for (const side of [-1, 1]) assert.ok(Math.hypot(x - side * 3.32, z + 15) > 1.88);
      assert.ok(Math.hypot(x - 3.31, z + 8.1) > 1.3);
    }
  }
  assert.equal(roomAngle(0.936, 7.2), 0.53);
  assert.ok(Math.abs(roomAngle(1, 7.2) - roomAngle(1, 7.2 - 2 * Math.PI)) < 1e-9);
});

test("all three demo plans have the advertised area, hinge clearance and centred entrance", () => {
  for (const [i, demo] of demoPlans.entries()) {
    const { outline, edges, items } = preparePlan(demo.room);
    const area =
      outline.reduce((sum, a, j) => {
        const b = outline[(j + 1) % outline.length];
        return sum + a.x * b.z - b.x * a.z;
      }, 0) / 2;
    assert.ok(Math.abs(area - [38, 38, 78][i]) < 0.001);
    const entry = edges.find((e) => e.entry);
    assert.ok(Math.abs(entry.length - 1.24) < 0.001 && Math.hypot(entry.x, entry.z) < 0.001);
    for (const item of items) assert.ok(Math.abs(item.x) > 0.61 || item.z < -1.3);
  }
});

test("door stays closed at login and the camera passes between the jambs without reversing into the lintel", () => {
  for (const demo of demoPlans)
    for (const aspect of [0.46, 1.4, 2.2]) {
      const plan = preparePlan(demo.room);
      assert.ok(cameraAt(DOOR, aspect, plan)[2] > -55);
      let prior = null;
      for (let i = 0; i <= 1000; i++) {
        const p = i / 1000,
          pose = cameraAt(p, aspect, plan);
        assert.ok(pose.every(Number.isFinite));
        if (p < DOOR) assert.ok(pose[2] > -55);
        if (Math.abs(pose[2] + 55) < 0.2 && pose[1] < 3)
          assert.ok(p > 0.85 && Math.abs(pose[0]) < 0.55 && pose[1] < 2.54);
        if (prior) assert.ok(Math.hypot(...pose.slice(0, 3).map((n, j) => n - prior[j])) < 1.6);
        prior = pose;
      }
    }
});

test("complete room remains visible through full rotation on portrait and landscape displays", () => {
  for (const demo of demoPlans)
    for (const aspect of [0.4, 0.72, 1.2, 1.74, 2.35]) {
      const plan = preparePlan(demo.room);
      for (let i = 0; i < 32; i++) {
        const pose = cameraAt(1, aspect, plan, (i * Math.PI) / 16);
        const camera = new PerspectiveCamera(pose[6], aspect, 0.035, 550);
        camera.position.fromArray(pose);
        camera.lookAt(...pose.slice(3, 6));
        camera.updateMatrixWorld();
        for (const { x, z } of plan.outline)
          for (const y of [0, plan.height]) {
            const pixel = new Vector3(x, y, z - 55).project(camera);
            assert.ok(Math.abs(pixel.x) < 0.91 && pixel.y < 0.89 && pixel.y > -0.74 && Math.abs(pixel.z) < 1);
          }
      }
    }
});
