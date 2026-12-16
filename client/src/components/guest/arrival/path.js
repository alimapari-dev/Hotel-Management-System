// All distances are in metres. The entrance is z=0, the room threshold is z=-55.
export const DOOR = 0.82;
export const clamp = (t) => Math.max(0, Math.min(1, t));
// One continuous follower avoids restarting a tween for every trackpad event.
// Limit travel per frame so a fast swipe still passes through the doorways.
export function followScroll(position, target, elapsedMs) {
  const gap = target - position;
  if (Math.abs(gap) < 0.00004) return target;
  const dt = Math.max(0, Math.min(elapsedMs, 48)) / 1000;
  // A short wheel burst covers a lot of altitude. Limit its speed in both
  // directions through the cloud deck, including on slow refresh displays.
  const flight = 1 - ease(0.25, 0.39, position);
  // A continuous soft cap keeps a fling from suddenly changing gear when
  // the remaining distance falls inside the wheel smoothing interval.
  const limit = 0.42 - 0.214 * flight;
  const decay = -Math.expm1(-dt / (0.074 + 0.061 * flight));
  const step = limit * dt;
  if (!step) return position;
  return position + step * Math.tanh((gap * decay) / step);
}
export function ease(a, b, t) {
  const k = clamp((t - a) / (b - a));
  return k * k * (3 - 2 * k);
}

export const chapters = [
  [0, "Above Mumbai"],
  [0.192, "The hotel"],
  [0.396, "Arrival"],
  [0.49, "Grand lobby"],
  [0.667, "Guest floor"],
  [DOOR, "Your door"],
  [0.901, "Inside"],
  [1, "Your room"],
];

export const TITLE_END = 0.072;
export const SKY_END = 0.192;
export function lensAspect(width, height, rail) {
  return (width - rail) / height;
}

export function skyAt(p) {
  return {
    title: 1 - ease(0.024, TITLE_END, p),
    drift: ease(0, TITLE_END, p),
    rail: ease(0.146, SKY_END, p),
  };
}

// Interpolate time as well as space so neighbouring spans share velocity.
function track(keys, p) {
  const i = keys.findIndex((k) => k[0] >= p);
  if (i < 0) return keys.at(-1).slice(1);
  if (!i) return keys[0].slice(1);
  const a = keys[Math.max(0, i - 2)],
    b = keys[i - 1],
    c = keys[i],
    d = keys[Math.min(keys.length - 1, i + 1)];
  const span = c[0] - b[0],
    u = (p - b[0]) / span;
  return b.slice(1).map((v, k) => {
    const j = k + 1;
    const start = (c[j] - a[j]) / (c[0] - a[0]),
      end = (d[j] - b[j]) / (d[0] - b[0]);
    return v + (c[j] - v) * u * u * (3 - 2 * u) + span * u * (1 - u) * ((1 - u) * start - u * end);
  });
}

