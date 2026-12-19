import * as THREE from 'three';
import {
  Paint,
  frame,
  tau,
  canvasMap,
  black,
  shadow,
  wood,
  amber,
  brass,
  ivory,
  glint,
  cinnabar,
  type Point,
  type Ring,
} from './study-model';
import { randomStream } from './pigment';

function lightMap() {
  return canvasMap(128, 128, (g) => {
    const glow = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [t, a] of [
      [0, 1],
      [0.24, 0.76],
      [0.46, 0.39],
      [0.8, 0.055],
      [1, 0],
    ])
      glow.addColorStop(t, 'rgba(255,255,255,' + a + ')');
    g.fillStyle = glow;
    g.fillRect(0, 0, 128, 128);
  });
}

function shadeMap() {
  return canvasMap(256, 512, (g) => {
    const silk = g.createRadialGradient(160, 265, 0, 154, 246, 303);
    silk.addColorStop(0, '#fff18b');
    silk.addColorStop(0.4, '#ffcf6a');
    silk.addColorStop(0.74, '#ff9339');
    silk.addColorStop(1, '#a94416');
    g.fillStyle = silk;
    g.fillRect(0, 0, 256, 512);
    for (let y = 4; y < 512; y += 14) {
      g.fillStyle = 'rgba(107,44,7,.16)';
      g.fillRect(0, y, 256, 2);
      g.fillStyle = 'rgba(255,242,188,.33)';
      g.fillRect(0, y + 2, 256, 2);
    }
    const random = randomStream(831);
    g.fillStyle = 'rgba(195,93,10,.09)';
    for (let i = 0; i < 1566; i++) g.fillRect(random() * 256, random() * 512, 1, random() * 21);
  });
}

