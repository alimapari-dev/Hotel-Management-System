import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { NodeIO, Document } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { meshopt, weld } from "@gltf-transform/functions";
import { MeshoptEncoder } from "meshoptimizer";
await MeshoptEncoder.ready;
function model(wood) {
  const doc = new Document(),
    buffer = doc.createBuffer(),
    scene = doc.createScene();
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ "meshopt.encoder": MeshoptEncoder });
  const mat = {
    teak: wood,
    brass: "#c7a26b",
    cane: "#b5916d",
    linen: "#f7eee1",
    ivory: "#fffff7",
    olive: "#6e724a",
    basalt: "#333432",
    black: "#18201e",
    shade: "#ffe4ae",
  };
  let parts = {};
  function add(m, g, x, y, z, rx = 0, ry = 0, rz = 0) {
    g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);
    (parts[m] ??= []).push(g.index ? g.toNonIndexed() : g);
  }
  function pad(m, x, y, z, w, h, d, r = 0.025, ...rot) {
    let g = new RoundedBoxGeometry(w, h, d, 2, r);
    if (["ivory", "olive", "linen"].includes(m)) {
      let p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        let a = p.getX(i),
          b = p.getY(i),
          c = p.getZ(i);
        const wave = 0.006 * Math.sin(37 * a + Math.cos(c * 9)) * Math.sin(c * 8 + b * 3);
        p.setY(i, b + wave);
        p.setZ(i, c + wave * 0.65);
      }
    }
    add(m, g, x, y, z, ...rot);
  }
  function pipe(m, pts, r = 0.018) {
    add(
      m,
      new T.TubeGeometry(new T.CatmullRomCurve3(pts.map((v) => new T.Vector3(...v))), 28, r, 9, false),
      0,
      0,
      0,
    );
  }
  function turn(m, pts, x = 0, z = 0) {
    add(
      m,
      new T.LatheGeometry(
        pts.map((p) => new T.Vector2(...p)),
        36,
      ),
      x,
      0,
      z,
    );
  }
  function finish(name) {
    const mesh = doc.createMesh(name);
    for (const [key, gs] of Object.entries(parts)) {
      const color = new T.Color(mat[key]);
      const material = doc
        .createMaterial(key)
        .setBaseColorFactor([...color.toArray(), 1])
        .setRoughnessFactor(key === "pool" ? 0.08 : key === "pane" ? 0.14 : key === "brass" ? 0.32 : 0.79)
        .setMetallicFactor(key === "brass" ? 0.8 : key === "pool" ? 0.38 : key === "pane" ? 0.35 : 0)
        .setDoubleSided(true);
      if (key === "shade") material.setEmissiveFactor([0.8, 0.44, 0.15]);
      const g = mergeGeometries(gs);
      const prim = doc.createPrimitive().setMaterial(material);
      const p = g.attributes.position,
        colors = [];
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i),
          ao = 0.73 + 0.27 * Math.min(1, y * 2) + 0.05 * g.attributes.normal.getY(i);
        const tone = ao * (key === "teak" ? 0.95 + 0.04 * Math.sin(y * 350) : 1);
        colors.push(tone, tone, tone);
      }
      for (const [a, b, t] of [
        ["POSITION", "position", "VEC3"],
        ["NORMAL", "normal", "VEC3"],
        ["TEXCOORD_0", "uv", "VEC2"],
        ["COLOR_0", null, "VEC3"],
      ])
        prim.setAttribute(
          a,
          doc
            .createAccessor()
            .setType(t)
            .setArray(b ? g.attributes[b].array : new Float32Array(colors))
            .setBuffer(buffer),
        );
      mesh.addPrimitive(prim);
    }
    scene.addChild(doc.createNode(name).setMesh(mesh));
    parts = {};
  }

  return { mat, doc, io, add, pad, pipe, turn, finish };
}
async function furniture() {
  const { doc, io, add, pad, pipe, turn, finish } = model("#70402a");
  for (let i of [-1, 1]) {
    for (let j of [-1, 1])
      add(
        "teak",
        new T.CylinderGeometry(0.036, 0.021, 0.4, 12),
        0.337 * i,
        0.2,
        0.322 * j,
        -j * 0.16,
        0,
        i * 0.12,
      );
    pad("cane", 0.34 * i, 0.444, 0, 0.035, 0.213, 0.628, 0.018);
    pipe(
      "teak",
      [
        [0.32 * i, 0.29, 0.306],
        [0.35 * i, 0.52, 0.29],
        [0.35 * i, 0.55, 0],
        [0.32 * i, 0.64, -0.31],
        [0.24 * i, 0.667, -0.34],
      ],
      0.035,
    );
  }
  pad("teak", 0, 0.277, 0, 0.731, 0.08, 0.699, 0.04);
  pad("linen", 0, 0.389, 0, 0.671, 0.167, 0.703, 0.079);
  pad("ivory", 0, 0.596, -0.28, 0.651, 0.47, 0.183, 0.078, -0.17);
  pad("olive", 0, 0.543, -0.119, 0.406, 0.222, 0.146, 0.067, -0.22);
  finish("Cane");
  for (let twin of [false, true]) {
    const w = twin ? 0.91 : 1.72;
    pad("teak", 0, 0.19, 0, w, 0.24, 2, 0.06);
    pad("teak", 0, 0.65, -0.98, w + 0.07, 1.21, 0.088, 0.035);
    pad("cane", 0, 0.737, -0.925, w - 0.047, 0.92, 0.083, 0.04);
    pad("linen", 0, 0.39, 0, w, 0.25, 1.96, 0.09);
    pad("ivory", 0, 0.535, 0.154, w + 0.09, 0.197, 1.71, 0.095);
    pad("linen", 0, 0.638, -0.532, w + 0.093, 0.08, 0.29, 0.036);
    pad("olive", 0, 0.636, 0.608, w + 0.103, 0.077, 0.436, 0.033);
    for (const z of [0.437, 0.483, 0.734, 0.778]) pad("cane", 0, 0.676, z, w + 0.074, 0.01, 0.01, 0.004);
    for (const x of twin ? [0] : [-0.412, 0.412]) {
      pad("ivory", x, 0.729, -0.738, 0.766, 0.453, 0.257, 0.115, -0.35);
      pad("linen", x, 0.739, -0.525, 0.698, 0.204, 0.438, 0.094, 0.3);
      pad("olive", x, 0.79, -0.32, 0.353, 0.313, 0.141, 0.067, -0.32);
    }
    finish(twin ? "Twin" : "King");
  }
  turn("teak", [
    [0, 0.005],
    [0.247, 0.005],
    [0.249, 0.03],
    [0.107, 0.08],
    [0.071, 0.322],
    [0.288, 0.367],
    [0.291, 0.399],
    [0, 0.399],
  ]);
  turn("brass", [
    [0.248, 0.006],
    [0.248, 0.018],
    [0.252, 0.021],
    [0.253, 0.01],
  ]);
  turn("cane", [
    [0, 0.4],
    [0.069, 0.4],
    [0.093, 0.5],
    [0.087, 0.53],
    [0.042, 0.542],
    [0.038, 0.62],
    [0.03, 0.62],
    [0, 0.6],
  ]);
  for (let i = 0; i < 13; i++) {
    let a = i * 2.4,
      x = Math.cos(a) * 0.172,
      z = Math.sin(a) * 0.172;
    pipe(
      "olive",
      [
        [0, 0.59, 0],
        [x * 0.25, 0.72, z * 0.25],
        [x, 0.807 + 0.05 * Math.sin(a), z],
      ],
      0.004,
    );
    const g = new T.SphereGeometry(1, 12, 8).scale(0.033, 0.094, 0.01);
    add("olive", g, x, 0.807 + 0.05 * Math.sin(a), z, 0, -a, -0.86);
  }
  finish("Table");
  turn("brass", [
    [0, 0.005],
    [0.17, 0.005],
    [0.173, 0.032],
    [0.017, 0.051],
    [0.016, 1.235],
    [0, 1.24],
  ]);
  turn("shade", [
    [0.245, 1.13],
    [0.174, 1.461],
    [0.008, 1.461],
  ]);
  for (let i = 0; i < 32; i++) {
    let a = (i * Math.PI) / 16;
    add(
      "cane",
      new T.CylinderGeometry(0.003, 0.003, 0.337, 6),
      0.21 * Math.sin(a),
      1.297,
      0.21 * Math.cos(a),
      -0.21,
      a,
    );
  }
  finish("Lamp");
  await doc.transform(weld(), meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  await io.write("client/public/assets/hotel/furniture.glb", doc);
}
async function courtyard() {
  const { mat, doc, io, add, pad, finish } = model("#a6744e");
  Object.assign(mat, {
    fen: "#778852",
    pool: "#167775",
    lawn: "#565e34",
    soil: "#343b29",
    granite: "#53524c",
    rock: "#6b695e",
    leaf: "#2e4d2c",
    light: "#a6a258",
    pane: "#485750",
  });
  let seed = 34;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function block(m, x, y, z, w, h, d, r = 0) {
    add(m, new T.BoxGeometry(w, h, d), x, y, z, 0, r);
  }
  function tree(x, z, k, base = 0) {
    add("teak", new T.CylinderGeometry(0.06 * k, 0.14 * k, 1.9 * k, 7), x, base + k, z);
    for (let i = 0; i < 12; i++) {
      const a = i * 2.4,
        f = random();
      const g = new T.IcosahedronGeometry(k * (0.38 + 0.31 * random()), 0).scale(1, 0.76, 1);
      add(
        i % 3 === 0 ? "leaf" : i % 3 === 1 ? "fen" : "lawn",
        g,
        x + Math.sin(a) * k * 0.73 * f,
        base + k * (2.6 - f * 0.9),
        z + Math.cos(a) * k * 0.74 * f,
        a,
        a,
        0,
      );
    }
  }
  function gabion(x, z, w, h, d) {
    block("basalt", x, h / 2, z, w, h, d);
    const nx = Math.ceil(w / 0.35),
      ny = Math.ceil(h / 0.23);
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < ny; j++) {
        block(
          ["granite", "basalt", "rock"][Math.floor(random() * 3)],
          x - w / 2 + ((i + 0.5) * w) / nx,
          ((j + 0.5) * h) / ny,
          z + d / 2,
          w / nx - 0.01,
          h / ny - 0.01,
          0.03 + random() * 0.045,
        );
      }
  }
  for (let i = 0; i < 4; i++) pad("basalt", 0, -0.28 - i * 0.29, 0, 26 - i, 0.43, 17.6 - i, 0.21);
  block("lawn", 0, -0.04, 0, 25.7, 0.11, 17.31);
  for (let i = 0; i < 5; i++)
    block("rock", 0, 0.08 + i * 0.12, -2 - i * 0.3, 21 - i * 0.5, 0.16, 10 - i * 0.7);
  block("teak", 0, 0.82, -3.4, 19, 0.2, 6.7);
  for (let s of [-1, 1]) {
    const cx = s * 5.8;
    for (let i = -2; i <= 2; i++) {
      gabion(cx + i * 1.77, -2.35, 0.48, 3, 3.64);
      if (i !== 2) {
        block("pane", cx + i * 1.77 + 0.85, 1.88, -2.02, 1.4, 2.1, 0.12);
        block("shade", cx + i * 1.77 + 0.85, 2.8, -1.88, 1.4, 0.038, 0.04);
      }
    }
    for (let level of [0, 1]) {
      const y = 3 + level * 2.05;
      block("granite", cx, y, -2.87, 8.8, 0.2, 6.8);
      block("pane", cx, y + 1, -3.43, 8.38, 2, 4.82);
      for (let i = 0; i < 67; i++) {
        const x = cx - 4.22 + i * 0.128;
        if (i % 16 < 10) block("teak", x, y + 1, 0.41, 0.056, 1.93, 0.22, 0.51);
        else block("black", x, y + 0.41, 0.38, 0.026, 0.72, 0.03);
        if (i % 8 === 0) block("shade", x, y + 1.45, -0.97, 0.39, 0.57, 0.02);
      }
      for (let i = 0; i < 48; i++)
        for (let dir of [-1, 1])
          block("teak", cx + dir * 4.24, y + 1, -5.9 + i * 0.132, 0.16, 1.9, 0.05, -0.35);
      block("brass", cx, y + 0.76, 0.34, 8.57, 0.04, 0.05);
    }
    block("basalt", cx, 7.15, -2.87, 9.05, 0.25, 7);
    block("lawn", cx, 7.31, -2.87, 8.4, 0.09, 6.36);
    for (let i = 0; i < 18; i++)
      tree(cx + random() * 7.97 - 4, random() * 5.9 - 5.8, 0.15 + random() * 0.26, 7.29);
  }
  for (let i = 0; i < 2; i++) block("rock", 0, 3.08 + i * 2, -4.6, 3.4, 0.17, 2.1);
  for (let i = 0; i < 30; i++) block("teak", -1.47 + i * 0.1, 4.4, -3.55, 0.043, 3.2, 0.11);
  for (let i = 0; i < 9; i++) {
    block("granite", 0, 0.08 * i, 0.39 - i * 0.27, 3.19, 0.11, 0.3);
  }
  for (let i = 0; i < 4; i++) {
    block("rock", -0.62, 0.09 + i * 0.073, 4.84, 10.4 - i * 0.59, 0.124, 5.45 - i * 0.56);
  }
  block("pool", -0.62, 0.396, 4.84, 8.08, 0.086, 3.14);
  for (let i = 0; i < 75; i++) {
    let x = random() * 24 - 12,
      z = random() * 16 - 8;
    if (Math.abs(x) > 10.5 || (z > 1.8 && Math.abs(x) > 5.9)) tree(x, z, 0.52 + random() * 0.93);
  }
  tree(0.3, -1.15, 1.76);
  for (let s of [-1, 1])
    for (let i = 0; i < 9; i++) {
      block("basalt", s * 5.3, 0.32, 2.42 + i * 0.61, 0.28, 0.52, 0.28);
      block("shade", s * 5.3, 0.658, 2.42 + i * 0.61, 0.2, 0.22, 0.2);
    }
  for (let i = 0; i < 70; i++) {
    const s = i % 2 ? 1 : -1;
    tree(s * (2 + random() * 7.9), 0.55 + random() * 0.59, 0.11 + random() * 0.22, 0.34);
  }
  finish("Courtyard");
  await doc.transform(weld(), meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  await io.write("client/public/assets/hotel/courtyard.glb", doc);
}
await furniture();
await courtyard();
