import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { skyAt } from "./path.js";

// The two photographic layers straddle the geometry. Both sample untagged
// display-referred WebPs so the first frame matches the CSS loading image.
const vertexShader = `
  varying vec2 screen;
  void main() {
    screen = vec2(uv.x, 1.0 - uv.y);
    gl_Position = vec4(position.xy, 0.999999, 1.0);
  }
`;
const common = `
  varying vec2 screen;
  uniform float progress, aspect;
  vec2 cover(float ratio) {
    return min(vec2(1.), vec2(aspect / ratio, ratio / aspect));
  }
  vec4 photo(sampler2D t, vec2 uv) {
    return texture2D(t, vec2(uv.x, 1. - uv.y));
  }
`;

const skylineShader =
  common +
  `
  uniform sampler2D city, daybreak;
  uniform float centre, lens, pitch, altitude;
  void main() {
    // Project the same world-space ray as the Three camera. The horizon
    // falls as the gimbal levels out. There is no change of location or
    // time of day between the first gap in the clouds and the portico.
    vec2 slope = vec2((screen.x-centre)*aspect, .5-screen.y) * lens;
    float c=cos(pitch), s=sin(pitch);
    vec3 dir=normalize(vec3(slope.x, slope.y*c-s, slope.y*s+c));
    float bearing=atan(slope.x,c+.38*slope.y*s);
    float elevation=atan(dir.y,dir.z);
    // The first row of actual buildings is several hundred metres closer
    // than this skyline. Only the lower part of the vista shows parallax.
    float height=clamp(altitude/160.,0.,1.);
    float horizon=.31-.218*height;
    float v=horizon-elevation*1.29;
    vec2 uv=vec2(.5+.526*bearing,v);
    vec3 town=photo(city,clamp(uv,.001,.999)).rgb;
    float sun=exp(-3.8*length(vec2(bearing+.67,elevation-.11)));
    vec3 air=vec3(.84,.88,.97)+vec3(.16,.065,.0)*sun;
    vec3 distant=mix(town,air,.108+.108*exp(-18.*abs(v-.31)));
    vec2 highUV=vec2(.5+.51*bearing,clamp(.245+.42*v,.003,.28));
    vec3 highSky=photo(daybreak,highUV).rgb;
    distant=mix(highSky,distant,smoothstep(-.255,.066,v));
    gl_FragColor=vec4(distant,1.);
  }
`;

