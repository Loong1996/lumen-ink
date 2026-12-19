import * as THREE from 'three';
import { randomStream } from './pigment';

type Point = [number, number, number];
type Frame = (x: number, y: number, z: number) => Point;
type Roof = (u: number, v: number) => Point;
type Ring = [y: number, radius: number, color: number];
const TAU = Math.PI * 2;
// For one side of an octagon, multiply its radius by C to find the
// apothem or by S to find the half-width of the facade.
const corner = Math.PI / 8;
const C = Math.cos(corner);
const S = Math.sin(corner);
const ink = 0x202623,
  tile = 0x49514e,
  ash = 0x747b72,
  wood = 0x594239;
const ochre = 0x95633f,
  cinnabar = 0x9d4530,
  chalk = 0xf6ecd8,
  stone = 0xb9ae98;

function frame(x: number, z: number, yaw = 0): Frame {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  return (u, y, v) => [x + c * u + s * v, y, z - s * u + c * v];
}

function elevated([x, y, z]: Point, h: number): Point {
  return [x, y + h, z];
}

// Bake the ink washes and the shadowed undersides into vertex colors. The
// three batches share no GPU resources and can be disposed by scene traversal.
class Batch {
  private xyz: number[] = [];
  private shades: number[] = [];
  private indices: number[] = [];
  private palette = new Map<number, THREE.Color>();

  private vertex(p: Point, hex: number, shade: number) {
    let c = this.palette.get(hex);
    if (!c) {
      c = new THREE.Color(hex);
      this.palette.set(hex, c);
    }
    this.xyz.push(...p);
    const k = 65535 * shade;
    this.shades.push(Math.min(65535, c.r * k), Math.min(65535, c.g * k), Math.min(65535, c.b * k));
  }
  tri(a: Point, b: Point, c: Point, color: number, shade = 1) {
    const i = this.xyz.length / 3;
    this.vertex(a, color, shade);
    this.vertex(b, color, shade);
    this.vertex(c, color, shade);
    this.indices.push(i, i + 1, i + 2);
  }
  quad(a: Point, b: Point, c: Point, d: Point, color: number, shade = 1, end = shade) {
    const i = this.xyz.length / 3;
    this.vertex(a, color, shade);
    this.vertex(b, color, shade);
    this.vertex(c, color, end);
    this.vertex(d, color, end);
    this.indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  build(name: string) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.xyz, 3));
    geometry.setAttribute('color', new THREE.Uint16BufferAttribute(this.shades, 3, true));
    geometry.setIndex(this.indices);
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        toneMapped: false,
      })
    );
    mesh.name = name;
    return mesh;
  }
}

