/**
 * Scene dimensions and placement data adapted from JOYCO Studio's Lettra demo.
 * See public/lettra/LICENSE-JOYCO.txt for source credits.
 */

export const TREE_ORIGIN = { x: 0.6, z: 0 };
export const HERO_WORLD_OFFSET = { x: -0.6, y: -9, z: 3.5 };

export const HERO_CAMERA_BASE = {
  position: { x: 0.2 - 0.6, y: 2.7 - 9, z: 12.6 + 3.5 },
  target: { x: 0.45 - 0.6, y: 4.3 - 9, z: 0 + 3.5 },
  desktopFraming: { pull: 1.15, pan: 5, lift: -0.5, rollDeg: 6 },
};

export const HILL_BOUNDARY: [number, number][] = [
  [-14.5, 6],
  [-14, 3.5],
  [-9, 1.5],
  [-8, -2],
  [-6, -6.5],
  [-2, -10.5],
  [2.5, -14.5],
  [7.5, -14.5],
  [10, -11],
  [12, -5],
  [15, -3],
  [33, -2.5],
  [33, 10],
  [30.5, 18],
  [25, 25],
  [21, 30.5],
  [16, 35],
  [11, 36.5],
  [-4.5, 37],
  [-5.5, 33],
  [-5.5, 22],
  [-6.5, 14],
  [-9, 11.5],
  [-12.5, 9],
];

function smooth01(v: number): number {
  const t = Math.min(1, Math.max(0, v));
  return t * t * (3 - 2 * t);
}

/** Hillside heightfield s(x, z) */
export function hillHeightAt(x: number, z: number): number {
  const l = Math.hypot(0.85 * x, z);
  const r = 1.35 * Math.exp(-((l / 7.5) ** 2));
  const a = 0.18 * Math.sin(0.35 * x) + 0.14 * Math.cos(0.42 * z + 1.1);
  const n = Math.min(1, Math.max(0, (z - 1) / 6));
  const o = Math.max(-0.6, -(0.26 * x)) * n + 0.22 * Math.max(0, -x - 2) * n;
  const s = 0.5 * Math.exp(-((Math.hypot(x - TREE_ORIGIN.x, z - TREE_ORIGIN.z) / 2.4) ** 2));
  const d = x < 0 && z > 2 ? Math.min(1, (-x / 4) * ((z - 2) / 4)) : 0;
  const m = Math.max(0, Math.hypot(x, 0.8 * z) - 7.5);
  const c = smooth01((x - 1) / 6) * (1 - smooth01((x - 60) / 6)) * smooth01((z + 6) / 6);
  const h =
    (m ** 1.5 * 0.42 * (1 - c) + Math.max(0, x - 14) ** 1.6 * 0.12 * c) *
    (1 - Math.max(d, smooth01((z - 6) / 4) * (1 - smooth01((x - 4) / 4))));
  return (
    r +
    a * Math.min(1, l / 6) -
    0.035 * l * (1 - c) +
    o +
    smooth01((-x - 1) / 6) * smooth01((z + 2) / 4) * (1 - smooth01((z - 4) / 3)) * 1.4 +
    s -
    h
  );
}

export function isInsideHill(x: number, z: number): boolean {
  let inside = false;
  for (let r = 0; r < HILL_BOUNDARY.length; r++) {
    const a = HILL_BOUNDARY[r];
    const n = HILL_BOUNDARY[(r + 1) % HILL_BOUNDARY.length];
    if (a[1] > z !== n[1] > z && x < a[0] + ((n[0] - a[0]) * (z - a[1])) / (n[1] - a[1])) {
      inside = !inside;
    }
  }
  return inside;
}

export interface RockPlacement {
  kind: 'rock_round' | 'rock_slab' | 'rock_block' | 'rock_outcrop';
  x: number;
  z: number;
  size: number;
  yaw: number;
  sink: number;
}

export const ROCK_KIND_RADIUS: Record<RockPlacement['kind'], number> = {
  rock_round: 0.7,
  rock_slab: 0.85,
  rock_block: 0.5,
  rock_outcrop: 0.72,
};

