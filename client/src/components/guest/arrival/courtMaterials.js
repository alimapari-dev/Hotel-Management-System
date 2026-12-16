import * as T from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { painted } from "./studio.js";

// Repeating honed granite slabs with a lighter double border and hairline
// grout. Draw one repeat and let mipmaps filter the distant paving.
function paving(ctx, width) {
  const n = 8,
    tile = width / n;
  let seed = 53;
  const sample = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  ctx.fillStyle = "#20212b";
  ctx.fillRect(0, 0, width, width);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const level = 66 + 16 * sample();
      ctx.fillStyle = `rgb(${level},${level - 4},${level + 1})`;
      ctx.fillRect(i * tile + 1, j * tile + 1, tile - 2, tile - 2);
    }
  for (const inset of [0.5, 1]) {
    ctx.strokeStyle = inset === 1 ? "#605956" : "#706666";
    ctx.lineWidth = tile * (inset === 1 ? 0.28 : 0.027);
    ctx.strokeRect(inset * tile, inset * tile, width - 2 * inset * tile, width - 2 * inset * tile);
  }
  const pixels = ctx.getImageData(0, 0, width, width);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const noise = (sample() - 0.5) * 20;
    for (let j = 0; j < 3; j++) pixels.data[i + j] += noise;
  }
  ctx.putImageData(pixels, 0, 0);
}

