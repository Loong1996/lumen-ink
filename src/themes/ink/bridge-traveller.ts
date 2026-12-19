import * as THREE from 'three';
import { Brush, tau, v } from './bridge-paint';

const { sin, cos, PI } = Math;
const black = 0x182226,
  robe = 0x38494d,
  linen = 0xd7d5c3,
  hair = 0x151a1b;
const skin = 0xbd997b,
  cane = 0x704830;
const grip = v(0.15, 0.744, 0.073);

// The loom of the paper, its rim, bamboo ribs and sliding runner rotate as
// one about the hand. Both the top and the underside are seen from the boat.
function parasol(compact: boolean) {
  const out = new Brush();
  const ribs = compact ? 20 : 32;
  const vertex = (a: number, r: number, h: number) => v(cos(a) * r, h, sin(a) * r);
  const panels = [0xc23622, 0xd44026, 0xc1331d, 0xbb311e, 0xd14b2a];
  for (let j = 0; j < ribs; j++) {
    const a = (j * tau) / ribs,
      b = ((j + 1) * tau) / ribs;
    const color = panels[j % panels.length];
    const wash = 0.8 - 0.18 * cos(a) + 0.08 * sin(a);
    const leaf = (r1: number, h1: number, r2: number, h2: number, c: number, t: number, u: number) => {
      out.quad(
        vertex(a, r1, h1),
        vertex(b, r1, h1),
        vertex(b, r2, h2),
        vertex(a, r2, h2),
        c,
        t * wash,
        u * wash
      );
    };
    leaf(0.01, 0.608, 0.185, 0.546, color, 1.18, 1.06);
    leaf(0.185, 0.546, 0.419, 0.414, color, 1.06, 0.9);
    leaf(0.419, 0.414, 0.432, 0.407, 0xf3ac66, 0.78, 0.66);
    leaf(0.432, 0.407, 0.47, 0.39, color, 0.8, 0.68);
    leaf(0.47, 0.39, 0.477, 0.385, 0x712b20, 0.85, 0.77);
    const rod = vertex(a, 0.482, 0.382);
    const root = vertex(a, 0.186, 0.54);
    out.stroke([v(0, 0.602, 0), root, rod], [0.005, 0.0034, 0.0026], 0x793321, 3);
    if (!compact || j % 2 === 0) out.stroke([v(0, 0.259, 0), root], 0.0027, 0x9f6538, 3);
    if (!compact) {
      const m = (a + b) * 0.5;
      out.tri(vertex(a, 0.043, 0.605), vertex(m, 0.129, 0.571), vertex(b, 0.043, 0.605), 0x87271a);
      out.stroke([rod, vertex(b, 0.482, 0.382)], 0.002, 0x612b22, 3);
    }
  }
  out.turn(
    0,
    0,
    [
      [-0.16, 0.013, 0.58],
      [-0.13, 0.014, 1],
      [-0.12, 0.009, 0.85],
      [0.608, 0.008, 0.86],
      [0.662, 0.007, 1],
    ],
    6,
    cane
  );
  out.turn(
    0,
    0,
    [
      [0.218, 0.012, 0.65],
      [0.249, 0.021, 1],
      [0.265, 0.017, 0.85],
    ],
    7,
    0x432d20
  );
  out.turn(
    0,
    0,
    [
      [0.598, 0.04, 0.7],
      [0.62, 0.032, 1.1],
      [0.628, 0.015, 0.86],
      [0.644, 0.012, 0.78],
    ],
    9,
    0x4f2c1d
  );
  const mesh = out.mesh('朱砂油纸伞');
  mesh.position.copy(grip);
  return mesh;
}