function buildTemple(seed: number) {
  const random = randomStream(seed);
  const solid = new Batch(),
    towerFire = new Batch(),
    hallFire = new Batch();

  // Blocks are centered on (x,z) with half-extents (w,d) and start at y.
  // The woodwork is kept three-dimensional even on the backs of the halls.
  function block(f: Frame, x: number, y: number, z: number, w: number, h: number, d: number, color: number) {
    const a = f(x - w, y, z + d),
      b = f(x + w, y, z + d),
      c = f(x + w, y, z - d),
      d0 = f(x - w, y, z - d);
    const topA = elevated(a, h),
      topB = elevated(b, h),
      topC = elevated(c, h),
      topD = elevated(d0, h);
    solid.quad(a, b, topB, topA, color, 0.96, 0.77);
    solid.quad(b, c, topC, topB, color, 0.61, 0.45);
    solid.quad(c, d0, topD, topC, color, 0.72, 0.54);
    solid.quad(d0, a, topA, topD, color, 1, 0.86);
    solid.quad(topA, topB, topC, topD, color, 1.11);
    solid.quad(a, b, c, d0, color, 0.43);
  }

  // Stacked octagonal courses. A radius of zero closes an end or forms a tip.
  function lathe(f: Frame, profile: Ring[], sides = 8, batch = solid) {
    const step = TAU / sides;
    const ring = (i: number, j: number) =>
      f(
        profile[i][1] * Math.sin((j - 0.5) * step),
        profile[i][0],
        profile[i][1] * Math.cos((j - 0.5) * step)
      );
    for (let j = 0; j < sides; j++) {
      const wash = 0.8 + 0.21 * Math.cos(j * step + 0.92);
      for (let i = 1; i < profile.length; i++) {
        const color = profile[i][2],
          a = ring(i - 1, j),
          b = ring(i - 1, j + 1),
          c = ring(i, j + 1),
          d = ring(i, j);
        if (!profile[i][1]) batch.tri(a, b, c, color, wash);
        else if (!profile[i - 1][1]) batch.tri(b, c, d, color, wash);
        else batch.quad(a, b, c, d, color, wash);
      }
    }
  }

  // Curved tile fields, raised hip ridges, cut-black drip edge and soffit.
  // Each field runs across one face (u = -1..1) and down from ridge to
  // eave (t = 0..1). Lift its outer corners independently of the pitch.
  function roof(p: Roof, divisions: number, stops: number[], shade: number, scale: number, beamY: number) {
    for (let i = 0; i < divisions; i++) {
      const u = (2 * i) / divisions - 1,
        v = (2 * (i + 1)) / divisions - 1;
      const color = shade * (0.83 + random() * 0.29);
      let a = p(u, stops[0]),
        b = p(v, stops[0]);
      for (let k = 1; k < stops.length; k++) {
        const t = stops[k],
          c = p(v, t),
          d = p(u, t);
        solid.quad(a, b, c, d, tile, color * (1.22 - stops[k - 1] * 0.46), color * (1.22 - t * 0.46));
        // A broken run of glaze follows the fall of selected tile courses.
        // Its ends share the tessellation of the underlying concave surface.
        if (i > 0 && random() < 0.61) {
          const width = (v - u) * (0.054 + random() * 0.108);
          const lift = 0.005 * scale;
          const gloss = random() > 0.5 ? 0x8d8c78 : 0x1a2420;
          solid.tri(
            elevated(a, lift),
            elevated(p(u + width, stops[k - 1]), lift),
            elevated(d, lift),
            gloss,
            color * 0.76
          );
        }
        a = d;
        b = c;
      }
      const c = elevated(b, -0.054 * scale),
        d = elevated(a, -0.054 * scale);
      solid.quad(a, b, c, d, ink, 0.95, 0.62);
      const e = p(u, 0.42),
        g = p(v, 0.42);
      e[1] = g[1] = beamY;
      solid.quad(c, d, e, g, wood, 0.39, 0.64);
      if (i % 3 !== 1) {
        const from = p(u, 1),
          to = p(u + (v - u) * (0.45 + random() * 0.46), 1);
        solid.tri(
          elevated(from, 0.004 * scale),
          elevated(to, 0.004 * scale),
          elevated(from, 0.016 * scale),
          ash,
          shade
        );
      }
    }
    for (const side of [-1, 1]) {
      const edge = (t: number) => elevated(p(side, t), (0.013 + 0.027 * t) * scale);
      for (let k = 1; k < stops.length; k++) {
        const a = stops[k - 1],
          b = stops[k];
        solid.quad(
          p(side * 0.908, a),
          edge(a),
          edge(b),
          p(side * 0.908, b),
          side > 0 ? ash : ink,
          shade * 0.81
        );
      }
      const tip = p(side, 1),
        anchor = p(side, 0.86);
      const hook: Point = [
        tip[0] + (tip[0] - anchor[0]) * 0.54,
        tip[1] + 0.068 * scale,
        tip[2] + (tip[2] - anchor[2]) * 0.54,
      ];
      solid.tri(elevated(tip, -0.045 * scale), hook, edge(0.86), ink);
      solid.tri(p(side * 0.91, 1), hook, edge(0.89), ink);
    }
  }

  function panel(
    f: Frame,
    x: number,
    y: number,
    w: number,
    h: number,
    z: number,
    color: number,
    shade = 1,
    top = shade,
    batch = solid
  ) {
    batch.quad(f(x - w, y, z), f(x + w, y, z), f(x + w, y + h, z), f(x - w, y + h, z), color, shade, top);
  }

  // A lantern is a flattened silk shade held between two bronze collars.
  function lantern(f: Frame, x: number, y: number, z: number, s: number) {
    const center = f(x, y, z);
    const lamp = frame(center[0], center[2]);
    lathe(
      lamp,
      [
        [y - 0.3 * s, 0.005 * s, ink],
        [y - 0.225 * s, 0.012 * s, cinnabar],
        [y - 0.198 * s, 0.026 * s, ink],
        [y - 0.192 * s, 0.046 * s, ink],
        [y - 0.074 * s, 0.046 * s, cinnabar],
        [y - 0.069 * s, 0.027 * s, ink],
        [y - 0.058 * s, 0.007 * s, ink],
        [y, 0.006 * s, ink],
      ],
      5
    );
    lathe(
      lamp,
      [
        [y - 0.191 * s, 0.043 * s, 0xffffff],
        [y - 0.171 * s, 0.061 * s, 0xea6944],
        [y - 0.094 * s, 0.061 * s, 0xff8651],
        [y - 0.075 * s, 0.043 * s, 0xe46838],
      ],
      6,
      hallFire
    );
  }

  const towerYaw = 0.16;
  const tower = frame(0, 0, towerYaw);
  lathe(tower, [
    [-0.56, 0.89, stone],
    [-0.075, 0.875, 0x787569],
    [-0.03, 0.9, stone],
    [0.015, 0.9, ash],
    [0.025, 0.79, 0xe4d8c0],
    [0.112, 0.79, stone],
    [0.126, 0.85, ink],
    [0.161, 0.85, stone],
    [0.161, 0, chalk],
  ]);
  for (let j = 0; j < 4; j++) block(tower, 0, -0.11, 0.83 + j * 0.09, 0.29, 0.265 - 0.047 * j, 0.05, stone);

  // A timber gallery sits on the shoulder of each lower roof. Vary the
  // heights and radii together so the seven stories taper as one silhouette.
  const eaves = [0.94, 1.67, 2.36, 3.01, 3.62, 4.19, 4.72];
  const radii = [1.1, 1.022, 0.942, 0.87, 0.795, 0.72, 0.65];
  let floor = 0.16;
  eaves.forEach((y, level) => {
    const radius = radii[level],
      s = radius / 1.1;
    const body = radius * 0.532;
    const inside = level === 6 ? 0.065 : radii[level + 1] * 0.49;
    const rise = level === 6 ? 0.62 : 0.297 * s;
    const height = y - floor - 0.115 * s;
    const canopy = body * C;
    const span = body * S;
    const gallery = body + 0.123 * s;
    if (level) {
      lathe(tower, [
        [floor - 0.041 * s, gallery * 0.9, wood],
        [floor - 0.015 * s, gallery, wood],
        [floor + 0.015 * s, gallery, ink],
        [floor + 0.029 * s, body * 0.98, stone],
      ]);
    }
    lathe(tower, [
      [y - 0.128 * s, body, wood],
      [y - 0.085 * s, body + 0.082 * s, wood],
      [y - 0.071 * s, body + 0.082 * s, ink],
      [y - 0.034 * s, body + 0.17 * s, wood],
      [y + 0.008 * s, body + 0.18 * s, ink],
    ]);
    for (let j = 0; j < 8; j++) {
      const angle = towerYaw + (j * TAU) / 8;
      const face = frame(0, 0, angle);
      const wash = 0.73 + 0.28 * Math.cos(angle + 0.93);
      const route: Roof = (u, t) => {
        const cornerWeight = Math.pow(Math.abs(u), 3.25);
        const r = inside + (radius - inside) * t + 0.034 * s * cornerWeight * t * t;
        const roofY = y + rise * (1 - t) ** 1.76 + 0.146 * s * cornerWeight * t * t * t;
        return face(u * S * r, roofY, C * r);
      };
      // Preserve the crown's long curve. Four tile courses are enough for
      // each lower roof face, which may span only a few pixels in the river.
      if (level === 6) roof(route, 6, [0, 0.32, 0.62, 0.83, 1], wash + 0.035, s, y - 0.086 * s);
      else roof(route, 4, [0, 0.45, 0.77, 1], wash + 0.035, s, y - 0.086 * s);

      panel(face, 0, floor, span, height + 0.01, canopy, chalk, wash, wash * 0.74);
      for (const sign of [-1, 1]) {
        panel(face, sign * (span - 0.012 * s), floor, 0.013 * s, height + 0.01, canopy + 0.004, wood);
        panel(
          face,
          sign * (span - 0.027 * s),
          floor + height - 0.07 * s,
          0.027 * s,
          0.07 * s,
          canopy + 0.008,
          wood,
          0.77
        );
      }
      // Keep one lit opening on each visible floor even at scroll distance.
      const light =
        j === 0 ||
        (level === 2 && j === 7) ||
        (level === 4 && j === 1) ||
        ((2 * level + j) % 3 === 1 && random() > 0.23);
      const door = level === 0 && j % 2 === 0;
      const half = span * (door ? 0.49 : 0.384);
      const low = floor + (door ? 0.003 : height * 0.14);
      const lintel = floor + height * 0.79;
      const rim = half * 0.835;
      panel(face, 0, low, half, lintel - low, canopy + 0.008, ink);
      // Carved round arch and recessed paper lattice.
      const recess = low + 0.022 * s;
      const pane = light ? towerFire : solid;
      const paneColor = light ? 0xffffff : 0x67584c;
      const lit = 0.86 + random() * 0.14;
      panel(face, 0, recess, rim, lintel - recess, canopy + 0.012, paneColor, lit, lit * 0.75, pane);
      for (let arc = 0; arc < 4; arc++) {
        const arch = (a: number, r: number, offset: number) =>
          face(r * Math.cos((a * Math.PI) / 4), lintel + r * Math.sin((a * Math.PI) / 4), canopy + offset);
        solid.tri(face(0, lintel, canopy + 0.008), arch(arc, half, 0.008), arch(arc + 1, half, 0.008), ink);
        pane.tri(
          face(0, lintel, canopy + 0.012),
          arch(arc, rim, 0.012),
          arch(arc + 1, rim, 0.012),
          paneColor,
          lit * 0.69
        );
      }
      if (door) panel(face, 0, low, rim, height * 0.24, canopy + 0.014, wood, 0.7);
      const bars = door ? [-1, 0, 1] : [0];
      for (const n of bars)
        panel(face, n * rim * 0.55, low, 0.006 * s, lintel - low + 0.01 * s, canopy + 0.016, wood, 0.41);
      panel(face, 0, lintel - 0.02 * s, half, 0.014 * s, canopy + 0.017, ink, 0.9);

      if (level) {
        const g = gallery * C,
          w = gallery * S;
        panel(face, 0, floor + 0.09 * s, w, 0.019 * s, g, wood);
        panel(face, 0, floor + 0.027 * s, w, 0.018 * s, g, wood, 0.61);
        for (const side of [-1, 0, 1]) {
          panel(face, side * (w - 0.009 * s), floor + 0.012 * s, 0.008 * s, 0.115 * s, g + 0.004, wood);
        }
      }
      // Tiny chimes under the eight corners catch a thin, broken ink outline.
      if (level < 5) {
        const chime = route(1, 1);
        const foot = elevated(chime, -0.143 * s);
        solid.tri(elevated(chime, -0.027 * s), face(S * radius + 0.024 * s, foot[1], radius * C), foot, ink);
        solid.tri(
          foot,
          elevated(foot, -0.04 * s),
          face(S * radius + 0.044 * s, foot[1] - 0.028 * s, C * radius),
          ochre
        );
      }
    }
    floor = y + rise - 0.009 * s;
  });

  const spire: Ring[] = [
    [5.28, 0.072, ink],
    [5.348, 0.125, ink],
    [5.391, 0.109, wood],
    [5.426, 0.065, ink],
    [5.455, 0.045, ochre],
  ];
  for (let j = 0; j < 5; j++) {
    const y = 5.468 + j * 0.069,
      r = 0.097 - 0.011 * j;
    spire.push([y, 0.026, ink], [y + 0.009, r, ink], [y + 0.029, r * 0.69, wood], [y + 0.042, 0.026, ink]);
  }
  spire.push([5.823, 0.023, ink], [5.857, 0.05, ochre], [5.889, 0.031, wood], [6, 0, ink]);
  lathe(tower, spire);

  function hall(
    x: number,
    z: number,
    yaw: number,
    w: number,
    d: number,
    eave: number,
    rise: number,
    gate = false
  ) {
    const f = frame(x, z, yaw),
      s = w / 1.12;
    const floor = 0.103 * s;
    const postY = eave - 0.115 * s;
    const sill = d * 0.632;
    const half = w * 0.713;
    const post = 0.027 * s;
    block(f, 0, -0.5, 0, w * 0.83, 0.49, d * 0.88, 0x807b70);
    block(f, 0, -0.017, 0, w * 0.86, floor - 0.004, d * 0.895, stone);
    block(f, 0, floor - 0.043, 0, w * 0.87, 0.048, d * 0.91, 0xcfc6ae);
    if (!gate) block(f, 0, floor, 0, half, postY - floor, sill, chalk);

    for (const side of [-1, 1]) {
      const front: Frame = (a, b, c) => f(a * side, b, c * side);
      const end: Frame = (a, b, c) => f(c * side, b, -a * side);
      const faceZ = gate ? d * 0.54 : sill;
      const facadeHeight = postY - floor;
      // Exposed ends of the hall. Broad limewash sits between the foundation
      // stones and a dark tie beam, with a small slatted high window.
      const sideShade = side < 0 ? 1 : 0.68;
      panel(end, 0, floor, faceZ, 0.071 * s, half + 0.004, ash, sideShade);
      panel(end, 0, postY - 0.073 * s, faceZ, 0.076 * s, half + 0.004, wood, sideShade);
      for (const n of [-1, 1])
        panel(end, n * (faceZ - 0.017 * s), floor, 0.019 * s, facadeHeight, half + 0.005, wood, sideShade);
      if (!gate) {
        panel(end, 0, postY - 0.269 * s, 0.135 * s, 0.127 * s, half + 0.008, ink, sideShade);
        for (let n = -2; n <= 2; n++)
          panel(end, n * 0.045 * s, postY - 0.259 * s, 0.011 * s, 0.099 * s, half + 0.012, stone, sideShade);
      }
      for (let i = -1; i <= 1; i++) {
        const center = (half * i * 2) / 3;
        if (gate && !i) continue;
        const bottom = floor + (i === 0 ? 0.01 : facadeHeight * 0.21);
        const windowH = postY - bottom - 0.056 * s;
        const paneWidth = half * (i === 0 ? 0.293 : 0.248);
        if (gate && side > 0) {
          block(f, center, floor, 0, half / 3, postY - floor, faceZ, chalk);
        }
        const glow = 0.62 + random() * 0.34;
        panel(front, center, bottom, paneWidth, windowH, faceZ + 0.003, wood, 0.68);
        panel(
          front,
          center,
          bottom + 0.026 * s,
          paneWidth - 0.021 * s,
          windowH - 0.051 * s,
          faceZ + 0.006,
          0xf5eee2,
          glow,
          glow * 0.61,
          hallFire
        );
        for (let n = -3; n <= 3; n++) {
          panel(
            front,
            center + paneWidth * n * 0.227,
            bottom + 0.016 * s,
            (n === 0 ? 0.012 : 0.006) * s,
            windowH - 0.025 * s,
            faceZ + 0.009,
            ink,
            0.82
          );
        }
        for (const t of [0.43, 0.81]) {
          panel(front, center, bottom + windowH * t, paneWidth, 0.014 * s, faceZ + 0.013, wood, 0.47);
        }
        panel(front, center, bottom, paneWidth, windowH * 0.35, faceZ + 0.015, wood, 0.57);
        for (const n of [-1, 1]) {
          panel(
            front,
            center + n * paneWidth * 0.475,
            bottom + 0.024 * s,
            paneWidth * 0.386,
            windowH * 0.35 - 0.044 * s,
            faceZ + 0.018,
            wood,
            0.96,
            0.72
          );
        }
      }
      const porch = d * 0.784;
      block(end, 0, postY, half, porch, 0.115 * s, post * 1.56, wood);
      for (const n of [-3, -1, 1, 3]) {
        const beam = (half * n) / 3;
        block(front, beam, floor, porch, post * 1.25, 0.073 * s, post * 1.25, stone);
        block(
          front,
          beam,
          floor + 0.065 * s,
          porch,
          post,
          postY - floor - 0.044 * s,
          post,
          n === -1 || n === 1 ? 0x69352a : wood
        );
        block(front, beam, postY - 0.079 * s, porch, post * 1.59, 0.055 * s, post * 1.55, wood);
        block(front, beam, postY - 0.044 * s, porch, post * 2.94, 0.063 * s, post * 2.15, wood);
      }
      block(front, 0, postY, porch, half + 0.1 * s, 0.093 * s, 0.057 * s, wood);
      panel(front, 0, postY + 0.041 * s, half + 0.1 * s, 0.022 * s, porch + 0.059 * s, ink);
      if (side > 0) {
        for (const n of [-1, 1]) lantern(front, n * half * 0.51, postY, d * 0.892, s);
        block(front, 0, postY - 0.059 * s, porch + 0.057 * s, 0.149 * s, 0.124 * s, 0.013 * s, ochre);
        panel(front, 0, postY - 0.051 * s, 0.136 * s, 0.106 * s, porch + 0.073 * s, ink);
      }
    }

    const ridge = w * 0.604;
    const trans = 0.35;
    const width = (t: number) => ridge + (w - ridge) * Math.max(0, (t - trans) / (1 - trans));
    const high = (u: number, t: number) =>
      eave + rise * (1 - t) ** 1.75 + s * (0.026 + 0.174 * t * t * t) * Math.abs(u) ** 3.5;
    const stops = [0, trans, 0.62, 0.82, 1];
    for (const dir of [-1, 1]) {
      const slope: Roof = (u, t) => f(u * width(t), high(u, t), dir * t * d);
      roof(slope, 12, stops, dir > 0 ? 0.92 : 0.65, s, postY);
      const hip: Roof = (u, t) => f(dir * width(t), high(u, t), u * t * d);
      roof(hip, 6, stops.slice(1), dir < 0 ? 1 : 0.65, s, postY);
      // The white triangular gable is inset behind the tiled verge.
      const g = dir * (ridge - 0.025 * s);
      const lower = high(1, trans);
      const gable: Frame = (a, b, c) => f(g + dir * c, b, a);
      solid.tri(
        gable(-trans * d, lower - 0.015, 0),
        gable(trans * d, lower - 0.015, 0),
        gable(0, eave + rise, 0),
        chalk,
        0.82
      );
      panel(gable, 0, lower - 0.046 * s, trans * d, 0.064 * s, 0.005, wood);
      panel(gable, 0, lower, 0.017 * s, eave + rise - lower, 0.01, wood, 0.7);
      for (const direction of [-1, 1]) {
        const a = f(dir * ridge, high(1, 0), 0);
        const b = f(dir * ridge, lower, direction * trans * d);
        solid.quad(a, b, elevated(b, -0.043 * s), elevated(a, -0.043 * s), ink);
      }
      // Upturned ridge finials are edged twice so they read in silhouette.
      const tip = (a: number, b: number) => f(dir * (ridge + a * s), eave + rise + b * s, 0);
      solid.quad(tip(-0.095, 0.036), tip(0.024, 0.021), tip(0.066, 0.137), tip(-0.036, 0.09), ink);
      solid.tri(tip(0.066, 0.137), tip(0.016, 0.211), tip(-0.012, 0.094), wood);
    }
    block(f, 0, eave + rise - 0.015 * s, 0, ridge + 0.015 * s, 0.075 * s, 0.032 * s, ink);
    for (let step = 0; step < 3; step++)
      block(
        f,
        0,
        -0.16,
        d * 0.944 + step * 0.069 * s,
        half * 0.432,
        0.16 + (floor * (3 - step)) / 3,
        0.047 * s,
        stone
      );
  }

  hall(-2.55, -0.4, 0.21, 1.165, 0.735, 0.95, 0.655);
  hall(2.415, 0.185, -0.275, 1.0, 0.658, 0.82, 0.51);
  hall(1.325, 1.32, -0.22, 0.64, 0.398, 0.6, 0.34, true);
  return {
    masonry: solid.build('山寺 · 檐影'),
    tower: towerFire.build('山寺 · 塔灯'),
    hall: hallFire.build('山寺 · 殿灯'),
  };
}

