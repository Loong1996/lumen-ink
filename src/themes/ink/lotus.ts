import * as THREE from 'three';
import { randomStream } from './pigment';

const tau = 2 * Math.PI;
const mix = THREE.MathUtils.lerp;
const smooth = THREE.MathUtils.smoothstep;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
type Point = THREE.Vector3;
type Paint = number | THREE.Color;
const ink = 0x182928;
const jade = 0x395d54;
const saffron = 0xf1b44a;

// Petals and leaf shadows share a translucent batch. Pooling the opaque
// stems, pads, veins and pollen in a second batch keeps draw calls low.
class Strokes {
  xyz: number[] = [];
  rgba: number[] = [];
  faces: number[] = [];
  private tint = new THREE.Color();
  dot(p: Point, c: Paint, alpha = 1, tone = 1) {
    this.xyz.push(p.x, p.y, p.z);
    const { r, g, b } = typeof c === 'number' ? this.tint.setHex(c) : c;
    this.rgba.push(r * tone, g * tone, b * tone, alpha);
  }
  sheet(m: number, n: number, sample: (t: number, k: number, i: number, j: number) => void) {
    const start = this.xyz.length / 3;
    for (let i = 0; i <= m; i++)
      for (let j = 0; j <= n; j++) {
        sample(i / m, j / n, i, j);
        if (i && j) {
          const d = start + i * (n + 1) + j,
            a = d - n - 2;
          this.faces.push(a, a + 1, d, a, d, d - 1);
        }
      }
  }
  // Tapered stroke in the viewing plane. Fine ribs on a wet leaf and a
  // full blade of sweet flag are the same gesture at different scales.
  stroke(path: Point[], width: number, c: Paint, opacity = 1) {
    const normal = new THREE.Vector3();
    const p = new THREE.Vector3();
    const n = path.length - 1;
    this.sheet(n, 1, (t, k, i) => {
      const a = path[Math.max(0, i - 1)],
        b = path[Math.min(n, i + 1)];
      normal.set(a.z - b.z, 0, b.x - a.x).normalize();
      p.copy(path[i]).addScaledVector(normal, (k - 0.5) * width * (1.03 - t * t));
      this.dot(p, c, opacity, 1 - 0.26 * t);
    });
  }
  pearl(p: Point, rx: number, ry: number, rz: number, c: Paint, detail = 6) {
    this.sheet(4, detail, (t, k) => {
      const s = Math.sin(Math.PI * t);
      this.dot(
        v(
          p.x + rx * s * Math.cos(tau * k),
          p.y + ry * Math.cos(Math.PI * t),
          p.z + rz * s * Math.sin(tau * k)
        ),
        c,
        1,
        0.88 + 0.32 * Math.cos(t * Math.PI) - 0.2 * Math.sin(k * tau)
      );
    });
  }
  mesh(name: string, transparent = false) {
    const geometry = new THREE.BufferGeometry();
    geometry.setIndex(this.faces);
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.xyz, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.rgba, 4));
    const material = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      transparent,
      forceSinglePass: true,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    return mesh;
  }
}

function stalk(g: Strokes, start: Point, tip: Point, bow: number, width = 0.026) {
  const mid = start.clone().lerp(tip, 0.52);
  mid.z += bow;
  mid.x += 0.31 * bow;
  const curve = new THREE.QuadraticBezierCurve3(start, mid, tip);
  const side = v(0, 0, 0),
    across = v(0, 0, 0);
  g.sheet(12, 6, (t, k) => {
    const dir = curve.getTangent(t);
    side.set(dir.z, 0, -dir.x).normalize();
    across.crossVectors(dir, side);
    const r = width * (1 - 0.26 * t);
    const p = curve
      .getPoint(t)
      .addScaledVector(side, r * Math.cos(k * tau))
      .addScaledVector(across, r * Math.sin(k * tau));
    p.y = Math.max(0.002, p.y);
    g.dot(p, k < 0.31 ? 0x627650 : ink);
  });
}

