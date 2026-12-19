import * as THREE from 'three';

// One unit is about 1.7 m. X points aft, positive Z is the visible gunwale.
// Pigments are paired day / night. The paper lantern stays warm at dusk.
const wash = (day: number, night: number) => [new THREE.Color(day), new THREE.Color(night)] as const;
const ink = {
  black: wash(0x171e20, 0x080f1a),
  soot: wash(0x242b2c, 0x111c29),
  slate: wash(0x374041, 0x213045),
  grey: wash(0x535b58, 0x3e5268),
  wood: wash(0x4f4a3f, 0x263042),
  cane: wash(0x756d59, 0x44546a),
  straw: wash(0xa28f69, 0x6b7984),
  edge: wash(0xdfcda4, 0x97aeb8),
  skin: wash(0xa27b5c, 0x756862),
  seal: wash(0xaa4129, 0xa44135),
  silk: wash(0xcd7640, 0xff993c),
  light: wash(0xe5b666, 0xffdf95),
} as const;

type Pigment = (typeof ink)[keyof typeof ink];
type Point = THREE.Vector3;
type Joint = readonly [number, number];
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const up = v(0, 1, 0);
const across = v(0, 0, 1);
const tau = 2 * Math.PI;

// Batching the brush strokes as opaque triangles keeps the line width
// independent of WebGL's line support and avoids texture downloads.
class Brush {
  points: number[] = [];
  day: number[] = [];
  night: number[] = [];
  index: number[] = [];

  point(p: Point, [a, b]: Pigment, tone = 1) {
    const i = this.points.length / 3;
    this.points.push(p.x, p.y, p.z);
    this.day.push(a.r * tone, a.g * tone, a.b * tone);
    this.night.push(b.r * tone, b.g * tone, b.b * tone);
    return i;
  }

  quad(a: number, b: number, c: number, d: number) {
    this.index.push(a, b, c, a, c, d);
  }

  bridge(a: number[], b: number[], closed = true) {
    for (let i = 0; i < a.length - (closed ? 0 : 1); i++) {
      const j = (i + 1) % a.length;
      this.quad(a[i], a[j], b[j], b[i]);
    }
  }

  cap(ring: number[]) {
    for (let i = 2; i < ring.length; i++) this.index.push(ring[0], ring[i - 1], ring[i]);
  }

  // Small tapered accents sit just above a curved surface. They need only
  // two triangles; save a full sweep for silhouette edges and free ropes.
  fleck(a: Point, middle: Point, b: Point, halfWidth: Point, pigment: Pigment) {
    this.quad(
      this.point(a, pigment),
      this.point(middle.clone().add(halfWidth), pigment),
      this.point(b, pigment),
      this.point(middle.sub(halfWidth), pigment)
    );
  }

  // Parallel transport of the brush frame keeps thin curved strokes stable.
  stroke(points: Point[], radius: number | number[], pigment: Pigment, sides = 4) {
    let previous: number[] = [];
    const normal = v(0, 1, 0);
    points.forEach((center, i) => {
      const axis = points[Math.min(i + 1, points.length - 1)]
        .clone()
        .sub(points[Math.max(0, i - 1)])
        .normalize();
      if (Math.abs(axis.dot(normal)) > 0.98) normal.copy(Math.abs(axis.z) > 0.9 ? up : across);
      const tangent = axis.clone().cross(normal).normalize();
      normal.crossVectors(tangent, axis);
      const r = typeof radius === 'number' ? radius : radius[i];
      const ring = Array.from({ length: sides }, (_, j) => {
        const offset = normal
          .clone()
          .multiplyScalar(Math.cos((tau * j) / sides))
          .addScaledVector(tangent, Math.sin((tau * j) / sides));
        const tone = 1 + 0.38 * offset.y - 0.22 * offset.x;
        return this.point(center.clone().addScaledVector(offset, r), pigment, tone);
      });
      if (i) this.bridge(previous, ring);
      else this.cap(ring);
      previous = ring;
    });
    this.cap(previous);
  }

