import * as THREE from 'three';
import { randomStream } from './pigment';
import { Brush, stoneWash, tau, v } from './bridge-paint';
import { createBanks } from './bridge-banks';
import { createTraveller } from './bridge-traveller';

const radius = 4.005,
  bed = -0.205,
  outer = radius + 0.362;
const crest = 4.61,
  landing = 0.83,
  span = 7.2;
const ink = 0x273332,
  slate = 0x606a66,
  pale = 0xd5d8ca,
  ash = 0xa0a9a1;
const tread = span / 40;
const { sin, cos, abs, min, max } = Math;
const clamp = THREE.MathUtils.clamp;

// Horizontal landings meet a curved crown through two eased transitions.
// Integrating the slope gives a continuous profile for the string courses.
// The actual horizontal treads sample that same profile at their centres.
function deck(x: number) {
  const d = max(0, min(span, abs(x)) - 0.36);
  const grade = (crest - landing) / (span - 0.36 - 1 - 0.55);
  if (d < 2) return crest - grade * d * d * 0.25;
  if (d < span - 0.36 - 1.1) return crest - grade * (d - 1);
  return landing + (grade * (span - 0.36 - d) ** 2) / 2.2;
}

function vault(stone: Brush, compact: boolean) {
  const random = randomStream(419);
  const count = compact ? 31 : 43;
  const blocks = compact ? 3 : 5;
  const arch = (a: number, r: number, z: number) => v(sin(a) * r, bed + cos(a) * r, z);
  for (let i = 0; i < count; i++) {
    const a = (i / count - 0.5) * Math.PI;
    const b = ((i + 1) / count - 0.5) * Math.PI;
    const centre = i === (count - 1) / 2;
    const moist = 1 - Math.pow(abs(sin(a)), 7) * 0.31;
    for (const f of [-1, 1]) {
      const band = (r: number, R: number, z: number, Z: number, c: number, gap = 0, tone = 1) =>
        stone.quad(
          arch(a + gap, r, f * z),
          arch(b - gap, r, f * z),
          arch(b - gap, R, f * Z),
          arch(a + gap, R, f * Z),
          c,
          tone,
          tone * 0.92
        );
      const z = (centre ? 0.919 : 0.853) + random() * 0.009;
      band(radius, outer, 0.834, 0.834, ink);
      band(radius, radius + 0.026, 0.858, z, slate);
      band(
        radius + 0.026,
        outer - 0.025,
        z,
        z,
        centre ? 0xc7c9bb : 0xbfc5bf,
        0.0015,
        (0.83 + 0.27 * random()) * moist
      );
      band(outer - 0.025, outer, z, 0.848, pale, 0.0017, moist);
      band(outer, outer, 0.848, 0.762, slate);
      band(outer, outer + 0.028, 0.79, 0.79, 0x3a4844);
      band(radius + 0.036, radius + 0.053, z + 0.001, z + 0.001, 0x59625e, 0.0013, moist);
      for (const t of [a + 0.0015, b - 0.0015]) {
        stone.quad(
          arch(t, radius + 0.024, 0.832 * f),
          arch(t, outer - 0.024, 0.832 * f),
          arch(t, outer - 0.024, z * f),
          arch(t, radius + 0.024, z * f),
          slate,
          0.37,
          0.71
        );
      }
    }
  }

  // Stagger the soffit joints across the barrel. The centre is in permanent
  // shadow. The mouths receive a broken reflection from the water.
  const rings = count * (compact ? 1 : 2);
  for (let i = 0; i < rings; i++) {
    const a = (i / rings - 0.5) * Math.PI;
    const b = ((i + 1) / rings - 0.5) * Math.PI;
    stone.quad(
      arch(a, radius + 0.006, -0.859),
      arch(b, radius + 0.006, -0.859),
      arch(b, radius + 0.006, 0.859),
      arch(a, radius + 0.006, 0.859),
      0x19201e
    );
  }
  for (let row = 0; row < blocks; row++) {
    const edge = (k: number) => 1.716 * (k / blocks - 0.5);
    const z0 = edge(row) + 0.004,
      z1 = edge(row + 1) - 0.004;
    const offset = (row % 2) * 0.5;
    for (let i = -1; i < count; i++) {
      const a = (max(0, i + offset) / count - 0.5) * Math.PI + 0.0012;
      const b = (min(count, i + 1 + offset) / count - 0.5) * Math.PI - 0.0012;
      if (a >= b) continue;
      const c = 0xb3bcb2,
        tone = (0.68 + random() * 0.61) * (1 - 0.35 * Math.pow(abs(sin(a)), 6));
      const light = (z: number) => tone * (0.16 + 0.68 * Math.pow(abs(z), 2.3));
      const divisions = compact ? 1 : 3;
      for (let k = 0; k < divisions; k++) {
        const u = THREE.MathUtils.lerp(a, b, k / divisions),
          t = THREE.MathUtils.lerp(a, b, (k + 1) / divisions);
        stone.quad(
          arch(u, radius, z0),
          arch(t, radius, z0),
          arch(t, radius, z1),
          arch(u, radius, z1),
          c,
          light(z0),
          light(z1)
        );
      }
    }
  }
}

