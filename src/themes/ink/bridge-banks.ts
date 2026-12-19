import * as THREE from 'three';
import { randomStream } from './pigment';
import { Brush, tau, v, type Point } from './bridge-paint';

const { sin, cos, min } = Math;

function outcrops(stone: Brush, detail: Brush, compact: boolean) {
  const random = randomStream(622);
  const fleck = randomStream(984);
  function rock(x: number, z: number, r: number, h: number) {
    const count = compact ? 6 : 8;
    const offset = random() * tau,
      dx = (random() - 0.5) * r * 0.85;
    const contour = Array.from({ length: count }, (_, j) => {
      const a = offset + ((j + random() * 0.47) * tau) / count;
      const shell = r * (0.74 + random() * 0.44);
      const u = shell * cos(a),
        w = shell * sin(a) * 0.81;
      const ridge = 0.29 + random() * 0.33;
      return [
        v(x + u, -0.13, z + w),
        v(x + u * 1.01, h * ridge, z + w),
        v(x + dx + u * 0.64, h * (0.71 + 0.24 * random()), z + w * 0.62),
      ];
    });
    for (let i = 0; i < count; i++) {
      const [a, b, c] = contour[i],
        [d, e, f] = contour[(i + 1) % count];
      const k = 0.6 + random() * 0.44;
      // Dark wet plinth below an eroded shoulder and an overhanging ridge.
      const damp = min(h * 0.23, 0.095);
      const wetA = v(b.x, damp, b.z),
        wetB = v(e.x, damp, e.z);
      if (z > 0 && r > 0.28) {
        stone.quad(a, d, wetB, wetA, 0x354744, k * 0.24, k);
        stone.quad(wetA, wetB, e, b, 0x51605a, k * 0.5, k);
      } else stone.quad(a, d, e, b, 0x4b5b58, k * 0.18, k);
      stone.quad(b, e, f, c, 0x687775, k * 0.45, k);
      stone.tri(c, f, v(x + dx, h, z), 0x929b8e, k);
      if (z > 0 && r > 0.23) {
        const lift = v(c.x + f.x - x * 2, 0, c.z + f.z - z * 2)
          .normalize()
          .multiplyScalar(0.004);
        const onEdge = (t: number) => c.clone().lerp(f, t).add(lift);
        const u = onEdge(0.02),
          cut = b
            .clone()
            .lerp(c, 0.3 + fleck() * 0.27)
            .add(lift);
        detail.tri(u, onEdge(0.19), cut, 0x314039, 0.84 + fleck() * 0.5);
        if (compact || fleck() < 0.42) continue;
        // Fibre-like cleavages along the slope, with tiny dry highlights.
        for (let j = 0; j < 3; j++) {
          const t = 0.2 + fleck() * 0.73;
          const w = 0.013 + t * 0.058 * fleck();
          const end = b
            .clone()
            .lerp(onEdge(t), 0.28 + fleck() * 0.58)
            .add(lift);
          detail.tri(onEdge(t), onEdge(t + w), end, j ? 0x47564d : 0x828973);
        }
        const spot = onEdge(0.27);
        detail.tri(spot, onEdge(0.72), onEdge(0.38).add(v(0, 0.011, 0)), 0xa4ae9b);
      }
    }
  }
  function reeds(x: number, y: number, z: number, height: number) {
    const center = v(x, y, z);
    const n = compact ? 9 : 16;
    for (let j = 0; j < n; j++) {
      const a = random() * tau;
      const base = center.clone().add(v(random() * 0.2, 0, random() * 0.21));
      const width = height * (0.006 + random() * 0.017);
      const end = base
        .clone()
        .add(v(sin(a) * height * 0.61, height * (0.18 + random() * 0.8), cos(a) * height * 0.5));
      const bow = base
        .clone()
        .lerp(end, 0.52)
        .add(v(-height * 0.084, height * 0.33, 0));
      const color = [0x172925, 0x203932, 0x435548, 0x50604e, 0x32493d][j % 5];
      const arc = new THREE.QuadraticBezierCurve3(base, bow, end);
      let l = detail.point(base, color, 0.48),
        r = l;
      const count = compact ? 2 : 3;
      for (let k = 1; k < count; k++) {
        const t = k / count,
          p = arc.getPoint(t);
        const d = v(width * 0.92, width * sin(a) * -0.64, width * 0.47).multiplyScalar(Math.sin(t * Math.PI));
        const m = detail.point(p.clone().sub(d), color, 0.78);
        const right = detail.point(p.add(d), color, 1.18);
        if (k === 1) detail.face(l, m, right);
        else detail.face(l, m, right, r);
        l = m;
        r = right;
      }
      const tip = detail.point(end, color, 1.23);
      detail.face(l, tip, r);
    }
    // Slender ochre seed heads break up the dark silhouette at the water.
    if (!compact && height > 0.69 && z > 0) {
      for (let j = 0; j < 3; j++) {
        const base = center.clone().add(v(0.16 * fleck(), 0, 0.12 * fleck()));
        const p = base
          .clone()
          .add(v((fleck() - 0.55) * 0.67, height * (0.82 + fleck() * 0.36), 0.18 * fleck()));
        const q = p.clone().add(v((p.x - base.x) * 0.53, 0.18 + 0.11 * fleck(), 0.06));
        detail.stroke([base, p], [0.006, 0.003], 0x5d654b, 3);
        detail.stroke([p, p.clone().lerp(q, 0.56), q], [0.009, 0.017, 0.002], 0x998669, 4);
      }
    }
  }
  for (const side of [-1, 1]) {
    // The landing remains level across the bridge, with a stone revetment
    // and a broken line of dark water rocks on either side of the footpath.
    stone.box(side * 9.65, -0.19, 0, 5.04, 1.0, 3.26, 0x5a665e);
    stone.box(side * 9.65, 0.793, 0, 5.04, 0.038, 2.11, 0x9aa59b);
    for (const face of [-1, 1]) {
      for (let j = 0; j < 11; j++) {
        const x = side * (7.39 + j * 0.466);
        stone.box(x, 0.722, 1.56 * face, 0.46, 0.121, 0.39, 0x9fa69d);
      }
      for (let i = 0; i < (compact ? 11 : 19); i++) {
        const x = side * (6.72 + random() * 5.3);
        const z = face * (1.7 + random() * 0.53);
        const height = 0.73 + random() * 0.81;
        rock(x, z, 0.66 + random() * 0.83, height);
        if (i % 3 === 0) reeds(x, height * 0.91, z, 0.31 + random() * 0.52);
      }
    }
    for (let i = 0; i < (compact ? 13 : 26); i++) {
      const t = random();
      const x = side * (5.25 + 4.08 * t),
        z = 1.41 + random() * (1.05 + 1.8 * t);
      const size = 0.12 + (0.48 + t * 0.47) * random();
      rock(x, z, size, size * (0.32 + 0.61 * random()));
      if (i % 2 === 0) reeds(x, size * 0.48, z, 0.32 + random() * 0.44);
    }
  }
  rock(-6.19, 1.92, 0.78, 1.16);
  rock(-5.74, 2.1, 0.48, 0.72);
  rock(-5.43, 2.84, 0.43, 0.33);
  rock(-5.24, 2.17, 0.46, 0.44);
  rock(6.43, 1.74, 0.89, 1.02);
  rock(5.87, 1.49, 0.56, 0.87);
  rock(5.13, 1.8, 0.31, 0.36);
  reeds(-5.85, 0.53, 2.22, 1.04);
  reeds(-5.67, 0.43, 2.28, 0.91);
  reeds(-6.31, 0.83, 1.53, 1.21);
  reeds(5.67, 0.49, 1.65, 0.74);
}