function makeLamp(scene: THREE.Group, halo: THREE.Texture) {
  const lamp = new THREE.Group();
  scene.add(lamp);
  const frame = new Paint(),
    light = new Paint(shadeMap());
  const ring = (i: number, y: number, r: number): Point => [
    Math.sin(((i - 0.5) * tau) / 6) * r,
    y,
    Math.cos(((i - 0.5) * tau) / 6) * r,
  ];
  frame.lathe(
    0,
    0,
    [
      [0.006, 0.32, shadow],
      [0.055, 0.32, wood],
      [0.08, 0.357, amber],
      [0.11, 0.357, shadow],
      [0.13, 0.326, brass],
      [0.15, 0.31, wood],
      [0.19, 0.22, shadow],
      [0.24, 0.16, amber],
      [0.3, 0.14, wood],
      [0.355, 0.125, shadow],
      [0.378, 0.241, brass],
      [0.409, 0.33, wood],
      [0.43, 0.366, shadow],
      [0.468, 0.366, amber],
      [0.485, 0.35, brass],
      [0.517, 0.343, wood],
      [0.528, 0.314, shadow],
    ],
    6
  );
  frame.lathe(
    0,
    0,
    [
      [1.355, 0.319, wood],
      [1.388, 0.355, wood],
      [1.406, 0.355, brass],
      [1.448, 0.366, shadow],
      [1.477, 0.391, amber],
      [1.5, 0.393, wood],
      [1.524, 0.353, shadow],
      [1.554, 0.265, wood],
      [1.602, 0.208, shadow],
      [1.61, 0.154, brass],
      [1.671, 0.08, wood],
      [1.69, 0.065, brass],
      [1.707, 0.044, shadow],
      [1.772, 0.079, brass],
      [1.824, 0.036, glint],
      [1.886, 0, amber],
    ],
    6
  );
  for (let i = 0; i < 6; i++) {
    const front = i === 0 ? 1 : 0.76;
    light.quad(
      ring(i, 0.512, 0.313),
      ring(i + 1, 0.512, 0.313),
      ring(i + 1, 1.384, 0.313),
      ring(i, 1.384, 0.313),
      0xffffff,
      front
    );
    frame.rod(ring(i, 0.48, 0.322), ring(i, 1.408, 0.322), 0.023, wood);
    frame.rod(ring(i, 0.551, 0.337), ring(i, 1.345, 0.337), 0.006, brass, 0.006, 4);
    frame.rod(ring(i, 1.52, 0.368), ring(i, 1.652, 0.099), 0.019, amber, 0.018, 5);
    for (const y of [0.593, 1.31])
      frame.rod(ring(i, y, 0.322), ring(i + 1, y, 0.322), 0.012, amber, 0.012, 4);
    for (const k of [-1, 1]) {
      const y = k < 0 ? 0.594 : 1.31;
      frame.rod(ring(i, y, 0.318), ring(i + 0.19, y - k * 0.075, 0.295), 0.011, wood, 0.011, 4);
      frame.rod(ring(i + 1, y, 0.318), ring(i + 0.81, y - k * 0.075, 0.295), 0.011, wood, 0.011, 4);
    }
  }
  // Half-round handle, silk knot and tassel.
  for (let j = 0; j < 11; j++) {
    const p = (k: number): Point => [
      0.104 * Math.cos((k * Math.PI) / 11),
      1.652 + 0.276 * Math.sin((k * Math.PI) / 11),
      0,
    ];
    frame.rod(p(j), p(j + 1), 0.012, amber, 0.012, 5);
  }
  const tasselX = -0.346,
    tasselZ = 0.16;
  frame.lathe(
    tasselX,
    tasselZ,
    [
      [0.724, 0.041, cinnabar],
      [0.996, 0.023, cinnabar],
      [1.036, 0.045, amber],
      [1.055, 0.023, brass],
      [1.086, 0.047, cinnabar],
      [1.122, 0.014, cinnabar],
      [1.452, 0.008, cinnabar],
    ],
    7
  );
  frame.build(lamp, '书斋 · 灯座');
  const silk = light.build(lamp, '书斋 · 灯纱');
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.05, 2.36),
    new THREE.MeshBasicMaterial({
      map: halo,
      transparent: true,
      blending: THREE.AdditiveBlending,
      color: 0xff8f32,
      depthWrite: false,
    })
  );
  glow.name = '书斋 · 烛晕';
  glow.position.set(0, 0.964, 0.461);
  glow.renderOrder = 6;
  lamp.add(glow);
  const pool = new Paint(halo);
  pool.quad([-2.2, 0.006, 2.1], [2.2, 0.006, 2.1], [2.2, 0.006, -2.1], [-2.2, 0.006, -2.1], 0xff993a);
  const bounce = pool.build(lamp, '书斋 · 案上灯影', true);
  bounce.material.blending = THREE.AdditiveBlending;
  const warmth = new Paint(halo);
  warmth.quad(
    [-5.668, -0.385, -2.854],
    [-0.164, -0.385, -2.854],
    [-0.164, 3.264, -2.854],
    [-5.668, 3.264, -2.854],
    0xff932d
  );
  const spill = warmth.build(scene, '书斋 · 灯下格心', true);
  spill.material.blending = THREE.AdditiveBlending;
  return { lamp, silk, glow, bounce, spill };
}