// Where a horizontal bed joint intersects the arch and the road.
function limits(y: number) {
  const start = Math.sqrt(max(0, outer * outer - (y - bed) ** 2));
  let lo = 0,
    hi = span;
  for (let j = 0; j < 13; j++) {
    const mid = (lo + hi) * 0.5;
    if (deck(mid) - 0.202 > y) lo = mid;
    else hi = mid;
  }
  return [start, lo];
}

function abutments(stone: Brush, compact: boolean) {
  const random = randomStream(902);
  const courses = compact ? 15 : 18;
  const blocks = [0x9ea6a0, 0x919d96, 0xadb2a8, 0x8e9b99, 0x878f89, 0xb1b3ac];
  for (const side of [-1, 1]) {
    const last = (x: number) => bed + Math.sqrt(max(0, outer ** 2 - x ** 2));
    for (const f of [-1, 1]) {
      // Deep unbroken backing under the individual hewn blocks.
      for (let i = 0; i < 80; i++) {
        const a = (i * span) / 80,
          b = ((i + 1) * span) / 80;
        stone.quad(
          v(a * side, last(a), 0.782 * f),
          v(b * side, last(b), 0.782 * f),
          v(b * side, deck(b) - 0.17, 0.782 * f),
          v(a * side, deck(a) - 0.17, 0.782 * f),
          ink
        );
      }
    }
    let row = 0.212;
    for (let j = 0; j < courses; j++) {
      const next =
        row + ((crest - 0.19 - row) / (courses - j)) * (j === courses - 1 ? 1 : 0.85 + 0.3 * random());
      const low = row + 0.005,
        high = next - 0.004;
      const cuts = high > 3.55 ? 5 : high > 2.7 ? 2 : 1;
      const bounds = Array.from({ length: cuts + 1 }, (_, i) => limits(low + ((high - low) * i) / cuts));
      for (let x = -0.52 * random(); x < span;) {
        const end = x + 0.45 + random() * 0.55;
        if (end < bounds[cuts][0] || x > bounds[0][1]) {
          x = end;
          continue;
        }
        const color = blocks[Math.floor(random() * blocks.length)];
        const z = 0.792 + 0.006 * random();
        const tone = (0.75 + random() * 0.36) * (0.66 + 0.34 * Math.min(1, row * 0.86));
        for (let k = 0; k < cuts; k++) {
          const [lo, hi] = bounds[k],
            [l, h] = bounds[k + 1];
          const left = clamp(x + 0.005, lo, hi),
            right = clamp(end - 0.005, lo, hi);
          const topLeft = clamp(x + 0.005, l, h),
            topRight = clamp(end - 0.005, l, h);
          if (left >= right && topLeft >= topRight) continue;
          const a = low + ((high - low) * k) / cuts,
            b = low + ((high - low) * (k + 1)) / cuts;
          for (const f of [-1, 1]) {
            stone.quad(
              v(side * left, a, z * f),
              v(side * right, a, z * f),
              v(side * topRight, b, z * f),
              v(side * topLeft, b, z * f),
              color,
              tone * (0.76 + (0.24 * k) / cuts),
              tone * (0.76 + (0.24 * (k + 1)) / cuts)
            );
          }
        }
        x = end;
      }
      row = next;
    }
    const x = 5.63 * side;
    stone.box(x, -0.29, 0, 3.52, 0.404, 2.16, 0x505d59);
    stone.box(x, 0.113, 0, 3.43, 0.095, 2.1, 0x8f9c91);
    stone.box(x, 0.208, 0, 3.4, 0.064, 2.02, 0xb9bfb3);
    stone.box(x, 0.272, 0, 3.36, 0.056, 1.91, 0x707c75);
    for (const f of [-1, 1]) {
      for (let i = 1; i < 5; i++)
        stone.box((3.87 + i * 0.704) * side, -0.06, 1.083 * f, 0.012, 0.172, 0.006, ink);
    }
    // Bonded end faces close the two piers on the channel side.
    stone.box(3.998 * side, 0.27, 0, 0.13, 0.27, 1.72, slate);
  }
}