function pad(
  g: Strokes,
  soft: Strokes,
  compact: boolean,
  cx: number,
  cz: number,
  radius: number,
  phase: number,
  color: number,
  level: number,
  fold = 0.21
) {
  const n = compact ? 48 : 72,
    m = compact ? 8 : 12;
  const base = new THREE.Color(color);
  const tint = new THREE.Color();
  const shade = new THREE.Color(ink);
  const light = new THREE.Color(0x64a897);
  stalk(g, v(cx - 0.06, 0.028, cz + 0.03), v(cx, level + 0.037, cz), -0.04, 0.029);
  // A corrugated dish with a slightly off-centre navel, torn rim and one
  // narrow fold. Evaluate the same surface for its ribs and water drops.
  function leaf(t: number, k: number, above = 0) {
    const a = phase + mix(0.018, tau - 0.018, k) + 0.047 * Math.sin(k * 19 + phase) * t;
    const flare = 0.093 * Math.sin(3 * a + phase) + 0.053 * Math.cos(5 * a - 1.25) + 0.029 * Math.sin(13 * a);
    const nick =
      0.031 * Math.sin(a * 24) * Math.sin(a * 11) - 0.079 * (0.5 + 0.5 * Math.cos(k * 94 + phase)) ** 16;
    const r = t * radius * (1 + t * flare + t ** 5 * nick);
    const pleat = 0.32 + 0.26 * Math.cos(4 * a) + 0.22 * Math.cos(5 * a + phase) - 0.13 * Math.sin(12 * a);
    const cup = 0.056 * t + fold * (0.71 + pleat) * t * t + 0.074 * Math.sin(3 * a + 1) * t ** 4;
    const y = level + Math.max(0.012, cup * radius) + above;
    return v(
      cx + r * Math.cos(a) + t * t * radius * 0.069,
      y,
      cz + r * Math.sin(a) * (0.91 + 0.05 * Math.cos(phase))
    );
  }
  // A thin wash just above the water, darkest against the shaded rim.
  soft.sheet(2, n, (t, k) => {
    const p = leaf(1, k);
    p.set(cx + (p.x - cx) * t * 1.07 + 0.092, 0.009, cz + (p.z - cz) * t * 1.095 + 0.117);
    soft.dot(p, ink, t === 1 ? 0.025 : 0.27);
  });
  g.sheet(m, n, (t, k, i, j) => {
    const a = k * tau + phase;
    const spot = Math.sin(2 * a + t * 6) + 0.6 * Math.cos(7 * a - 3 * t) + 0.29 * Math.sin(a * 17 + 7 * t);
    const broken = 0.092 * Math.sin(j * 17.76 + i * 13.37) + 0.073 * Math.cos(i * 6.84 - j * 9.84);
    const value = 0.218 * spot + broken - 0.13 * t + 0.293 * Math.cos(4 * a - t * 2);
    if (value < 0) tint.copy(base).lerp(shade, -value);
    else tint.copy(base).lerp(light, value * (phase < 2 ? 0.32 : 0.75));
    if (i === m) tint.lerp(shade, 0.42 + 0.36 * Math.sin(a * 6));
    g.dot(leaf(t, k), tint, 1, 0.75 + 0.25 * t);
  });
  const veins = compact ? 9 : phase > 3 ? 12 : 10;
  for (let j = 0; j < veins; j++) {
    const a = (j + 0.3) / veins;
    const stem: Point[] = [];
    for (let i = 0; i <= m; i++) stem.push(leaf(i / m, a, 0.009));
    g.stroke(stem, radius * (j % 3 ? 0.014 : 0.019), j % 3 ? ink : 0x688370);
    for (const sign of [-1, 1]) {
      if (compact && sign < 0) continue;
      const twig: Point[] = [];
      for (let i = 0; i < 7; i++) {
        const t = i / 6;
        twig.push(leaf(0.34 + t * 0.58, a + 0.022 * t * sign, 0.008));
      }
      g.stroke(twig, 0.009 * radius, ink);
    }
  }
  const heart = leaf(0.01, 0.36, 0.021);
  g.pearl(heart, 0.065 * radius, 0.016, 0.061 * radius, 0x84925e, 9);
  // Water collects in a few silver beads along the pleats.
  const beads = radius > 1 ? [0.058, 0.027, 0.018, 0.041, 0.019] : [0.039, 0.019];
  beads.forEach((r, i) => {
    const center = leaf(0.21 + 0.13 * i, 0.42 + 0.39 * Math.cos(i * 0.63 + phase), 0.02);
    g.pearl(center, r, r * 0.63, r * 0.89, 0x819e91, 8);
    const glint = center.clone().add(v(-r * 0.38, 0.58 * r, -r * 0.19));
    g.pearl(glint, r * 0.32, r * 0.12, r * 0.26, 0xfffff4);
  });
}

