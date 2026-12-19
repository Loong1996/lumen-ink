import * as THREE from 'three';
import { randomStream } from './pigment';

export type CarpPose = {
  x: number;
  z: number;
  heading: number;
  length: number;
  beat: number;
  speed: number;
  turn: number;
  depth: number;
};

const tau = Math.PI * 2;
const lerp = THREE.MathUtils.lerp;

// Hand-placed islands of vermilion and soot. U runs from the nose to the
// caudal peduncle. V runs across the back, 0 on the spine, ±1 at the sides.
type Mark = [number, number, number, number];
const coats: { red: Mark[]; black: Mark[] }[] = [
  {
    red: [
      [0.146, -0.13, 0.104, 0.68],
      [0.245, -0.46, 0.076, 0.52],
      [0.43, 0.29, 0.118, 0.77],
      [0.735, -0.48, 0.168, 0.98],
      [0.78, 0.15, 0.096, 0.69],
    ],
    black: [
      [0.325, 0.64, 0.06, 0.49],
      [0.44, -0.31, 0.051, 0.26],
      [0.587, -0.46, 0.069, 0.56],
      [0.656, 0.66, 0.047, 0.42],
      [0.904, 0.08, 0.03, 0.63],
    ],
  },
  {
    red: [
      [0.099, 0.38, 0.113, 1],
      [0.195, -0.39, 0.126, 0.96],
      [0.405, -0.76, 0.115, 0.62],
      [0.52, 0.32, 0.181, 0.95],
      [0.756, -0.49, 0.197, 0.83],
    ],
    black: [
      [0.198, 0.57, 0.066, 0.34],
      [0.233, -0.34, 0.075, 0.4],
      [0.34, 0.33, 0.086, 0.82],
      [0.45, -0.68, 0.103, 0.62],
      [0.66, 0.74, 0.08, 0.46],
      [0.851, -0.14, 0.093, 0.75],
    ],
  },
  {
    red: [[0.154, 0, 0.078, 0.46]],
    black: [
      [0.401, -0.65, 0.095, 0.8],
      [0.506, 0.38, 0.062, 0.42],
      [0.715, 0.33, 0.13, 0.96],
      [0.916, 0.08, 0.035, 0.45],
    ],
  },
  {
    red: [
      [0.178, 0.25, 0.157, 0.75],
      [0.38, -0.39, 0.117, 1.15],
      [0.655, 0.16, 0.158, 0.91],
      [0.895, 0.43, 0.077, 0.7],
    ],
    black: [],
  },
  {
    red: [
      [0.22, -0.09, 0.14, 0.46],
      [0.357, 0.42, 0.12, 0.62],
      [0.672, 0.02, 0.134, 0.75],
    ],
    black: [
      [0.103, -0.52, 0.094, 0.63],
      [0.208, 0.63, 0.066, 0.74],
      [0.316, -0.15, 0.084, 0.79],
      [0.471, -0.68, 0.115, 0.75],
      [0.55, 0.65, 0.095, 1.03],
      [0.709, -0.5, 0.083, 0.74],
      [0.85, 0.04, 0.106, 1.12],
    ],
  },
  {
    red: [
      [0.27, 0, 0.36, 2],
      [0.74, -0.03, 0.34, 2],
    ],
    black: [
      [0.286, -0.6, 0.047, 0.45],
      [0.654, 0.33, 0.045, 0.27],
      [0.896, -0.39, 0.036, 0.36],
    ],
  },
  {
    red: [
      [0.12, -0.19, 0.097, 0.7],
      [0.389, 0.58, 0.141, 0.76],
      [0.554, -0.29, 0.056, 0.55],
      [0.821, 0.33, 0.116, 0.93],
    ],
    black: [
      [0.28, -0.53, 0.084, 0.7],
      [0.473, 0.13, 0.061, 0.59],
      [0.671, 0.52, 0.074, 0.61],
      [0.757, -0.54, 0.077, 0.55],
    ],
  },
];