export const HERO_ROCK_PLACEMENTS: RockPlacement[] = [
  { kind: 'rock_outcrop', x: -3.3, z: 7.4, size: 2.2, yaw: 0.4, sink: 0.5 },
  { kind: 'rock_outcrop', x: -4.6, z: 5.6, size: 2.6, yaw: 2.6, sink: 0.52 },
  { kind: 'rock_slab', x: -2.2, z: 8.6, size: 1.5, yaw: -0.8, sink: 0.5 },
  { kind: 'rock_round', x: -1.9, z: 9.6, size: 1.3, yaw: 1.9, sink: 0.45 },
  { kind: 'rock_slab', x: -0.8, z: 7.6, size: 1.1, yaw: 2.4, sink: 0.4 },
  { kind: 'rock_outcrop', x: -0.9, z: 1.9, size: 1.5, yaw: 2.9, sink: 0.55 },
  { kind: 'rock_round', x: 2.5, z: 1.6, size: 1.2, yaw: -1.4, sink: 0.5 },
  { kind: 'rock_block', x: 3.5, z: 5.3, size: 1.3, yaw: -0.6, sink: 0.55 },
  { kind: 'rock_slab', x: 2.3, z: 8.7, size: 0.9, yaw: 2.1, sink: 0.4 },
  { kind: 'rock_block', x: -4.8, z: 0.6, size: 1.9, yaw: 0.3, sink: 0.6 },
  { kind: 'rock_slab', x: -6.2, z: 2.2, size: 1.6, yaw: 1.2, sink: 0.55 },
  { kind: 'rock_round', x: -3.6, z: -1.4, size: 1.1, yaw: 2.2, sink: 0.55 },
  { kind: 'rock_block', x: 5.6, z: 1.2, size: 1.7, yaw: -0.9, sink: 0.6 },
  { kind: 'rock_slab', x: 6.8, z: 3.4, size: 1.4, yaw: 0.4, sink: 0.5 },
  { kind: 'rock_round', x: 4.4, z: -1.6, size: 1.0, yaw: 1.4, sink: 0.55 },
];

export interface LeafClumpSprite {
  tone: 0 | 1 | 2;
  shape: 'round' | 'airy';
  cell: [number, number];
}

/** 8x7 sprite sheet layout for /lettra/textures/leaf-clumps.webp */
export const LEAF_CLUMP_ATLAS = {
  columns: 8,
  rows: 7,
  sprites: [
    { tone: 0, shape: 'round', cell: [0, 0] },
    { tone: 0, shape: 'round', cell: [1, 0] },
    { tone: 0, shape: 'round', cell: [2, 0] },
    { tone: 0, shape: 'round', cell: [3, 0] },
    { tone: 0, shape: 'round', cell: [4, 0] },
    { tone: 0, shape: 'round', cell: [5, 0] },
    { tone: 0, shape: 'round', cell: [6, 0] },
    { tone: 0, shape: 'round', cell: [7, 0] },
    { tone: 0, shape: 'round', cell: [0, 1] },
    { tone: 0, shape: 'airy', cell: [1, 1] },
    { tone: 0, shape: 'airy', cell: [2, 1] },
    { tone: 0, shape: 'airy', cell: [3, 1] },
    { tone: 0, shape: 'airy', cell: [4, 1] },
    { tone: 0, shape: 'airy', cell: [5, 1] },
    { tone: 0, shape: 'airy', cell: [6, 1] },
    { tone: 0, shape: 'airy', cell: [7, 1] },
    { tone: 0, shape: 'airy', cell: [0, 2] },
    { tone: 0, shape: 'airy', cell: [1, 2] },
    { tone: 1, shape: 'round', cell: [2, 2] },
    { tone: 1, shape: 'round', cell: [3, 2] },
    { tone: 1, shape: 'round', cell: [4, 2] },
    { tone: 1, shape: 'round', cell: [5, 2] },
    { tone: 1, shape: 'round', cell: [6, 2] },
    { tone: 1, shape: 'round', cell: [7, 2] },
    { tone: 1, shape: 'round', cell: [0, 3] },
    { tone: 1, shape: 'round', cell: [1, 3] },
    { tone: 1, shape: 'round', cell: [2, 3] },
    { tone: 1, shape: 'airy', cell: [3, 3] },
    { tone: 1, shape: 'airy', cell: [4, 3] },
    { tone: 1, shape: 'airy', cell: [5, 3] },
    { tone: 1, shape: 'airy', cell: [6, 3] },
    { tone: 1, shape: 'airy', cell: [7, 3] },
    { tone: 1, shape: 'airy', cell: [0, 4] },
    { tone: 1, shape: 'airy', cell: [1, 4] },
    { tone: 1, shape: 'airy', cell: [2, 4] },
    { tone: 1, shape: 'airy', cell: [3, 4] },
    { tone: 2, shape: 'round', cell: [4, 4] },
    { tone: 2, shape: 'round', cell: [5, 4] },
    { tone: 2, shape: 'round', cell: [6, 4] },
    { tone: 2, shape: 'round', cell: [7, 4] },
    { tone: 2, shape: 'round', cell: [0, 5] },
    { tone: 2, shape: 'round', cell: [1, 5] },
    { tone: 2, shape: 'round', cell: [2, 5] },
    { tone: 2, shape: 'round', cell: [3, 5] },
    { tone: 2, shape: 'round', cell: [4, 5] },
    { tone: 2, shape: 'airy', cell: [5, 5] },
    { tone: 2, shape: 'airy', cell: [6, 5] },
    { tone: 2, shape: 'airy', cell: [7, 5] },
    { tone: 2, shape: 'airy', cell: [0, 6] },
    { tone: 2, shape: 'airy', cell: [1, 6] },
    { tone: 2, shape: 'airy', cell: [2, 6] },
    { tone: 2, shape: 'airy', cell: [3, 6] },
    { tone: 2, shape: 'airy', cell: [4, 6] },
    { tone: 2, shape: 'airy', cell: [5, 6] },
  ] as LeafClumpSprite[],
};