function figure(compact: boolean) {
  const out = new Brush();
  const n = compact ? 9 : 14;
  // Cross sections: height, centreline, fore-aft radius, half breadth.
  function loft(color: number, sections: number[][], fold = 0) {
    let previous: number[] = [];
    for (const [y, x, rx, rz] of sections) {
      const ring = [];
      for (let i = 0; i < n; i++) {
        const a = (tau * i) / n,
          wrinkle = 1 + fold * cos(a * 5 + y * 2.6);
        ring.push(
          out.point(
            v(x + rx * cos(a) * wrinkle, y, rz * sin(a) * wrinkle),
            color,
            0.76 + 0.195 * cos(a - 0.4) + fold * sin(a * 5) * 2
          )
        );
      }
      if (previous.length) out.join(previous, ring);
      else out.cap(ring);
      previous = ring;
    }
    out.cap(previous);
  }

  // A long travelling robe over the trousers. The hem is fuller on the
  // trailing side, with a narrow overlap, an indigo sash and a pale collar.
  loft(
    robe,
    [
      [0.191, -0.043, 0.175, 0.118],
      [0.25, -0.027, 0.159, 0.112],
      [0.415, -0.016, 0.118, 0.104],
      [0.53, -0.005, 0.085, 0.089],
      [0.586, 0, 0.068, 0.084],
    ],
    0.095
  );
  loft(
    0x52696a,
    [
      [0.565, 0, 0.075, 0.087],
      [0.693, -0.003, 0.082, 0.102],
      [0.767, 0.005, 0.073, 0.12],
      [0.818, 0.012, 0.049, 0.069],
      [0.825, 0.016, 0.037, 0.043],
    ],
    0.032
  );
  loft(black, [
    [0.55, 0, 0.079, 0.091],
    [0.58, 0, 0.079, 0.089],
    [0.606, 0, 0.074, 0.091],
  ]);
  loft(0x9d5036, [
    [0.571, 0, 0.081, 0.092],
    [0.584, 0, 0.08, 0.092],
  ]);
  loft(skin, [
    [0.788, 0.02, 0.038, 0.041],
    [0.87, 0.027, 0.031, 0.033],
  ]);
  loft(linen, [
    [0.798, 0.02, 0.056, 0.062],
    [0.829, 0.019, 0.047, 0.052],
    [0.842, 0.019, 0.038, 0.045],
  ]);
  out.stroke(
    [v(-0.02, 0.839, 0.022), v(0.018, 0.807, 0.066), v(0.07, 0.752, 0.072), v(0.061, 0.651, 0.082)],
    [0.008, 0.014, 0.011, 0.006],
    linen
  );
  out.stroke(
    [v(0.045, 0.57, 0.076), v(0.016, 0.438, 0.119), v(-0.079, 0.202, 0.127)],
    [0.004, 0.008, 0.01],
    0x252f31
  );
  for (const side of [-1, 1]) {
    // Keep the overlapping robe and sleeve edges legible on the return trip.
    out.stroke(
      [v(-0.061, 0.566, side * 0.055), v(-0.117, 0.414, side * 0.07), v(-0.19, 0.208, side * 0.088)],
      [0.002, 0.006, 0.003],
      0x617272,
      3
    );
    out.stroke(
      [v(-0.013, 0.828, side * 0.049), v(0.04, 0.79, side * 0.088), v(0.065, 0.745, side * 0.096)],
      [0.009, 0.012, 0.008],
      linen,
      4
    );
    const shoulder = v(0.001, 0.745, side * 0.099);
    const elbow = v(0.048, 0.627, side * 0.14);
    const hand = side > 0 ? grip : v(0.16, 0.646, 0.044);
    const cuff = v(hand.x - 0.035, hand.y - 0.018, hand.z + side * 0.023);
    out.stroke([shoulder, elbow, cuff], [0.059, 0.079, 0.062], 0x3e5558, 7);
    out.stroke([cuff, cuff.clone().lerp(hand, 0.37)], [0.058, 0.055], linen, 7);
    out.stroke([cuff, hand, hand.clone().add(v(0.015, 0.018, -0.002))], [0.029, 0.023, 0.015], skin, 7);
    out.tri(
      elbow.clone().add(v(-0.076, -0.162, 0)),
      shoulder.clone().add(v(0.004, 0, side * 0.054)),
      cuff.clone().add(v(-0.02, 0, side * 0.055)),
      0x455c60
    );
  }
  // Brow, nose, jaw, chignon and hairpin. Kept in profile at normal scale.
  loft(skin, [
    [0.847, 0.052, 0.035, 0.031],
    [0.866, 0.039, 0.062, 0.052],
    [0.907, 0.036, 0.071, 0.059],
    [0.954, 0.026, 0.062, 0.057],
    [0.99, 0.016, 0.025, 0.038],
  ]);
  for (const side of [-1, 1]) {
    out.tri(v(0.102, 0.917, 0), v(0.117, 0.895, 0.001), v(0.099, 0.891, side * 0.017), 0xbb9271);
    const face = (x: number, y: number, z: number) => v(x, y, side * z);
    out.stroke(
      [face(0.049, 0.927, 0.062), face(0.079, 0.919, 0.05), face(0.099, 0.917, 0.031)],
      [0.002, 0.004, 0.001],
      black,
      3
    );
    out.stroke(
      [face(0.07, 0.91, 0.054), face(0.082, 0.906, 0.049), face(0.094, 0.904, 0.035)],
      [0.001, 0.0031, 0.0014],
      black,
      3
    );
    out.stroke(
      [face(0.088, 0.876, 0.038), face(0.101, 0.874, 0.019), face(0.104, 0.873, 0)],
      [0.001, 0.0025, 0.0022],
      0x873e35,
      3
    );
    if (!compact) {
      out.stroke(
        [face(0.018, 0.897, 0.063), face(0.022, 0.884, 0.063), face(0.024, 0.878, 0.061)],
        [0.008, 0.009, 0.005],
        skin
      );
      out.stroke(
        [face(0.025, 0.88, 0.062), face(0.024, 0.862, 0.059), face(0.023, 0.854, 0.059)],
        [0.002, 0.002, 0.004],
        0xba8747
      );
      out.stroke(
        [
          face(0.036, 0.952, 0.06),
          face(0.032, 0.927, 0.066),
          face(0.03, 0.908, 0.062),
          face(0.041, 0.884, 0.057),
        ],
        [0.016, 0.012, 0.004, 0.001],
        hair
      );
    }
  }
  loft(hair, [
    [0.833, -0.026, 0.025, 0.041],
    [0.869, -0.019, 0.041, 0.065],
    [0.914, 0.003, 0.063, 0.072],
    [0.943, 0.021, 0.077, 0.068],
    [0.991, 0.006, 0.065, 0.054],
    [1.009, 0, 0.027, 0.027],
  ]);
  loft(0x111819, [
    [0.938, -0.055, 0.026, 0.025],
    [0.976, -0.064, 0.048, 0.046],
    [1.015, -0.058, 0.033, 0.033],
    [1.026, -0.061, 0.013, 0.017],
  ]);
  out.stroke([v(-0.079, 0.98, -0.056), v(-0.064, 1.008, 0.086)], 0.004, 0xb87b41);
  out.stroke(
    [v(-0.067, 1.004, 0.069), v(-0.063, 1.009, 0.079), v(-0.062, 1.011, 0.088)],
    [0.004, 0.009, 0.003],
    0xb53a26,
    5
  );
  out.stroke(
    [v(-0.03, 0.877, 0.01), v(-0.066, 0.806, 0.02), v(-0.095, 0.723, 0.02), v(-0.124, 0.66, 0.034)],
    [0.028, 0.037, 0.028, 0.006],
    hair,
    6
  );
  if (!compact) {
    out.stroke(
      [v(-0.065, 0.97, 0.02), v(-0.092, 0.939, 0.028), v(-0.086, 0.87, 0.055)],
      [0.009, 0.011, 0.004],
      0xa53623,
      3
    );
  }
  return out.mesh('行旅 · 衣袂');
}