// Each drooping stem carries a pair of relative morph targets. Their offsets
// start at zero at the fork, so individual leaves move with the stem.
function willow(stone: Brush, detail: Brush, compact: boolean) {
  const random = randomStream(228);
  const tree = new Brush();
  const windA: number[] = [],
    windB: number[] = [];
  function fringe(origin: Point, dx: number, dz: number, drop: number) {
    const count = (compact ? 7 : 10) + Math.floor(drop * 2.8);
    const tone = [0x20332d, 0x293f38, 0x435a4c, 0x4e6056, 0x829078, 0x293d37][Math.floor(random() * 6)];
    const damping = 0.74 + random() * 0.26;
    const phase = origin.x * 2.1 + origin.z + random() * 0.62;
    const curve = 0.091 + 0.09 * random();
    const speed = 0.028 + random() * 0.045;
    const anchor = (t: number) =>
      origin
        .clone()
        .add(
          v(
            dx * (1 - (1 - t) ** 4) + (0.046 * sin(t * 6 + phase) + t * speed) * t,
            -drop * t * t * (2 - t) + curve * sin(t * Math.PI) * 0.35,
            dz * (1 - (1 - t) ** 3) + 0.072 * sin(t * 5 + phase) * t
          )
        );
    function point(p: Point, color: number, t: number, shade: number) {
      const sway = t * t * min(0.36, 0.085 + drop * 0.092);
      const a = phase + t * 0.88;
      windA.push((0.74 + 0.26 * cos(a)) * sway, 0.045 * sway, 0.26 * sin(a) * sway);
      windB.push(0.53 * sin(a) * sway, 0.08 * cos(a) * sway, 0.43 * cos(a) * sway);
      return tree.point(p, color, shade);
    }
    let last = anchor(0),
      l = -1,
      r = -1;
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const p = anchor(t);
      const width = (1 - t * 0.68) * 0.0068;
      const u = point(p.clone().add(v(width, 0, 0)), 0x233732, t, 0.91);
      const w = point(p.clone().add(v(-width, 0, 0)), 0x233732, t, 0.91);
      if (i) {
        tree.face(l, r, w, u);
        const n = compact || i % 3 === 1 ? 1 : 2;
        for (let k = 0; k < n; k++) {
          if (random() < 0.19 + 0.19 * t * t) continue;
          const dir = (i + k) % 2 === 0 ? 1 : -1;
          const u = 0.22 + 0.54 * k;
          const a = last.clone().lerp(p, u);
          const b = a
            .clone()
            .add(
              v(
                dir * (0.041 + random() * 0.07) - 0.031 * t,
                -0.081 - random() * 0.126,
                random() * 0.125 - 0.062
              )
            );
          const c = a
            .clone()
            .lerp(b, 0.44)
            .add(v(dir * 0.024, 0.016, 0));
          const d = v(0.0075 + random() * 0.009, 0.005 * dir, 0.012 * (random() - 0.5));
          const start = point(a, tone, (i - 1 + u) / count, damping * 0.72);
          const left = point(c.clone().add(d), tone, t, damping * 1.18);
          const tip = point(b, tone, t, damping * 1.23);
          const right = point(c.sub(d), tone, t, damping * 0.61);
          tree.face(start, left, tip, right);
        }
      }
      last = p;
      l = u;
      r = w;
    }
  }

  function limb(path: Point[], radius: number[], drop = 0, spread = 0) {
    // Plant the willow beyond the end of the parapet, leaving a view of the bell.
    const line = new THREE.CatmullRomCurve3(
      path.map((p) => v(p.x + 1.51, p.y, p.z)),
      false,
      'catmullrom',
      0.39
    );
    const n = (path.length - 1) * (compact ? 2 : 3);
    const samples = line.getPoints(n);
    const radii = samples.map((_, i) => {
      const t = (i / n) * (radius.length - 1),
        j = Math.min(radius.length - 2, Math.floor(t));
      return THREE.MathUtils.lerp(radius[j], radius[j + 1], t - j) * (0.9 + 0.19 * random());
    });
    const sides = radius[0] > 0.11 ? 10 : 6;
    stone.stroke(samples, radii, 0x3d443c, sides);
    if (radius[0] > 0.065) {
      for (let j = 0; j < (compact ? 2 : 4); j++) {
        const a = j * 0.84 - 1.31;
        const points = samples.map((point, k) =>
          point.clone().add(v(sin(a + k * 0.059) * radii[k] * 0.89, 0, cos(a + k * 0.059) * radii[k] * 0.92))
        );
        detail.stroke(
          points,
          radii.map((r) => r * (j % 2 ? 0.073 : 0.041)),
          j % 2 ? 0x192924 : 0x88897b,
          3
        );
      }
    }
    if (!drop) return;
    const count = compact ? 5 : 7;
    for (let i = 0; i < count; i++) {
      const t = compact ? (i + random()) / (count - 1) : random();
      const branch = line.getPoint(min(1, 0.45 + t * 0.55));
      const p = branch
        .clone()
        .add(v((random() - 0.56) * spread, 0.14 + random() * 0.34, (random() - 0.47) * 0.92));
      const middle = branch
        .clone()
        .lerp(p, 0.58)
        .add(v(0, 0.17, 0));
      detail.stroke(
        new THREE.QuadraticBezierCurve3(branch, middle, p).getPoints(4),
        [0.019, 0.015, 0.013, 0.009, 0.004],
        0x293c34,
        3
      );
      for (let j = 0; j < 3; j++) {
        const length = drop * (0.42 + random() * 0.59);
        fringe(p, (random() - 0.64) * 0.71, (random() - 0.5) * 0.58, Math.min(length, p.y - 0.23));
      }
    }
  }

  const foot = v(6.39, 0.85, 1.62),
    crook = v(6.02, 2.16, 1.31),
    crown = v(5.44, 3.58, 1.19);
  limb(
    [
      foot,
      v(6.48, 1.11, 1.55),
      v(6.15, 1.63, 1.38),
      crook,
      v(6.1, 2.46, 1.34),
      v(5.91, 2.92, 1.23),
      v(5.58, 3.23, 1.2),
      crown,
    ],
    [0.27, 0.246, 0.203, 0.179, 0.167, 0.155, 0.143, 0.112]
  );
  limb([foot, v(6.36, 1.02, 1.73), v(6.08, 0.92, 1.94), v(5.72, 0.48, 2.08)], [0.12, 0.14, 0.11, 0.02]);
  limb([foot, v(6.57, 1, 1.66), v(6.7, 0.76, 2.1), v(6.81, 0.53, 2.26)], [0.16, 0.13, 0.075, 0.01]);
  limb(
    [crook, v(5.83, 2.57, 1.58), v(5.39, 2.83, 1.86), v(5.12, 3.14, 2.02), v(4.6, 3.19, 2.35)],
    [0.117, 0.097, 0.066, 0.036, 0.01],
    2.05,
    0.83
  );
  limb(
    [v(5.4, 2.83, 1.86), v(5.23, 2.93, 2.15), v(4.94, 2.9, 2.61), v(4.73, 3.02, 2.92)],
    [0.042, 0.028, 0.02, 0.007],
    2.15,
    0.78
  );
  limb(
    [v(6.07, 2.45, 1.33), v(6.4, 2.83, 1.63), v(6.72, 3.33, 1.83), v(7.33, 3.61, 1.9)],
    [0.111, 0.083, 0.046, 0.009],
    2.1,
    1.24
  );
  limb(
    [
      crown,
      v(5.3, 3.87, 1.09),
      v(4.7, 4.27, 1.04),
      v(4.37, 4.66, 1.1),
      v(3.89, 4.81, 1.31),
      v(3.31, 4.88, 1.21),
    ],
    [0.112, 0.098, 0.067, 0.046, 0.033, 0.012],
    2.02,
    1.38
  );
  limb(
    [v(4.71, 4.27, 1.04), v(4.28, 4.37, 1.74), v(3.92, 4.59, 1.97), v(3.8, 4.72, 2.23)],
    [0.047, 0.038, 0.024, 0.007],
    1.36,
    0.73
  );
  limb(
    [v(4.38, 4.65, 1.13), v(4.44, 5.05, 1.08), v(4.1, 5.48, 0.87), v(3.65, 5.68, 0.78)],
    [0.047, 0.031, 0.024, 0.011],
    1.89,
    1.12
  );
  limb(
    [v(5.59, 3.24, 1.2), v(5.86, 3.83, 1.08), v(5.68, 4.55, 0.94), v(5.74, 4.92, 0.77), v(5.5, 5.62, 0.65)],
    [0.12, 0.102, 0.075, 0.056, 0.012],
    2.31,
    1.54
  );
  limb(
    [v(5.76, 4.9, 0.75), v(5.3, 5.14, 0.21), v(5.14, 5.49, 0.07), v(4.8, 5.74, -0.08)],
    [0.048, 0.035, 0.02, 0.008],
    2.06,
    1.13
  );
  limb(
    [v(5.68, 4.55, 0.94), v(5.88, 5.08, 1.23), v(6.53, 5.37, 1.46), v(7.26, 5.44, 1.64)],
    [0.078, 0.053, 0.037, 0.012],
    2.63,
    1.32
  );
  limb(
    [v(5.91, 2.92, 1.23), v(6.12, 3.52, 0.58), v(6.53, 3.99, 0.31), v(6.71, 4.52, -0.25)],
    [0.083, 0.071, 0.043, 0.01],
    2.44,
    1.31
  );
  limb(
    [v(5.84, 3.8, 1.08), v(5.63, 4.19, 1.62), v(5.78, 4.52, 2.06), v(5.47, 4.83, 2.37)],
    [0.071, 0.058, 0.025, 0.011],
    2.13,
    0.86
  );

  const leaves = tree.mesh('垂柳 · 风丝');
  const geo = leaves.geometry;
  geo.morphTargetsRelative = true;
  geo.morphAttributes.position = [
    new THREE.Float32BufferAttribute(windA, 3),
    new THREE.Float32BufferAttribute(windB, 3),
  ];
  leaves.updateMorphTargets();
  return leaves;
}

export function createBanks(stone: Brush, detail: Brush, compact: boolean) {
  outcrops(stone, detail, compact);
  const object = willow(stone, detail, compact);
  function update(time: number, _night: number, rain: number) {
    const gust = sin(time * 1.29) + 0.36 * sin(time * 2.24 + 0.78);
    object.morphTargetInfluences![0] = (0.24 + 0.36 * rain) * gust - 0.48 * rain;
    object.morphTargetInfluences![1] = (0.24 + 0.46 * rain) * cos(time * 1.36 + 1.57 * sin(time * 0.26));
    object.material.color.setScalar(1 - rain * 0.21);
  }
  return { object, update };
}