export const TREE_CROWN_SILHOUETTE = {
  base: [248, 246] as [number, number],
  firstRow: 27,
  spans: [
    [],
    [],
    [],
    [],
    [],
    [],
    [],
    [],
    [],
    [],
    [],
    [],
    [],
    [],
    [],
    [],
    [],
    [],
    [],
    [],
    [],
    [],
    [],
    [],
    [],
    [],
    [],
    [[237, 240]],
    [
      [237, 241],
      [255, 259],
    ],
    [
      [230, 241],
      [254, 259],
    ],
    [
      [228, 245],
      [252, 260],
    ],
    [[219, 260]],
    [[219, 260]],
    [[219, 260]],
    [[219, 272]],
    [
      [219, 277],
      [313, 316],
    ],
    [
      [219, 277],
      [302, 306],
      [311, 316],
    ],
    [
      [219, 277],
      [302, 316],
    ],
    [
      [219, 277],
      [302, 316],
    ],
    [
      [218, 277],
      [302, 316],
    ],
    [
      [215, 284],
      [302, 316],
    ],
    [
      [181, 184],
      [215, 284],
      [302, 316],
    ],
    [
      [181, 186],
      [211, 285],
      [301, 316],
    ],
    [
      [181, 193],
      [210, 285],
      [300, 316],
    ],
    [
      [181, 193],
      [208, 285],
      [300, 318],
    ],
    [
      [181, 193],
      [208, 285],
      [300, 318],
    ],
    [
      [181, 193],
      [208, 285],
      [301, 318],
    ],
    [
      [181, 193],
      [208, 285],
      [301, 316],
    ],
    [
      [181, 193],
      [208, 285],
      [301, 316],
    ],
    [
      [176, 193],
      [208, 285],
      [301, 313],
      [331, 339],
    ],
    [
      [171, 194],
      [207, 288],
      [301, 313],
      [331, 339],
    ],
    [
      [171, 199],
      [206, 288],
      [293, 296],
      [301, 313],
      [322, 325],
      [330, 339],
    ],
    [
      [171, 201],
      [206, 288],
      [293, 313],
      [318, 325],
      [330, 339],
    ],
    [
      [172, 313],
      [318, 339],
    ],
    [
      [174, 313],
      [318, 339],
    ],
    [
      [174, 313],
      [318, 345],
    ],
    [[179, 345]],
    [[179, 345]],
    [[179, 344]],
    [[179, 344]],
    [[179, 344]],
    [[179, 344]],
    [
      [160, 163],
      [179, 344],
    ],
    [
      [160, 163],
      [179, 347],
    ],
    [
      [146, 163],
      [182, 348],
    ],
    [
      [146, 163],
      [182, 349],
    ],
    [
      [146, 164],
      [182, 349],
    ],
    [
      [146, 164],
      [182, 349],
    ],
    [
      [146, 171],
      [182, 349],
    ],
    [
      [146, 171],
      [182, 345],
    ],
    [
      [146, 176],
      [182, 345],
    ],
    [
      [131, 135],
      [146, 345],
    ],
    [
      [131, 138],
      [144, 345],
    ],
    [
      [131, 138],
      [144, 345],
    ],
    [[131, 345]],
    [[131, 347]],
    [[131, 347]],
    [[120, 347]],
    [[120, 347]],
    [[120, 357]],
    [[121, 357]],
    [
      [121, 357],
      [395, 399],
    ],
    [
      [121, 363],
      [393, 399],
    ],
    [
      [121, 364],
      [392, 399],
    ],
    [
      [121, 364],
      [392, 399],
    ],
    [
      [121, 364],
      [391, 399],
    ],
    [
      [121, 363],
      [387, 398],
    ],
    [
      [121, 363],
      [387, 397],
    ],
    [
      [125, 363],
      [386, 397],
    ],
    [
      [125, 359],
      [386, 397],
    ],
    [
      [125, 359],
      [386, 395],
    ],
    [
      [125, 358],
      [386, 395],
    ],
    [
      [125, 358],
      [372, 375],
      [384, 395],
    ],
    [
      [124, 358],
      [372, 375],
      [384, 395],
    ],
    [
      [124, 358],
      [370, 376],
      [384, 395],
    ],
    [
      [124, 358],
      [366, 376],
      [384, 402],
    ],
    [
      [124, 359],
      [366, 376],
      [383, 402],
    ],
    [
      [131, 359],
      [366, 402],
    ],
    [
      [122, 126],
      [131, 402],
    ],
    [
      [122, 126],
      [131, 401],
    ],
    [
      [121, 126],
      [131, 399],
    ],
    [
      [121, 126],
      [131, 399],
    ],
    [
      [112, 115],
      [121, 396],
    ],
    [[112, 396]],
    [[112, 396]],
    [
      [101, 106],
      [112, 396],
    ],
    [[101, 396]],
    [[101, 396]],
    [
      [101, 396],
      [402, 414],
    ],
    [
      [101, 396],
      [402, 414],
    ],
    [
      [99, 396],
      [402, 414],
    ],
    [[99, 416]],
    [[99, 418]],
    [[99, 418]],
    [[101, 418]],
    [[101, 417]],
    [[103, 416]],
    [[103, 416]],
    [[103, 416]],
    [[103, 416]],
    [[103, 413]],
    [[103, 413]],
    [[101, 409]],
    [[96, 409]],
    [[96, 409]],
    [
      [95, 409],
      [418, 425],
    ],
    [
      [95, 409],
      [417, 426],
    ],
    [
      [95, 409],
      [414, 426],
    ],
    [
      [95, 426],
      [433, 436],
    ],
    [[97, 436]],
    [[102, 442]],
    [[107, 444]],
    [[107, 444]],
    [[107, 444]],
    [[107, 443]],
    [[107, 443]],
    [[107, 443]],
    [[107, 443]],
    [[113, 443]],
    [[113, 443]],
    [[115, 443]],
    [[115, 443]],
    [[115, 433]],
    [[115, 433]],
    [
      [107, 110],
      [115, 433],
    ],
    [[107, 433]],
    [[102, 433]],
    [
      [102, 407],
      [413, 433],
    ],
    [
      [102, 407],
      [413, 433],
    ],
    [
      [102, 407],
      [413, 433],
    ],
    [
      [102, 407],
      [416, 433],
    ],
    [
      [102, 407],
      [419, 433],
    ],
    [
      [102, 407],
      [419, 433],
    ],
    [
      [102, 410],
      [419, 422],
    ],
    [[102, 410]],
    [[107, 411]],
    [[107, 411]],
    [[110, 411]],
    [[110, 406]],
    [[110, 406]],
    [[110, 406]],
    [[110, 406]],
    [
      [110, 384],
      [389, 400],
    ],
    [
      [109, 380],
      [389, 400],
    ],
    [
      [109, 380],
      [389, 400],
    ],
    [
      [109, 380],
      [390, 400],
    ],
    [
      [109, 380],
      [390, 398],
    ],
    [[114, 380]],
    [[114, 380]],
    [[120, 380]],
    [
      [120, 134],
      [140, 380],
    ],
    [
      [120, 134],
      [140, 383],
    ],
    [
      [120, 134],
      [140, 384],
    ],
    [
      [124, 134],
      [140, 384],
    ],
    [
      [124, 133],
      [142, 384],
    ],
    [
      [124, 127],
      [144, 384],
    ],
    [[144, 384]],
    [[144, 384]],
    [[144, 384]],
    [[144, 385]],
    [[142, 386]],
    [
      [141, 158],
      [163, 386],
    ],
    [
      [141, 158],
      [164, 386],
    ],
    [
      [141, 157],
      [168, 386],
    ],
    [
      [141, 157],
      [168, 386],
    ],
    [
      [150, 157],
      [168, 379],
    ],
    [
      [150, 156],
      [168, 379],
    ],
    [[168, 379]],
    [
      [169, 369],
      [374, 379],
    ],
    [
      [169, 337],
      [343, 369],
      [374, 379],
    ],
    [
      [169, 337],
      [343, 367],
    ],
    [
      [173, 337],
      [345, 367],
    ],
    [
      [175, 226],
      [232, 337],
      [345, 367],
    ],
    [
      [175, 217],
      [233, 337],
      [345, 367],
    ],
    [
      [175, 217],
      [234, 337],
      [345, 367],
    ],
    [
      [175, 217],
      [234, 337],
      [345, 367],
    ],
    [
      [175, 217],
      [235, 332],
      [345, 367],
    ],
    [
      [175, 202],
      [208, 211],
      [236, 332],
      [345, 367],
    ],
    [
      [178, 201],
      [236, 332],
      [345, 367],
    ],
    [
      [180, 201],
      [237, 332],
      [352, 355],
    ],
    [
      [183, 201],
      [237, 332],
      [352, 355],
    ],
    [
      [187, 200],
      [238, 332],
    ],
    [
      [187, 191],
      [239, 335],
    ],
    [
      [187, 190],
      [239, 335],
    ],
    [[239, 335]],
    [[240, 336]],
    [[240, 337]],
    [
      [240, 276],
      [282, 337],
    ],
    [
      [240, 274],
      [283, 337],
    ],
    [
      [240, 272],
      [284, 337],
    ],
    [
      [240, 271],
      [284, 337],
    ],
    [
      [240, 270],
      [284, 337],
    ],
    [
      [90, 95],
      [240, 269],
      [284, 333],
    ],
  ] as [number, number][][],
};

