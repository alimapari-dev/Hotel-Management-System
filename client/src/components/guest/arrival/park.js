import * as T from "three";
import { greenery, painted } from "./studio.js";

// Only the distant horizon is photographic. Nearby flats use a facade atlas
// sized by floor count, so balconies and roof parapets move in perspective.
function masonry(studio) {
  const material = new T.ShaderMaterial({
    uniforms: {
      walls: { value: studio.atlas("flats") },
      services: { value: studio.atlas("roofscape") },
    },
    vertexShader: `
      varying vec3 point, n;
      varying vec2 face;
      varying float hue;
      void main() {
        vec4 p=instanceMatrix*vec4(position,1.);
        point=p.xyz;
        n=normalize(mat3(instanceMatrix)*normal);
        vec3 scale=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
        vec2 span=normal.y>.5 ? scale.xz : vec2(abs(normal.x)>.5 ? scale.z : scale.x,scale.y);
        face=uv * span;
        hue=fract(sin(dot(instanceMatrix[3].xz, vec2(1.173,4.47)))*312.4);
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader: `
      varying vec3 point, n;
      varying vec2 face;
      varying float hue;
      uniform sampler2D walls, services;
      void main() {
        vec3 tint=mix(vec3(.89,.80,.65),vec3(.72,.93,1.2),hue);
        vec3 wall=texture2D(walls,face/vec2(25.,23.)+vec2(hue,0.)).rgb;
        vec3 top=texture2D(services,face/21.+hue*.34).rgb;
        float sun=max(0.,dot(n,normalize(vec3(-.91,.79,.38))));
        vec3 light=vec3(.21,.235,.31)+sun*vec3(1.06,.86,.64);
        vec3 paint=mix(tint*wall,top*(.69+.66*hue),step(.6,n.y));
        float range=length(cameraPosition-point);
        float air=smoothstep(100.,630.,range);
        paint*=light*(.38+.62*smoothstep(6.,22.,point.y));
        paint=mix(paint,vec3(.38,.44,.53),air*.46);
        gl_FragColor=vec4(paint,1.);
        #include <colorspace_fragment>
      }`,
    toneMapped: false,
  });
  studio.m.flats = material;
}

function neighbourhood(studio, trees) {
  masonry(studio);
  const { box, foot } = trees;
  let seed = 781;
  const roll = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const block = (x, z, w, d, h, a) => {
    const c = Math.cos(a),
      s = Math.sin(a);
    function part(id, u, v, y, width, depth, height) {
      box(id, x + u * c + v * s, y, z - u * s + v * c, width, height, depth, a);
    }
    part("flats", 0, 0, h / 2, w, d, h);
    if (h > 12) {
      const span = w * (0.24 + roll() * 0.42);
      part("flats", 0.17 * w, d * 0.5, h * 0.48, span, 4, h * 0.96);
      part("parapet", 0.17 * w, d * 0.5, h * 0.96, span + 0.2, 4.4, 0.28);
      part("street", w * (roll() - 0.5) * 0.45, 0, h + 1, w * 0.28, d * 0.52, 2.1);
      part("parapet", 0, 0, h + 0.02, w * 0.17, d * 0.79, 0.056);
      for (const sign of [-1, 1]) {
        part("parapet", 0, sign * d * 0.5, h, w + 0.2, 0.24, 0.51);
        part("parapet", sign * w * 0.5, 0, h, 0.24, d, 0.51);
      }
      for (let i = 0; i < 2; i++) part("slate", w * 0.32, d * (i - 0.5) * 0.17, h + 0.58, 1.8, 1.52, 1.19);
    }
    foot(x + h * 0.42, z - h * 0.2, w * 1.85 + h, d * 1.8, 0.19);
  };
  // Near the field, small residential compounds on the east and more
  // widely separated mid-rises on the other side of Pipeline Road.
  for (const s of [-1, 1]) {
    for (let j = 0; j < 9; j++) {
      const z = 52 - j * 34;
      for (let k = 0; k < 6; k++) {
        if (k === 0 && s > 0 && z > -48) continue;
        const x = s * (116 + k * 38 + roll() * 11);
        const h = (3 + Math.floor(roll() * (k > 1 ? 8 : 5))) * 3.1;
        const depth = 14 + roll() * 11,
          width = 15 + roll() * 13;
        const angle = s * (0.23 + Math.floor(k / 2) * 0.29) + roll() * 0.36 - 0.18;
        block(x, z + roll() * 8, width, depth, h, angle);
        if (roll() > 0.46) block(x + s * 13, z - 9, 10, 12, 8 + roll() * 9, angle);
      }
    }
    for (let i = 0; i < 120; i++) {
      const x = s * (81 + roll() * 166),
        z = 46 - roll() * 269;
      if (x > 0 && x < 139 && z > -42) continue;
      greenery(trees, x, 0, z, 9 + roll() * 12, i);
    }
  }
  // Lower and denser roofscape behind the north garden, interrupted by
  // larger blocks. Keep a leafy setback immediately behind the residences.
  for (let j = 0; j < 5; j++) {
    for (let i = -4; i <= 4; i++) {
      const x = i * 22 + roll() * 6;
      const z = -182 - j * 29 + roll() * 8;
      block(
        x,
        z,
        14 + 7 * roll(),
        12 + 7 * roll(),
        (j > 1 ? 10 : 6) + roll() * (j > 1 ? 24 : 11),
        0.15 + Math.sin(i + j) * 0.55,
      );
    }
  }
  for (let i = 0; i < 135; i++)
    greenery(trees, (roll() - 0.5) * 202, 0, -138 - roll() * 40, 10 + roll() * 8, i);
  // A high-frequency canopy beneath the taller trees, restricted to the
  // outer blocks so it never covers the courtyard, drive or swimming pool.
  studio.material("treeCover", { map: studio.atlas("treetops", 4), color: 0xaaaabe });
  for (const s of [-1, 1]) {
    trees.panel("treeCover", s * 211, 6.7, -144, 252, 204, 0, -Math.PI / 2);
    trees.panel("treeCover", s * 237, 6.72, 15, 200, 114, 0, -Math.PI / 2);
  }
  trees.panel("treeCover", 0, 6.85, -192, 670, 108, 0, -Math.PI / 2);

  // Portrait lenses look down beyond the near kerb during the descent.
  // Layer the crowns at different heights and keep the middle of the
  // flight path clear as the camera skims over the avenue.
  studio.material("grove", { map: studio.atlas("treetops", 3), color: 0xd6ccc7 }, true);
  trees.panel("grove", 0, 2.5, 188, 324, 251, 0.053, -Math.PI / 2);
  for (let j = 0; j < 13; j++) {
    const z = 59 + j * 10.8;
    for (let i = -11; i <= 11; i++) {
      const x = 9.2 * i + roll() * 8;
      const h = (j === 0 ? 5.2 : 9) + 7 * roll();
      if (Math.abs(x) < 8 && z < 100) {
        greenery(trees, x, 0, z + 0.053 * x + roll() * 5, 3.5 + roll() * 3.7, i);
        continue;
      }
      greenery(trees, x, 0, z + 0.053 * x + roll() * 5, h, i + j);
    }
  }
  // Stagger the nearer compounds. They pass either side of the phone
  // frame and have a lower, tree-lined edge on the hotel's side.
  block(-62, 92, 26, 13, 14, -0.08);
  block(-45, 98, 11, 22, 11, -0.08);
  block(-55, 122, 18, 14, 21, -0.08);
  block(-41, 130, 12, 25, 15, -0.08);
  block(68, 118, 18, 25, 19, 0.46);
  block(47, 139, 24, 17, 12, 0.46);
  block(51, 156, 34, 11, 16, 0.46);
  for (let i = 0; i < 60; i++) {
    const x = (i % 2 ? 1 : -1) * (15 + 40 * roll());
    greenery(trees, x, 0, 82 + 96 * roll(), 12 + 9 * roll(), Math.floor(roll() * 7));
  }
}

// Bake the paint, weathering and dappled light into one road surface.
// Narrow markings drawn as boxes would flicker in the aerial view.
function avenue(studio) {
  const crowns = studio.m.grove.map.image;
  const asphalt = painted(
    192,
    3072,
    (ctx, w, h) => {
      ctx.fillStyle = "#646269";
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 4; i++) {
        const lane = 12 + i * 44;
        for (const offset of [8, 31]) {
          const wear = ctx.createLinearGradient(lane + offset - 6, 0, lane + offset + 6, 0);
          wear.addColorStop(0, "#48393100");
          wear.addColorStop(0.5, "#312d354d");
          wear.addColorStop(1, "#48393100");
          ctx.fillStyle = wear;
          ctx.fillRect(lane + offset - 6, 0, 12, h);
        }
      }
      ctx.fillStyle = "#cac2b3";
      for (const x of [5, 94, 98, 186]) ctx.fillRect(x, 0, 1.65, h);
      for (const x of [50, 141]) {
        for (let y = 5; y < h; y += 74) ctx.fillRect(x, y, 1.75, 32);
      }
      const map = ctx.getImageData(0, 0, w, h);
      // Use the tree texture as a light mask along both shoulders.
      for (let i = 0; i < h; i += 612) ctx.drawImage(crowns, -148, i, 510, 612);
      const canopy = ctx.getImageData(0, 0, w, h).data;
      let seed = 184;
      for (let i = 0; i < map.data.length; i += 4) {
        const x = (i / 4) % w,
          y = Math.floor(i / (4 * w));
        const edge = Math.abs((2 * x) / w - 1);
        const cast = Math.sin(y * 0.032 + x * 0.017) + Math.cos(y * 0.0081 - x * 0.021);
        const shade = T.MathUtils.clamp(0.52 * edge + 0.29 * cast + 0.53 - canopy[i + 1] * 0.007, 0, 1);
        const grain = 29 * ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);
        for (let k = 0; k < 3; k++) {
          map.data[i + k] = map.data[i + k] * (1.18 - 0.072 * k - shade * (0.65 - 0.12 * k)) + grain;
        }
      }
      ctx.putImageData(map, 0, 0);
    },
    { willReadFrequently: true },
  );
  studio.owned.push(asphalt);
  studio.material("asphalt", { map: asphalt, toneMapped: false }, true);
}

function road(g, x, z, width, length, angle, kerbs) {
  g.panel("asphalt", x, angle < 1 ? 0.048 : 0.063, z, width, length, angle, -Math.PI / 2);
  const c = Math.cos(angle),
    s = Math.sin(angle);
  for (const [side, start, end] of kerbs) {
    const u = side * (width / 2 + 0.2),
      v = (start + end) / 2;
    g.box("street", x + u * c + v * s, 0.03, z - u * s + v * c, 0.43, 0.19, end - start, angle);
  }
}

function saloon(g, x, z, a, color) {
  const c = Math.cos(a),
    s = Math.sin(a);
  function piece(id, u, v, y, w, d, h, shape = g.box) {
    shape(id, x + u * c + v * s, y, z - u * s + v * c, w, h, d, a);
  }
  g.foot(x + 0.32, z, 7.8, 3.5, 0.18);
  piece(color, 0, 0, 0.64, 4.65, 1.83, 0.6, g.round);
  piece("smoke", -0.22, 0, 0.94, 3.12, 1.67, 0.71, g.round);
  piece(color, -0.23, 0, 1.31, 2.09, 1.55, 0.14, g.round);
  piece(color, -0.32, 0, 1.07, 0.099, 1.69, 0.44);
  for (const f of [-1, 1])
    for (const side of [-1, 1]) {
      const u = 1.41 * f;
      for (const [id, r, offset, d] of [
        ["black", 0.69, 0.83, 0.23],
        ["pewter", 0.4, 0.96, 0.06],
      ]) {
        g.cyl(
          id,
          x + u * c + side * offset * s,
          0.39,
          z - u * s + side * offset * c,
          r,
          d,
          r,
          a,
          Math.PI / 2,
        );
      }
      piece(f === 1 ? "shade" : "velvet", 2.3 * f, side * 0.53, 0.79, 0.07, 0.57, 0.18);
    }
}

export function parkland(studio) {
  const g = studio.group();
  const { box } = g;
  studio.material("turf", { map: studio.atlas("travertine", 8), color: 0x688143, roughness: 1 });
  studio.material("outfield", { map: studio.atlas("travertine", 3), color: 0x948152, roughness: 0.94 });
  box("turf", 0, -0.56, 25, 650, 0.8, 522);
  box("outfield", 105, -0.14, 2, 65, 0.13, 91, 0.17);
  neighbourhood(studio, g);
  avenue(studio);
  road(g, -87, -59, 12, 204, 0.093, [
    [-1, -102, 96],
    [1, -102, 96],
  ]);
  const bearing = Math.PI / 2 - 0.053;
  road(g, 0, 49, 13, 208, bearing, [
    [-1, -104, 104],
    [1, -104, -84],
    [1, -71, -38],
    [1, -28, -4],
    [1, 4, 28],
    [1, 38, 104],
  ]);
  // Carry the avenue through the outer blocks on the wider tablet lens.
  // Repeat at the same scale to preserve the lane spacing.
  for (const offset of [-208, 208]) {
    road(g, offset * Math.sin(bearing), 49 + offset * Math.cos(bearing), 13, 208, bearing, [
      [-1, -104, 104],
      [1, -104, 104],
    ]);
  }
  // Separate entrance and exit around the planted strip. Centre stays
  // clear for the straight flight line over the forecourt.
  for (const s of [-1, 1]) {
    box("drive", s * 33, -0.052, 32, 10, 0.2, 30);
    for (let j = 0; j < 3; j++) {
      for (let i = 0; i < 4; i++) {
        const x = s * (42 + 7.7 * i),
          z = 14 + 8.7 * j;
        const h = 6.55 + 2.73 * Math.sin(4.08 * i + j * 2 + s);
        g.foot(x, z, 13, 11, 0.153);
        greenery(g, x, 0, z, h + 1.4, i + j + 1);
      }
    }
    for (let i = 0; i < 53; i++) {
      const x = s * (74 + 5 * Math.sin(i * 1.144)),
        z = 38 - i * 3.18;
      if (s > 0 && z < -23 && z > -59) continue;
      greenery(g, x, 0, z, 10 + 4.6 * Math.sin(i * 1.62), i + 1);
    }
    for (let j = 0; j < 16; j++) {
      greenery(g, s * (54 + 9 * Math.sin(j * 5.35)), 0, -66 - j * 4.38, 8 + 4 * Math.sin(j * 1.32), j + 2);
    }
    for (let k = 0; k < 6; k++)
      greenery(g, s * (7.6 + 3.81 * k), 0, 40 + Math.sin(k), 3.75 + 0.81 * Math.sin(k * 6.8), 1);
    box("leaf", s * 15.8, 0.51, 41, 22, 1.1, 1.3);
    box("foliage", s * 15.8, 1.07, 41, 21.88, 0.28, 1.22);
    const cars = s > 0 ? [11, 27, 36, 57, 82] : [14, 32, 44, 69, 78, 89];
    for (const [i, offset] of cars.entries()) {
      const x = s * offset;
      saloon(
        g,
        x,
        49 + 0.053 * x + s * (i % 3 === 1 ? 1.65 : 4.68),
        s < 0 ? -0.053 : Math.PI - 0.053,
        ["slate", "ivory", "pewter", "cream", "black"][(i + s + 1) % 5],
      );
    }
  }
  const root = g.finish();
  root.traverse((mesh) => {
    if (mesh.isMesh) {
      mesh.layers.set(1);
      // No dynamic shadows from beyond the hotel boundary.
      if (mesh.material === studio.m.flats) mesh.castShadow = false;
    }
  });
  return root;
}
