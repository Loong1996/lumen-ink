import { ease } from './voyage.ts';
import { paperY, ridge, windowY, windowZ } from './coordinates.ts';

type Shot = [at: number, x: number, y: number, z: number, pitch: number, yaw: number, fov: number];

// Monotone cubic interpolation. Keep each component inside its two endpoints,
// especially at the arch, where a camera overshoot would hit the masonry.
function curve(keys: Shot[], q: number, out: Shot) {
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1][0] < q) i++;
  const a = keys[i],
    b = keys[i + 1],
    prev = keys[i - 1],
    next = keys[i + 2];
  const span = b[0] - a[0],
    t = (q - a[0]) / span,
    tt = t * t;
  const slope = (l: number, r: number) => (l * r <= 0 ? 0 : (2 * l * r) / (l + r));
  for (let k = 1; k < 7; k++) {
    const delta = (b[k] - a[k]) / span;
    const m0 = prev ? slope((a[k] - prev[k]) / (a[0] - prev[0]), delta) : delta * 0.44;
    const m1 = next ? slope(delta, (next[k] - b[k]) / (next[0] - b[0])) : delta * 0.18;
    out[k] = a[k] + (b[k] - a[k]) * tt * (3 - 2 * t) + span * t * (1 - t) * ((1 - t) * m0 - t * m1);
  }
}

// The river, the moon window and the writing desk all use the same world camera.
const degrees = (radians: number) => (radians * 180) / Math.PI;