export function isInsideTreeSilhouette(x: number, y: number, crownHeight = 8.6): boolean {
  const [baseX, baseY] = TREE_CROWN_SILHOUETTE.base;
  const scale = crownHeight / (baseY - TREE_CROWN_SILHOUETTE.firstRow);
  const col = x / scale + baseX;
  const row = Math.round(baseY - y / scale);
  const rowSpans = TREE_CROWN_SILHOUETTE.spans[row];
  return !!rowSpans && rowSpans.some(([x0, x1]) => col >= x0 && col < x1);
}

// ===========================================================================
// Act IV shoreline profile and rock placements
// ===========================================================================
export const SHORE_ORIGIN = { x: 24, y: -3, yaw: 0.06 };
export const WATER_LEVEL = -0.5;
export const SHEET_SURFACE_Z = -0.388; // -0.5 + 0.1 + 0.012

export interface ShoreRockPlacement {
  kind: RockPlacement['kind'];
  sx: number;
  sy: number;
  size: number;
  squash: number;
  sink: number;
  yaw: number;
  tilt: number;
}

export const SHORE_ROCK_PLACEMENTS: ShoreRockPlacement[] = [
  { kind: 'rock_round', sx: -2.1, sy: 2.75, size: 0.85, squash: 0.62, sink: 0.38, yaw: 0.4, tilt: 0.12 },
  { kind: 'rock_slab', sx: -1.55, sy: 2.95, size: 0.36, squash: 0.8, sink: 0.4, yaw: 1.7, tilt: 0.08 },
  { kind: 'rock_round', sx: -2.45, sy: 2.0, size: 0.3, squash: 0.75, sink: 0.12, yaw: 2.2, tilt: -0.1 },
  { kind: 'rock_block', sx: -2.2, sy: -2.85, size: 0.75, squash: 0.55, sink: 0.35, yaw: -0.5, tilt: 0.1 },
  { kind: 'rock_round', sx: -2.6, sy: -3.25, size: 0.24, squash: 0.7, sink: 0.3, yaw: 1.0, tilt: 0.15 },
  { kind: 'rock_round', sx: 2.4, sy: -1.9, size: 0.95, squash: 0.62, sink: 0.42, yaw: 2.6, tilt: -0.08 },
  { kind: 'rock_slab', sx: 2.75, sy: -2.35, size: 0.26, squash: 0.85, sink: 0.4, yaw: 0.3, tilt: 0.1 },
  { kind: 'rock_block', sx: 2.15, sy: 2.85, size: 0.4, squash: 0.6, sink: 0.45, yaw: 1.1, tilt: 0.06 },
  { kind: 'rock_outcrop', sx: -1.3, sy: -4.6, size: 1.1, squash: 0.62, sink: 0.45, yaw: 2.9, tilt: 0.05 },
  { kind: 'rock_round', sx: -2.45, sy: -5.1, size: 0.34, squash: 0.65, sink: 0.35, yaw: 0.8, tilt: -0.12 },
  { kind: 'rock_round', sx: -0.5, sy: 3.1, size: 1.2, squash: 0.6, sink: 0.35, yaw: 0.9, tilt: 0.08 },
  { kind: 'rock_block', sx: 2.45, sy: 1.15, size: 1.25, squash: 0.58, sink: 0.4, yaw: 2.1, tilt: -0.06 },
  { kind: 'rock_round', sx: 1.3, sy: -3.0, size: 0.95, squash: 0.65, sink: 0.35, yaw: 1.6, tilt: 0.1 },
];