// One compact texture shared by the whole shoal. Broken pigment boundaries,
// a staggered arc on each scale and a pale reflective strip follow the skin.
function scales(width: number, count: number) {
  const height = width / 2;
  const bytes = new Uint8Array(width * height * (count + 1) * 4);
  const random = randomStream(738);
  const fill = (marks: Mark[], u: number, v: number) => {
    for (let i = 0; i < marks.length; i++) {
      const m = marks[i];
      const dx = (m[0] - u) / m[2];
      if (dx <= -1 || dx >= 1) continue;
      if (dx * dx + ((m[1] - v) / m[3]) ** 2 < 1) return true;
    }
    return false;
  };
  const pearl = [245, 240, 222],
    coal = [26, 34, 35],
    scarlet = [222, 61, 31],
    gold = [232, 135, 43];
  for (let i = 0; i < count; i++) {
    const { red, black } = coats[i];
    for (let j = 0; j < height; j++) {
      const v = (j / height) * 4 - 2;
      const flank = Math.abs(v);
      const row = (v + 2) * 7;
      const edge = (row % 1) - 0.5;
      const arch = Math.sqrt(0.32 - edge * edge);
      const band = Math.min(1, flank * 0.95);
      const gleam = 0.07 * Math.exp(-(((v + 0.24) * 6) ** 2));
      for (let k = 0; k < width; k++) {
        const u = k / width;
        const grain = random() - 0.5;
        const a = u + 0.012 * Math.sin(v * 11 + u * 67) + 0.007 * Math.sin(u * 94 - v * 18) + 0.009 * grain;
        const b = v + 0.071 * Math.cos(u * 95 + v * 3) + 0.035 * Math.sin(u * 157 + v * 17) + 0.067 * grain;
        const mark = fill(black, a, b) ? coal : fill(red, a, b) ? (i === 5 ? gold : scarlet) : pearl;
        const cell = (u * 22 + (Math.floor(row) % 2) * 0.5 + 1 - arch * 0.7) % 1;
        const scale =
          u > 0.24 && u < 0.96 ? (cell > 0.88 ? -0.095 : cell < 0.155 ? 0.069 : 0) * (0.89 + grain) : 0;
        const tone = 1 - 0.29 * band ** 2 + gleam + scale + 0.056 * grain + 0.04 * Math.sin(u * 24 + v * 2.4);
        const idx = ((i * height + j) * width + k) * 4;
        for (let n = 0; n < 3; n++) {
          const reflected = 8 * band + gleam * 90 + Math.max(0, scale) * 70;
          bytes[idx + n] = Math.max(0, Math.min(255, mark[n] * tone + reflected * (n === 2 ? 1.52 : 1)));
        }
        bytes[idx + 3] = 255;
      }
    }
  }
  bytes.fill(255, width * height * count * 4);
  const map = new THREE.DataTexture(bytes, width, height * (count + 1));
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

// Each vertex stores its distance along the spine, height and lateral offset.
// The two batches share the same deformation, including at the fin roots.
class Skin {
  local: number[] = [];
  color: number[] = [];
  uv: number[] = [];
  index: number[] = [];
  ranges: number[] = [];
  private tone = new THREE.Color();

  at(s: number, y: number, z: number, c: number, alpha = 1, fan = 0, u = 0.5, v = 1) {
    this.local.push(s, y, z, fan);
    this.tone.setHex(c);
    this.color.push(this.tone.r, this.tone.g, this.tone.b, alpha);
    this.uv.push(u, v);
  }

  grid(columns: number, rows: number, point: (t: number, k: number, j: number) => void) {
    const start = this.local.length / 4;
    for (let i = 0; i <= columns; i++)
      for (let j = 0; j <= rows; j++) {
        point(i / columns, j / rows, j);
        if (i && j) {
          const d = start + i * (rows + 1) + j,
            a = d - rows - 2;
          this.index.push(a, a + 1, d, a, d, d - 1);
        }
      }
  }

  bead(s: number, y: number, z: number, rx: number, ry: number, rz: number, c: number) {
    this.grid(4, 8, (t, k) => {
      const r = Math.sin(Math.PI * t);
      return this.at(
        s + rx * r * Math.cos(tau * k),
        y + ry * Math.cos(Math.PI * t),
        z + rz * r * Math.sin(tau * k),
        c
      );
    });
  }

  finish(name: string, map?: THREE.DataTexture) {
    const geometry = new THREE.BufferGeometry();
    const position = new THREE.BufferAttribute(new Float32Array((this.local.length / 4) * 3), 3);
    position.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', position);
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 4));
    if (map) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geometry.setIndex(this.index);
    const material = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      toneMapped: false,
      transparent: !map,
      depthWrite: !!map,
      map: map ?? null,
      forceSinglePass: true,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.frustumCulled = false;
    return { mesh, position, local: new Float32Array(this.local), ranges: this.ranges };
  }
}