  // Stack elliptical sections, with optional fore/aft offset for each cut.
  turn(x: number, z: number, cuts: [number, number, number?, number?][], pigment: Pigment, sides = 8) {
    let previous: number[] = [];
    for (const [y, rx, rz = rx, dx = 0] of cuts) {
      const ring = Array.from({ length: sides }, (_, i) => {
        const a = (tau * i) / sides;
        return this.point(
          v(x + dx + rx * Math.cos(a), y, z + rz * Math.sin(a)),
          pigment,
          0.92 - 0.29 * Math.cos(a) + 0.12 * Math.sin(a)
        );
      });
      if (previous.length) this.bridge(previous, ring);
      else this.cap(ring);
      previous = ring;
    }
    this.cap(previous);
  }

  // A rigid part occupies a contiguous range of vertices in the moving batch.
  joint(build: () => void): Joint {
    const start = this.points.length;
    build();
    return [start, this.points.length];
  }

  finish(name: string, moving = false) {
    const geometry = new THREE.BufferGeometry();
    const coordinates = new THREE.Float32BufferAttribute(this.points, 3);
    const colours = new THREE.Float32BufferAttribute(this.day, 3);
    if (moving) coordinates.setUsage(THREE.DynamicDrawUsage);
    geometry.setIndex(this.index);
    geometry.setAttribute('position', coordinates);
    geometry.setAttribute('color', colours);
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        toneMapped: false,
      })
    );
    mesh.name = name;
    const day = new Float32Array(this.day);
    const night = new Float32Array(this.night);
    const tint = (t: number) => {
      const dst = colours.array;
      for (let i = 0; i < day.length; i++) dst[i] = day[i] + (night[i] - day[i]) * t;
      colours.needsUpdate = true;
    };
    return { mesh, coordinates, tint };
  }
}