const SHORE_LEN = Math.hypot(1, 0.2);
const SHORE_NX = 1 / SHORE_LEN;
const SHORE_NY = 0.2 / SHORE_LEN;

function sstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

export function shoreToPondXY(sx: number, sy: number): { x: number; y: number } {
  const c = Math.cos(SHORE_ORIGIN.yaw);
  const s = Math.sin(SHORE_ORIGIN.yaw);
  return {
    x: SHORE_ORIGIN.x + sx * c - sy * s,
    y: SHORE_ORIGIN.y + sx * s + sy * c,
  };
}

export function pondXYToShore(x: number, y: number): { sx: number; sy: number } {
  const dx = x - SHORE_ORIGIN.x;
  const dy = y - SHORE_ORIGIN.y;
  const c = Math.cos(SHORE_ORIGIN.yaw);
  const s = Math.sin(SHORE_ORIGIN.yaw);
  return {
    sx: dx * c + dy * s,
    sy: -dx * s + dy * c,
  };
}

export function shoreContourU(x: number, y: number): { u: number; t: number; r: number } {
  const { sx, sy } = pondXYToShore(x, y);
  const r = 1 - sstep(0.9, 0.3, Math.max(Math.abs(sx) - 1.9, Math.abs(sy) - 2.6, 0));
  const a = sx * SHORE_NX + sy * SHORE_NY;
  const t = -sx * SHORE_NY + sy * SHORE_NX;
  const uBase = a + 1.69 - 0.036 * t * t;
  const u =
    uBase +
    0.3 *
      r *
      (0.6 * Math.sin(0.7 * t + 1.3) + 0.28 * Math.sin(1.9 * t + 0.4) + 0.12 * Math.sin(4.3 * t - 0.9));
  return { u, t, r };
}

export function shoreHeightAt(x: number, y: number): number {
  const { u, r } = shoreContourU(x, y);
  const plateau = 0.1;
  const top = 0.12;
  const round = 0.05;
  const drop = 0.26;
  const reach = 0.3;
  const slope = 0.075;

  const uScaled = u / (1 + 1.4 * r);
  const l = Math.min(Math.max(top - uScaled + round, 0), 2 * round);
  const n = (l * l) / (4 * round) + Math.max(top - uScaled - round, 0);
  const profile = plateau - drop * (1 - Math.exp(-n / reach)) - slope * n;

  const o = sstep(0, 0.6, u);
  const d =
    0.05 *
    (Math.sin(1.7 * x + 0.3) * Math.sin(1.3 * y - 0.8) * 0.6 + 0.4 * Math.sin(0.6 * x - 0.9 * y + 2.0));
  const inlandLift = 0.22 * sstep(1.0, 7.0, u);
  return WATER_LEVEL + profile + r * (inlandLift + d * o);
}
