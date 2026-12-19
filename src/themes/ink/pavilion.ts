import { Brush, v, type Point } from './bridge-paint';

// Timber frame and tiled hip roof of the bell pavilion. The local origin
// is the crown of the bell. All four sides are visible along the ascent.
export function createPavilion(compact: boolean) {
  const brush = new Brush();
  const wood = 0x4a3024,
    ochre = 0x946038,
    ink = 0x222923,
    stone = 0x72786d;
  const cx = -0.4;
  const floor = -2.4;
  const x0 = cx - 1.58,
    x1 = cx + 1.58;
  const z0 = -1.06,
    z1 = 1.06;

  // Dressed stone courses meet the summit of the rock. A gap in the side
  // rail opens onto the path up the shoulder of the mountain.
  brush.box(cx, -3.18, 0, 4.32, 0.46, 3.15, 0x494d44);
  brush.box(cx, -2.74, 0, 4.49, 0.13, 3.28, stone);
  brush.box(cx, -2.61, 0, 4.41, 0.12, 3.23, wood);
  for (let i = 0; i < 19; i++)
    brush.box(cx + (i - 9) * 0.239, -2.49, 0, 0.234, 0.09, 3.36, i % 3 ? 0x5a4837 : 0x604f3d);
  for (const z of [-1.64, 1.64]) {
    brush.box(cx, -2.59, z, 4.56, 0.1, 0.09, wood);
    brush.box(cx, -2.56, z, 4.58, 0.024, 0.11, ochre);
  }
  for (const x of [x0, x1]) {
    for (const z of [z0, z1]) {
      brush.turn(
        x,
        z,
        [
          [floor, 0.204, 1.1],
          [floor + 0.09, 0.199, 0.67],
          [floor + 0.148, 0.148, 1.2],
        ],
        12,
        stone
      );
      brush.turn(
        x,
        z,
        [
          [floor + 0.14, 0.115, 1.2],
          [0.52, 0.091, 1],
          [0.74, 0.095, 0.86],
        ],
        12,
        wood
      );
      brush.turn(
        x,
        z,
        [
          [0.44, 0.114, 0.85],
          [0.53, 0.114, 1.2],
        ],
        12,
        ochre
      );
      // Corbel brackets supporting both the tie beam and the rafters.
      for (let i = 0; i < 3; i++) {
        const w = 0.44 + i * 0.19;
        brush.box(x, 0.51 + i * 0.137, z, w, 0.088, 0.19, wood);
        brush.box(x, 0.578 + i * 0.137, z, 0.175, 0.087, w, 0x53392a);
      }
      const beam = v(x, 0.1, z);
      brush.stroke([beam, v(x + (x === x0 ? 0.61 : -0.61), 0.74, z)], 0.054, wood, 6);
      brush.stroke([beam, v(x, 0.74, z + (z === z0 ? 0.58 : -0.58))], 0.05, wood, 6);
    }
    brush.box(x, 0.707, 0, 0.197, 0.192, 2.73, wood);
  }
  for (const z of [z0, z1]) {
    brush.box(cx, 0.708, z, 3.84, 0.191, 0.19, wood);
    brush.box(cx, 0.765, z, 3.84, 0.031, 0.206, ochre);
    brush.box(cx, 0.932, z, 4.04, 0.132, 0.16, ink);
  }
  brush.box(cx, 0.748, 0, 3.48, 0.221, 0.27, wood);
  brush.box(0, 0.848, 0, 0.196, 0.145, 2.52, wood);
  for (const side of [-1, 1]) {
    const z = side * 1.466;
    for (const y of [-1.86, -2.26]) {
      brush.box(cx, y, z, 4.19, 0.079, 0.087, wood);
      brush.box(cx, y + 0.045, z, 4.2, 0.02, 0.103, ochre);
      brush.box(cx - 2.06, y, 0, 0.081, 0.079, 3.0, wood);
      for (const k of [-1, 1]) brush.box(cx + 2.06, y, k * 1.09, 0.082, 0.079, 0.77, wood);
    }
    for (let i = 0; i < 9; i++) {
      const x = cx + (i - 4) * 0.515;
      brush.box(x, floor, z, 0.068, 0.71, 0.077, wood);
      brush.turn(
        x,
        z,
        [
          [-1.707, 0.046, 0.8],
          [-1.66, 0.059, 1.23],
          [-1.596, 0.018, 0.91],
        ],
        7,
        ochre
      );
    }
    for (const x of [cx - 2.06, cx + 2.06]) brush.box(x, floor, side * 0.725, 0.068, 0.7, 0.078, wood);
  }
  brush.box(cx - 2.06, floor, 0, 0.071, 0.71, 0.08, wood);

  // Both roof pitches share their ridge and the exact same curved hip.
  // Lift the four corners over the thinner, warm-coloured timber soffit.
  const ridge = 0.91;
  const width = (t: number) => ridge + 1.55 * t;
  const deep = (t: number) => 1.937 * t;
  const height = (u: number, t: number) =>
    1.084 + 1.24 * (1 - t) ** 1.88 + (0.082 + 0.427 * t * t) * Math.abs(u) ** 3.35;
  const path = (n: number, make: (k: number) => Point) =>
    Array.from({ length: n + 1 }, (_, i) => make(i / n));
  function pitch(at: (u: number, t: number) => Point, count: number) {
    const rows = compact ? 5 : 8;
    for (let col = 0; col < count; col++) {
      const u = (col * 2) / count - 1;
      const w = u + 2 / count;
      const tile = col % 3 === 0 ? 0x343c3b : 0x263031;
      for (let i = 0; i < rows; i++) {
        const a = i / rows,
          b = (i + 1) / rows;
        brush.quad(at(u, a), at(w, a), at(w, b), at(u, b), tile, 0.83 + 0.24 * a, 0.85 + b * 0.29);
      }
      if (!compact || col % 2 === 0)
        brush.stroke(
          path(rows, (t) => at(u, t)),
          0.023,
          0x505953,
          4
        );
      const a = at(u, 1),
        b = at(w, 1);
      brush.quad(a, b, b.clone().add(v(0, -0.135, 0)), a.clone().add(v(0, -0.135, 0)), ink);
      brush.stroke([a.clone().add(v(0, -0.122, 0)), b.clone().add(v(0, -0.122, 0))], 0.026, ochre);
      if (col % 2 === 0)
        brush.stroke([at(u, 0.52).add(v(0, -0.16, 0)), at(u, 1).add(v(0, -0.089, 0))], 0.052, wood, 5);
    }
  }
  for (const side of [-1, 1]) {
    pitch((u, t) => v(cx + u * width(t), height(u, t), side * deep(t)), compact ? 22 : 34);
    pitch((u, t) => v(cx + side * width(t), height(u, t), u * deep(t)), compact ? 12 : 20);
    for (const end of [-1, 1]) {
      const hip = (t: number) => v(cx + side * width(t), height(1, t) + 0.057, end * deep(t));
      brush.stroke(path(12, hip), 0.081, ink, 6);
      const tip = hip(1);
      brush.stroke(
        [
          tip,
          tip.clone().add(v(side * 0.117, 0.117, end * 0.115)),
          tip.clone().add(v(side * 0.191, 0.304, end * 0.18)),
        ],
        [0.094, 0.069, 0.01],
        ink,
        6
      );
    }
    const x = cx + side * ridge;
    brush.stroke(
      [v(x, 2.402, 0), v(x + side * 0.173, 2.523, 0), v(x + side * 0.186, 2.691, 0)],
      [0.128, 0.093, 0.023],
      ink,
      6
    );
  }
  brush.box(cx, 2.313, 0, 2 * ridge, 0.165, 0.16, ink);
  brush.box(cx, 2.481, 0, 2 * ridge + 0.043, 0.033, 0.186, 0x6f7260);
  // The two paper lamps are visible from the boat as well as under the eaves.
  const silk = new Brush();
  for (const x of [x0 + 0.32, x1 - 0.32]) {
    const z = 1.48;
    brush.box(x, 0.61, z, 0.018, 0.59, 0.018, ink);
    for (const y of [0.256, 0.666])
      brush.turn(
        x,
        z,
        [
          [y, 0.095, 0.8],
          [y + 0.04, 0.092, 1.18],
        ],
        10,
        ochre
      );
    silk.turn(
      x,
      z,
      [
        [0.285, 0.08, 0.49],
        [0.35, 0.131, 0.88],
        [0.48, 0.14, 1.18],
        [0.598, 0.131, 1],
        [0.671, 0.078, 0.58],
      ],
      16,
      0xffffff
    );
    brush.turn(
      x,
      z,
      [
        [0.119, 0.028, 0.96],
        [0.234, 0.013, 0.75],
        [0.269, 0.03, 1.13],
      ],
      7,
      0x952c17
    );
  }
  const frame = brush.mesh('钟亭 · 翘檐与柱础');
  const lamps = silk.mesh('钟亭 · 檐灯');
  lamps.layers.set(2);
  frame.add(lamps);
  return { frame, lamps };
}