function hull(g: Brush) {
  // x, half beam, top of the strake, rocker of the keel.
  const stations = [
    [-2, 0.022, 0.405, 0.365],
    [-1.91, 0.082, 0.34, 0.235],
    [-1.79, 0.15, 0.284, 0.113],
    [-1.61, 0.209, 0.245, 0.004],
    [-1.44, 0.267, 0.22, -0.067],
    [-1.13, 0.33, 0.196, -0.113],
    [-0.79, 0.369, 0.177, -0.14],
    [-0.43, 0.392, 0.165, -0.151],
    [0.09, 0.4, 0.161, -0.156],
    [0.49, 0.39, 0.168, -0.142],
    [0.83, 0.368, 0.175, -0.125],
    [1.12, 0.326, 0.191, -0.102],
    [1.41, 0.268, 0.22, -0.058],
    [1.67, 0.209, 0.256, 0.028],
    [1.87, 0.14, 0.306, 0.147],
    [2, 0.104, 0.343, 0.26],
  ];
  const side = (i: number, sign: number, u: number) => {
    const [x, w, y, bottom] = stations[i];
    return v(x, y + (bottom - y) * u, sign * w * (1 - 0.14 * u - 0.34 * u ** 4));
  };
  const bands = [0.0, 0.08, 0.24, 0.3, 0.47, 0.61, 1];
  const shades = [ink.soot, ink.wood, ink.black, ink.soot, ink.black, ink.soot];
  for (const sign of [-1, 1]) {
    shades.forEach((pigment, j) => {
      const row = (depth: number) => stations.map((_, i) => g.point(side(i, sign, depth), pigment));
      g.bridge(row(bands[j]), row(bands[j + 1]), false);
    });
    // Outboard rub rail, inboard rim, then broken light along the worn wood.
    g.stroke(
      stations.map(([x, w, y]) => v(x, y, w * sign)),
      0.016,
      ink.black
    );
    g.stroke(
      stations.slice(1, -1).map(([x, w, y]) => v(x, y - 0.012, (w - 0.024) * sign)),
      0.012,
      ink.cane
    );
    for (const [a, b] of [
      [1, 5],
      [6, 8],
      [8, 11],
      [12, 15],
    ]) {
      g.stroke(
        stations.slice(a, b + 1).map(([x, w, y]) => v(x, y + 0.012, (w + 0.011) * sign)),
        Array.from({ length: b - a + 1 }, (_, i) => (i === 0 || i === b - a ? 0.001 : 0.006)),
        ink.edge,
        3
      );
    }
    for (let i = 1; i < stations.length - 2; i++) {
      const [x, w] = stations[i];
      for (const depth of [0.155, 0.39]) {
        const start = side(i, sign, depth);
        const end = side(i + 1, sign, depth);
        for (const p of [start, end]) p.z += sign * 0.004;
        if (i % 3 !== 0) start.lerp(end, 0.15 + 0.06 * Math.sin(x * 25));
        g.fleck(
          start,
          start.clone().lerp(end, 0.43),
          end,
          v(0, w * (0.006 + 0.009 * Math.cos(i * 11)), 0),
          i % 2 === 0 ? ink.grey : ink.black
        );
      }
    }
  }
  const rim = (sign: number, deck: boolean) =>
    stations.map(([x, w, y, bottom], i) => {
      const height = deck ? y - (i ? 0.032 : 0.012) : bottom;
      return g.point(
        v(x, height, sign * w * (deck ? 0.98 : 0.52)),
        deck ? ink.cane : ink.soot,
        0.82 + 0.12 * Math.sin(i)
      );
    });
  g.bridge(rim(-1, false), rim(1, false), false);
  g.bridge(rim(-1, true), rim(1, true), false);
  for (const i of [0, stations.length - 1]) {
    g.cap([side(i, -1, 0), side(i, 1, 0), side(i, 1, 1), side(i, -1, 1)].map((p) => g.point(p, ink.black)));
  }
  for (const i of [2, 3, 4, 5, 6, 11, 12, 13, 14]) {
    const [x, w, y] = stations[i];
    g.stroke([v(x, y - 0.03, -w + 0.02), v(x, y - 0.03, w - 0.02)], 0.006, ink.wood, 4);
  }
}

function canopy(g: Brush) {
  // Three nested bamboo mats. Project the lip forward at the crown, and let
  // the ribs get progressively smaller as the cabin approaches the stern.
  const profiles = [
    [-0.49, 0.08, 0.377, 0.64],
    [0.04, 0.62, 0.367, 0.611],
    [0.58, 1.17, 0.335, 0.578],
  ];
  const steps = 12;
  for (const [left, right, width, height] of profiles) {
    const shell = (u: number, angle: number, padding = 0) => {
      const rise = Math.sin(angle);
      const rib = Math.sin(Math.PI * u) * 0.024;
      return v(
        left + (right - left) * u + (0.11 - 0.185 * u) * (1 - rise),
        0.176 + (height + rib + padding) * rise,
        (width + rib + padding - 0.012 * u) * Math.cos(angle)
      );
    };
    const arc = (u: number, dx: number, lift: number, color: Pigment) =>
      Array.from({ length: steps + 1 }, (_, j) => {
        const a = (Math.PI * j) / steps;
        const p = shell(u, a, lift);
        p.x += dx;
        const washout = 0.53 + 0.97 * Math.sin(a) ** 3 + 0.115 * Math.sin(j * 12.41 + u * 18.4 + left * 2);
        return g.point(p, color, color === ink.slate ? washout : 0.95);
      });
    let previous = arc(0, 0, 0, ink.slate);
    for (const u of [0.18, 0.5, 0.9, 1]) {
      const next = arc(u, 0, 0, ink.slate);
      g.bridge(previous, next, false);
      previous = next;
    }
    for (const u of [0, 0.43, 1]) {
      const r = u === 0.43 ? 0.01 : 0.019;
      const lip = arc(u, -r, 0.002, ink.black);
      const crest = arc(u, -r * 0.4, r + 0.006, ink.black);
      const edge = arc(u, r, 0.002, ink.black);
      g.bridge(lip, crest, false);
      g.bridge(crest, edge, false);
      g.bridge(arc(u, -r * 0.5, r + 0.007, ink.cane), arc(u, 0.1 * r, r + 0.004, ink.cane), false);
    }
    for (let i = 0; i < 22; i++) {
      const a = i * 0.064 + 0.07;
      const u = 0.04 + 0.12 * (i % 5);
      const end = Math.min(0.96, u + 0.19 + 0.36 * (0.5 + 0.5 * Math.sin(i * 3.24 + left)));
      g.fleck(
        shell(u, a, 0.008),
        shell((end + u) * 0.5, a + 0.002, 0.008),
        shell(end, a, 0.008),
        v(0, 0.004 * Math.cos(a), -0.004 * Math.sin(a)),
        i % 3 === 0 ? ink.grey : ink.soot
      );
    }
  }
}