// Project all eight bounds into the camera basis. Reserve room above the model
// for the title, below it for assistance and on the sides for touch targets.
function fit(plan, aspect, fov, angle) {
  const tan = Math.tan((fov * Math.PI) / 360),
    c = Math.cos(angle),
    s = Math.sin(angle);
  let reach = 0;
  for (const x of [-plan.width / 2, plan.width / 2])
    for (const z of [-plan.depth / 2, plan.depth / 2])
      for (const y of [-1.1, (plan.height || 3) - 1.1]) {
        const axis = x * s + z * c,
          forward = 0.6 * axis + 0.8 * y;
        const vertical = 0.6 * y - 0.8 * axis;
        const horizontal = x * c - z * s;
        reach = Math.max(
          reach,
          forward + Math.abs(horizontal) / (0.88 * aspect * tan),
          forward + Math.abs(vertical) / ((vertical > 0 ? 0.86 : 0.71) * tan),
        );
      }
  return reach;
}
export function cameraAt(p, aspect, room = { width: 5, depth: 7.6, cx: 0 }, orbit = 0, zoom = 1) {
  const portrait = clamp((1.22 - aspect) * 1.55);
  const wide = 1 + portrait * 0.65;
  const f = 51 + portrait * 18;
  const center = room.cx;
  const angle = roomAngle(p, orbit),
    endFov = 33 + portrait * 9;
  const distance = fit(room, aspect, endFov, angle) / zoom;
  const x = center + Math.sin(angle) * distance * 0.6;
  const z = -55 + (room.cz ?? -room.depth * 0.5),
    y = 1.1 + distance * 0.8;
  // t, eye xyz, target xyz, vertical field of view
  const scope = ease(1.68, 2.35, aspect);
  const aerialLens =
    44 + 35 * portrait - 7 * scope - 3.9 * ease(1.4, 1.94, aspect) * (1 - ease(0.12, 0.193, p));
  const pose = track(
    [
      // A stabilised descent. Hold a nearly fixed lens through the clouds,
      // then gradually open it as the camera comes down to walking height.
      [0, 0, 243, 256 + 105 * portrait, 0, 65, -10, aerialLens + 5 + 5 * portrait],
      [0.05, 0, 190 + 26 * portrait, 211 + 104 * portrait, 0, 52, -10, aerialLens + 2 + 5 * portrait],
      [0.1, 0, 138 + 35 * portrait, 170 + 85 * portrait, 0, 36, -9, aerialLens + 3 * portrait],
      [0.15, 0, 89 + 25 * portrait, 136 + 79 * portrait, 0, 23, -8, aerialLens],
      [0.195, 0, 55 + 9 * portrait, 108 + 74 * portrait, 0, 13.8, -5, aerialLens + 1],
      [0.225, 0, 35 + 2 * portrait, 87 + 62 * portrait, 0, 10.4, -4, f - 3 + 8 * portrait - 4.3 * scope],
      [0.253, 0, 21.3 + 5.4 * portrait, 66 * wide, 0, 8.1, -2, f + 1 + 4 * portrait - 2.9 * scope],
      [0.28, 0, 12.6 + 6 * portrait, 49 * wide, 0, 6.45, 0, f + 3 - scope],
      [0.307, 0, 6.82 + 5 * portrait, 37.6 * wide, 0, 4.73, 0, f + 4],
      [0.336, 0, 3.22 + 3.8 * portrait, 27.5 * wide, 0, 3.59, 0, f + 5],
      [0.366, 0, 1.86 + 1.56 * portrait, 18.3 * wide, 0, 2.93, 0, f + 6],
      [0.397, 0, 1.63 + 0.38 * portrait, 10.52 + 5.86 * portrait, 0, 2.34, -1, f + 7],
      [0.429, 0, 1.63 + 0.055 * portrait, 4.24 + 1.73 * portrait, 0, 2.21, -6, f + 8],
      [0.454, 0, 1.63, 0, 0, 2.3, -11, f + 9],
      [0.49, 0, 1.63, -5.4, 0, 2.46, -16, f + 10],
      [0.53, 0, 1.63, -11.4, 0, 2.4, -22, f + 10],
      [0.56, 0, 1.63, -15.9, 0, 2.04, -26, f + 10],
      [0.595, 0, 1.63, -21.1, 0, 1.7, -31, f + 9],
      [0.655, 0, 1.63, -30, 0, 1.59, -40, f + 6],
      [0.72, 0, 1.63, -41, 0, 1.5, -50, f + 4],
      [0.79, 0, 1.53, -50.6, 0, 1.39, -55, f + 3],
      [DOOR, 0, 1.46, -52.15, 0, 1.32, -55, f + 2],
      [0.842, 0, 1.46, -52.77, 0, 1.32, -55.75, f + 2],
      [0.87, 0, 1.5, -54.67, 0, 1.4, -58, f + 10],
      [0.9, 0, 1.64, -56.85, 0, 1.35, -60, f + 11],
      [0.925, 0, 2.15, -57.28, center * 0.7, 1.03, z - 0.85, f + 11],
      [0.936, 0, 3.78, -57.13, center * 0.88, 0.78, z - 0.23, f + 8],
      [
        0.968,
        (x - center) * 0.55 + center,
        y * 0.63,
        z + Math.cos(angle) * distance * 0.35,
        center,
        0.86,
        z,
        endFov + 13,
      ],
      [1, x, y, z + Math.cos(angle) * distance * 0.6, center, 1.1, z, endFov],
    ],
    p,
  );
  if (p < 0.225) {
    // Aim the gimbal by projection. The same roofline remains centred as
    // the tablet/phone lens and the available width behind the rail change.
    const [, y, range, , , targetZ, fov] = pose;
    const pitch = Math.atan2(y - 12, range + 7);
    const offset = 0.34 * (1 - ease(0.031, 0.21, p));
    const aim = pitch - Math.atan(offset * Math.tan((fov * Math.PI) / 360));
    const target = y - (range - targetZ) * Math.tan(aim);
    pose[4] = target + (pose[4] - target) * ease(0.192, 0.225, p);
  }
  return pose;
}

export function roomAngle(p, orbit) {
  // Retrace the short arc to the threshold even after several full drag turns.
  return 0.53 + Math.atan2(Math.sin(orbit), Math.cos(orbit)) * ease(0.936, 0.997, p);
}