function stairs(stone: Brush, details: Brush) {
  const step = tread;
  const random = randomStream(230);
  for (let i = -40; i < 40; i++) {
    const x = i * step,
      top = deck(x + step * 0.5);
    stone.beam(v(x, top - 0.186, 0), v(x + step - 0.004, top - 0.186, 0), 0.186, 1.65, 0xb3bbb1, true);
    const lip = x + (i < 0 ? 0.006 : step - 0.01);
    const face = (u: number, z: number) => v(u, top + 0.0016, z);
    details.quad(
      face(lip - 0.006, -0.805),
      face(lip + 0.006, -0.805),
      face(lip + 0.006, 0.805),
      face(lip - 0.006, 0.805),
      0xdce0d5
    );
    const joint = (random() - 0.5) * 0.35;
    details.quad(
      face(x, joint),
      face(x + 0.17, joint),
      face(x + 0.17, joint + 0.007),
      face(x, joint + 0.007),
      0x67716a
    );
  }
  for (const f of [-1, 1]) {
    // The two straight slopes between the curved transitions need one beam each.
    for (let i = -40; i < 40;) {
      const next = i === -33 ? -14 : i === 14 ? 33 : i + 1;
      const x = i * step,
        x2 = next * step,
        a = deck(x),
        b = deck(x2);
      const strip = (y: number, h: number, z: number, d: number, c: number) =>
        stone.beam(v(x, a + y, z * f), v(x2, b + y, z * f), h, d, c);
      strip(-0.24, 0.135, 0.787, 0.19, 0x525e58);
      strip(-0.174, 0.127, 0.857, 0.12, 0xb3b6ad);
      strip(-0.068, 0.11, 0.83, 0.211, pale);
      strip(0.039, 0.046, 0.81, 0.166, 0x909d94);
      i = next;
    }
  }
}