export function courtFinishes(studio, treetops) {
  const { material, atlas, owned, m } = studio;
  const dusk = { value: 0 };
  const slabs = painted(768, 768, paving);
  slabs.wrapS = slabs.wrapT = T.RepeatWrapping;
  slabs.repeat.set(16, 8);
  owned.push(slabs);
  material("drive", { map: slabs, roughness: 0.36, metalness: 0.16 });
  material("foyerGlass", {
    color: 0x64402f,
    envMapIntensity: 0.47,
    metalness: 0.72,
    roughness: 0.18,
    transparent: true,
    opacity: 0.37,
    depthWrite: false,
  });
  material("foliage", { color: 0x4a6234, map: atlas("travertine", 9), roughness: 0.9 });
  material("alloy", { color: 0xa6a3a0, metalness: 0.29, roughness: 0.49 });
  material("limestone", { map: atlas("travertine", 2), color: 0xa999a7, roughness: 0.68 });
  material("stoneBand", { color: 0x5c5861, roughness: 0.6 });
  material("slate", { color: 0x343540, roughness: 0.45, metalness: 0.4 });
  material("lamp", { color: new T.Color(5.4, 2.1, 0.54) }, true);
  material(
    "poolLight",
    {
      color: 0xff992b,
      transparent: true,
      opacity: 0.76,
      map: m.ao.map,
      depthWrite: false,
      blending: T.AdditiveBlending,
    },
    true,
  );
  material("verdigris", { color: 0x536d57, map: atlas("travertine", 3), roughness: 0.52, metalness: 0.23 });
  material("sandstone", { color: 0xb09883, map: atlas("travertine"), roughness: 0.58 });
  const flutes = painted(1024, 32, (ctx, w, h) => {
    ctx.fillStyle = "#47352b";
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) {
      ctx.fillStyle = "#271912";
      ctx.fillRect(x, 0, 4, h);
      ctx.fillStyle = "#735a3d";
      ctx.fillRect(x + 4, 0, 2, h);
    }
  });
  owned.push(flutes);
  material("darkBronze", { map: flutes, roughness: 0.47, metalness: 0.4 });
  material("galleryWindow", { map: atlas("evening"), color: 0x8baaee }, true);
  // Fine grain on the broad pale limestone faces, with a cooler tint in
  // shade. Use the same stone on returns and sills.
  for (const id of ["hotelStone", "fascia"]) {
    const wall = material(id, {
      color: id === "hotelStone" ? 0xa6a2a8 : 0x979396,
      map: atlas("travertine", 4),
      roughness: 0.69,
    });
    wall.onBeforeCompile = (shader) => {
      shader.vertexShader =
        "varying vec3 wallPoint;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\n wallPoint=(instanceMatrix*vec4(position,1.)).xyz;",
        );
      shader.fragmentShader =
        "varying vec3 wallPoint;\n" +
        shader.fragmentShader.replace(
          "#include <map_fragment>",
          `
        float grain = dot(texture2D(map,vMapUv).rgb,vec3(.27,.58,.15));
        float light = smoothstep(4., 24., wallPoint.y + sin(.76*wallPoint.x)*1.9);
        diffuseColor.rgb*=(.57+.28*grain)*mix(vec3(.48,.55,.61),vec3(1.),light);
      `,
        );
    };
  }
  material("grille", { color: 0x57453c, map: flutes, roughness: 0.68 });
  material("parapet", { color: 0xbfbcb5, roughness: 0.74 });
  material("rooftop", { map: atlas("roofscape"), color: 0xc9cbd2, roughness: 0.85 });
  const roof = atlas("roofscape");
  roof.repeat.set(0.59, 0.94);
  roof.offset.set(0.39, 0.04);
  material("roofSurface", { map: roof, color: 0xc9cbd2, roughness: 0.87 });
  material("terrace", { color: 0x777880, map: atlas("travertine", 4), roughness: 0.82 });
  material("roofGlass", { color: 0x43525c, metalness: 0.54, roughness: 0.33 });
  material("awning", {
    color: 0x586763,
    metalness: 0.38,
    roughness: 0.16,
    transparent: true,
    opacity: 0.49,
    depthWrite: false,
    side: T.DoubleSide,
  });
  for (const name of ["ficus", "frangipani", "bloom", "grass", "rain", "palm"]) {
    const crown = m[name] ?? material(name, { map: atlas(name), alphaTest: 0.42, side: T.DoubleSide }, true);
    crown.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        "#include <project_vertex>",
        `
        vec3 base = instanceMatrix[3].xyz;
        vec2 toEye = normalize(cameraPosition.xz-base.xz);
        float flip=sign(sin(1.581*base.x+base.z)+.0001);
        vec3 width = vec3(toEye.y,0.,-toEye.x)*length(instanceMatrix[0].xyz)*flip;
        vec3 world = base+width*position.x+instanceMatrix[1].xyz*position.y;
        vec4 mvPosition=modelViewMatrix*vec4(world,1.);
        gl_Position=projectionMatrix*mvPosition;
      `,
      );
    };
  }
  // The thin silver bars are filtered in screen space. Modelling each one
  // separately caused them to blink in and out during the long descent.
  m.guestGlass = new T.ShaderMaterial({
    uniforms: {
      dusk,
      curtains: { value: atlas("windows") },
      canopy: { value: treetops },
      day: { value: m.city.map },
    },
    vertexShader: `
      varying vec3 pane, reflected;
      varying float central, distanceToPane;
      void main(){
        vec4 world=modelMatrix * instanceMatrix * vec4(position,1.);
        vec3 n=normalize(mat3(modelMatrix*instanceMatrix)*normal);
        reflected=reflect(normalize(world.xyz-cameraPosition),n);
        vec2 origin=instanceMatrix[3].xy;
        distanceToPane=length(cameraPosition-world.xyz);
        pane=vec3(uv,fract(sin(dot(origin,vec2(13.716,4.17)))*1637.62));
        central=step(2.95,length(instanceMatrix[1].xyz))*step(length(instanceMatrix[1].xyz),3.55);
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader: `
      uniform sampler2D canopy,day,curtains;
      uniform float dusk;
      varying vec3 pane, reflected;
      varying float central, distanceToPane;
      // Coverage of a narrow line across the pixel footprint, even when
      // the line is much thinner than one pixel at the current resolution.
      float bar(float offset,float width,float pixel){
        float p=max(.0001,pixel);
        return clamp((.5*p+width-offset)/p,0.,min(1.,2.*width/p));
      }
      void main(){
        vec2 pixel=fwidth(pane.xy);
        float index=min(7.,floor(pane.z*8.));
        vec2 cell=vec2(mod(index,4.),floor(index*.25));
        vec2 aperture=vec2(pane.x,(pane.y-central*.362)/(1.-central*.362));
        vec2 local=clamp(.5+(aperture-.5)*.82+reflected.xy*.11,.02,.98);
        vec3 room=texture2D(curtains,(cell+local)/vec2(4.,2.)).rgb;
        // Each pane reflects the park below the horizon and the hazy sky
        // above it. Grazing rays catch a soft highlight along the curve.
        vec2 ray=reflected.xy + (pane.z-.5)*.012;
        vec2 uv=vec2(.5-.62*ray.x,.54+.92*ray.y);
        vec3 horizon=texture2D(day,uv).rgb;
        vec2 leaves=vec2(.55-.61*ray.x,.38+ray.y*.98);
        vec3 park=texture2D(canopy,leaves).rgb;
        vec3 sky=mix(park,horizon,smoothstep(-.27,-.005,ray.y));
        vec3 tint=vec3(.86,.89,.95);
        float facing=clamp(abs(reflected.z),.0,1.);
        float lit=mix(.014,.89,smoothstep(.54,.84,pane.z))*dusk;
        float sheen=.097+.13*pow(1.-facing,2.)+.052*fract(pane.z*7.);
        float edgeLight=pow(max(0.,1.-abs(ray.x+.54)),8.);
        vec3 glass=sky*sheen*tint+vec3(.012,.016,.019);
        float border=min(min(aperture.y,1.-aperture.y),min(pane.x,1.-pane.x));
        glass+=room*(lit+.027)+vec3(.091,.023,.003)*lit;
        glass+=vec3(.068,.043,.023)*edgeLight;
        glass*=.51+.49*smoothstep(.04,.34,aperture.y);
        glass*=.65+.35*smoothstep(.0,.131,pane.x);
        glass*=1.-.36*(1.-central)*smoothstep(.78,.997,aperture.y);
        glass*=1.-.5*smoothstep(.964,1.,aperture.y);
        glass*=mix(.38,1.,smoothstep(.0,.085,border));
        vec3 silver=vec3(.33,.31,.306)*(.72+.28*smoothstep(-.67,.69,ray.x));
        silver+=vec3(.144,.105,.062)*edgeLight;
        silver*=.90+.075*pane.y+.052*pane.z;
        float dx=min(abs(pane.x-.5),min(pane.x,1.-pane.x));
        float mullion=bar(dx,.008,pixel.x);
        float transom=bar(abs(pane.y-.601),.007,pixel.y);
        float joint=bar(dx,.003,pixel.x);
        float band=bar(abs(pane.y-.36),.006,pixel.y);
        silver*=1.-.46*joint;
        silver*=1.-.3*bar(abs(pane.y-.19),.003,pixel.y);
        silver*=1.-.39*bar(abs(pane.y-.028),.027,pixel.y);
        glass=mix(glass,silver*.87,max(transom,mullion)*central);
        vec3 color=mix(silver,glass,smoothstep(.36-.5*pixel.y,.36+.5*pixel.y+.00001,pane.y));
        color*=1.-.42*max(band,bar(min(pane.y,1.-pane.y),.004,pixel.y));
        float haze=smoothstep(26.,580.,distanceToPane);
        gl_FragColor=vec4(mix(mix(glass,color,central),vec3(.24,.29,.36),haze),1.);
        #include <colorspace_fragment>
      }`,
    toneMapped: false,
  });
  return dusk;
}

// One planar reflection spans both the drive and the lobby. Using a single
// plane avoids recursive renders and a reflection seam at the moving doors.
export function polishedStone() {
  const sheet = new Reflector(new T.PlaneGeometry(66, 60), {
    textureWidth: 448,
    textureHeight: 288,
    multisample: 0,
    clipBias: 0.003,
    color: 0x848380,
  });
  sheet.position.set(0, 0.014, 0);
  sheet.rotation.x = -Math.PI / 2;
  const mat = sheet.material;
  mat.transparent = true;
  mat.depthWrite = false;
  mat.uniforms.strength = { value: 0 };
  mat.vertexShader =
    "varying vec2 paving;\n" +
    mat.vertexShader.replace("void main() {", "void main() {\n paving=position.xy;");
  mat.fragmentShader =
    "varying vec2 paving; uniform float strength;\n" +
    mat.fragmentShader
      .replace(
        "vec4 base = texture2DProj( tDiffuse, vUv );",
        `
    vec2 projected = vUv.xy/vUv.w;
    float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005838))))-.5;
    float z = -paving.y;
    float outside=smoothstep(-1.,2.,z);
    vec2 blur = vec2(.0014,.004)*(1.+outside);
    projected.y += grain*.0025;
    vec4 base = texture2D(tDiffuse, projected)*.4;
    base += .15*(texture2D(tDiffuse,projected+blur)+texture2D(tDiffuse,projected-blur));
    base += .15*(texture2D(tDiffuse,projected+vec2(-blur.x,blur.y))+texture2D(tDiffuse,projected+vec2(blur.x,-blur.y)));
    `,
      )
      .replace(
        "#include <colorspace_fragment>",
        `
    #include <colorspace_fragment>
    float fade=(1.-smoothstep(13.,24.9,z))*smoothstep(-30.,-26.,z);
    gl_FragColor.a=strength * fade * mix(.24,.46,outside);
    `,
      );
  return sheet;
}
