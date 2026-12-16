import { greenery } from "./studio.js";

// The suite partitions and dressing details are confined to the three authored demos.
// All other rooms retain the saved polygon and inventory without decoration guesses.
export function furnish(kit, plan, chair) {
  const { left: L, back: B, width: W, height: H, key } = plan;
  const g = kit.group(),
    cap = kit.group(),
    roof = kit.group(),
    outdoors = kit.group();
  const { box, round, cyl, panel, foot } = g;
  kit.m.city.transparent = true;
  kit.m.city.depthWrite = false;
  const perimeter = [];
  for (const edge of plan.edges) {
    const { x, z, angle, length, type, entry } = edge;
    if (entry && length < 1.3) continue;
    const layer = kit.group();
    function span(id, u, y, w, h, d, v = 0) {
      layer.box(
        id,
        x + u * Math.cos(angle) + v * Math.sin(angle),
        y,
        z - u * Math.sin(angle) + v * Math.cos(angle),
        w,
        h,
        d,
        angle,
      );
    }
    if (entry) {
      for (const s of [-1, 1]) span("cream", (s * (length + 1.24)) / 4, H / 2, (length - 1.24) / 2, H, 0.12);
    } else if (type === "window") {
      span("clear", 0, H * 0.5, length, H, 0.05);
      span("bronze", 0, 0.12, length, 0.24, 0.16);
      span("oak", 0, H - 0.18, length, 0.36, 0.19);
      const panes = Math.ceil(length / 2.3);
      for (let i = 0; i <= panes; i++) span("iron", length * (i / panes - 0.5), H / 2, 0.045, H, 0.09);
      for (let j = 0; j < 8; j++)
        for (const s of [-1, 1])
          span(
            j % 2 ? "sand" : "cream",
            s * (length / 2 - 0.05 - j * 0.073),
            H * 0.48,
            0.09,
            H * 0.95,
            0.17,
            0.12 + (j % 2) * 0.046,
          );
    } else {
      span("cream", 0, H / 2, length + 0.025, H, 0.115);
      span("oak", 0, 0.066, length, 0.132, 0.135);
      span("oak", 0, H - 0.016, length, 0.047, 0.144);
      if (key && length > 3.5 && Math.abs(Math.sin(angle)) > 0.95) {
        const inward = x < plan.cx ? 1 : -1;
        const side = inward * Math.sign(Math.sin(angle));
        span("metal", 0, H - 0.17, length, 0.034, 0.143);
        span("bronze", 0, 0.25, length, 0.012, 0.14);
        const u = (B + 2.13 - z) / -Math.sin(angle);
        span("oak", u, 2.03, 1.87, 0.82, 0.054, side * 0.088);
        span("metal", u, 2.03, 1.78, 0.73, 0.033, side * 0.123);
        span("mural", u, 2.03, 1.72, 0.67, 0.02, side * 0.146);
      }
    }
    perimeter.push({ layer: layer.finish(), x: x - plan.cx, z: z - plan.cz });
  }
  for (const edge of plan.edges) {
    box("coffee", edge.x, -0.13, edge.z, edge.length + 0.042, 0.26, 0.13, edge.angle);
    box("metal", edge.x, -0.063, edge.z, edge.length + 0.045, 0.018, 0.143, edge.angle);
  }
  foot(plan.cx, plan.cz, W * 1.75, plan.depth * 1.62, -0.28);
  for (const item of plan.items) {
    const { x, z, ry, type } = item;
    if (type === "bed") {
      const w = key === "twin" ? 1.15 : 2.06;
      foot(x, z, w * 1.65, 3.66);
      if (!key) continue;
      box("oak", x - Math.sin(ry) * 1.021, 0.75, z - Math.cos(ry) * 1.021, w + 0.55, 1.47, 0.09, ry);
      for (const s of [-1, 1]) {
        const tx = x - Math.sin(ry) * 0.72,
          tz = z + s * (w * 0.5 + 0.17);
        box("oak", tx, 0.48, tz, 0.52, 0.13, 0.42);
        box("metal", tx, 0.63, tz, 0.19, 0.05, 0.19);
        cyl("bronze", tx, 0.89, tz, 0.04, 0.54, 0.04);
        cyl("shade", tx, 1.13, tz, 0.31, 0.26, 0.31);
        panel("light", tx, 1.14, tz, 0.95, 1.17, ry);
      }
    }
    if (type === "washroom unit" && key) {
      box("onyx", x, 0.84, z, 1.1, 0.085, 0.63);
      box("glow", x, 1.6, z + 0.261, 1.03, 1.2, 0.058);
      box("glass", x, 1.6, z + 0.21, 0.958, 1.125, 0.055);
    }
    if (type === "wardrobe" || type === "minibar") foot(x, z, 1.46, 1.71);
    if (key && type === "minibar") {
      box("onyx", x, 0.84, z, 0.5, 0.05, 0.94);
      box("metal", x, 0.877, z, 0.29, 0.028, 0.44);
      for (const s of [-1, 1]) {
        cyl("ivory", x, 0.97, z + 0.096 * s, 0.103, 0.164, 0.103);
        cyl("coffee", x, 1.053, z + 0.096 * s, 0.084, 0.006, 0.084);
      }
    }
    if (key && type === "TV") {
      const direction = Math.sin(ry);
      box("oak", x + direction * 0.12, 0.21, z, 0.53, 0.39, 1.96);
      box("onyx", x + direction * 0.14, 0.426, z, 0.56, 0.044, 1.98);
      for (let i = 0; i < 3; i++)
        box(
          i === 1 ? "clay" : "sand",
          x + direction * 0.17,
          0.47 + i * 0.048,
          z + 0.7,
          0.21,
          0.04,
          0.31,
          i * 0.075,
        );
    }
  }
  if (key) {
    const suite = key === "suite",
      twin = key === "twin",
      D = plan.depth;
    roof.box("cream", plan.cx, H + 0.03, plan.cz, W, 0.12, D);
    roof.box("glow", plan.cx, H - 0.046, plan.cz, W - 0.35, 0.045, D - 0.35);
    roof.box("linen", plan.cx, H - 0.088, plan.cz, W - 0.57, 0.07, D - 0.57);
    outdoors.panel("city", plan.cx, 1.12, B - 2, W * 2.4, 7.1);
    if (suite) outdoors.panel("city", L + 12, 1.12, plan.cz, 17, 7.1, -Math.PI / 2);
    const bx = L + (suite ? 1.49 : twin ? 4.07 : 1.23),
      bz = B + (suite ? 5.29 : twin ? 5.23 : 6.17);
    const bw = suite ? 2.96 : twin ? 2.61 : 2.43,
      bd = suite ? 2.16 : twin ? 2.26 : 2.78;
    box("stone", bx, 0.022, bz, bw, 0.04, bd);
    cap.box("stone", bx, 1.21, bz - bd * 0.5, bw, 2.42, 0.1);
    cap.box("metal", bx, 2.42, bz - bd * 0.5, bw, 0.035, 0.11);
    const ac = plan.items.find((item) => item.type === "AC");
    if (ac) roof.box("oak", ac.x, 2.59, ac.z, 0.99, 0.79, 0.34);
    cap.box("clear", bx + (twin ? -1 : 1) * bw * 0.5, 1.24, bz + 0.49, 0.088, 2.5, bd - 0.99);
    cap.box("bronze", bx + (twin ? -1 : 1) * bw * 0.5, 1.24, bz - bd * 0.5 + 1, 0.06, 2.48, 0.06);
    const tx = bx + (twin ? -0.63 : 0.6);
    round("ivory", tx, 0.33, bz, 0.91, 0.59, 1.65);
    round("fog", tx, 0.611, bz, 0.71, 0.065, 1.41);
    cyl("metal", tx + 0.24, 0.74, bz - 0.69, 0.061, 0.37, 0.061);
    box("metal", tx + 0.18, 0.916, bz - 0.69, 0.17, 0.035, 0.055);
    box("rug", L + (twin ? 3.55 : 1.85), 0.015, B + (suite ? 2.05 : 2.35), 3.2, 0.024, suite ? 3.3 : 3.6);
    const seatX = L + (twin ? 1.12 : suite ? 3.37 : 3.84);
    armchair(g, chair, seatX, B + 0.93, twin ? 0.54 : -0.54);
    table(g, seatX - 0.85, B + 1.08, 0.56);
    if (suite) {
      box("oak", L + 4.64, 1.34, B + 1.38, 0.13, 2.68, 2.76);
      box("oak", L + 4.64, 1.34, B + 5.28, 0.13, 2.68, 2.48);
      box("mural", L + 4.71, 1.64, B + 1.38, 0.023, 1.58, 2.13);
      box("rug", L + 7.64, 0.012, B + 2.57, 4.12, 0.02, 3.87);
      const x = L + 8.98,
        z = B + 2.46;
      foot(x, z, 2.57, 4.25);
      round("sand", x, 0.28, z, 1, 0.48, 3.06);
      round("cream", x + 0.42, 0.65, z, 0.29, 0.95, 3.16);
      for (let i = -1; i <= 1; i++) {
        round("linen", x - 0.08, 0.56, z + i * 0.91, 0.79, 0.19, 0.87);
        round(i ? "clay" : "ochre", x + 0.16, 0.87, z + i * 0.91, 0.28, 0.57, 0.66, 0, 0, -0.21);
      }
      for (let s of [-1, 1]) round("cream", x, 0.55, z + 1.46 * s, 1.07, 0.67, 0.22);
      armchair(g, chair, L + 6.12, B + 1.14, 0.76);
      armchair(g, chair, L + 6.12, B + 3.62, 2.25);
      table(g, L + 7.28, B + 2.43, 1.16);
      greenery(g, L + 9.31, 0, B + 4.98, 1.51);
      round("oak", L + 8.12, 0.78, B + 6.39, 1.37, 0.1, 2.03);
      cyl("bronze", L + 8.12, 0.39, B + 6.39, 0.49, 0.81, 0.49);
      for (const s of [-1, 1])
        for (let i of [-1, 1]) {
          const dx = L + 8.12 + s * 0.88,
            dz = B + 6.39 + i * 0.53;
          round("clay", dx, 0.43, dz, 0.53, 0.16, 0.53);
          round("velvet", dx + s * 0.21, 0.62, dz, 0.11, 0.72, 0.54);
          for (const k of [-1, 1]) cyl("bronze", dx + k * 0.16, 0.22, dz, 0.05, 0.47, 0.075);
          cyl("ivory", dx - s * 0.49, 0.846, dz, 0.31, 0.03, 0.31);
        }
    }
  }
  return { base: g.finish(), cut: cap.finish(), roof: roof.finish(), outside: outdoors.finish(), perimeter };
}
function table(g, x, z, w) {
  g.foot(x, z, w * 1.65, w * 1.65);
  g.cyl("metal", x, 0.24, z, w * 0.48, 0.49, w * 0.48);
  g.cyl("marble", x, 0.51, z, w, 0.068, w);
  g.cyl("cream", x, 0.65, z, 0.13, 0.21, 0.13);
  greenery(g, x, 0.75, z, 0.29);
}
function armchair(g, chair, x, z, angle) {
  g.foot(x, z, 1.54, 1.52);
  const seat = chair.clone();
  seat.position.set(x, 0.015, z);
  seat.rotation.y = angle;
  seat.traverse((o) => {
    if (o.isMesh) o.castShadow = o.receiveShadow = true;
  });
  g.root.add(seat);
}