export function makeRoute(aspect: number) {
  const v = 1 - ease(0.48, 1.44, aspect);
  const s = Math.max(0.37, Math.min(1.25, (aspect * (1 + 0.38 * v)) / 1.52));
  // Express the banks once in world space, then frame the camera stops
  // from those same positions, even on a narrow phone.
  const boatZ = 6.28;
  const pool = { x: -3.58 * s + 0.27 * v, z: 0.65, scale: 0.437 };
  const bridge = { x: -1.04 * s, z: -6.6 + 1.06 * v, scale: 0.53 - 0.142 * v };
  const bell = {
    x: 3.82 * s,
    y: 4.67 + 0.7 * v,
    z: -14.13 - v * 0.36,
    scale: 0.52 - 0.155 * v,
    yaw: -0.606 * s - v * 0.066,
  };
  const temple = { x: 12.39 * s, y: 4.53 + v * 0.67, z: -19.13, yaw: 0.12, scale: 0.847 * Math.pow(s, 0.29) };
  // Look past the hanging bell on the left towards the western temple hall.
  const reach = (5.2 + 5.9 * v) * bell.scale;
  const fov = 45 + 12 * v;
  const dx = -reach * Math.min(2.1, aspect) * Math.tan((fov * Math.PI) / 360) * 0.47;
  const eyeX = bell.x - dx * Math.cos(bell.yaw) + Math.sin(bell.yaw) * reach;
  const eyeZ = bell.z + dx * Math.sin(bell.yaw) + Math.cos(bell.yaw) * reach;
  const eyeY = bell.y - (1.37 + 1.4 * v) * bell.scale;
  const { x: bx, z: bz, scale: b } = bridge;
  const height = 1 + 0.2 * v;
  const peak = { x: (ridge.x + ridge.lean) * s, y: ridge.height * height, z: ridge.z };
  const lookout = { x: 10.85 * s, y: 34.55 * height, z: -28.0 };
  const skyFov = 49 + 10 * v;
  const azimuth = Math.atan2(peak.x - lookout.x, lookout.z - peak.z);
  const skyYaw = -(azimuth - Math.atan(0.54 * Math.min(aspect, 1.96) * Math.tan((skyFov * Math.PI) / 360)));
  const phone = 1 - ease(0.49, 1.33, aspect);
  const cy = 2.41 + 0.11 * phone,
    cz = 4.89 + 1.52 * phone;
  const heading = -0.116 * s,
    deskY = 13.47 + 3.95 * phone,
    deskZ = 61.7 + 17.3 * phone;
  const study = {
    x: -cz * Math.sin(heading),
    y: deskY - cy,
    z: deskZ - cz * Math.cos(heading),
    yaw: heading,
    phone,
  };
  const pitch = 0.192 + phone * 0.032,
    opening = 0.497 + 0.053 * phone;
  const keys: Shot[] = [
    // Open with the existing panoramic inscription, then skim the waterline.
    [0, 0, 4.6 + 0.55 * v, 30, 0.055 + 0.073 * v, 0, 42 + 15 * v],
    [0.35, 2.05 * s, 2.91 + 0.7 * v, 22.65, 0.03 + 0.021 * v, -0.05 * s, 44 + 15 * v],
    [0.76, 1.22 * s, 1.63 + 0.49 * v, 14.9, 0.001, -0.064 * s, 42 + 17 * v],
    [1, 0.05 * s, 1.33 + 0.33 * v, boatZ + 6.53, 0.012, 0, 39 + 20 * v],
    [1.29, -1.64 * s, 2.65 + 0.42 * v, 10.86, -0.236, 0.22 * s, 43 + 17 * v],
    [1.66, -3.38 * s, 5.11, 4.75, -0.82, 0.062 * s, 47 + 17 * v],
    // A high view of the lotus pool, facing north.
    [2, pool.x, 9 * pool.scale, pool.z + 1.4 * pool.scale, -1.4165, 0, 48 + 18 * v],
    [2.29, -3.46 * s, 3.79, 1.85 + 0.35 * v, -1.063, -0.22 * s, 50 + 15 * v],
    [2.63, -2.23 * s, 2.53, bz + (16.1 + 5 * v) * b, -0.21, -0.18 * s, 45 + 18 * v],
    [3, bx - 0.69 * s * b, 1.57 * b, bz + (15.35 + 4.18 * v) * b, 0.062, -0.041 * s, 42 + 17 * v],
    [3.24, bx - 0.63 * s * b, 1.08 * b, bz + (7.57 + 2 * v) * b, 0.098, -0.096 * s, 49 + 14 * v],
    [3.5, bx, 1.28 * b, bz + 0.17 * b, 0.034, -0.135 * s, 58 + 9 * v],
    [3.68, bx + 0.87 * s, 1.57, bz - 1.82, 0.304, bell.yaw * 0.86, 54 + 10 * v],
    // On the terrace the foreground bell frames the distant tower.
    [4, eyeX, eyeY, eyeZ, 0.127 + 0.043 * v, bell.yaw, fov],
    [4.22, eyeX + 2.36 * s, eyeY + 3.46, eyeZ - 1.25, 0.185, bell.yaw * 0.87, 48 + 12 * v],
    // Rise beside the pagoda, then follow the shoulder above the falls.
    [4.37, 8.3 * s, 11.55 * height, -17.26, 0.301, -0.455 * s, 52 + 13 * v],
    [4.54, 10.3 * s, 19.56 * height, -23.5, 0.314, -0.434 * s, 53 + 12 * v],
    [4.74, 11.93 * s, 28.79 * height, -27.35, 0.088, skyYaw - 0.072 * s, 51 + 11 * v],
    [5, lookout.x, lookout.y, lookout.z, -0.07 - 0.036 * v, skyYaw, skyFov],
    // Arc back across the face of the same mountain, keeping the spur on the right.
    [5.21, 5.43 * s, 31.24 * height, -23.16, -0.022, -0.39 * s - 0.1 * v, 52 + 10 * v],
    [5.36, -0.28 * s, 22.6 * height, -5.3, -0.009, -0.292 * s - 0.016 * v, 54 + 9 * v],
    [5.57, -1.25 * s, 14.9 + 3.82 * v, 32 + 8 * phone, -0.071, -0.146 * s, 51 + 11 * v],
    [
      5.735,
      study.x + Math.sin(heading) * windowZ,
      study.y + windowY,
      study.z + Math.cos(heading) * windowZ,
      -0.115 - 0.063 * phone,
      heading,
      degrees(2 * Math.atan(opening)),
    ],
    [6, 0, deskY, deskZ, -pitch, heading, degrees(2 * Math.atan(opening))],
  ];
  const out: Shot = [0, 0, 0, 0, 0, 0, 0];
  return {
    bridge,
    bell,
    temple,
    pool,
    boatZ,
    peak,
    lookout,
    study,
    skyYaw,
    portrait: v,
    spread: s,
    at(q: number, focus = 0) {
      // Stop the desk orbit smoothly if the visitor rolls back out of the room.
      focus *= ease(5.82, 5.99, q);
      // Ease gently into each chapter without forcing a scroll snap.
      const i = Math.floor(q);
      const u = q - i;
      // Give the long mountain crossings more of the scroll range.
      const bend = i >= 4 ? 0.06 : 0.43;
      const x = i + (1 - bend) * u + bend * ease(0, 1, u);
      curve(keys, x, out);
      out[0] = x;
      if (focus > 0) {
        // A circular orbit keeps the paper in sight. The end pose is exactly
        // perpendicular to its surface, for both drawing and ray picking.
        const theta = Math.atan2(cy - paperY, cz);
        const distance = 3.56 + 0.67 * phone;
        const radial = Math.hypot(cy - paperY, cz) * (1 - focus) + distance * focus;
        const arc = theta * (1 - focus) + Math.PI * 0.5 * focus;
        const z = radial * Math.cos(arc);
        const target = 0.693 + 0.207 * phone;
        const fit = Math.max(3 / (target * aspect), 2.566) / (2 * distance);
        out[1] += (z - cz) * Math.sin(heading);
        out[2] += paperY + radial * Math.sin(arc) - cy;
        out[3] += (z - cz) * Math.cos(heading);
        out[4] -= (Math.PI * 0.5 - pitch) * focus;
        out[6] = degrees(2 * Math.atan(opening * (1 - focus) + fit * focus));
      }
      return out;
    },
  };
}