// Nose, cheek, shoulder, belly and narrowing tail in units of full length.
const sections = [
  [0, 0.016, 0.012, -0.012],
  [0.013, 0.031, 0.022, -0.009],
  [0.053, 0.054, 0.037, -0.005],
  [0.092, 0.065, 0.048, 0],
  [0.132, 0.073, 0.056, 0.002],
  [0.181, 0.081, 0.067, 0.004],
  [0.227, 0.088, 0.079, 0.004],
  [0.292, 0.094, 0.086, 0.005],
  [0.375, 0.09, 0.087, 0.005],
  [0.46, 0.077, 0.078, 0.003],
  [0.53, 0.061, 0.067, 0.001],
  [0.62, 0.038, 0.045, 0],
  [0.69, 0.025, 0.033, 0],
  [0.738, 0.021, 0.032, 0],
  [0.76, 0.012, 0.024, 0],
];
const soot = 0x172529,
  silk = 0xf3eee1,
  red = 0xd94d2d;

function body(g: Skin, i: number, count: number, compact: boolean) {
  const end = sections.length - 1;
  g.grid(end * (compact ? 1 : 2), compact ? 16 : 22, (t, k) => {
    const a = Math.floor(t * end),
      b = Math.min(end, a + 1);
    const section = (n: number) => lerp(sections[a][n], sections[b][n], t * end - a);
    const s = section(0);
    const angle = tau * (k - 0.5);
    return g.at(
      s,
      section(3) + Math.cos(angle) * section(2),
      Math.sin(angle) * section(1),
      0xffffff,
      1,
      0,
      0.01 + (0.98 * s) / 0.76,
      (i + 0.012 + 0.976 * k) / (count + 1)
    );
  });
  const lip = i === 4 ? soot : i === 5 ? 0xce722f : 0xce8d68;
  g.bead(0.003, -0.009, 0, 0.01, 0.012, 0.024, lip);
  g.bead(-0.003, -0.004, 0, 0.005, 0.008, 0.015, soot);
  for (const side of [-1, 1]) {
    // Paired, high-set eyes with a dark rim, gold iris and catchlight.
    g.bead(0.091, 0.016, 0.059 * side, 0.018, 0.016, 0.014, soot);
    g.bead(0.089, 0.025, 0.062 * side, 0.013, 0.012, 0.012, 0xbb924e);
    g.bead(0.087, 0.03, 0.063 * side, 0.01, 0.009, 0.01, 0x0d1416);
    g.bead(0.083, 0.038, 0.061 * side, 0.004, 0.003, 0.004, 0xffffff);
    g.bead(0.047, 0.024, 0.025 * side, 0.005, 0.003, 0.004, 0x8c674b);
    // The gill slit follows the bulge of the cheek.
    g.grid(7, 1, (t, k) => {
      const angle = 0.54 + 1.39 * t;
      return g.at(
        0.155 + 0.032 * Math.sin(t * 3.2) + 0.006 * k,
        0.004 + 0.069 * Math.cos(angle),
        side * 0.083 * Math.sin(angle),
        k ? 0xf1ce9d : 0x48392c
      );
    });
    // Two short barbels stream back from each corner of the mouth.
    for (const n of [0, 1])
      g.grid(5, 1, (t, k) =>
        g.at(
          0.009 + 0.088 * t * t + n * 0.015,
          -0.01 + 0.007 * t,
          side * (0.015 + (0.054 + n * 0.018) * t + (k - 0.5) * 0.006 * (1 - t)),
          n ? 0x967052 : 0x735947
        )
      );
  }
}

function fins(g: Skin, i: number, compact: boolean) {
  const dark = i === 1 || i === 4;
  const warm = i === 3 || i === 5;
  const vein = dark ? 0x263539 : 0x536a6c;
  const margin = dark ? 0x243439 : 0x647877;
  const base = warm ? (i === 3 ? red : 0xe98c3a) : dark ? 0x172628 : 0xd7ab77;
  const rays = compact ? 12 : 20;
  // Slightly rolled, forked caudal fin. Both lobes twist with the tail beat.
  g.grid(6, rays, (t, k, j) => {
    const h = k * 2 - 1;
    const lobe = Math.abs(h);
    const tip = 0.89 + 0.128 * lobe ** 1.7 + 0.018 * Math.sin(k * tau);
    const s = lerp(0.696, tip, t);
    const c = t < 0.32 ? base : t === 1 || lobe > 0.87 ? margin : j % 2 ? vein : silk;
    return g.at(
      s,
      h * (0.023 + 0.114 * t),
      (0.012 + 0.079 * t) * h + 0.017 * Math.sin(t * 3.3) * Math.cos(k * 4),
      c,
      t < 0.32 ? 0.9 : 0.86 - 0.14 * t,
      0.056 * t * t
    );
  });
  for (const side of [-1, 1])
    for (const rear of [0, 1]) {
      // Broad paired pectorals and a smaller trailing pair behind the belly.
      g.grid(5, rear ? 10 : rays, (t, k, j) => {
        const start = rear ? 0.459 : 0.181;
        const tip = start + (rear ? 0.135 : 0.111) + (0.105 + 0.058 * (1 - rear)) * k;
        const z = rear ? 0.041 : 0.063;
        const sweep = (rear ? 0.055 : 0.109) * (0.64 + 0.43 * Math.sin(2.68 * k + 0.44) - 0.22 * k);
        const c = t < 0.26 ? base : t === 1 ? margin : j % 2 ? vein : silk;
        return g.at(
          lerp(start + 0.069 * k, tip, t),
          -0.026 - 0.019 * k + 0.026 * t * t,
          side * (z + sweep * t),
          c,
          0.86 - 0.25 * t,
          side * t * (rear ? 0.032 : 0.067)
        );
      });
    }
  // Upright dorsal sail, swept to one side, with a darker leading edge.
  g.grid(14, 3, (t, k) => {
    const s = 0.275 + 0.341 * t;
    const ridge = 0.093 - 0.044 * t * t;
    return g.at(
      s + 0.053 * k,
      ridge - 0.017 + k * (0.067 - 0.043 * t),
      0.027 * k,
      t < 0.06 || k === 1 ? soot : Math.round(t * 14) % 2 ? 0x78827e : silk,
      0.58 + 0.21 * (1 - t),
      0.011 * k
    );
  });
}