function flag(g: Strokes, x: number, z: number, dx: number, dz: number, width: number, arch: number) {
  const path = Array.from({ length: 14 }, (_, i) => {
    const t = i / 13;
    return v(
      x + t * dx + Math.sin(t * Math.PI) * dz * 0.16,
      0.03 + arch * Math.sin(2.79 * t),
      z + t * dz - dx * t * (1 - t) * 0.72
    );
  });
  g.stroke(path, width, jade);
  const vein = path.map((p) => p.clone().add(v(0.006, 0.008, 0.003)));
  g.stroke(vein, width * 0.31, ink);
}

function seedpod(g: Strokes, heart: Point, r: number, flower: boolean) {
  const n = flower ? 11 : 16;
  const height = r * 0.61;
  g.sheet(3, n, (t, k) => {
    const radius = r * (0.58 + 0.42 * Math.sin(t * 1.48));
    const p = v(
      heart.x + radius * Math.cos(tau * k),
      heart.y + height * t,
      heart.z + radius * Math.sin(tau * k)
    );
    g.dot(p, flower ? 0xba9139 : 0x627553, 1, 0.85 - 0.28 * Math.cos(k * tau));
  });
  g.sheet(1, n, (t, k) =>
    g.dot(
      v(heart.x + t * r * Math.cos(tau * k), heart.y + height, heart.z + t * r * Math.sin(tau * k)),
      flower ? 0xf4d053 : 0x889351
    )
  );
  for (let j = 0; j < n; j++) {
    const a = 2.4 * j;
    const radius = r * Math.sqrt(j / n) * 0.84;
    const p = v(heart.x + radius * Math.cos(a), heart.y + height + 0.004, heart.z + radius * Math.sin(a));
    g.pearl(p, r * 0.125, 0.013, r * 0.134, flower ? 0x997023 : ink, 5);
  }
}