function railing(stone: Brush, detail: Brush, compact: boolean) {
  const count = 9;
  const stride = span / (count - 0.5);
  for (const face of [-1, 1]) {
    const z = face * 0.808;
    const simple = compact || face < 0;
    for (let j = -count; j < count; j++) {
      const x = (j + 0.5) * stride,
        y = deck(x);
      const base = abs(x) > 7;
      const r = base ? 0.169 : 0.125;
      stone.box(x, y + 0.056, z, r + 0.045, 0.094, r + 0.048, ash);
      stone.box(x, y + 0.137, z, r, base ? 0.565 : 0.448, r, pale);
      stone.box(x, y + 0.546, z, r + 0.028, 0.047, r + 0.028, 0x919d91);
      const top = y + (base ? 0.678 : 0.584);
      // Spindle-shaped lotus finials sit on dark square collars.
      stone.turn(
        x,
        z,
        [
          [top, 0.089, 0.64],
          [top + 0.024, 0.094, 0.89],
          [top + 0.043, 0.058, 1.09],
          [top + 0.063, 0.043, 0.42],
          [top + 0.096, 0.074, 0.85],
          [top + 0.145, 0.063, 1.12],
          [top + 0.192, 0.008, 1.22],
        ],
        compact ? 5 : 8,
        pale
      );
      if (!compact) {
        const front = z + face * (r * 0.5 + 0.001);
        for (const side of [-1, 1]) {
          const dx = side * r * 0.248;
          detail.quad(
            v(x + dx, y + 0.19, front),
            v(x + dx + 0.004, y + 0.22, front),
            v(x + dx + 0.004, y + 0.469, front),
            v(x + dx, y + 0.519, front),
            0x899388
          );
        }
      }
      if (j === count - 1) continue;
      const left = x + r * 0.48,
        right = x + stride - 0.061;
      const bar = (offset: number, h: number, w: number, dz: number, color: number) => {
        const divisions = abs(x) < 2.1 ? 3 : 1;
        for (let k = 0; k < divisions; k++) {
          const a = left + ((right - left) * k) / divisions,
            b = left + ((right - left) * (k + 1)) / divisions;
          stone.beam(
            v(a, deck(a) + offset, z + dz * face),
            v(b, deck(b) + offset, z + dz * face),
            h,
            w,
            color
          );
        }
      };
      bar(0.088, 0.139, 0.087, 0, 0xbac1b7);
      bar(0.217, 0.041, 0.113, 0, pale);
      bar(0.448, 0.044, 0.091, 0, 0x929d95);
      bar(0.482, 0.069, 0.124, 0, pale);
      if (!compact) {
        bar(0.12, 0.018, 0.007, 0.044, slate);
        bar(0.191, 0.008, 0.007, 0.044, 0xe7e6d7);
      }
      // Carved openwork between the lower screen and sloping handrail.
      const middle = x + stride * 0.5;
      const n = simple ? 9 : 14;
      const motif = (u: number, h: number, w = 0) => v(middle + u, deck(middle + u) + h, z + w * face);
      const loop = (turn: number, r: number, w: number) => motif(sin(turn) * r, 0.353 + cos(turn) * r, w);
      for (let k = 0; k < n; k++) {
        const a = (k * tau) / n,
          b = ((k + 1) * tau) / n;
        detail.quad(
          loop(a, 0.069, 0.032),
          loop(b, 0.069, 0.032),
          loop(b, 0.106, 0.032),
          loop(a, 0.106, 0.032),
          ash
        );
        detail.quad(
          loop(a, 0.069, -0.032),
          loop(b, 0.069, -0.032),
          loop(b, 0.106, -0.032),
          loop(a, 0.106, -0.032),
          ash,
          0.56
        );
        detail.quad(
          loop(a, 0.106, -0.032),
          loop(b, 0.106, -0.032),
          loop(b, 0.106, 0.032),
          loop(a, 0.106, 0.032),
          pale,
          0.31,
          0.85
        );
        if (!simple)
          detail.quad(
            loop(a, 0.069, -0.032),
            loop(b, 0.069, -0.032),
            loop(b, 0.069, 0.032),
            loop(a, 0.069, 0.032),
            slate
          );
      }
      for (const dir of [-1, 1]) {
        const sprig = (u: number, h: number) => motif(dir * u, h);
        // Paired cloud scrolls follow the pitch of the stone string course.
        const arch = [
          sprig(0.091, 0.348),
          sprig(0.12, 0.391),
          sprig(0.163, 0.404),
          sprig(0.198, 0.388),
          sprig(0.227, 0.346),
          sprig(0.24, 0.29),
          sprig(0.265, 0.244),
        ];
        const tip = [
          sprig(0.228, 0.338),
          sprig(0.27, 0.319),
          sprig(0.308, 0.332),
          sprig(0.327, 0.362),
          sprig(0.323, 0.41),
          sprig(0.296, 0.454),
        ];
        if (simple) {
          detail.stroke([arch[0], arch[2], arch[4], arch[6]], 0.019, ash);
          detail.stroke([tip[0], tip[2], tip[3], tip[5]], 0.02, ash);
        } else {
          detail.stroke(arch, [0.022, 0.022, 0.02, 0.018, 0.021, 0.024, 0.03], 0xacb5ab, 4);
          detail.stroke(tip, [0.025, 0.02, 0.018, 0.017, 0.019, 0.026], 0xacb5ab, 4);
        }
      }
    }
  }
}

