// Run from the repository root. The reference images are original concept materials.
// --proof renders a contact sheet, otherwise specify shared or any category to rebuild a reel.
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { raster } from "./project.mjs";
import { enclosure, categories, roomCamera, roomSet } from "../../src/components/guest/walkSet.js";
import { endFrame, branchFrame } from "../../src/components/guest/walkManifest.js";
const sharp = createRequire(new URL("../../../server/package.json", import.meta.url))("sharp");
const root = "client/public/assets/hotel/walk/";
const proof = process.argv.includes("--proof");
const image = async (name) => {
  const path = categories.includes(name) ? root + "materials/" : "client/tools/guest/scenery/";
  const { data, info } = await sharp(path + name + ".webp")
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { ...info, data };
};
const [arrival, lobby, hall, bath] = await Promise.all(["arrival", "court", "door", "bath"].map(image));
const clamp = (x) => Math.min(1, Math.max(0, x));
const ease = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x));
const rect = (points, [l = 0, t = 0, r = 1, b = 1] = []) => ({
  vertices: points.map((p, i) => [...p, i === 0 || i === 3 ? l : r, i < 2 ? t : b]),
  indices: [0, 1, 2, 0, 2, 3],
});
function extend(mesh, room = false) {
  // Carry surfaces around the near corners to the entrance, so a camera can enter from behind the projection origin.
  const edge = [[], [], [], []];
  mesh.vertices.forEach(([x, y, z, u, v], i) => {
    if (u === 0) edge[0].push(i);
    if (v === 0) edge[1].push(i);
    if (u === 1) edge[2].push(i);
    if (v === 1) edge[3].push(i);
  });
  for (const side of edge) {
    let prev;
    for (const i of side) {
      const [x, y, z, u, v] = mesh.vertices[i],
        n = mesh.vertices.length;
      const du = u === 0 ? 0.081 : u === 1 ? -0.072 : 0,
        dv = v === 0 ? 0.055 : v === 1 ? -0.064 : 0;
      mesh.vertices.push([
        x,
        room && v === 0 ? -0.35 / 1.48 : room && v === 1 ? 0.329 / 1.48 : y,
        room ? 0 : -0.004,
        u + du,
        v + dv,
      ]);
      if (prev !== undefined) mesh.indices.push(prev, i, n, n, n - 1, prev);
      prev = i;
    }
  }
  return mesh;
}
const scene = (vanish, back, opening, relief) =>
  extend(enclosure({ width: 1672, height: 941, vanish, back, opening, relief }));
const facade = scene([810, 623], [140, 150, 1560, 675], [759, 583, 855, 671], (u, v, d) => {
  // Cantilevered upper floor, facade and entrance recess. Preserve vertical lines across the screens.
  const fin = 0.91 + 0.05 * ease((0.26 - u) * 14) + 0.08 * ease((u - 0.54) * 22);
  const inset = ease((v - 0.55) * 29) * ease((u - 0.414) * 28) * ease((0.549 - u) * 28);
  // Canopy and planting recede along the approach. Keep each post at uniform depth.
  const courtyard = fin + (1 - fin) * inset;
  const canopy = ease((v - Math.max(0.51, 0.908 - 0.477 * u)) * 60) * ease((u - 0.527) * 12);
  const postDepth = 1 / (1 + Math.max(0, u - 0.535) * 9);
  const wall = courtyard * (1 - canopy) + postDepth * canopy;
  return Math.min(d, wall);
});
const court = scene([835, 460], [635, 364, 1022, 547], [783, 368, 887, 544]);
const corridor = scene([840, 445], [505, 96, 1260, 755], [687, 171, 993, 755]);
const local = (cam, origin, scale) => ({
  ...cam,
  x: cam.x / scale,
  y: cam.y / scale,
  z: (cam.z - origin) / scale,
});
// A continuous camera track. Units are normalized to the distance between lobby and front door.
const lobbyScale = 0.6,
  hallStart = 1 + lobbyScale,
  hallScale = 0.18,
  hinge = hallStart + hallScale;
const bedroom = hinge + hallScale * 0.81,
  roomScale = hallScale * 1.48;