function bloom(
  g: Strokes,
  soft: Strokes,
  compact: boolean,
  center: Point,
  size: number,
  phase: number,
  openness: number
) {
  const random = randomStream(138 + Math.round(phase * 100));
  const chalk = new THREE.Color(0xfff7e8);
  const blush = new THREE.Color(0xeb8083);
  const rose = new THREE.Color(0xd62e53);
  const shade = new THREE.Color(0xb35757);
  const tint = new THREE.Color();
  const closed = openness < 0.3;
  const layers = closed ? [5, 4] : [9, 7, 5];
  const tilt = closed ? 0.33 : Math.sin(phase) * 0.18;
  for (let row = 0; row < layers.length; row++)
    for (let i = 0; i < layers[row]; i++) {
      const a = phase + ((i + 0.53 * row) * tau) / layers[row] + 0.13 * random();
      const c = Math.cos(a),
        s = Math.sin(a);
      const height = 0.91 + 0.22 * random();
      const length = size * (0.88 + 0.22 * random()) * (1 - row * 0.167);
      const width = size * (0.292 - 0.043 * row) * (0.94 + 0.22 * random());
      const lean = 0.042 + random() * 0.093;
      const opening = openness * (1 - 0.181 * row);
      const edge = compact ? 6 : 10;
      soft.sheet(compact ? 8 : 12, edge, (t, k, _i, j) => {
        const h = k * 2 - 1;
        const bell = Math.sin(Math.PI * t ** 0.91) ** 0.85;
        const cup = Math.sin(t * 1.99);
        const pinch = (1 - opening) * 0.19 * bell;
        const spread = length * (0.057 + t * opening + pinch - (closed ? 0.16 * t ** 3 : 0));
        const across = h * width * bell * (1 - 0.23 * (1 - opening)) + 0.052 * length * t * t;
        const high =
          size *
          (0.076 * row +
            (1.03 - opening * 0.74) * height * t +
            lean * cup +
            bell * h * h * 0.14 * (1 - 0.17 * row) +
            0.029 * bell * Math.sin(j * 1.86));
        const p = v(
          center.x + c * spread - s * across + tilt * high,
          center.y + high - tilt * c * spread,
          center.z + s * spread + c * across - 0.18 * high
        );
        // Pale hearts, coral tips, narrow ridges darker than the grooves.
        const rim = smooth(Math.abs(h), 0.68, 1) * 0.41;
        tint.copy(chalk).lerp(blush, 0.31 + 0.17 * Math.sin(a) + 0.34 * (1 - opening));
        tint.lerp(shade, 0.17 * (1 - smooth(t, 0, 0.48)) + 0.074 * (j % 2));
        const striation = 0.095 * Math.sin(j * 4 + row * 1.3) * bell;
        tint.lerp(rose, Math.min(1, smooth(t, 0.51, 0.998) * 0.9 + rim + 0.19 * (1 - opening) + striation));
        soft.dot(p, tint, 0.932 - 0.088 * h * h, 0.85 + 0.14 * c + 0.12 * t);
      });
    }
  const r = 0.142 * size;
  if (openness > 0.3) {
    const tip = center.clone().add(v(tilt * 0.335 * size, 0.335 * size, -0.061 * size));
    g.pearl(tip, 0.217 * size, 0.046, 0.221 * size, 0xf6b76a, 14);
    seedpod(g, tip, r, true);
    const n = compact ? 23 : 37;
    for (let i = 0; i < n; i++) {
      const a = (i * tau) / n;
      const radial = (0.184 + random() * 0.087) * size;
      const p = v(
        tip.x + Math.cos(a) * radial,
        tip.y + size * (0.015 + 0.127 * random()),
        tip.z + Math.sin(a) * radial
      );
      g.stroke([tip, p], 0.018, saffron);
      g.pearl(p, 0.019, 0.026, 0.013, i % 3 ? 0xffce53 : 0xe48831, 5);
    }
  }
}

