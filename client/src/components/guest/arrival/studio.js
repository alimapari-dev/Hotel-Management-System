import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

const plants = ["palm", "rain", "heliconia", "jasmine", "orchid"];
export const finishes = [
  "travertine",
  "walnut",
  "brass",
  "nero",
  "rug",
  "art",
  "marble",
  "silk",
  "city",
  ...plants,
];
export function painted(w, h, paint, options) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  paint(c.getContext("2d", options), w, h);
  const texture = new T.CanvasTexture(c);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
function mottledFloor(c, w, h) {
  c.fillStyle = "#947358";
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < 18; i++) {
    const x = (((i % 3) + 0.5) * w) / 3,
      y = ((Math.floor(i / 3) + 0.5) * h) / 6;
    const g = c.createRadialGradient(x, y, 0, x, y, w * 0.22);
    g.addColorStop(0, "#ffe2b8");
    g.addColorStop(0.45, "#ffdcac88");
    g.addColorStop(1, "#fff1cc00");
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }
  for (let i = 0; i < 12; i++) {
    c.fillStyle = "#30221755";
    c.fillRect((i * w) / 12, 0, 1.5, h);
    c.fillRect(0, (i * h) / 12, w, 1.5);
  }
}
export function studio(textures) {
  const m = {},
    owned = [],
    geometries = {},
    groups = [];
  const material = (id, options, unlit = false) =>
    (m[id] = unlit ? new T.MeshBasicMaterial(options) : new T.MeshStandardMaterial(options));
  const atlas = (name, repeat = 1) => {
    const t = textures[name].clone();
    t.colorSpace = T.SRGBColorSpace;
    t.wrapS = t.wrapT = T.MirroredRepeatWrapping;
    t.repeat.set(repeat, repeat);
    t.anisotropy = 4;
    t.needsUpdate = true;
    owned.push(t);
    return t;
  };
  const colors = {
    cream: 0xf2e1ca,
    linen: 0xfff6e9,
    fog: 0xe1e0d8,
    black: 0x1f1e1b,
    bronze: 0x735334,
    iron: 0x323839,
    ivory: 0xfffbed,
    shadow: 0x2a1d16,
    coffee: 0x4d2719,
    clay: 0x974b3f,
    velvet: 0x763e31,
    sand: 0xbba083,
    green: 0x396247,
    moss: 0x607138,
    leaf: 0x254529,
    fern: 0x74833c,
    pewter: 0x414c51,
    ochre: 0xc49761,
    sea: 0x15524e,
    roof: 0xaea79b,
  };
  for (const [id, color] of Object.entries(colors)) material(id, { color, roughness: 0.74 });
  const mapped = (id, name, roughness, color = 0xffffff, repeat = 1, metalness = 0) =>
    material(id, { color, map: atlas(name, repeat), roughness, metalness });
  mapped("stone", "travertine", 0.48);
  mapped("oak", "walnut", 0.43, 0xffe9d7);
  mapped("teak", "walnut", 0.58, 0xfff4e9, 3);
  mapped("metal", "brass", 0.28, 0xffdf9b, 1, 0.68);
  mapped("onyx", "nero", 0.3);
  mapped("rug", "rug", 0.98);
  mapped("carpet", "silk", 0.98, 0x905d5f, 2);
  mapped("mural", "art", 0.65);
  mapped("marble", "marble", 0.28);
  material("street", { map: atlas("travertine", 16), roughness: 0.58, color: 0x797c79 });
  mapped("paving", "travertine", 0.36, 0xded7cb, 8);
  const lawn = painted(256, 256, (ctx, w, h) => {
    const border = ctx.createRadialGradient(w / 2, h / 2, 76, w / 2, h / 2, 128);
    border.addColorStop(0, "#203813");
    border.addColorStop(1, "#26391600");
    ctx.fillStyle = border;
    ctx.fillRect(0, 0, w, h);
  });
  owned.push(lawn);
  material("grounds", { map: lawn, transparent: true, depthWrite: false }, true);
  const lit = painted(1024, 1024, mottledFloor);
  owned.push(lit);
  const stone = lit.image.getContext("2d");
  stone.globalCompositeOperation = "multiply";
  stone.globalAlpha = 0.46;
  stone.drawImage(textures.marble.image, 0, 0, 1024, 1024);
  material("polished", { map: lit, roughness: 0.28, metalness: 0.14 });
  material("glass", { color: 0x9aadb6, metalness: 0.69, roughness: 0.15, envMapIntensity: 1.1 });
  material("smoke", { color: 0x435861, metalness: 0.6, roughness: 0.23 });
  material("water", { color: 0x55968e, metalness: 0.42, roughness: 0.14 });
  material("clear", {
    color: 0x93b2bd,
    transparent: true,
    opacity: 0.25,
    depthWrite: false,
    metalness: 0.5,
    roughness: 0.07,
    side: T.DoubleSide,
  });
  material("glow", { color: new T.Color(3.9, 2.05, 0.79) }, true);
  material("shade", { color: 0xffdfa4 }, true);
  material("window", { color: 0xd69f62 }, true);
  material("city", { map: atlas("city"), fog: false, toneMapped: false }, true);
  // Sample the skyline along each bay's reflected ray. The bend of the facade
  // and the camera's descent both change the visible part of the landscape.
  for (const id of ["glass", "smoke", "water"]) {
    m[id].onBeforeCompile = (shader) => {
      shader.uniforms.uLandscape = { value: m.city.map };
      shader.fragmentShader =
        "uniform sampler2D uLandscape;\n" +
        shader.fragmentShader.replace(
          "#include <opaque_fragment>",
          `vec3 ray = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
         vec2 gardenUV = vec2(0.5 + 0.31 * atan(ray.x, ray.z), 0.54 + 0.68 * ray.y);
         vec3 garden = texture2D(uLandscape, gardenUV).rgb;
         outgoingLight = outgoingLight * vec3(.38, .58, .76) + garden * vec3(.22, .38, .58);
         #include <opaque_fragment>`,
        );
    };
  }
  for (const id of plants)
    material(id, { map: atlas(id), alphaTest: 0.42, side: T.DoubleSide, toneMapped: false }, true);
  const fade = painted(128, 128, (c) => {
    let g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "#fff");
    g.addColorStop(0.36, "#ffffff8f");
    g.addColorStop(1, "#ffffff00");
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
  owned.push(fade);
  material("ao", { color: 0x1d0d07, transparent: true, map: fade, depthWrite: false, opacity: 0.78 }, true);
  material(
    "light",
    {
      color: 0xffb956,
      transparent: true,
      map: fade,
      depthWrite: false,
      opacity: 0.43,
      blending: T.AdditiveBlending,
    },
    true,
  );
  function group() {
    const root = new T.Group(),
      batches = new Map(),
      helper = new T.Object3D();
    groups.push(root);
    function put(geo, id, x, y, z, w, h, d, ry = 0, rx = 0, rz = 0) {
      const k = geo + ":" + id;
      if (!batches.has(k)) batches.set(k, { geo, id, items: [] });
      helper.position.set(x, y, z);
      helper.rotation.set(rx, ry, rz, "YXZ");
      helper.scale.set(w, h, d);
      helper.updateMatrix();
      batches.get(k).items.push(helper.matrix.clone());
    }
    const box = (...args) => put("box", ...args),
      cyl = (...args) => put("tube", ...args);
    const panel = (id, x, y, z, w, h, ry = 0, rx = 0) => put("panel", id, x, y, z, w, h, 1, ry, rx);
    const round = (...args) => put("round", ...args);
    const foot = (x, z, w, d, y = 0.012) => panel("ao", x, y, z, w, d, 0, -Math.PI / 2);
    const print = (label, x, y, z, width, height, ry = 0) => {
      const id = "text" + label;
      if (!m[id]) {
        const map = painted(1024, 192, (c, w, h) => {
          c.textAlign = "center";
          c.textBaseline = "middle";
          c.font = "136px Georgia";
          c.fillStyle = "#ffdf9b";
          c.fillText(label, w / 2, h * 0.52, w - 20);
        });
        owned.push(map);
        material(id, { map, transparent: true, depthWrite: false }, true);
      }
      panel(id, x, y, z, width, height, ry);
    };
    function finish() {
      for (const { id, geo, items } of batches.values()) {
        if (!geometries[geo]) {
          geometries[geo] =
            geo === "box"
              ? new T.BoxGeometry()
              : geo === "tube"
                ? new T.CylinderGeometry(0.5, 0.5, 1, 24)
                : geo === "round"
                  ? new RoundedBoxGeometry(1, 1, 1, 2, 0.12)
                  : new T.PlaneGeometry();
        }
        const mesh = new T.InstancedMesh(geometries[geo], m[id], items.length);
        if (id === "grounds") mesh.renderOrder = -1;
        // The mirrored camera only sees the architecture, lamps and the
        // nearby garden. Dense distant canopy layers stay in the main view.
        if (
          [
            "rain",
            "palm",
            "jasmine",
            "grass",
            "frangipani",
            "bloom",
            "grounds",
            "ao",
            "heliconia",
            "orchid",
            "slate",
            "awning",
            "stoneBand",
            "velvet",
            "clay",
            "metal",
            "pewter",
            "poolLight",
          ].includes(id)
        )
          mesh.layers.set(1);
        items.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
        if (["rain", "palm", "jasmine", "ficus", "grass", "frangipani", "bloom"].includes(id)) {
          // The two crossed planes at each planting position share a tint.
          // Vary sun exposure between canopies without extra draw calls.
          const tint = new T.Color();
          items.forEach(({ elements }, i) => {
            const sun = 0.5 + 0.5 * Math.sin(elements[12] * 3.7 + elements[14]);
            if (["rain", "palm"].includes(id))
              tint.setRGB(0.21 + 0.33 * sun, 0.32 + 0.26 * sun, 0.53 + 0.28 * sun);
            else tint.setRGB(0.32 + 0.35 * sun, 0.38 + 0.26 * sun, 0.55 + 0.33 * sun);
            mesh.setColorAt(i, tint);
          });
        }
        mesh.receiveShadow = !m[id].transparent;
        mesh.castShadow = mesh.receiveShadow && !m[id].isMeshBasicMaterial;
        root.add(mesh);
      }
      batches.clear();
      return root;
    }
    return { box, cyl, panel, round, foot, print, finish, root };
  }
  function dispose() {
    for (const root of groups)
      root.traverse((obj) => {
        if (obj.isInstancedMesh) obj.dispose();
      });
    for (const resource of [...owned, ...Object.values(m), ...Object.values(geometries)]) resource.dispose();
  }
  return { group, dispose, m, material, atlas, owned };
}

export function greenery(g, x, y, z, h, seed = 0) {
  const id = h < 1 ? "jasmine" : h < 3 ? "heliconia" : seed % 3 ? "rain" : "palm";
  const w = h * (id === "rain" ? 1.27 : id === "palm" ? 0.85 : 1);
  if (id === "palm" || id === "rain") {
    const variation = 1 + 0.17 * Math.cos(x * 3.61 + z);
    g.panel(id, x, y + h * 0.485, z, w * variation, h);
    return;
  }
  g.foot(x, z, w * 1.45, w * 0.98, y + 0.012);
  for (const a of [0, Math.PI / 2]) g.panel(id, x, y + h * 0.485, z, w, h, a + Math.sin(seed * 2) * 0.23);
}