function boot(side: number) {
  const out = new Brush();
  const at = (x: number, y: number) => v(x, y, side * 0.05);
  out.stroke(
    [at(-0.01, 0.025), at(-0.015, 0.144), at(0.022, 0.29), at(0.01, 0.385)],
    [0.029, 0.043, 0.054, 0.039],
    black,
    6
  );
  out.stroke([at(0, 0.069), at(-0.01, 0.096)], 0.036, 0x969789, 6);
  out.stroke(
    [at(-0.035, 0.026), at(0.022, 0.023), at(0.103, 0.032), at(0.12, 0.045)],
    [0.023, 0.032, 0.019, 0.006],
    0x171918,
    6
  );
  out.box(0.032, 0.001, side * 0.05, 0.138, 0.011, 0.053, 0x333630);
  return out.mesh('行旅 · 足');
}

export function createTraveller(deck: (x: number) => number, stride: number, compact: boolean) {
  const object = new THREE.Group(),
    torso = new THREE.Group();
  const traveller = figure(compact);
  const shade = parasol(compact);
  const feet = [boot(1), boot(-1)];
  torso.add(traveller, shade);
  object.add(torso, ...feet);
  object.name = '过桥人';
  const steps = 86;
  const crossing = steps / 1.85,
    pause = 2.75;
  const height = (n: number) => deck((n + 0.5) * stride);
  function update(time: number, night: number, rain: number) {
    // A stride ends on top of a tread. Keep one shoe planted while the other
    // clears the two intervening risers, then reverse at the dry landing.
    const clock = time + crossing * 0.5 - 0.24;
    const trips = Math.floor(clock / (crossing + pause));
    const partial = clock - trips * (crossing + pause);
    const sign = trips % 2 === 0 ? 1 : -1;
    const s = Math.min(partial * 1.85, steps) - steps / 2;
    const fixed = Math.floor(s),
      u = s - fixed;
    const prev = height(fixed - 1),
      mid = height(fixed),
      next = height(fixed + 1);
    const floor = THREE.MathUtils.lerp((prev + mid) / 2, (mid + next) / 2, u);
    const ease = THREE.MathUtils.smoothstep(u, 0, 1);
    const ahead =
      next > prev ? THREE.MathUtils.smoothstep(u, 0, 0.55) : THREE.MathUtils.smoothstep(u, 0.45, 1);
    const lift = sin(u * PI);
    const turn = THREE.MathUtils.smoothstep(partial - crossing, 0.25, pause - 0.35);
    object.position.set(sign * s * stride, floor, 0.478);
    object.rotation.y = (sign > 0 ? 0 : PI) + PI * turn;
    const j = Math.abs(fixed % 2);
    feet[j].position.set((fixed + 0.5 - s) * stride, mid - floor, 0);
    feet[1 - j].position.set(
      (fixed - 0.5 + 2 * ease - s) * stride,
      THREE.MathUtils.lerp(prev, next, ahead) - floor + lift * (0.06 + Math.abs(next - prev) * 0.26),
      0
    );
    torso.position.y = lift * 0.018 + 0.005 * sin(time * 2.65);
    torso.rotation.z = -0.017 - 0.15 * (next - prev) - 0.025 * rain + 0.009 * sin(time * 4);
    shade.rotation.z = 0.108 + 0.036 * sin(time * 1.1) + 0.025 * lift + 0.12 * rain * sin(time * 1.68 + 0.3);
    shade.rotation.x = 0.101 + 0.027 * sin(time * 0.77) + 0.072 * rain;
    shade.material.color.setRGB(1 + night * 0.27 - rain * 0.048, 1 - 0.21 * night, 1 - 0.13 * night);
  }
  return { object, update };
}
