// Offline textured triangle rasterizer. Coordinates increase right, down and into the set.
// The live Three view uses the same room mesh, reflected into Three's Y-up convention.
export function raster(width, height) {
  const rgb = Buffer.alloc(width * height * 3, 18);
  const depth = new Float32Array(width * height);
  function draw(texture, mesh, camera, light = 1) {
    const { data, width: w, height: h } = texture;
    const { x, y, z, yaw = 0, pitch = 0, lens = 1 } = camera;
    const cy = Math.cos(yaw),
      sy = Math.sin(yaw),
      cp = Math.cos(pitch),
      sp = Math.sin(pitch);
    const projected = mesh.vertices.map(([a, b, c, u, v]) => {
      const X = a - x,
        Y = b - y,
        Z = c - z;
      const dz = Z * cy + X * sy;
      return [X * cy - Z * sy, Y * cp - dz * sp, dz * cp + Y * sp, u * (w - 1), v * (h - 1)];
    });
    function clip(a, b) {
      const t = (0.0005 - a[2]) / (b[2] - a[2]);
      return a.map((v, i) => v + (b[i] - v) * t);
    }
    function screen(p) {
      const q = 1 / p[2];
      return [
        width * 0.5 + p[0] * q * height * lens,
        height * 0.5 + p[1] * q * height * lens,
        q,
        p[3] * q,
        p[4] * q,
      ];
    }
    function triangle(a, b, c) {
      let [x0, y0, d0, s0, t0] = a,
        [x1, y1, d1, s1, t1] = b,
        [x2, y2, d2, s2, t2] = c;
      let xMin = Math.max(0, Math.ceil(Math.min(x0, x1, x2) - 0.0001)),
        xMax = Math.min(width - 1, Math.floor(Math.max(x0, x1, x2) + 0.0001));
      let yMin = Math.max(0, Math.ceil(Math.min(y0, y1, y2) - 0.0001)),
        yMax = Math.min(height - 1, Math.floor(Math.max(y0, y1, y2) + 0.0001));
      const det = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0);
      if (xMin > xMax || yMin > yMax || Math.abs(det) < 1e-8) return;
      let ux = (y2 - y0) / det,
        uy = (x0 - x2) / det,
        vx = (y0 - y1) / det,
        vy = (x1 - x0) / det;
      for (let row = yMin; row <= yMax; row++) {
        let u = (xMin - x0) * ux + (row - y0) * uy,
          v = (xMin - x0) * vx + (row - y0) * vy;
        for (let col = xMin, i = row * width + xMin; col <= xMax; col++, u += ux, v += vx, i++) {
          if (u < -1e-7 || v < -1e-7 || u + v > 1.0000001) continue;
          const q = d0 + (d1 - d0) * u + (d2 - d0) * v;
          if (q <= depth[i]) continue;
          depth[i] = q;
          const s = Math.min(w - 1.001, Math.max(0, (s0 + (s1 - s0) * u + (s2 - s0) * v) / q));
          const t = Math.min(h - 1.001, Math.max(0, (t0 + (t1 - t0) * u + (t2 - t0) * v) / q));
          const j = ((t | 0) * w + (s | 0)) * 3,
            du = s % 1,
            dv = t % 1;
          for (let k = 0; k < 3; k++) {
            const m = j + k,
              n = m + w * 3;
            rgb[i * 3 + k] =
              ((data[m] * (1 - du) + data[m + 3] * du) * (1 - dv) +
                (data[n] * (1 - du) + data[n + 3] * du) * dv) *
              light;
          }
        }
      }
    }
    for (let i = 0; i < mesh.indices.length; i += 3) {
      const a = projected[mesh.indices[i]],
        b = projected[mesh.indices[i + 1]],
        c = projected[mesh.indices[i + 2]];
      if (Math.max(a[2], b[2], c[2]) <= 0.0005) continue;
      if (Math.min(a[2], b[2], c[2]) > 0.0005) triangle(screen(a), screen(b), screen(c));
      else {
        const poly = [];
        for (const [p, r] of [
          [a, b],
          [b, c],
          [c, a],
        ]) {
          if (p[2] > 0.0005) poly.push(screen(p));
          if (p[2] > 0.0005 !== r[2] > 0.0005) poly.push(screen(clip(p, r)));
        }
        for (let t = 2; t < poly.length; t++) triangle(poly[0], poly[t - 1], poly[t]);
      }
    }
  }
  return { rgb, draw, coverage: () => depth.reduce((n, q) => n + !q, 0) };
}