function makeBrushRack(scene: THREE.Group) {
  const group = new THREE.Group();
  scene.add(group);
  const rack = new Paint();
  for (const s of [-1, 1]) {
    const x = s * 0.813;
    rack.box(x, 0.012, 0, 0.236, 0.055, 0.424, shadow);
    rack.box(x, 0.063, 0, 0.167, 0.036, 0.364, amber);
    rack.box(x, 0.092, 0, 0.124, 0.079, 0.25, wood);
    rack.box(x, 0.166, 0, 0.081, 1.426, 0.081, wood);
    rack.box(x, 0.171, 0.042, 0.024, 1.367, 0.007, amber);
    rack.box(x, 1.554, 0, 0.137, 0.091, 0.129, shadow);
    rack.lathe(
      x,
      0,
      [
        [1.638, 0.057, amber],
        [1.668, 0.038, brass],
        [1.713, 0.056, wood],
        [1.768, 0, amber],
      ],
      8
    );
    rack.rod([x, 0.308, 0], [s * 0.655, 0.195, 0], 0.018, wood);
    rack.rod([x, 1.36, 0], [s * 0.674, 1.478, 0], 0.021, wood);
  }
  rack.box(0, 0.172, 0, 1.622, 0.058, 0.072, wood);
  rack.box(0, 0.205, 0.034, 1.61, 0.009, 0.008, brass);
  rack.box(0, 1.488, 0, 1.962, 0.095, 0.107, wood);
  rack.box(0, 1.562, 0.053, 1.964, 0.013, 0.009, amber);
  for (let j = 0; j < 6; j++) {
    const x = (j - 2.5) * 0.221;
    const bottom = [0.37, 0.269, 0.32, 0.26, 0.335, 0.401][j],
      r = [0.032, 0.045, 0.037, 0.055, 0.034, 0.031][j];
    const collar = bottom + r * 5.62;
    const color = [brass, wood, amber, shadow, brass, amber][j];
    const rings: Ring[] = [
      [bottom, 0, black],
      [bottom + r * 1.9, r * 0.66, black],
      [collar - 0.081, r * 0.94, 0x726759],
      [collar - 0.024, r, ivory],
      [collar, r * 0.86, 0xc7ab82],
      [collar + 0.013, r * 1.06, brass],
      [collar + 0.11, r, black],
      [collar + 0.124, r * 0.97, glint],
      [1.319, r * 0.735, color],
      [1.331, r * 0.835, brass],
      [1.387, r * 0.81, shadow],
      [1.394, 0, amber],
    ];
    rack.lathe(x, 0.106, rings, 9);
    rack.rod([x, 1.386, 0.106], [x, 1.527, 0.111], 0.009, j % 3 === 1 ? cinnabar : wood, 0.008, 5);
    rack.rod([x, 1.525, 0.018], [x, 1.525, 0.138], 0.017, brass, 0.022);
  }
  rack.build(group, '书斋 · 笔架');
  return group;
}