// The couplet is cut as small tapering incisions in two raised slabs.
// 桥上听雨 / 水里看山. These strokes work without a browser font.
// prettier-ignore
const couplet = [
  [
    [[.5,3.7,4.5,3.3],[2.5,.7,2.4,10.6],[2.5,3.6,.4,7.5],[2.8,4.5,4.3,6],
     [9.5,.85,5.3,1.65],[4.5,3.5,10.7,3.2],[7.3,1.6,6.7,4.8,4.3,6.9],
     [7.6,3.35,9,5.35,11,6.1],[6.4,6.1,6.15,8.85,5.1,10.7],[8.9,6,8.85,10.8]],
    [[5,.67,5.03,10],[5.1,4.2,9.3,3.95],[.6,10.15,10.7,9.7]],
    [[.9,3.1,1.4,8.25],[.8,3.05,4,2.83,3.75,7.56],[1.4,7.75,3.97,7.42],
      [9.85,.96,5.75,2],[5.53,1.65,5.38,7.4,4.4,10.3],[5.57,4.8,10.88,4.46],[8.42,4.8,8.22,10.9]],
    [[.49,1.1,10.8,.92],[1.12,3.5,1.15,10.55],[1.28,3.7,10.04,3.29,9.97,10.37,8.76,10],
      [5.46,1.08,5.35,10.16],[2.45,5.2,3.73,6.3],[2.52,7.6,3.91,8.65],[6.96,5.04,8.2,6.21],[6.9,7.42,8.25,8.58]],
  ],
  [
    [[5.35,.78,5.43,10.3,3.84,9.42],[.65,4,3.93,3.63,2.79,6.95,.34,9.01],
      [9.75,2.24,7.0,4.87],[5.5,3.05,7.4,6.46,10.71,9.18]],
    [[1.98,1.33,2.16,6.4],[1.91,1.39,9.66,.9,9.27,6.05],[2.18,3.7,9.33,3.4],
      [2.11,6.2,9.52,5.83],[5.71,1.4,5.58,10.12],[1.71,8.14,9.58,7.82],[.63,10.41,10.72,9.96]],
    [[8.6,.68,2.17,1.58],[1.6,3.18,9.77,2.76],[.4,4.61,10.88,4.17],
      [5.59,1.36,4.64,4.4,2.66,6.96,.44,8.1],[3.4,5.99,3.48,10.7],[3.4,6.1,9.29,5.61,9.15,10.7],
      [3.36,7.48,9.22,7.18],[3.41,8.94,9.23,8.65],[3.32,10.43,9.14,10.12]],
    [[5.52,.68,5.47,9.71],[1.26,3.63,1.15,10.24,10.1,9.4],[10.14,3.34,10,10.71]],
  ],
];