const cloudShader =
  common +
  `
  uniform sampler2D daybreak, cloudbank, cloud;
  uniform float centre;
  vec4 sunlight() {
    vec2 offset=(screen-vec2(centre-.64/aspect,.21))*vec2(aspect,.95);
    float glow=exp(-2.94*length(offset));
    float amount=(.18*glow+.008*(1.-screen.y))*
      smoothstep(.06,.144,progress)*(1.-smoothstep(.164,.309,progress));
    return vec4(1.,.855,.628,1.)*amount;
  }
  // Project each bank from its own distance to the camera. As the lens
  // advances, nearer banks expand and pass the edges first.
  vec4 bank(sampler2D tex, vec2 ray, vec2 origin, vec2 span, float depth) {
    vec2 uv = (ray * depth - origin) / span + .5;
    vec4 vapor = photo(tex, uv);
    vec2 edge = min(uv, 1. - uv);
    vapor.a *= smoothstep(0., .06, min(edge.x, edge.y));
    return vapor;
  }
  vec4 over(vec4 base, vec4 layer, float opacity) {
    float alpha = layer.a * opacity;
    return mix(base, vec4(layer.rgb, 1.), alpha);
  }
  void main() {
    vec4 light=sunlight();
    if(progress >= .154) {
      gl_FragColor=light;
      return;
    }
    float fly = progress / .154;
    vec2 ray = screen - vec2(.5, .595);
    vec2 skyUV = .5 + (screen - .5) * cover(1.777) / (1. + .79 * fly);
    skyUV.y += .17 * fly;
    vec3 sky = photo(daybreak, skyUV).rgb;

    // Erode the deck from its low valley. Two scales of rolling cloud
    // detail keep the leading edge irregular and attached to the vapour.
    float slope = dot(sky, vec3(.4, .45, .15)) - .83;
    vec2 detailUV = vec2(.5, .73) + ray * vec2(min(.65, aspect * .36), .51) * (1. - .58 * fly);
    float detail = photo(daybreak, detailUV).r - .8;
    float ridge = length(ray * vec2(.99, 1.16));
    // Avoid projecting foreground vapour texture into clear sky.
    ridge += (.31 * slope + .26 * detail) * smoothstep(.15, .42, screen.y);
    ridge += .08 * ray.x + .11 * ray.y;
    float hole = smoothstep(.225, .94, fly) * 1.04 - .071;
    float alpha = smoothstep(hole - .14, hole + .15, ridge);
    alpha = mix(1., alpha, smoothstep(.18, .39, fly));
    float mist = 1. - smoothstep(.66, 1., fly);
    vec4 result = vec4(sky * alpha, alpha) * mist;

    // One high veil, two opposing side banks and a low foreground shelf.
    // Their bases drift down as we descend, leaving wisps below the hotel.
    ray.x *= clamp(aspect, .81, 2.25);
    float entry = smoothstep(.045, .34, fly);
    vec4 high = bank(cloudbank, ray, vec2(-.08, -.184), vec2(1.1, .22), 1. - .96 * fly);
    result = over(result, high, .48 * entry * (1. - smoothstep(.46, .76, fly)));
    vec4 right = bank(cloud, ray, vec2(.415, .038), vec2(-.91, .56), 1. - .82 * fly);
    result = over(result, right, .94 * entry * (1. - smoothstep(.71, 1., fly)));
    vec4 left = bank(cloudbank, ray, vec2(-.472, .073), vec2(1.12, .43), 1. - .85 * fly);
    result = over(result, left, entry * (1. - smoothstep(.74, 1., fly)));
    vec4 nearBank = bank(cloudbank, ray, vec2(.048, .239), vec2(1.84, .52), 1. - 1.15 * fly);
    result = over(result, nearBank, entry * (1. - smoothstep(.54, .85, fly)));
    // Thin condensed vapour between the banks and the roof. Its optical
    // thickness falls as we fly beneath the clouds, well after the title.
    float vapour=(.2+.54*abs(detail))*(1.-smoothstep(.34,.80,fly));
    vec3 haze=mix(vec3(.89,.92,.96),vec3(1.,.924,.788),.75*(1.-screen.x));
    vec4 drift=result+(1.-result.a)*vec4(haze,1.)*vapour;
    gl_FragColor=drift*(1.-light.a)+light;
  }
`;

export default function Flight({ motion, timing, maps }) {
  const { daybreak, cloudbank, cloud, district: city } = maps;
  const skyline = useRef();
  const clouds = useRef();
  const uniforms = useMemo(
    () => ({
      progress: { value: 0 },
      aspect: { value: 1 },
      centre: { value: 0.5 },
      city: { value: city },
      lens: { value: 1 },
      pitch: { value: 0 },
      altitude: { value: 0 },
      daybreak: { value: daybreak },
      cloudbank: { value: cloudbank },
      cloud: { value: cloud },
    }),
    [daybreak, cloudbank, cloud, city],
  );

  useFrame(({ size, camera }) => {
    const p = motion.p;
    skyline.current.visible = p < 0.411;
    clouds.current.visible = p < 0.309;
    if (p >= 0.411) return;
    // Fiber reconciles uniform objects onto each material at mount.
    for (const mesh of [skyline.current, clouds.current]) {
      mesh.material.uniforms.progress.value = p;
      mesh.material.uniforms.aspect.value = size.width / size.height;
    }
    const sky = skyline.current.material.uniforms;
    sky.centre.value = 0.5 + (0.5 * timing.current.rail * skyAt(p).rail) / size.width;
    clouds.current.material.uniforms.centre.value = sky.centre.value;
    sky.altitude.value = camera.position.y;
    sky.lens.value = 2 / camera.projectionMatrix.elements[5];
    sky.pitch.value = -camera.rotation.x;
  });

  return (
    <>
      <mesh ref={skyline} frustumCulled={false} renderOrder={-100} layers={1}>
        <planeGeometry args={[2, 2]} />
        <shaderMaterial
          uniforms={uniforms}
          vertexShader={vertexShader}
          fragmentShader={skylineShader}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={clouds} frustumCulled={false} renderOrder={100} layers={1}>
        <planeGeometry args={[2, 2]} />
        <shaderMaterial
          uniforms={uniforms}
          vertexShader={vertexShader}
          fragmentShader={cloudShader}
          transparent
          premultipliedAlpha
          depthTest={false}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </>
  );
}