function accessories(ink: Paint, soft: Paint) {
  const random = randomStream(786);
  const shadowAt = (x: number, z: number, w: number, d: number, h = 0.003) => {
    soft.quad([x - w, h, z + d], [x + w, h, z + d], [x + w, h, z - d], [x - w, h, z - d], black);
  };
  shadowAt(-3.289, 0.47, 1.24, 1.421);
  // A dark oval pool, a rubbed ink stick and a shallow vermilion saucer.
  const x = 2.181,
    z = 0.235;
  shadowAt(x + 0.087, z + 0.057, 0.88, 1.04);
  ink.lathe(
    x,
    z,
    [
      [0.003, 0.373, black],
      [0.037, 0.406, black],
      [0.115, 0.422, 0x27272b],
      [0.166, 0.389, 0x48413c],
      [0.175, 0.348, 0x555049],
      [0.166, 0.312, 0x322d2c],
      [0.118, 0.275, black],
      [0.118, 0, 0x15181a],
    ],
    36,
    1.33,
    -0.185
  );
  ink.lathe(
    x - 0.018,
    z - 0.091,
    [
      [0.119, 0.203, black],
      [0.12, 0.197, 0x393c3c],
      [0.12, 0, 0x0d1111],
    ],
    32,
    1.21
  );
  for (let i = 0; i < 13; i++) {
    const a = 0.41 + i * 0.113;
    ink.tri(
      [x - 0.18 * Math.sin(a), 0.122, z - 0.09 - 0.209 * Math.cos(a)],
      [x - 0.18 * Math.sin(a + 0.17), 0.122, z - 0.09 - 0.209 * Math.cos(a + 0.17)],
      [x - 0.17 * Math.sin(a), 0.122, z - 0.09 - 0.2 * Math.cos(a)],
      i % 3 === 0 ? 0x887c6b : 0x524b41
    );
  }
  ink.box(x, 0.176, z + 0.253, 0.64, 0.061, 0.104, black, -0.13);
  ink.box(x + 0.164, 0.239, z + 0.275, 0.155, 0.004, 0.044, amber, -0.13);
  for (let j = 0; j < 8; j++)
    ink.box(x - 0.28 + j * 0.035, 0.239, z + 0.216 + j * 0.004, 0.012, 0.004, 0.071, 0x514638, -0.13);
  shadowAt(1.877, 1.034, 0.38, 0.34);
  ink.lathe(
    1.86,
    1.016,
    [
      [0.004, 0.114, wood],
      [0.041, 0.13, 0xb4c3be],
      [0.091, 0.197, ivory],
      [0.111, 0.188, 0x436172],
      [0.123, 0.193, ivory],
      [0.123, 0.172, 0xfff7dc],
      [0.105, 0.154, 0x8a2516],
      [0.116, 0.113, 0xca341d],
      [0.127, 0, cinnabar],
    ],
    28
  );
  for (let i = 0; i < 48; i++) {
    const a = tau * random(),
      r = 0.135 * random();
    const x = 1.86 + Math.sin(a) * r,
      z = 1.016 + Math.cos(a) * r,
      y = 0.13 - r * 0.092;
    ink.tri(
      [x - 0.021, y, z],
      [x + 0.013, y, z - 0.009],
      [x + 0.008, y, z + 0.01],
      i % 3 === 1 ? 0x971b10 : 0xe44b21
    );
  }
  const sealX = 2.34;
  shadowAt(sealX + 0.07, 1.1, 0.33, 0.33);
  ink.box(sealX, 0.004, 1.054, 0.176, 0.027, 0.176, cinnabar, 0.22);
  ink.box(sealX, 0.03, 1.054, 0.179, 0.256, 0.179, 0xba7848, 0.22);
  ink.box(sealX, 0.284, 1.054, 0.185, 0.023, 0.185, amber, 0.22);
  const seal = frame(sealX, 0, 1.054, 0.22);
  for (let i = 0; i < 9; i++) {
    const y = 0.04 + random() * 0.198;
    ink.tri(
      seal(-0.089, y, 0.09),
      seal(-0.089, y + 0.027, 0.09),
      seal(-0.03 + 0.137 * random(), y + 0.036, 0.09),
      0xa75c38,
      0.9
    );
  }
  ink.lathe(
    sealX,
    1.054,
    [
      [0.307, 0.091, shadow],
      [0.35, 0.073, amber],
      [0.367, 0.044, brass],
      [0.404, 0.075, 0xab552e],
      [0.47, 0, amber],
    ],
    8,
    0.85
  );

  // Porcelain brush rest and a loaded brush set down along the paper's edge.
  shadowAt(-1.97, 0.597, 0.46, 0.168);
  for (let j = -1; j <= 1; j++) {
    const baseX = -1.99 + j * 0.131;
    ink.lathe(
      baseX,
      0.584,
      [
        [0.011, 0.12, wood],
        [0.065, 0.139, 0x789488],
        [0.13, 0.069, 0xbacabd],
        [0.187 + 0.027 * j, 0, 0x9fae99],
      ],
      10,
      0.66
    );
  }
  const pen = (t: number): Point => [-1.958 - 0.15 * t, 0.128 - 0.106 * t, 0.65 + t];
  ink.rod(pen(-0.694), pen(0.427), 0.032, brass, 0.046);
  ink.rod(pen(-0.784), pen(-0.663), 0.032, shadow);
  ink.rod(pen(-0.784), pen(-0.803), 0.032, brass, 0);
  for (let i = 0; i < 3; i++) ink.rod(pen(-0.68 + i * 0.043), pen(-0.669 + i * 0.043), 0.036, brass);
  for (let i = 0; i < 3; i++) ink.rod(pen(0.269 + i * 0.046), pen(0.285 + i * 0.046), 0.047, shadow);
  soft.quad(
    [-2.28, 0.003, 1.598],
    [-1.907, 0.003, 1.598],
    [-1.687, 0.003, -0.247],
    [-2.06, 0.003, -0.247],
    black
  );
  ink.rod(pen(0.401), pen(0.573), 0.049, black);
  ink.rod(pen(0.547), pen(0.572), 0.051, brass);
  ink.rod(pen(0.573), pen(0.658), 0.044, ivory, 0.053);
  ink.rod(pen(0.658), pen(0.72), 0.053, 0x998878, 0.049);
  ink.rod(pen(0.72), pen(0.85), 0.049, 0x41322b, 0.019);
  ink.rod(pen(0.85), pen(0.929), 0.019, black, 0);

  // Blue thread-bound books, slightly askew, with a stitched back and
  // thin paper signatures visible between their boards.
  for (let k = 0; k < 3; k++) {
    const yaw = [0.166, 0.22, 0.088][k],
      x = -3.314 + 0.053 * k,
      h = 0.018 + 0.106 * k;
    const book = frame(x, h, 0.32, yaw);
    const slab = (y: number, w: number, height: number, d: number, color: number) =>
      ink.box(x, h + y, 0.32, w, height, d, color, yaw);
    slab(0, 1.093, 0.016, 1.495, 0x21333a);
    slab(0.012, 1.072, 0.08, 1.45, 0xcdbca3);
    slab(0.091, 1.093, 0.015, 1.495, k === 2 ? 0x34474f : 0x262c2b);
    for (let j = 0; j < 6; j++) slab(0.022 + j * 0.012, 1.078, 0.002, 1.456, 0x85755c);
    const label = book(-0.341, 0.107, -0.302);
    ink.box(...label, 0.174, 0.003, 0.567, ivory, yaw);
    for (let j = 0; j < 5; j++) {
      const z = -0.665 + j * 0.336;
      ink.rod(book(0.426, 0.109, z), book(0.549, 0.109, z), 0.007, ivory, 0.007, 4);
      ink.rod(book(0.549, 0.109, z), book(0.549, 0, z), 0.007, ivory, 0.007, 4);
    }
    ink.rod(book(0.426, 0.109, -0.712), book(0.426, 0.109, 0.712), 0.008, ivory, 0.008, 4);
  }
  // Label on the top volume, two tiny ink characters, 山水.
  const cover = frame(-3.208, 0.347, 0.32, 0.088);
  const mark = (x: number, y: number, u: number, v: number, w = 0.009) => {
    ink.rod(cover(-0.341 + x, 0, y), cover(-0.341 + u, 0, v), w, black, w * 0.82, 5);
  };
  mark(-0.044, -0.493, -0.044, -0.401);
  mark(-0.044, -0.401, 0.05, -0.401);
  mark(0.047, -0.489, 0.046, -0.389);
  mark(0, -0.523, 0, -0.405);
  mark(0, -0.336, 0, -0.174);
  mark(0, -0.174, -0.023, -0.194);
  mark(-0.056, -0.297, -0.019, -0.297);
  mark(-0.019, -0.297, -0.054, -0.203);
  mark(0.052, -0.319, 0.006, -0.266);
  mark(0, -0.295, 0.053, -0.199);
  ink.box(...cover(-0.341, 0.001, -0.1), 0.056, 0.006, 0.054, cinnabar, 0.088);
  // A silk-mounted roll, its end caps extending beyond the painting.
  const roller = (t: number): Point => [t * 0.731 - 0.095, 0.124, -1.64 - 0.065 * t];
  shadowAt(0, -1.55, 1.518, 0.341);
  ink.rod(roller(-1.238), roller(1.238), 0.115, 0xb0a073, 0.115, 22);
  for (const s of [-1, 1]) {
    ink.rod(roller(1.18 * s), roller(1.25 * s), 0.118, 0x405251, 0.118, 22);
    ink.rod(roller(1.251 * s), roller(1.324 * s), 0.077, wood, 0.077, 16);
    ink.rod(roller(1.324 * s), roller(1.36 * s), 0.079, amber, 0.07, 16);
    ink.rod(roller(1.36 * s), roller(1.37 * s), 0.07, shadow, 0, 16);
    ink.rod(roller(0.59 * s), roller(0.676 * s), 0.121, cinnabar, 0.121, 22);
    for (let j = 0; j < 5; j++) {
      const t = 0.743 + random() * 0.33;
      ink.rod(roller(t * s), roller((t + 0.006) * s), 0.119, brass, 0.119, 15);
    }
  }
}