const hanger = v(1.314, 0.802, 0.169);

function fittings(g: Brush) {
  for (const sign of [-1, 1]) {
    // Recessed sides peek through the overlaps between mats.
    const row = (y: number) =>
      [-0.353, 0.5, 1.076].map((x) =>
        g.point(v(x, y, (0.31 - x * 0.036 - Math.max(0, y - 0.37) * 0.4) * sign), ink.wood)
      );
    g.bridge(row(0.152), row(0.455), false);
    g.stroke(
      [v(-0.37, 0.192, 0.375 * sign), v(0.47, 0.194, 0.366 * sign), v(1.096, 0.201, 0.323 * sign)],
      0.014,
      ink.black
    );
    for (const x of [0.077, 0.624]) {
      g.stroke(
        [v(x, 0.167, 0.315 * sign), v(x, 0.238, 0.317 * sign), v(x, 0.378, 0.292 * sign)],
        [0.016, 0.012, 0.009],
        ink.cane
      );
    }

    // Mooring line over the foredeck, with a turn around each bitt.
    g.stroke([v(-1.69, 0.226, 0.104 * sign), v(-1.725, 0.305, 0.104 * sign)], 0.017, ink.black);
    g.stroke(
      [
        v(-1.722, 0.288, 0.104 * sign),
        v(-1.55, 0.239, 0.228 * sign),
        v(-1.35, 0.205, 0.308 * sign),
        v(-1.17, 0.143, 0.355 * sign),
        v(-0.98, 0.119, 0.374 * sign),
        v(-0.78, 0.144, 0.384 * sign),
        v(-0.63, 0.198, 0.37 * sign),
      ],
      0.008,
      ink.straw,
      4
    );
  }

  // Woven creel, narrow at the mouth.
  g.turn(
    -0.59,
    0.207,
    [
      [0.143, 0.072],
      [0.19, 0.094],
      [0.245, 0.088],
      [0.277, 0.053],
      [0.292, 0.057],
    ],
    ink.cane
  );
  g.turn(
    -0.59,
    0.207,
    [
      [0.285, 0.043],
      [0.296, 0.043],
    ],
    ink.black
  );
  for (const [y, r] of [
    [0.18, 0.088],
    [0.22, 0.094],
    [0.253, 0.083],
    [0.29, 0.062],
  ]) {
    g.turn(
      -0.59,
      0.207,
      [
        [y - 0.005, r],
        [y + 0.005, r],
      ],
      ink.wood
    );
  }
  g.stroke(
    [
      v(-0.64, 0.278, 0.207),
      v(-0.63, 0.338, 0.209),
      v(-0.59, 0.352, 0.207),
      v(-0.55, 0.338, 0.207),
      v(-0.54, 0.278, 0.207),
    ],
    0.006,
    ink.wood,
    4
  );

  // Narrow timber rail over the stern and a bent hanger for the fishing light.
  g.stroke(
    [v(1.565, 0.198, 0.12), v(1.58, 0.618, 0.142), v(1.548, 0.754, 0.15), v(1.486, 0.799, 0.156), hanger],
    [0.018, 0.014, 0.014, 0.013, 0.01],
    ink.soot,
    6
  );
  g.stroke([v(1.575, 0.636, 0.14), v(1.427, 0.795, 0.161)], 0.008, ink.wood);
  for (let i = 0; i < 3; i++) {
    const y = 0.255 + i * 0.016;
    g.turn(
      1.569,
      0.126,
      [
        [y, 0.024],
        [y + 0.009, 0.024],
      ],
      ink.straw,
      7
    );
  }
  // A loose coil of line, leaning against the stern plank.
  const coil = Array.from({ length: 26 }, (_, i) => {
    const angle = (tau * i) / 11;
    const r = 0.101 - 0.0025 * i;
    return v(
      1.702 + Math.cos(angle) * r,
      0.282 + Math.sin(angle) * r * 0.66,
      Math.sin(angle) * r * 0.74 + 0.018
    );
  });
  g.stroke(coil, 0.009, ink.straw, 3);
}