function cluster(compact: boolean, north: boolean) {
  const opaque = new Strokes(),
    soft = new Strokes();
  const group = new THREE.Group();
  group.name = north ? '初荷' : '听雨';
  const pads = north
    ? [
        [-1.2, -0.64, 1.4, 1.21, 0x35534e, 0.024, 0.26],
        [0.72, -1.18, 1.16, 2.3, 0x203b3b, 0.052, 0.25],
        [-1.31, 0.69, 1.15, 3.17, 0x263e38, 0.34, 0.31],
        [1.62, 0.65, 0.85, 5.05, 0x23685d, 0.036, 0.17],
        [-0.19, 0.04, 1.11, 4.03, 0x314c4a, 0.153, 0.33],
        [2.29, -0.98, 0.63, 0.78, 0x557160, 0.054, 0.26],
      ]
    : [
        [0.95, 0.39, 1.34, 2.61, 0x28453f, 0.056, 0.3],
        [-0.39, 1.31, 1.12, 1.25, 0x4f796b, 0.036, 0.24],
        [-1.28, 0.48, 0.83, 4.35, 0x38544e, 0.101, 0.18],
        [0.84, -1.12, 1.05, 5.44, 0x23675f, 0.108, 0.245],
        [-0.03, -0.04, 0.88, 0.98, 0x1d3332, 0.158, 0.27],
        [2.07, -1.57, 0.67, 0.38, 0x556855, 0.061, 0.24],
      ];
  for (const [x, z, r, a, color, y, fold] of pads) pad(opaque, soft, compact, x, z, r, a, color, y, fold);
  const main = north ? v(0.22, 0.635, 0.48) : v(-0.22, 0.62, -0.21);
  const bud = north ? v(1.53, 0.63, -0.19) : v(-1.83, 0.48, 0.96);
  stalk(opaque, north ? v(-1.49, 0.015, -0.35) : v(0.97, 0.018, 0.99), main, 0.46, 0.041);
  stalk(opaque, north ? v(-0.74, 0.016, 0.26) : v(0.93, 0.02, 0.79), bud, 0.25, 0.029);
  bloom(opaque, soft, compact, main, north ? 0.91 : 0.86, north ? 1.86 : 4.21, north ? 1 : 0.78);
  bloom(opaque, soft, compact, bud, 0.49, north ? 3.73 : 1.88, 0.23);
  if (north) {
    const pod = v(-0.71, 0.56, 1.91);
    stalk(opaque, v(-1.83, 0.02, 0.06), pod, -0.54, 0.033);
    seedpod(opaque, pod, 0.169, false);
  }
  for (let i = 0; i < 6; i++) {
    const sign = north ? 1 : -1;
    const a = (0.056 + 0.31 * i) * sign;
    const length = 2.08 + 0.62 * Math.sin(i * 14.2) + 0.195 * i;
    flag(
      opaque,
      -sign * (1.85 + 0.07 * i),
      -sign * (0.91 + 0.03 * i),
      sign * Math.cos(a) * length,
      Math.sin(a) * length,
      0.057 + 0.039 * Math.cos(i * 6.63),
      0.34 + 0.1 * i
    );
  }
  // Small rafts of duckweed break up the waterline beneath the broad leaves.
  const random = randomStream(north ? 67 : 119);
  const rafts = north
    ? [
        [0.54, 1.54],
        [2.41, 0.97],
        [1.91, 1.48],
        [-1.02, 2.22],
      ]
    : [
        [-1.58, -0.71],
        [0.21, -1.48],
        [-2.24, 0.83],
      ];
  for (const [x, z] of rafts) {
    for (let i = 0; i < 13; i++) {
      const a = tau * random();
      const r = 0.3 * random(),
        w = 0.012 + 0.034 * random();
      const p = v(x + r * Math.cos(a), 0.021 + 0.007 * random(), z + r * Math.sin(a));
      opaque.sheet(1, 6, (t, k) =>
        opaque.dot(
          v(p.x + t * w * Math.cos(k * tau), p.y, p.z + 0.78 * t * w * Math.sin(k * tau)),
          i % 3 ? 0x577765 : 0x81955d,
          1,
          0.76 + 0.24 * t
        )
      );
    }
  }
  // A few cupped discs suffice for the broken reflection on the river.
  const shadows = new Strokes();
  for (const [x, z, r, , color, y, fold] of pads) {
    shadows.sheet(1, 10, (t, k) => {
      const u = k * tau;
      shadows.dot(v(x + r * t * Math.cos(u), y + r * fold * t, z + 0.91 * r * t * Math.sin(u)), color);
    });
  }
  const mirrored = shadows.mesh('荷影');
  mirrored.layers.set(1);
  const leaves = opaque.mesh('墨叶与莲蓬'),
    petals = soft.mesh('淡彩花瓣', true);
  leaves.layers.set(2);
  petals.layers.set(2);
  group.add(leaves, petals, mirrored);
  return group;
}