// Porcelain with a ring of underglaze leaves. A few bent, bare branches
// carry irregular clusters of red and white flowers across the right stile.
function makePlum(scene: THREE.Group, compact: boolean) {
  const ink = new Paint(),
    random = randomStream(3125);
  const glaze = 0xd7e0cc,
    blue = 0x244754;
  const vase = new THREE.Group();
  scene.add(vase);
  ink.lathe(
    0,
    0,
    [
      [0.003, 0.238, shadow],
      [0.045, 0.239, wood],
      [0.052, 0.2, amber],
      [0.06, 0.193, blue],
      [0.121, 0.239, glaze],
    ],
    28
  );
  ink.lathe(
    0,
    0,
    [
      [0.64, 0.247, glaze],
      [0.715, 0.151, 0x91a89e],
      [0.863, 0.119, glaze],
      [0.914, 0.126, ivory],
      [0.936, 0.143, blue],
      [0.969, 0.151, glaze],
      [0.969, 0.118, ivory],
      [0.95, 0.118, blue],
      [0.922, 0, shadow],
    ],
    28
  );
  // The painted body wraps on the porcelain, following the bulge of the
  // vessel. The underglaze painting sits between two double blue bands.
  const porcelain = canvasMap(512, 144, (g) => {
    const rand = randomStream(9833);
    const color = g.createLinearGradient(0, 0, 0, 144);
    color.addColorStop(0, '#cad4c5');
    color.addColorStop(0.26, '#f7f6e4');
    color.addColorStop(0.76, '#e5e1c9');
    color.addColorStop(1, '#93a6a3');
    g.fillStyle = color;
    g.fillRect(0, 0, 512, 144);
    g.fillStyle = '#274454';
    for (const y of [3, 10, 126, 138]) g.fillRect(0, y, 512, 3.2);
    g.strokeStyle = g.fillStyle = '#244556';
    for (let j = 0; j < 4; j++) {
      const x = j * 128;
      g.globalAlpha = 0.86;
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(x - 11, 116);
      g.bezierCurveTo(x + 37, 60, x + 65, 87, x + 141, 47);
      g.stroke();
      for (let k = 0; k < 13; k++) {
        const z = k * 10,
          h = 98 - z * 0.34 + rand() * 6;
        g.save();
        g.translate(x + z, h);
        g.rotate(-0.43 + (k % 2 === 0 ? -0.97 : 0.97) + rand() * 0.49);
        const size = 19 + rand() * 22;
        g.beginPath();
        g.moveTo(0, 0);
        g.quadraticCurveTo(11, -11, size, 3);
        g.quadraticCurveTo(9, 7, 0, 0);
        g.globalAlpha = 0.52 + rand() * 0.43;
        g.fill();
        g.restore();
      }
      for (let k = 0; k < 5; k++) {
        const a = (k * tau) / 5;
        g.beginPath();
        g.ellipse(x + 41 + Math.sin(a) * 13, 41 + Math.cos(a) * 13, 8.6, 11, -a, 0, tau);
        g.fill();
      }
      g.beginPath();
      g.arc(x + 41, 41, 4.5, 0, tau);
      g.fill();
    }
  });
  const painted = new Paint(porcelain);
  const surface = [
    [0.121, 0.239],
    [0.216, 0.304],
    [0.394, 0.348],
    [0.54, 0.318],
    [0.64, 0.247],
  ];
  function wall(i: number, k: number): Point {
    const [y, r] = surface[k],
      theta = (tau * i) / 28;
    return [r * Math.sin(theta), y, r * Math.cos(theta)];
  }
  for (let i = 0; i < 28; i++) {
    const a = (tau * (i + 0.5)) / 28;
    const shade = 0.56 + 0.33 * Math.cos(a + 0.67) + 0.18 * Math.max(0, Math.cos(3 * a + 0.82)) ** 6;
    for (let j = 1; j < surface.length; j++) {
      painted.quad(
        wall(i, j - 1),
        wall(i + 1, j - 1),
        wall(i + 1, j),
        wall(i, j),
        0xffffff,
        shade,
        shade,
        i / 28,
        (j - 1) * 0.25,
        (i + 1) / 28,
        j * 0.25
      );
    }
  }
  painted.build(vase, '书斋 · 青花');
  function blossom(x: number, y: number, z: number, r: number) {
    const tilt = random() * 0.61,
      rot = random() * tau;
    const base = random() > 0.91 ? 0xffe0c4 : random() > 0.38 ? 0xcc3525 : 0x9d281f;
    const center: Point = [x, y, z];
    for (let i = 0; i < 5; i++) {
      const a = rot + (tau * i) / 5,
        length = r * (0.86 + random() * 0.34);
      const tip = (angle: number, k: number, lift: number): Point => [
        x + Math.cos(angle) * length * k,
        y + Math.sin(angle) * length * k * (1 - tilt * 0.7),
        z + Math.sin(angle) * length * k * tilt + r * lift,
      ];
      const p = tip(a - 0.61, 0.67, 0.23),
        q = tip(a + 0.57, 0.7, 0.26);
      ink.quad(p, tip(a - 0.19, 1, 0.35), tip(a + 0.23, 0.97, 0.38), q, base, 0.78, 1 + random() * 0.3);
      ink.tri(center, p, q, base, 1.14);
    }
    ink.tri(
      [x - 0.015, y, z + r * 0.41],
      [x + 0.012, y - 0.009, z + r * 0.37],
      [x + 0.006, y + 0.013, z + r * 0.44],
      glint
    );
  }
  function twig(nodes: Point[], r: number, bloom = false) {
    for (let i = 1; i < nodes.length; i++) {
      const a = nodes[i - 1],
        b = nodes[i];
      const radius = r * (1 - (0.83 * (i - 1)) / (nodes.length - 1));
      ink.rod(a, b, radius, i % 3 === 0 ? 0x312522 : shadow, radius * 0.75, 5);
      if (!bloom) continue;
      if (random() < 0.71) {
        blossom(b[0], b[1], b[2] + 0.022, 0.043 + 0.035 * random());
      } else {
        ink.rod(
          [b[0] - 0.022, b[1], b[2]],
          [b[0] + 0.012, b[1] + 0.045, b[2] + 0.01],
          0.026,
          cinnabar,
          0.011,
          4
        );
      }
      if (!compact && random() > 0.43) {
        blossom(b[0] - 0.062, b[1] - 0.048, b[2] - 0.017, 0.039 + random() * 0.017);
      }
    }
  }
  const main: Point[] = [
    [0, 0.92, 0],
    [0.059, 1.41, -0.045],
    [-0.187, 1.79, 0.038],
    [-0.212, 2.119, -0.026],
    [-0.691, 2.396, -0.004],
    [-0.96, 2.78, -0.074],
    [-1.49, 2.903, -0.09],
    [-1.787, 3.18, -0.132],
  ];
  twig(main, 0.056);
  twig([main[7], [-1.89, 3.255, -0.091], [-2.19, 3.27, -0.051], [-2.49, 3.41, -0.174]], 0.015, true);
  twig([main[7], [-1.793, 3.38, -0.079], [-1.993, 3.64, -0.032]], 0.017, true);
  twig([main[6], [-1.838, 2.854, 0.014], [-2.058, 2.698, -0.01]], 0.016, true);
  twig([main[5], [-1.11, 3.022, -0.168], [-1.04, 3.228, -0.236], [-1.23, 3.486, -0.167]], 0.018, true);
  twig([main[4], [-1.018, 2.278, 0.104], [-1.345, 2.344, 0.129], [-1.749, 2.246, 0.063]], 0.021, true);
  twig([main[3], [0.104, 2.443, -0.17], [0.162, 2.871, -0.275], [0.022, 3.19, -0.246]], 0.031);
  twig(
    [
      [0.022, 3.19, -0.246],
      [-0.201, 3.328, -0.133],
      [-0.34, 3.57, -0.184],
    ],
    0.018,
    true
  );
  twig(
    [
      [0.104, 2.443, -0.17],
      [0.311, 2.626, -0.227],
      [0.61, 2.676, -0.35],
      [0.841, 3.008, -0.21],
    ],
    0.02,
    true
  );
  twig([main[1], [0.42, 1.75, 0.055], [0.566, 2.045, 0.166], [0.988, 2.325, 0.17]], 0.027, true);
  twig(
    [
      [0.566, 2.045, 0.166],
      [0.541, 2.321, 0.125],
      [0.754, 2.57, 0.2],
    ],
    0.015,
    true
  );
  twig([main[1], [-0.41, 1.56, 0.243], [-0.782, 1.922, 0.326], [-1.196, 1.954, 0.215]], 0.03, true);
  ink.build(vase, '书斋 · 一枝梅');
  return vase;
}