function lantern(g: Brush) {
  g.stroke([v(0, 0.006, 0), v(0, -0.056, 0)], 0.005, ink.black, 4);
  g.turn(
    0,
    0,
    [
      [-0.216, 0.043],
      [-0.191, 0.074],
      [-0.145, 0.086],
      [-0.091, 0.077],
      [-0.064, 0.044],
    ],
    ink.silk,
    12
  );
  g.turn(
    0,
    0,
    [
      [-0.173, 0.084],
      [-0.141, 0.088],
      [-0.105, 0.082],
    ],
    ink.light,
    12
  );
  for (const y of [-0.07, -0.224])
    g.turn(
      0,
      0,
      [
        [y, 0.052],
        [y + 0.018, 0.048],
      ],
      ink.black
    );
  g.stroke([v(0, -0.222, 0), v(0, -0.28, 0), v(0.008, -0.311, 0)], [0.009, 0.009, 0.016], ink.seal, 5);
}

function legs(g: Brush) {
  // Feet stay planted on two different planks through the entire stroke.
  for (const near of [true, false]) {
    const z = near ? 0.122 : -0.097;
    const x = near ? -0.823 : -1.274;
    const y = near ? 0.148 : 0.175;
    g.turn(
      x - 0.032,
      z,
      [
        [y, 0.085, 0.038],
        [y + 0.024, 0.092, 0.041],
        [y + 0.052, 0.061, 0.036, 0.02],
      ],
      ink.black,
      8
    );
    const knee = v(near ? -0.978 : -1.293, 0.405, near ? 0.092 : -0.061);
    g.stroke(
      [v(x - 0.015, y + 0.094, z), v(x - 0.028, y + 0.122, z), knee, v(-1.034, 0.613, near ? 0.047 : -0.055)],
      [0.044, 0.054, 0.058, 0.078],
      near ? ink.soot : ink.black,
      8
    );
    g.stroke([v(x, y + 0.022, z), v(x - 0.015, y + 0.104, z)], [0.036, 0.049], ink.grey, 6);
    g.stroke([v(x - 0.008, y + 0.065, z), v(x - 0.01, y + 0.074, z)], [0.045, 0.047], ink.soot, 6);
  }
}

