/**
 * Exact 3D scene tables & mathematical functions ported from JOYCO's MIT-licensed Lettra demo
 * (https://lettra.dev / https://github.com/joyco-studio/lettra, MIT License © 2026 joyco.studio).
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

/** Exact Lettra 3D hillside heightfield s(x, z) */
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
    [], [], [], [], [], [], [], [], [], [], [], [], [], [], [], [], [], [], [], [], [], [], [], [], [], [], [],
    [[237, 240]], [[237, 241], [255, 259]], [[230, 241], [254, 259]], [[228, 245], [252, 260]],
    [[219, 260]], [[219, 260]], [[219, 260]], [[219, 272]], [[219, 277], [313, 316]],
    [[219, 277], [302, 306], [311, 316]], [[219, 277], [302, 316]], [[219, 277], [302, 316]],
    [[218, 277], [302, 316]], [[215, 284], [302, 316]], [[181, 184], [215, 284], [302, 316]],
    [[181, 186], [211, 285], [301, 316]], [[181, 193], [210, 285], [300, 316]],
    [[181, 193], [208, 285], [300, 318]], [[181, 193], [208, 285], [300, 318]],
    [[181, 193], [208, 285], [301, 318]], [[181, 193], [208, 285], [301, 316]],
    [[181, 193], [208, 285], [301, 316]], [[176, 193], [208, 285], [301, 313], [331, 339]],
    [[171, 194], [207, 288], [301, 313], [331, 339]],
    [[171, 199], [206, 288], [293, 296], [301, 313], [322, 325], [330, 339]],
    [[171, 201], [206, 288], [293, 313], [318, 325], [330, 339]],
    [[172, 313], [318, 339]], [[174, 313], [318, 339]], [[174, 313], [318, 345]],
    [[179, 345]], [[179, 345]], [[179, 344]], [[179, 344]], [[179, 344]], [[179, 344]],
    [[160, 163], [179, 344]], [[160, 163], [179, 347]], [[146, 163], [182, 348]],
    [[146, 163], [182, 349]], [[146, 164], [182, 349]], [[146, 164], [182, 349]],
    [[146, 171], [182, 349]], [[146, 171], [182, 345]], [[146, 176], [182, 345]],
    [[131, 135], [146, 345]], [[131, 138], [144, 345]], [[131, 138], [144, 345]],
    [[131, 345]], [[131, 347]], [[131, 347]], [[120, 347]], [[120, 347]], [[120, 357]],
    [[121, 357]], [[121, 357], [395, 399]], [[121, 363], [393, 399]], [[121, 364], [392, 399]],
    [[121, 364], [392, 399]], [[121, 364], [391, 399]], [[121, 363], [387, 398]],
    [[121, 363], [387, 397]], [[125, 363], [386, 397]], [[125, 359], [386, 397]],
    [[125, 359], [386, 395]], [[125, 358], [386, 395]], [[125, 358], [372, 375], [384, 395]],
    [[124, 358], [372, 375], [384, 395]], [[124, 358], [370, 376], [384, 395]],
    [[124, 358], [366, 376], [384, 402]], [[124, 359], [366, 376], [383, 402]],
    [[131, 359], [366, 402]], [[122, 126], [131, 402]], [[122, 126], [131, 401]],
    [[121, 126], [131, 399]], [[121, 126], [131, 399]], [[112, 115], [121, 396]],
    [[112, 396]], [[112, 396]], [[101, 106], [112, 396]], [[101, 396]], [[101, 396]],
    [[101, 396], [402, 414]], [[101, 396], [402, 414]], [[99, 396], [402, 414]],
    [[99, 416]], [[99, 418]], [[99, 418]], [[101, 418]], [[101, 417]], [[103, 416]],
    [[103, 416]], [[103, 416]], [[103, 416]], [[103, 413]], [[103, 413]], [[101, 409]],
    [[96, 409]], [[96, 409]], [[95, 409], [418, 425]], [[95, 409], [417, 426]],
    [[95, 409], [414, 426]], [[95, 426], [433, 436]], [[97, 436]], [[102, 442]],
    [[107, 444]], [[107, 444]], [[107, 444]], [[107, 443]], [[107, 443]], [[107, 443]],
    [[107, 443]], [[113, 443]], [[113, 443]], [[115, 443]], [[115, 443]], [[115, 433]],
    [[115, 433]], [[107, 110], [115, 433]], [[107, 433]], [[102, 433]],
    [[102, 407], [413, 433]], [[102, 407], [413, 433]], [[102, 407], [413, 433]],
    [[102, 407], [416, 433]], [[102, 407], [419, 433]], [[102, 407], [419, 433]],
    [[102, 410], [419, 422]], [[102, 410]], [[107, 411]], [[107, 411]], [[110, 411]],
    [[110, 406]], [[110, 406]], [[110, 406]], [[110, 406]], [[110, 384], [389, 400]],
    [[109, 380], [389, 400]], [[109, 380], [389, 400]], [[109, 380], [390, 400]],
    [[109, 380], [390, 398]], [[114, 380]], [[114, 380]], [[120, 380]],
    [[120, 134], [140, 380]], [[120, 134], [140, 383]], [[120, 134], [140, 384]],
    [[124, 134], [140, 384]], [[124, 133], [142, 384]], [[124, 127], [144, 384]],
    [[144, 384]], [[144, 384]], [[144, 384]], [[144, 385]], [[142, 386]],
    [[141, 158], [163, 386]], [[141, 158], [164, 386]], [[141, 157], [168, 386]],
    [[141, 157], [168, 386]], [[150, 157], [168, 379]], [[150, 156], [168, 379]],
    [[168, 379]], [[169, 369], [374, 379]], [[169, 337], [343, 369], [374, 379]],
    [[169, 337], [343, 367]], [[173, 337], [345, 367]],
    [[175, 226], [232, 337], [345, 367]], [[175, 217], [233, 337], [345, 367]],
    [[175, 217], [234, 337], [345, 367]], [[175, 217], [234, 337], [345, 367]],
    [[175, 217], [235, 332], [345, 367]], [[175, 202], [208, 211], [236, 332], [345, 367]],
    [[178, 201], [236, 332], [345, 367]], [[180, 201], [237, 332], [352, 355]],
    [[183, 201], [237, 332], [352, 355]], [[187, 200], [238, 332]], [[187, 191], [239, 335]],
    [[187, 190], [239, 335]], [[239, 335]], [[240, 336]], [[240, 337]],
    [[240, 276], [282, 337]], [[240, 274], [283, 337]], [[240, 272], [284, 337]],
    [[240, 271], [284, 337]], [[240, 270], [284, 337]], [[90, 95], [240, 269], [284, 333]],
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
