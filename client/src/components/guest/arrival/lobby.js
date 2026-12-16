import { greenery } from "./studio.js";

function flowers(g, x, y, z, scale, spin) {
  // Offset the stems and fan out the sprays for parallax during the approach.
  for (let i = 0; i < 3; i++) {
    const angle = spin + i * 2.4;
    const h = scale * (1 - 0.126 * i);
    g.panel(
      "orchid",
      x + Math.sin(angle) * scale * 0.21,
      y + 0.449 * h,
      z + Math.cos(angle) * scale * 0.21,
      h,
      h,
      angle + 0.43,
      0.13,
    );
  }
}

export function lobby(studio) {
  const g = studio.group(),
    { box, panel, round, cyl, foot } = g;
  box("polished", 0, -0.063, -15, 30, 0.12, 30);
  box("oak", 0, 6.35, -15, 30, 0.24, 30);
  // Warm central soffit flanked by two continuous, recessed light coves.
  // Longitudinal lines guide the eye towards the lower lobby gallery.
  box("teak", 0, 5.99, -15, 5.1, 0.22, 30);
  for (const side of [-1, 1]) {
    box("glow", side * 3.24, 6.14, -15, 1.49, 0.056, 30);
    box("cream", side * 3.49, 6.04, -15, 1.08, 0.17, 30);
    box("cream", side * 9.16, 5.97, -15, 10.25, 0.22, 30);
    box("oak", side * 8.76, 5.85, -15, 7.62, 0.15, 30);
    for (const x of [2.48, 4.04, 4.88, 12.61]) box("metal", side * x, 5.86, -15, 0.033, 0.062, 30);
    for (let i = 0; i < 12; i++) {
      const z = -1.25 - i * 2.5;
      for (const x of [1.62, 6.22, 10.7]) {
        const y = x < 2 ? 5.87 : 5.77;
        cyl("pewter", side * x, y, z, 0.215, 0.041, 0.215);
        cyl("glow", side * x, y - 0.023, z, 0.14, 0.012, 0.14);
      }
    }
  }
  for (const s of [-1, 1]) {
    box("stone", s * 14.6, 3, -15, 0.55, 6, 30);
    box("marble", s * 3.65, 0.003, -15, 0.29, 0.013, 30);
    box("bronze", s * 3.37, 0.003, -15, 0.045, 0.013, 30);
    box("metal", s * 3.89, 0.003, -15, 0.055, 0.013, 30);
    for (let j = 0; j < 5; j++) {
      const z = -3 - j * 6,
        x = s * 5.15;
      box("sandstone", x, 3, z, 1.28, 6, 1.4);
      for (let i = 1; i <= 5; i++) box("bronze", x, i, z, 1.3, 0.023, 1.42);
      box("bronze", x, 0.12, z, 1.34, 0.24, 1.43);
      foot(x, z, 4, 4);
      box("metal", x, 2.32, z + 0.77, 0.37, 1.28, 0.18);
      box("glow", x, 2.32, z + 0.86, 0.32, 1.16, 0.12);
      for (const dy of [-0.475, -0.39, 0.39, 0.475]) box("iron", x, 2.32 + dy, z + 0.926, 0.46, 0.022, 0.044);
      for (const dx of [-0.146, 0.146]) box("iron", x + dx, 2.32, z + 0.93, 0.022, 1.23, 0.026);
      panel("light", x, 2.29, z + 0.95, 3.1, 4);
      panel("light", x, 0.017, z + 1.25, 3.8, 4, 0, -Math.PI / 2);
      if (j === 3 || (j === 4 && s < 0)) continue;
      const tx = s * 8.5;
      box("rug", tx, 0.013, z, 5, 0.024, 4);
      for (let a of [-1, 1]) {
        round("velvet", tx + 0.8 * a, 0.34, z, 1.17, 0.42, 1.22);
        round("clay", tx + 1.3 * a, 0.65, z, 0.26, 0.85, 1.24);
        for (let k of [-1, 1]) round("velvet", tx + 0.9 * a, 0.56, z + k * 0.51, 1, 0.26, 0.18);
      }
      cyl("marble", tx, 0.36, z, 0.85, 0.08, 0.85);
      cyl("metal", tx, 0.19, z, 0.3, 0.35, 0.3);
      cyl("metal", tx, 0.59, z, 0.05, 0.42, 0.05);
      cyl("shade", tx, 0.93, z, 0.52, 0.44, 0.52);
      foot(tx, z, 3, 2);
      if (j !== 3) {
        cyl("onyx", s * 5.14, 0.46, z + 1.4, 0.77, 0.95, 0.77);
        greenery(g, s * 5.14, 0.87, z + 1.4, 1.86, j);
      }
    }
    box("stone", s * 8.3, 3, -30, 13.15, 6, 0.4);
    box("oak", s * 8.3, 3, -29.75, 11.6, 5.65, 0.17);
    panel("mural", s * 8.3, 3.2, -29.62, 10.3, 4.44);
    box("onyx", s * 3.15, 0.65, -26, 0.59, 1.3, 6);
    box("metal", s * 3.15, 1.28, -26, 0.612, 0.07, 6.025);
    for (let i = 0; i < 11; i++)
      greenery(g, s * 3.15, 1.24, -23.28 - i * 0.53, 0.54 + 0.1 * Math.sin(4 * i), i);
  }
  // Keep the centre aisle open below the green artwork. The plinth is
  // supported by the pair of stone piers, with a clear 3.2 m below it.
  for (const side of [-1, 1]) {
    const x = side * 3.32;
    box("sandstone", x, 0.47, -15, 1.28, 0.94, 5.28);
    box("onyx", x, 1.023, -15, 1.18, 0.225, 5.14);
    box("metal", x, 1.143, -15, 1.19, 0.027, 5.15);
    box("metal", x, 0.062, -15, 1.315, 0.12, 5.3);
    foot(x, -15, 2.75, 7.25);
    for (let i = 0; i < 8; i++)
      flowers(g, x, 1.12, -12.83 - i * 0.62, 0.74 + 0.13 * Math.cos(i * 3 + side), i * 1.35 + side);
    box("sandstone", side * 3.8, 3, -18.75, 1.48, 6, 1.63);
    for (let i = 1; i < 8; i++) box("bronze", side * 3.8, 0.77 * i, -18.75, 1.5, 0.016, 1.65);
    box("metal", side * 3.8, 2.92, -17.91, 0.37, 1.34, 0.12);
    box("glow", side * 3.8, 2.92, -17.83, 0.28, 1.16, 0.07);
    panel("light", side * 3.8, 2.92, -17.77, 3.32, 4.6);
    panel("light", side * 3.8, 0.023, -17.64, 2.3, 2.83, 0, -Math.PI / 2);
  }
  box("sandstone", 0, 3.545, -18.75, 6.32, 0.69, 1.5);
  box("metal", 0, 3.902, -18.75, 6.32, 0.044, 1.55);
  box("glow", 0, 3.183, -18.1, 6.32, 0.029, 0.042);
  panel("galleryWindow", 0, 4.9, -19.54, 6.4, 2.26);
  for (let i = -3; i <= 3; i++) box("iron", i * 0.92, 4.9, -19.43, 0.057, 2.29, 0.08);
  for (const y of [3.91, 5.15, 5.72]) box("iron", 0, y, -19.43, 6.4, 0.057, 0.08);
  for (const x of [-2.48, 2.48]) {
    cyl("pewter", x, 4.11, -18.83, 0.36, 0.39, 0.36);
    greenery(g, x, 4.3, -18.83, 0.54);
  }
  for (const y of [4.18, 4.68]) box("pewter", 0, y, -18.18, 6.25, 0.035, 0.035);
  for (const x of [-2.32, -1.42, 1.42, 2.32]) cyl("pewter", x, 4.29, -18.18, 0.047, 0.79, 0.047);
  // Cluster of green patinated cylinders, based on the lower lobby gallery.
  for (let i = 0; i < 14; i++) {
    const a = i * 2.4;
    const r = i < 10 ? 0.63 : 0.29;
    cyl(
      "verdigris",
      r * Math.sin(a),
      4.82 + r * 0.87 * Math.cos(a),
      -18.65 + 0.3 * Math.sin(i * 2.81),
      0.57 + 0.06 * Math.sin(a),
      0.95,
      0.57 + 0.06 * Math.sin(a),
      a,
      0.72 + i * 0.24,
    );
  }
  // Side stair and reception remain clear of the through-axis.
  for (let i = 0; i < 17; i++) {
    box("stone", -8, 0.093 * i, -18.1 - i * 0.34, 5, 0.19 * (i + 1), 0.36);
    box("metal", -8, 0.186 * i + 0.09, -17.92 - i * 0.34, 5, 0.022, 0.04);
    if (!(i % 2))
      for (const x of [-10.3, -8, -5.7])
        cyl("bronze", x, 0.61 + 0.186 * i, -18.1 - i * 0.34, 0.043, 1.04, 0.043);
  }
  for (const x of [-10.3, -8, -5.7]) box("metal", x, 2.6, -20.82, 0.09, 0.075, 6.45, 0, 0.5);
  box("stone", -8, 3.08, -25.05, 5, 0.18, 2.85);
  box("oak", -8, 1.5, -25.05, 5, 3, 2.85);
  // Shadowed gallery and bronze balustrade overlooking the stone stair.
  box("oak", -10.61, 3.065, -26.62, 7.32, 0.34, 5.85);
  box("glow", -10.61, 2.86, -23.66, 7.33, 0.066, 0.09);
  for (let i = 0; i < 17; i++) {
    const x = -14 + i * 0.197;
    cyl("metal", x, 3.77, -23.73, 0.035, 1.2, 0.035);
  }
  box("bronze", -12.39, 4.36, -23.73, 3.33, 0.065, 0.085);
  box("onyx", -10.69, 0.44, -18.5, 1.06, 0.88, 3.54);
  for (let i = 0; i < 5; i++)
    flowers(g, -10.69, 0.88, -17.24 - 0.63 * i, 0.62 + 0.14 * Math.sin(i * 4), i * 3.44);
  box("oak", -14.19, 3, -17.8, 0.16, 5.71, 9.7);
  for (let i = 0; i < 42; i++) box("bronze", -14.05, 3, -22.4 + i * 0.226, 0.14, 5.5, 0.043);
  panel("mural", -14.02, 3.2, -19.61, 6.54, 3.68, Math.PI / 2);
  for (const s of [-1, 1]) {
    box("onyx", s * 3.31, 0.35, -8.1, 1.12, 0.7, 1.17);
    box("metal", s * 3.31, 0.7, -8.1, 1.15, 0.034, 1.19);
    greenery(g, s * 3.31, 0.72, -8.1, 2.18, 2);
    greenery(g, s * 3.31, 0.71, -7.8, 0.95, 1);
  }
  box("marble", 7, 0.59, -20.6, 5.4, 1.17, 1.35);
  box("glow", 7, 1.15, -20.6, 5.45, 0.05, 1.41);
  box("oak", 7, 1.24, -20.6, 5.6, 0.13, 1.5);
  box("oak", 0, 4.82, -30, 3.7, 2.43, 0.5);
  box("metal", 0, 3.55, -29.7, 3.65, 0.085, 0.33);
  g.print("G U E S T    R O O M S", 0, 4.29, -29.69, 2.76, 0.46);
  return g.finish();
}