function fisher(g: Brush) {
  // Local origin is at the hip, so the weight shift does not slide the feet.
  g.turn(
    0,
    0,
    [
      [-0.098, 0.116, 0.139, 0.022],
      [0.045, 0.067, 0.09],
      [0.24, 0.09, 0.121],
      [0.3, 0.063, 0.086],
    ],
    ink.soot
  );
  g.turn(
    0,
    0,
    [
      [-0.017, 0.105, 0.129, 0.01],
      [0.022, 0.088, 0.108],
    ],
    ink.seal
  );
  g.stroke(
    [v(-0.06, 0.006, 0.082), v(-0.084, -0.096, 0.092), v(-0.054, -0.165, 0.111)],
    [0.017, 0.013, 0.004],
    ink.seal
  );

  // An uneven hem and crossed rushes give the straw cape a dry, flared edge.
  const n = 19;
  const ring = (y: number, dx: number, rx: number, rz: number, pigment: Pigment, ragged = false) =>
    Array.from({ length: n }, (_, i) => {
      const a = (tau * i) / n;
      const end = ragged ? -0.061 * Math.cos(a) + 0.014 * Math.sin(i * 9.3) : 0;
      return g.point(v(dx + rx * Math.cos(a), y + end, rz * Math.sin(a)), pigment, 0.87 - 0.3 * Math.cos(a));
    });
  const collar = ring(0.325, -0.014, 0.05, 0.06, ink.wood);
  const shoulder = ring(0.277, 0.004, 0.102, 0.149, ink.cane);
  const hem = ring(0.092, 0.056, 0.173, 0.161, ink.wood, true);
  g.bridge(collar, shoulder);
  g.bridge(shoulder, hem);
  for (let i = 0; i < n; i++) {
    const a = (tau * i) / n;
    const end = 0.074 - 0.061 * Math.cos(a) + 0.017 * Math.sin(i * 9.3);
    const start = v(0.106 * Math.cos(a), 0.287, 0.15 * Math.sin(a));
    const middle = v(0.033 + 0.147 * Math.cos(a), 0.173, 0.167 * Math.sin(a));
    const finish = v(0.073 + 0.191 * Math.cos(a + 0.035), end, 0.177 * Math.sin(a + 0.035));
    g.fleck(
      start,
      middle,
      finish,
      v(0.009 * Math.sin(a), 0, -0.009 * Math.cos(a)),
      i % 4 ? ink.cane : ink.straw
    );
    if (i % 3 === 0) g.stroke([middle, finish], [0.006, 0.001], ink.cane, 3);
  }
  g.stroke(
    [v(-0.054, 0.317, 0.044), v(-0.086, 0.259, 0.096), v(-0.111, 0.196, 0.072)],
    [0.017, 0.016, 0.004],
    ink.seal
  );

  // A few angular planes under the brim: neck, cheek, nose and beard.
  g.turn(
    -0.018,
    0,
    [
      [0.309, 0.038],
      [0.365, 0.036],
      [0.399, 0.056],
      [0.444, 0.062],
    ],
    ink.skin,
    9
  );
  g.turn(
    -0.066,
    0.015,
    [
      [0.374, 0.013],
      [0.391, 0.027],
      [0.405, 0.014],
    ],
    ink.skin,
    6
  );
  g.turn(
    -0.04,
    0.008,
    [
      [0.303, 0.008, 0.012, -0.027],
      [0.358, 0.041, 0.038],
      [0.375, 0.038, 0.046],
    ],
    ink.black,
    8
  );
  g.turn(
    0.014,
    -0.003,
    [
      [0.369, 0.031, 0.048],
      [0.425, 0.049, 0.066],
      [0.454, 0.05, 0.057],
    ],
    ink.black,
    8
  );

  // Broad bamboo hat, its dark underside readable even at a small scale.
  g.turn(
    -0.016,
    0,
    [
      [0.416, 0.078, 0.071],
      [0.427, 0.201, 0.181],
      [0.442, 0.203, 0.182],
    ],
    ink.black,
    16
  );
  g.turn(
    -0.016,
    0,
    [
      [0.441, 0.203, 0.182],
      [0.491, 0.112, 0.102],
      [0.558, 0.018, 0.017, -0.008],
    ],
    ink.straw,
    16
  );
  g.turn(
    -0.016,
    0,
    [
      [0.439, 0.206, 0.185],
      [0.448, 0.203, 0.182],
    ],
    ink.cane,
    16
  );
  for (let j = 0; j < 11; j++) {
    const a = (tau * j) / 11;
    g.fleck(
      v(-0.023, 0.556, 0.004),
      v(-0.016 + 0.11 * Math.cos(a), 0.494, 0.102 * Math.sin(a)),
      v(-0.016 + 0.201 * Math.cos(a), 0.449, 0.182 * Math.sin(a)),
      v(0.004 * Math.sin(a), 0, -0.004 * Math.cos(a)),
      j % 4 ? ink.cane : ink.edge
    );
  }
  g.turn(
    -0.024,
    0,
    [
      [0.548, 0.027],
      [0.565, 0.014],
    ],
    ink.wood,
    8
  );
}