function driftingPetals() {
  const g = new Strokes();
  const color = new THREE.Color();
  const cream = new THREE.Color(0xffefe1),
    rose = new THREE.Color(0xe44b61);
  const petals = [
    [-4.27, -0.74, 0.42, 0.26],
    [-3.95, -0.34, 0.83, 0.36],
    [-4.17, 0.46, -1.23, 0.24],
    [-3.84, 1.29, 1.47, 0.34],
    [1.52, 2.91, 1.02, 0.34],
    [2.67, 0.84, 2.84, 0.39],
    [3.48, 0.46, 2.43, 0.28],
  ];
  const starts: number[] = [];
  for (const [x, z, a, length] of petals) {
    starts.push(g.xyz.length);
    const c = Math.cos(a),
      s = Math.sin(a);
    g.sheet(8, 4, (t, k) => {
      const h = 2 * k - 1;
      const w = length * 0.26 * h * Math.sin(t * Math.PI) ** 0.8;
      const y = 0.017 + 0.046 * (t * t + h * h) + 0.026 * Math.sin(t * tau);
      const p = v(x + t * length * c - w * s, y, z + length * s * t + w * c);
      color.copy(cream).lerp(rose, 0.38 + 0.67 * t + 0.05 * h);
      g.dot(p, color, 0.95, 0.94 + 0.08 * k);
    });
  }
  const mesh = g.mesh('流红', true);
  const coords = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  coords.setUsage(THREE.DynamicDrawUsage);
  const rest = coords.array.slice();
  function update(time: number, p: number) {
    for (let i = 0; i < starts.length; i++) {
      const [x, z] = petals[i];
      const end = starts[i + 1] ?? rest.length;
      const dx = x * (1 - 0.59 * p) + 0.176 * Math.cos(time * 0.26 + i);
      const dz = z * (1 + 0.46 * p) + 0.094 * Math.sin(time * 0.53 + i);
      const spin = 0.54 * Math.sin(0.31 * time + i);
      const c = Math.cos(spin),
        s = Math.sin(spin);
      for (let j = starts[i]; j < end; j += 3) {
        const u = rest[j] - x,
          w = rest[j + 2] - z;
        coords.array[j] = dx + c * u - s * w;
        coords.array[j + 2] = dz + s * u + c * w;
      }
    }
    coords.needsUpdate = true;
  }
  mesh.frustumCulled = false;
  return { mesh, update };
}