function inscriptions(stone: Brush, detail: Brush) {
  for (const f of [-1, 1]) {
    for (const side of [-1, 1]) {
      const x = side * 4.63;
      stone.box(x, 0.412, f * 0.82, 0.363, 1.47, 0.077, 0x45534c);
      stone.box(x, 0.442, f * 0.862, 0.313, 1.43, 0.028, pale);
      stone.box(x, 0.476, f * 0.876, 0.254, 1.36, 0.018, 0xbfc3b5);
      const characters = couplet[side === f ? 0 : 1];
      for (let i = 0; i < characters.length; i++) {
        const xy = (u: number, y: number) =>
          v(x + (u - 5.6) * 0.0192 * f, 1.77 - i * 0.319 - y * 0.0233, f * 0.888);
        for (const stroke of characters[i]) {
          for (let j = 2; j < stroke.length; j += 2) {
            const a = xy(stroke[j - 2], stroke[j - 1]),
              b = xy(stroke[j], stroke[j + 1]);
            const normal = v(a.y - b.y, b.x - a.x, 0)
              .normalize()
              .multiplyScalar(0.008);
            const tip = normal.clone().multiplyScalar(j === stroke.length - 2 ? 0.7 : 1);
            detail.quad(a.clone().add(normal), a.sub(normal), b.clone().sub(tip), b.add(tip), 0x364440);
          }
        }
      }
    }
    // A low lotus roundel on the keystone, with alternating shadow and rim.
    const at = (r: number, a: number, d: number) => v(r * sin(a), 4.0 + r * cos(a), d * f);
    for (let j = 0; j < 32; j++) {
      const a = (tau * j) / 32,
        b = (tau * (j + 1)) / 32;
      detail.tri(at(0, 0, 0.939), at(0.134, a, 0.939), at(0.134, b, 0.939), 0x57605b);
      detail.quad(
        at(0.134, a, 0.939),
        at(0.134, b, 0.939),
        at(0.149, b, 0.935),
        at(0.149, a, 0.935),
        pale,
        0.86,
        1.2
      );
      detail.quad(at(0.149, a, 0.935), at(0.149, b, 0.935), at(0.149, b, 0.919), at(0.149, a, 0.919), slate);
      if (j % 4 === 0) {
        detail.quad(
          at(0.023, a, 0.963),
          at(0.068, a - 0.35, 0.954),
          at(0.118, a, 0.943),
          at(0.068, a + 0.35, 0.953),
          ash,
          0.77,
          1.45
        );
      }
    }
  }
}

function weather(detail: Brush, compact: boolean) {
  const random = randomStream(786);
  for (const f of [-1, 1]) {
    for (let k = 0; k < (compact ? 63 : 148); k++) {
      const x = (random() - 0.5) * 14.3;
      const y = deck(x) - 0.204;
      const end = Math.max(0.314, bed + Math.sqrt(max(0, outer * outer - x * x)));
      const h = min(y - end, 0.03 + random() ** 3 * 0.48);
      if (h < 0.026) continue;
      const w = 0.006 + random() * 0.046;
      const z = 0.801 * f;
      detail.tri(v(x - w, y, z), v(x + w, y, z), v(x, y - h, z), 0x58645f, 0.66 + random() * 0.7);
    }
    for (const side of [-1, 1]) {
      for (let k = 0; k < (compact ? 36 : 112); k++) {
        const x = side * (4.39 + random() * 2.75);
        const y = 0.33 + random() ** 3 * 0.23;
        const w = 0.009 + random() * 0.093;
        const z = 0.802 * f;
        const c = [0x435049, 0x36433c, 0x69715d, 0x838770][k % 4];
        detail.tri(v(x - w, y, z), v(x + w, y, z), v(x + w * 0.34, y + random() * 0.065, z), c);
      }
    }
  }
}

/** Waterline at y=0, channel at x=0. The scene owns the returned group and its resources. */
export function createBridge(compact: boolean) {
  const object = new THREE.Group();
  object.name = '石桥烟雨';
  const stone = new Brush(),
    detail = new Brush();
  vault(stone, compact);
  abutments(stone, compact);
  stairs(stone, detail);
  railing(stone, detail, compact);
  inscriptions(stone, detail);
  weather(detail, compact);
  const banks = createBanks(stone, detail, compact);
  const traveller = createTraveller(deck, tread, compact);
  const bridge = stone.mesh('青石桥身与驳岸', stoneWash());
  const carving = detail.mesh('石刻与草木细笔');
  // Leave fine lettering and the traveller out of the half-resolution mirror.
  carving.layers.set(2);
  traveller.object.traverse((node) => node.layers.set(2));
  object.add(bridge, carving, banks.object, traveller.object);
  function update(time: number, night: number, rain: number) {
    bridge.material.color.setScalar(1 - rain * 0.24 + night * 0.05);
    banks.update(time, night, rain);
    traveller.update(time, night, rain);
  }
  update(0, 0, 0);
  return { object, update };
}