export function gallery(studio) {
  const g = studio.group(),
    { box, panel, print, cyl } = g;
  box("oak", 0, -0.075, -42.5, 3.68, 0.14, 25);
  box("cream", 0, 3.68, -42.5, 3.68, 0.17, 25);
  for (let i = 0; i < 6; i++) {
    const z = -32.12 - i * 4.14;
    box("carpet", 0, 0.001, z, 2.67, 0.009, 4.15);
    for (const s of [-1, 1]) {
      box("cream", s * 1.88, 1.8, z, 0.15, 3.61, 4.2);
      box("oak", s * 1.79, 1.75, z, 0.07, 3.57, 1.87);
      box("shadow", s * 1.73, 1.29, z, 0.08, 2.58, 1.33);
      box("teak", s * 1.68, 1.25, z, 0.06, 2.49, 1.21);
      box("metal", s * 1.61, 1.12, z + 0.44, 0.12, 0.047, 0.31);
      box("bronze", s * 1.77, 0.117, z, 0.2, 0.23, 4.16);
      box("metal", s * 1.79, 1.75, z + 1.46, 0.15, 0.79, 0.25);
      box("glow", s * 1.72, 1.75, z + 1.46, 0.14, 0.63, 0.17);
      panel("light", s * 1.6, 1.86, z + 1.46, 1.7, 3.4, (-s * Math.PI) / 2);
      box("bronze", s * 1.3, 0.012, z, 0.045, 0.009, 4.14);
      box("glow", s * 1.47, 3.41, z, 0.09, 0.09, 4.15);
      panel("light", s * 1.08, 0.015, z + 1.43, 2.73, 3.46, 0, -Math.PI / 2);
    }
    box("oak", 0, 3.54, z, 2.77, 0.2, 4.09);
    for (let j of [-1, 1]) cyl("glow", 0, 3.42, z + j * 1.03, 0.15, 0.03, 0.15);
  }
  for (const s of [-1, 1]) {
    box("oak", s * 1.24, 1.8, -55, 1.22, 3.61, 0.19);
    for (let j = 0; j < 13; j++) box("bronze", s * (0.82 + j * 0.076), 1.8, -54.884, 0.029, 3.58, 0.047);
    box("metal", s * 0.65, 1.35, -54.91, 0.085, 2.7, 0.22);
    box("bronze", s * 1.26, 1.74, -54.76, 0.21, 1.18, 0.2);
    cyl("glow", s * 1.26, 1.75, -54.6, 0.144, 0.95, 0.144);
    panel("light", s * 1.26, 1.7, -54.47, 1.24, 2.72);
  }
  box("oak", 0, 3.14, -55, 1.45, 0.95, 0.21);
  box("metal", 0, 2.66, -54.87, 1.42, 0.118, 0.21);
  return g.finish();
}
export function guestDoor(studio, number) {
  const leaf = studio.group(),
    { box, print, cyl } = leaf;
  box("oak", 0.62, 1.3, 0, 1.24, 2.6, 0.095);
  for (let i of [0.075, 1.165]) box("metal", i, 1.3, 0.049, 0.01, 2.6, 0.007);
  for (let i of [0.35, 2.24]) box("metal", 0.62, i, 0.049, 1.1, 0.009, 0.007);
  box("onyx", 0.62, 1.76, 0.061, 0.63, 0.32, 0.028);
  print(number || "Suite", 0.62, 1.76, 0.08, 1.52, 0.236);
  box("iron", 1.075, 1.18, 0.089, 0.122, 0.37, 0.097);
  box("metal", 1.075, 1.17, 0.137, 0.099, 0.23, 0.02);
  box("metal", 0.995, 1.094, 0.185, 0.252, 0.045, 0.048);
  box("shade", 1.075, 1.313, 0.142, 0.066, 0.008, 0.018);
  cyl("metal", 0.62, 1.49, 0.065, 0.027, 0.073, 0.027, 0, Math.PI / 2);
  const pivot = leaf.finish();
  pivot.position.set(-0.62, 0, -55);
  return pivot;
}