const handSpacing = 0.18;

function pole(g: Brush) {
  g.stroke([v(0, 0.06, 0), v(0, -1.36, 0)], [0.021, 0.019], ink.black, 8);
  for (let j = 0; j < 5; j++) {
    const y = 0.045 - 0.304 * j;
    g.turn(
      0,
      0,
      [
        [y - 0.008, 0.022],
        [y + 0.008, 0.022],
      ],
      ink.cane,
      6
    );
  }
  g.stroke(
    [v(-0.015, 0.046, 0.014), v(-0.015, -0.61, 0.014), v(-0.014, -1.251, 0.014)],
    [0.001, 0.003, 0.001],
    ink.straw,
    3
  );
  for (const y of [0, -handSpacing]) {
    g.turn(
      0,
      0,
      [
        [y - 0.034, 0.017],
        [y - 0.018, 0.029],
        [y + 0.019, 0.028],
        [y + 0.032, 0.015],
      ],
      ink.skin,
      7
    );
  }
}

/**
 * Four-unit skiff with its bow at -X and waterline at Y=0.
 * The caller owns placement, wave motion and disposal of the two meshes.
 * Pass elapsed seconds and the night blend (0..1) before each render.
 */
export function createSkiff(): { object: THREE.Group; update: (timeSeconds: number, night: number) => void } {
  const object = new THREE.Group();
  object.name = '烟岚渡 · 乌篷舟';
  const fixed = new Brush();
  hull(fixed);
  canopy(fixed);
  fittings(fixed);
  legs(fixed);
  const hullBatch = fixed.finish('船壳与竹篷');

  // Give the torso, lamp, pole and sleeves separate rigid transforms in
  // a single dynamic buffer. The hull and planted feet stay in the other.
  const rig = new Brush();
  const body = rig.joint(() => fisher(rig));
  const shaft = rig.joint(() => pole(rig));
  const lamp = rig.joint(() => lantern(rig));
  const arms = [-1, 1].map((sign) => ({
    sign,
    upper: rig.joint(() =>
      rig.turn(
        0,
        0,
        [
          [-0.09, 0.05],
          [0.38, 0.059],
          [0.93, 0.05],
          [1.08, 0.042],
        ],
        ink.soot,
        7
      )
    ),
    fore: rig.joint(() => {
      rig.turn(
        0,
        0,
        [
          [-0.065, 0.045],
          [0.27, 0.052],
          [0.72, 0.041],
          [0.9, 0.031],
        ],
        ink.slate,
        7
      );
      rig.turn(
        0,
        0,
        [
          [0.78, 0.042],
          [0.95, 0.033],
        ],
        ink.black,
        7
      );
      rig.turn(
        0,
        0,
        [
          [0.91, 0.035],
          [0.956, 0.034],
        ],
        ink.cane,
        7
      );
    }),
  }));
  const moving = rig.finish('渔翁与渔灯', true);
  // Include the full reach of the pole throughout the stroke.
  moving.mesh.geometry.boundingSphere = new THREE.Sphere(v(-0.19, 0.55, 0.12), 2.35);
  object.add(hullBatch.mesh, moving.mesh);

  const rest = new Float32Array(rig.points);
  const vertex = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  const spine = new THREE.Matrix4();
  const rotate = new THREE.Quaternion();
  const scale = v(1, 1, 1);
  const top = new THREE.Vector3();
  const bottom = new THREE.Vector3();
  const elbow = new THREE.Vector3();
  const shoulder = new THREE.Vector3();
  const bend = new THREE.Vector3();
  const axis = new THREE.Vector3();
  let dusk = 0;
  let lastTime = Number.NaN;

  function place([start, end]: Joint, transform: THREE.Matrix4) {
    for (let i = start; i < end; i += 3) {
      vertex.fromArray(rest, i).applyMatrix4(transform).toArray(moving.coordinates.array, i);
    }
  }
  function sleeve(joint: Joint, a: Point, b: Point) {
    axis.subVectors(b, a);
    scale.y = axis.length();
    rotate.setFromUnitVectors(up, axis.normalize());
    place(joint, matrix.compose(a, rotate, scale));
  }

  function update(timeSeconds: number, night: number) {
    const mix = Math.round(THREE.MathUtils.clamp(night, 0, 1) * 255) / 255;
    if (mix !== dusk) {
      hullBatch.tint(mix);
      moving.tint(mix);
      dusk = mix;
    }
    if (timeSeconds === lastTime) return;
    lastTime = timeSeconds;
    const phase = (timeSeconds * tau) / 6.8;
    const stroke = -Math.cos(phase);
    const swing = Math.sin(phase);
    const press = Math.max(0, swing) ** 2;
    const lift = Math.max(0, -swing) ** 1.5;
    spine
      .makeRotationZ(0.231 - 0.072 * stroke)
      .setPosition(-1.033 + 0.014 * stroke, 0.619 - 0.012 * press + 0.004 * lift, 0.017);
    place(body, spine);
    place(
      lamp,
      matrix.makeRotationZ(0.042 * Math.sin(1.85 * timeSeconds) + 0.019 * swing).setPosition(hanger)
    );

    // Push the planted tip aft, then raise and swing it clear of the water.
    // The near hand stays lower so the pole passes outside the gunwale.
    top.set(
      -1.394 + 0.039 * stroke - 0.036 * lift,
      0.896 + 0.044 * stroke - 0.04 * press + 0.117 * lift,
      0.094 + 0.019 * lift
    );
    axis.set(0.655 - 0.32 * stroke, 1, -0.51 - 0.44 * lift).normalize();
    bottom.copy(top).addScaledVector(axis, -handSpacing);
    rotate.setFromUnitVectors(up, axis);
    place(shaft, matrix.compose(top, rotate, scale.set(1, 1, 1)));

    // Solve each bent elbow as the intersection of two equal-length
    // bones, with the sleeve bending down and away from the torso.
    for (const arm of arms) {
      const hand = arm.sign > 0 ? bottom : top;
      shoulder.set(-0.064 - 0.01 * arm.sign, 0.268, 0.102 * arm.sign).applyMatrix4(spine);
      axis.subVectors(hand, shoulder);
      const reach = axis.length();
      axis.normalize();
      bend.set(0.56, -1, 0.42 * arm.sign);
      bend.addScaledVector(axis, -axis.dot(bend)).normalize();
      const offset = Math.sqrt(Math.max(0, 0.193 ** 2 - (reach / 2) ** 2));
      elbow.lerpVectors(shoulder, hand, 0.5).addScaledVector(bend, offset);
      sleeve(arm.upper, shoulder, elbow);
      sleeve(arm.fore, elbow, hand);
    }
    moving.coordinates.needsUpdate = true;
  }

  update(0, 0);
  return { object, update };
}