/** The tower stands at the origin, facing +Z. Night only changes the two lamp
 * materials. The caller grades the whole scene and owns mesh disposal. */
export function createTemple(seed: number): {
  object: THREE.Group;
  update: (timeSeconds: number, night: number) => void;
} {
  const { masonry, tower, hall } = buildTemple(seed);
  const object = new THREE.Group();
  object.name = '烟岚渡 · 山寺';
  object.add(masonry, tower, hall);
  const paneDay = new THREE.Color(0x675449),
    paperDay = new THREE.Color(0xb3a897);
  const paneNight = new THREE.Color(0xffc862),
    paperNight = new THREE.Color(0xffc261);
  const phase = (seed % 73) * 0.071;
  const update = (timeSeconds: number, night: number) => {
    const t = Math.max(0, Math.min(1, night));
    const flicker = 0.035 * t;
    tower.material.color
      .copy(paneDay)
      .lerp(paneNight, t)
      .multiplyScalar(0.99 + flicker * Math.sin(timeSeconds * 3.14 + phase));
    hall.material.color
      .copy(paperDay)
      .lerp(paperNight, t)
      .multiplyScalar(0.98 + flicker * Math.sin(timeSeconds * 4.31 + phase));
  };
  update(0, 0);
  return { object, update };
}