export function makeDesk(scene: THREE.Group, boards: Paint, compact: boolean) {
  const ink = new Paint();
  const halo = lightMap(),
    soft = new Paint(halo);
  const tableWidth = 4.64,
    depth = 2.228;
  ink.box(0, -0.187, 0, tableWidth * 2, 0.185, depth * 2, wood);
  ink.box(0, -0.224, 0, tableWidth * 2 - 0.13, 0.052, depth * 2 - 0.063, shadow);
  ink.box(0, -0.43, 0, tableWidth * 2 - 0.43, 0.213, depth * 2 - 0.265, wood);
  ink.box(0, -0.108, depth, tableWidth * 2, 0.023, 0.013, amber);
  ink.box(0, -0.312, depth - 0.13, tableWidth * 2 - 0.51, 0.025, 0.02, amber);
  boards.quad(
    [-tableWidth, 0, depth],
    [tableWidth, 0, depth],
    [tableWidth, 0, -depth],
    [-tableWidth, 0, -depth],
    0xffffff
  );
  // A dark textile runner outlines the sheet. Its decoration stays entirely
  // outside the writable area and is never baked into the exported artwork.
  const mat = canvasMap(768, 512, (g) => {
    const rnd = randomStream(89);
    const base = g.createLinearGradient(56, 0, 733, 410);
    base.addColorStop(0, '#504b34');
    base.addColorStop(0.48, '#263838');
    base.addColorStop(1, '#223137');
    g.fillStyle = base;
    g.fillRect(0, 0, 768, 512);
    for (let j = 0; j < 7900; j++) {
      g.fillStyle = rnd() < 0.5 ? 'rgba(231,220,185,.09)' : 'rgba(19,27,33,.2)';
      g.fillRect(rnd() * 768, rnd() * 512, rnd() * 31, 0.5 + rnd());
    }
    g.strokeStyle = '#a68153';
    for (const s of [6, 11]) g.strokeRect(s, s, 768 - 2 * s, 512 - 2 * s);
    for (const x of [0, 768])
      for (const y of [0, 512]) {
        g.save();
        g.translate(x, y);
        g.scale(x ? -1 : 1, y ? -1 : 1);
        g.lineWidth = 2;
        g.strokeRect(14, 14, 18, 18);
        g.strokeRect(19, 19, 8, 8);
        g.beginPath();
        g.moveTo(18, 31);
        g.lineTo(18, 51);
        g.lineTo(10, 51);
        g.moveTo(31, 18);
        g.lineTo(51, 18);
        g.lineTo(51, 10);
        g.stroke();
        g.restore();
      }
  });
  ink.box(0, 0.001, 0, 3.382, 0.012, 2.398, shadow);
  const cloth = new Paint(mat);
  cloth.quad([-1.69, 0.015, 1.2], [1.69, 0.015, 1.2], [1.69, 0.015, -1.2], [-1.69, 0.015, -1.2], 0xffffff);
  cloth.build(scene, '书斋 · 书毡');
  ink.box(0.02, 0.015, 0.025, 3.013, 0.003, 2.01, black);
  ink.box(0, 0.018, 0, 3.005, 0.005, 2.004, 0xdbc8a2);
  accessories(ink, soft);
  const rack = makeBrushRack(scene);
  const lighting = makeLamp(scene, halo);
  ink.build(scene, '书斋 · 笔墨纸砚');
  soft.build(scene, '书斋 · 物影', true).renderOrder = 3;
  const plum = makePlum(scene, compact);
  // The three objects move closer together in portrait. Their contact
  // shadows use the same local transforms so no footprint is left behind.
  function shadowUnder(group: THREE.Group, name: string, w: number, d: number, centers: number[]) {
    const wash = new Paint(halo);
    for (const x of centers) {
      wash.quad([x - w, 0.004, d], [x + w, 0.004, d], [x + w, 0.004, -d], [x - w, 0.004, -d], black);
    }
    const shadow = wash.build(group, name, true);
    shadow.renderOrder = 3;
  }
  shadowUnder(plum, '书斋 · 瓶影', 0.663, 0.579, [0.037]);
  shadowUnder(rack, '书斋 · 笔架影', 0.298, 0.464, [-0.794, 0.842]);
  shadowUnder(lighting.lamp, '书斋 · 灯座影', 0.523, 0.529, [0.022]);
  return { rack, plum, ...lighting };
}