function pose(p) {
  if (p < 0.25) {
    const t = p / 0.25,
      k = t * t * (2.78 - 1.78 * t);
    return {
      x: -0.013 * Math.sin(t * Math.PI) ** 2,
      y: -0.007 * Math.sin(t * Math.PI),
      z: k,
      yaw: 0.026 * (1 - t) + 0.03 * Math.sin(t * Math.PI) ** 2,
      pitch: -0.162 * (1 - ease(t * 1.6)),
      lens: 1.08,
    };
  }
  if (p < 0.4) {
    const t = (p - 0.25) / 0.15,
      k = t + 0.085 * Math.sin(Math.PI * t);
    return {
      x: lobbyScale * 0.033 * Math.sin(t * Math.PI) ** 2,
      y: 0,
      z: 1 + k * lobbyScale,
      yaw: -0.18 * Math.sin(Math.PI * t) ** 2,
      lens: 1.08,
    };
  }
  if (p < 0.6) {
    const t = (p - 0.4) / 0.2;
    return {
      x: -hallScale * 0.05 * Math.sin(Math.PI * t) ** 2,
      y: 0,
      z: hallStart + hallScale * 0.43 * t,
      yaw: 0.096 * Math.sin(Math.PI * t) ** 2,
      lens: 1.08,
    };
  }
  if (p < 0.7) {
    const t = (p - 0.6) / 0.1;
    return {
      x: hallScale * 0.028 * ease(t),
      y: 0,
      z: hallStart + hallScale * (0.43 + 0.57 * (0.32 * t + 0.68 * t * t)),
      yaw: -0.028 * ease(t),
      lens: 1.08,
    };
  }
  if (p < 0.85) {
    const t = (p - 0.7) / 0.15;
    return {
      x: hallScale * 0.028 * (1 - t),
      y: 0,
      z: hinge + (bedroom - hinge) * (1 - (1 - t) ** 1.5),
      yaw: -0.028 * (1 - t) + 0.29 * Math.sin(t * Math.PI) ** 2,
      lens: 1.08,
    };
  }
  const c = roomCamera((p - 0.85) / 0.15);
  return { ...c, x: c.x * roomScale, y: c.y * roomScale, z: bedroom + c.z * roomScale };
}
function frame(p, material, mesh) {
  const w = proof ? 640 : 1280,
    h = (w * 9) / 16;
  const { draw, rgb, coverage } = raster(w, h);
  const cam = pose(p);
  const doorCam = local(cam, hallStart, hallScale);
  if (p < 0.25) draw(arrival, facade, cam);
  if (p < 0.4) {
    const at = local(cam, 1, lobbyScale);
    draw(lobby, court, at);
    // A sliding timber screen masks the unverified connection to the guest wing.
    const open = ease((p - 0.285) / 0.065);
    const gap = open * 0.057;
    for (const side of [-1, 1]) {
      const x = side * gap,
        r = side * (gap + 0.056);
      if (open < 1)
        draw(
          lobby,
          rect(
            [
              [x, -0.098, 1],
              [r, -0.098, 1],
              [r, 0.09, 1],
              [x, 0.09, 1],
            ],
            [0.536, 0.403, 0.582, 0.567],
          ),
          at,
          0.76,
        );
    }
  }
  if (p > 0.285 && p < 0.7) draw(hall, corridor, doorCam);
  const swing = ease((p - 0.565) / 0.112);
  if (p > 0.285 && p < 0.83) {
    const angle = 1.56 * swing;
    const x = -153 / 941,
      z = 1,
      r = x + (306 / 941) * Math.cos(angle),
      s = z + (306 / 941) * Math.sin(angle);
    const top = -274 / 941,
      base = 310 / 941;
    draw(
      hall,
      rect(
        [
          [x, top, z],
          [r, top, s],
          [r, base, s],
          [x, base, z],
        ],
        [687 / 1672, 171 / 941, 993 / 1672, 755 / 941],
      ),
      doorCam,
      1 - swing * 0.3,
    );
    const ex = r - 0.014 * Math.sin(angle),
      ez = s + 0.014 * Math.cos(angle);
    draw(
      hall,
      rect(
        [
          [r, top, s],
          [ex, top, ez],
          [ex, base, ez],
          [r, base, s],
        ],
        [0.48, 0.19, 0.49, 0.79],
      ),
      doorCam,
      0.48,
    );
  }
  if (p > 0.565) {
    if (p < 0.85) {
      const a = 1,
        b = 1.81,
        l = -0.248,
        r = 0.248,
        t = -0.35,
        f = 0.329;
      const wood = [0.413, 0.185, 0.546, 0.8];
      const surface = (points, uv, light = 1) => draw(hall, rect(points, uv), doorCam, light);
      surface(
        [
          [l, t, a],
          [l, t, 1.81],
          [l, f, 1.81],
          [l, f, a],
        ],
        wood,
        0.57,
      );
      surface(
        [
          [r, t, 1.81],
          [r, t, a],
          [r, f, a],
          [r, f, 1.81],
        ],
        wood,
        0.8,
      );
      surface(
        [
          [l, f, b],
          [r, f, b],
          [r, f, a],
          [l, f, a],
        ],
        [0.313, 0.812, 0.701, 0.995],
        0.7,
      );
      surface(
        [
          [l, t, b],
          [r, t, b],
          [r, t, a],
          [l, t, a],
        ],
        [0.32, 0, 0.68, 0.098],
        0.78,
      );
      draw(
        bath,
        rect(
          [
            [r - 0.001, t, 1.77],
            [r - 0.001, t, 1.03],
            [r - 0.001, f, 1.03],
            [r - 0.001, f, 1.77],
          ],
          [0.15, 0, 0.91, 1],
        ),
        doorCam,
        0.93,
      );
      for (let i = -1; i <= 1; i += 2) {
        for (const [z, u] of [
          [1, 0.028],
          [1.76, 0.05],
        ]) {
          const x = i * (z === 1 ? 0.163 : 0.235);
          surface(
            [
              [x, t, z],
              [x, t, z + u],
              [x, f, z + u],
              [x, f, z],
            ],
            wood,
            0.43,
          );
        }
      }
    }
    draw(material, mesh, local(cam, bedroom, roomScale), 0.82 + 0.18 * ease((p - 0.565) / 0.12));
  }
  {
    const holes = coverage();
    if (holes > 4) console.log("Uncovered", p, holes);
  }
  return sharp(rgb, { raw: { width: w, height: h, channels: 3 } });
}
const argumentsList = process.argv.slice(2);
const reels = argumentsList.length ? argumentsList : ["shared", ...categories];
for (const id of reels) {
  const category = proof ? "superior-king" : id;
  const material = id === "shared" ? null : await image(category);
  const mesh = extend(roomSet(category), true);
  if (proof) {
    await mkdir("client/node_modules/.guest-check", { recursive: true });
    const frames = [
      0, 0.075, 0.15, 0.185, 0.21, 0.23, 0.25, 0.28, 0.32, 0.36, 0.38, 0.395, 0.4, 0.5, 0.56, 0.605, 0.625,
      0.65, 0.69, 0.72, 0.755, 0.795, 0.84, 0.9, 1,
    ];
    const tiles = [];
    for (const [i, p] of frames.entries())
      tiles.push({
        left: (i % 4) * 384,
        top: Math.floor(i / 4) * 216,
        input: await frame(p, material, mesh).resize(384).png().toBuffer(),
      });
    await sharp({ create: { width: 1536, height: 1512, channels: 3, background: "black" } })
      .composite(tiles)
      .jpeg({ quality: 90 })
      .toFile("client/node_modules/.guest-check/proof.jpg");
    break;
  }
  for (const size of ["wide", "compact"]) await mkdir(root + id + "/" + size, { recursive: true });
  console.time(id);
  for (
    let index = id === "shared" ? 0 : branchFrame;
    index <= (id === "shared" ? branchFrame - 1 : endFrame);
    index++
  ) {
    const f = frame(index / endFrame, material, mesh);
    const name = "/" + String(index).padStart(4, "0") + ".webp";
    await Promise.all([
      f
        .clone()
        .webp({ quality: 84, effort: 2 })
        .toFile(root + id + "/wide" + name),
      f
        .resize(768, 432)
        .webp({ quality: 79, effort: 2 })
        .toFile(root + id + "/compact" + name),
    ]);
  }
  console.timeEnd(id);
}