function dragonfly() {
  const g = new Strokes();
  // Segmented abdomen and thorax point along X. An amber stigma marks each
  // wingtip. Both pairs pivot about the thorax with slightly different phases.
  g.sheet(26, 7, (t, k, i) => {
    const r = 0.011 + 0.009 * t + 0.008 * Math.sin(2.1 * t);
    g.dot(
      v(-0.31 + 0.316 * t, r * Math.cos(k * tau), r * Math.sin(k * tau)),
      i % 3 ? 0xc13c24 : 0x622424,
      1,
      1 + 0.39 * Math.cos(k * tau)
    );
  });
  g.pearl(v(0.026, 0, 0), 0.064, 0.048, 0.041, 0x922c20);
  for (const sign of [-1, 1]) {
    g.pearl(v(0.096, 0.006, 0.026 * sign), 0.034, 0.035, 0.031, ink);
    g.pearl(v(0.106, 0.037, 0.026 * sign), 0.012, 0.006, 0.01, 0xfde0a1);
  }
  const starts: number[] = [];
  for (const sign of [1, -1])
    for (const front of [1, 0]) {
      starts.push(g.xyz.length);
      const point = (t: number, k: number) => {
        const half = Math.sin(Math.PI * t ** 1.3) ** 0.66 * (front ? 0.043 : 0.061);
        const sweep = front ? 0.043 + 0.085 * t : 0.009 - 0.168 * t;
        return v(sweep + half * k, 0.021 + 0.016 * Math.sin(Math.PI * t), sign * (0.029 + 0.385 * t));
      };
      g.sheet(12, 6, (t, k, _i, j) => {
        const rib = j === 3 || j === 0 || j === 6;
        g.dot(point(t, k * 2 - 1), rib ? ink : 0x908566, rib ? 0.54 : 0.17);
      });
      for (const k of [-1, 1]) {
        g.stroke(
          Array.from({ length: 11 }, (_, i) => point(i / 10, k)),
          0.012,
          ink,
          0.78
        );
      }
      for (let i = 1; i < 7; i++) g.stroke([point(i / 8, -1), point(i / 8 + 0.09, 1)], 0.006, ink, 0.58);
      g.stroke([point(0.78, 0.88), point(0.932, 0.67)], 0.021, 0xbc5124);
    }
  const mesh = g.mesh('红蜻蜓', true);
  const coords = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  coords.setUsage(THREE.DynamicDrawUsage);
  const rest = coords.array.slice();
  function update(time: number, p: number) {
    const t = time * 0.58;
    const dx = 0.78 * Math.cos(t) + 0.39 * Math.cos(2.13 * t);
    const dz = 0.69 * Math.sin(t) + 0.35 * Math.sin(2.13 * t);
    mesh.position.set(
      (-4.04 + dx) * (1 - 0.59 * p),
      0.37 + 0.139 * Math.sin(t * 3.2),
      (0.97 + dz) * (1 + 0.47 * p)
    );
    mesh.scale.setScalar(0.96 - 0.19 * p);
    mesh.rotation.y = -1.46 - t - 0.37 * Math.sin(1.13 * t);
    mesh.rotation.z = 0.15 * Math.sin(2.4 * t);
    for (let i = 0; i < 4; i++) {
      const angle = (0.13 + 0.36 * Math.cos(time * 33 + (i % 2) * 0.73)) * (i < 2 ? 1 : -1);
      const c = Math.cos(angle),
        s = Math.sin(angle);
      const end = starts[i + 1] ?? rest.length;
      for (let j = starts[i]; j < end; j += 3) {
        coords.array[j + 1] = rest[j + 1] + s * rest[j + 2];
        coords.array[j + 2] = c * rest[j + 2];
      }
    }
    coords.needsUpdate = true;
  }
  return { mesh, update };
}

export function createLotus(compact: boolean) {
  const object = new THREE.Group();
  const north = cluster(compact, true);
  const south = cluster(compact, false);
  const insect = dragonfly(),
    petals = driftingPetals();
  insect.mesh.layers.set(2);
  petals.mesh.layers.set(2);
  object.add(north, south, insect.mesh, petals.mesh);
  function update(time: number, p: number, reveal: number) {
    const size = 1 - 0.23 * p;
    // Roots stay on the banks as the camera passes overhead.
    north.scale.setScalar(size);
    south.scale.setScalar(size);
    north.position.set(mix(-4.53, -1.99, p), 0, mix(-2.83, -4.37, p));
    south.position.set(mix(4.31, 1.78, p), 0, mix(2.43, 3.92, p));
    north.rotation.y = 0.018 * Math.sin(0.59 * time);
    south.rotation.y = -0.026 * Math.cos(0.52 * time);
    insect.mesh.visible = reveal > 0.21;
    petals.mesh.visible = reveal > 0.53;
    if (insect.mesh.visible) insect.update(time, p);
    if (petals.mesh.visible) petals.update(time, p);
    insect.mesh.material.opacity = smooth(reveal, 0.21, 0.83);
    petals.mesh.material.opacity = smooth(reveal, 0.53, 0.94);
  }
  return { object, update };
}