export function createCarp(count: number, compact: boolean) {
  const object = new THREE.Group();
  object.name = '锦鲤';
  const skin = new Skin(),
    finsBatch = new Skin();
  for (let i = 0; i < count; i++) {
    skin.ranges.push(skin.local.length);
    finsBatch.ranges.push(finsBatch.local.length);
    body(skin, i, count, compact);
    fins(finsBatch, i, compact);
  }
  const bodies = skin.finish('绯写与丹顶', scales(compact ? 128 : 192, count));
  const fans = finsBatch.finish('锦鲤 · 尾与鳍');
  const batches = [bodies, fans];
  object.add(bodies.mesh, fans.mesh);

  // Integrate a travelling bend with constant segment lengths. A turn is
  // strongest behind the shoulders and decays gently as the fish straightens.
  const steps = 40;
  const x = new Float32Array(steps + 4),
    z = new Float32Array(steps + 4);
  const cosine = new Float32Array(steps + 4),
    sine = new Float32Array(steps + 4);
  function swim(school: CarpPose[], night: number) {
    for (const batch of batches) batch.mesh.material.color.setScalar(1 + 0.17 * night);
    for (let i = 0; i < school.length; i++) {
      const { heading, length, beat, turn, speed, depth, x: cx, z: cz } = school[i];
      const bank = 0.16 * turn + 0.058 * Math.sin(beat - 0.64);
      const sinBank = Math.sin(bank),
        cosBank = Math.cos(bank);
      const fan = Math.sin(beat * 0.81 + i);
      const amplitude = 0.68 + 0.28 * Math.min(1, speed);
      const bend = 1.55 * Math.tanh(turn * 0.78);
      for (let j = 0; j < x.length; j++) {
        const s = (j - 1) / steps;
        const angle =
          heading + (0.064 + amplitude * s * s * s) * Math.sin(beat - 7.4 * s) - bend * (s - 0.21);
        const c = (cosine[j] = Math.cos(angle)),
          d = (sine[j] = Math.sin(angle));
        x[j] = j ? x[j - 1] - c / steps : 0;
        z[j] = j ? z[j - 1] - d / steps : 0;
      }
      const originX = cx - x[14] * length,
        originZ = cz - z[14] * length;
      for (const batch of batches) {
        const local = batch.local,
          dst = batch.position.array;
        const end = batch.ranges[i + 1] ?? local.length;
        for (let j = batch.ranges[i], v = (j / 4) * 3; j < end; j += 4, v += 3) {
          const at = local[j] * steps + 1,
            a = Math.floor(at),
            f = at - a;
          const y = local[j + 1],
            side = local[j + 2];
          const flex = local[j + 3] * fan;
          const width = side * cosBank + y * sinBank + flex * 0.24;
          const high = y * cosBank - side * sinBank + flex * 0.67;
          dst[v] = originX + (lerp(x[a], x[a + 1], f) - width * lerp(sine[a], sine[a + 1], f)) * length;
          dst[v + 1] = high * length - depth;
          dst[v + 2] =
            originZ + (lerp(z[a], z[a + 1], f) + width * lerp(cosine[a], cosine[a + 1], f)) * length;
        }
      }
    }
    for (const batch of batches) batch.position.needsUpdate = true;
  }
  return { object, swim };
}
