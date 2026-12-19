import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createPavilion } from './pavilion';
import { randomStream } from './pigment';

function casting() {
  const g = document.createElement('canvas');
  g.width = 1024;
  g.height = 768;
  const c = g.getContext('2d')!;
  const rnd = randomStream(8120);
  const shade = c.createLinearGradient(0, 0, 1024, 0);
  for (const [p, color] of [
    [0, '#434437'],
    [0.26, '#202d2d'],
    [0.44, '#39483e'],
    [0.57, '#a09061'],
    [0.71, '#626045'],
    [0.91, '#283429'],
    [1, '#434437'],
  ] as const)
    shade.addColorStop(p, color);
  c.fillStyle = shade;
  c.fillRect(0, 0, 1024, 768);
  for (let j = 0; j < 13500; j++) {
    c.fillStyle = rnd() < 0.51 ? '#bb9e581c' : '#13232c1d';
    c.fillRect(rnd() * 1024, rnd() * 768, 1 + rnd() * 7, 1 + rnd() * 39);
  }
  for (const y of [36, 58, 152, 184, 203, 452, 469, 576, 626, 663, 704, 728]) {
    c.fillStyle = '#e1b66c99';
    c.fillRect(0, y, 1024, 5);
    c.fillStyle = '#13221ccb';
    c.fillRect(0, y + 6, 1024, 6);
  }
  for (let i = 0; i < 16; i++) {
    const x = i * 64;
    c.lineWidth = 4;
    c.strokeStyle = '#d7b671af';
    c.strokeRect(x + 4, 211, 56, 234);
    for (const y of [113, 157, 524, 687]) {
      c.beginPath();
      c.moveTo(x, y);
      c.bezierCurveTo(x + 23, y - 9, x + 24, y - 36, x + 32, y - 39);
      c.bezierCurveTo(x + 43, y - 24, x + 39, y - 9, x + 64, y);
      c.stroke();
    }
    for (let j = 0; j < 4; j++) {
      const y = 243 + j * 53;
      c.fillStyle = '#0f1f19ad';
      c.beginPath();
      c.arc(x + 32, y + 4, 15, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#c7ad6fcc';
      c.beginPath();
      c.arc(x + 30, y - 3, 10, 0, Math.PI * 2);
      c.fill();
    }
  }
  const texture = new THREE.CanvasTexture(g);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// A suspended bronze temple bell, hung from a carved lintel. The striker
// leads the movement. Only after contact does the much heavier bell sway.
export function createBell(compact: boolean) {
  const group = new THREE.Group();
  const hanger = new THREE.Group();
  const striker = new THREE.Group();
  group.add(hanger, striker);
  const bronze = [
    [0, 0.07],
    [0.19, 0.04],
    [0.27, 0.0],
    [0.33, -0.07],
    [0.36, -0.13],
    [0.366, -0.16],
    [0.374, -0.29],
    [0.38, -0.45],
    [0.385, -0.57],
    [0.403, -0.77],
    [0.426, -0.87],
    [0.454, -0.95],
    [0.487, -1.01],
    [0.55, -1.05],
    [0.55, -1.108],
    [0.52, -1.14],
    [0.475, -1.124],
    [0.424, -1.045],
    [0.385, -0.91],
    [0.29, -0.23],
    [0, -0.19],
  ];
  const bell = new THREE.LatheGeometry(
    bronze.map(([r, y]) => new THREE.Vector2(r, y)),
    56
  );
  const pos = bell.getAttribute('position'),
    uv = bell.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) {
    const r = uv.getX(i),
      y = pos.getY(i);
    pos.setY(i, y + 0.037 * Math.cos(r * 12 * Math.PI) * THREE.MathUtils.smoothstep(-y, 0.88, 1.1));
    uv.setXY(i, r, Math.max(0.01, 1 - (0.068 - y) / 1.22));
  }
  // Put the seam towards the rear of the tower.
  const surface = new THREE.Mesh(
    bell,
    new THREE.MeshBasicMaterial({ map: casting(), side: THREE.DoubleSide })
  );
  surface.rotation.y = Math.PI;
  hanger.add(surface);
  const pieces: THREE.BufferGeometry[] = [];
  function piece(
    geometry: THREE.BufferGeometry,
    color: number,
    x: number,
    y: number,
    z: number,
    rz = 0,
    rx = 0,
    ry = 0
  ) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.deleteAttribute('normal');
    g.deleteAttribute('uv');
    g.rotateX(rx);
    g.rotateZ(rz);
    g.rotateY(ry);
    g.translate(x, y, z);
    const palette = new THREE.Color(color),
      n = g.getAttribute('position').count,
      colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const v = 0.91 + 0.09 * Math.cos(i * 0.02);
      colors[i * 3] = palette.r * v;
      colors[i * 3 + 1] = palette.g * v;
      colors[i * 3 + 2] = palette.b * v;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    pieces.push(g);
  }
  function batch(parent: THREE.Group) {
    const m = new THREE.Mesh(
      mergeGeometries(pieces),
      new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
    );
    parent.add(m);
    for (const g of pieces) g.dispose();
    pieces.length = 0;
  }
  for (const [y, r] of [
    [-0.12, 0.362],
    [-0.284, 0.38],
    [-0.68, 0.395],
    [-0.858, 0.425],
    [-1.023, 0.507],
  ]) {
    piece(new THREE.TorusGeometry(r, 0.012, 6, 40), 0x8d8057, 0, y, 0, 0, Math.PI / 2);
  }
  for (let i = 0; i < 14; i++) {
    const a = (i * Math.PI) / 7;
    for (let j = 0; j < 3; j++)
      piece(
        new THREE.SphereGeometry(0.027, 7, 5),
        0x88784d,
        0.375 * Math.cos(a),
        -0.375 - j * 0.095,
        0.375 * Math.sin(a)
      );
  }
  piece(new THREE.TorusGeometry(0.108, 0.038, 8, 24), 0x4e442d, 0, 0.126, 0);
  for (let i = 0; i < 6; i++)
    piece(
      new THREE.TorusGeometry(0.071, 0.016, 6, 17),
      0x463c2c,
      0,
      0.25 + i * 0.098,
      0,
      0,
      0,
      ((i % 2) * Math.PI) / 2
    );
  batch(hanger);

  const { frame, lamps } = createPavilion(compact);
  const silk = new THREE.Color(0xbd4221),
    flame = new THREE.Color(0xffb963);
  group.add(frame);
  striker.position.set(-1.03, 0.74, 0.125);
  const length = 1.54;
  for (const x of [-0.32, 0.27]) {
    piece(new THREE.CylinderGeometry(0.013, 0.014, length, 6), 0x5b4227, x, -length / 2, 0);
    piece(new THREE.TorusGeometry(0.113, 0.018, 5, 16), 0x7a4e2d, x, -length, 0, 0, 0, Math.PI / 2);
  }
  piece(new THREE.CylinderGeometry(0.096, 0.095, 0.942, 14), 0x714129, -0.025, -length, 0, Math.PI / 2);
  for (const x of [-0.42, 0.355])
    piece(new THREE.CylinderGeometry(0.109, 0.108, 0.08, 14), 0x3a3022, x, -length, 0, Math.PI / 2);
  piece(new THREE.CylinderGeometry(0.078, 0.078, 0.014, 14), 0xe0af69, 0.444, -length, 0, Math.PI / 2);
  batch(striker);
  // The pavilion supplies the reflected silhouette at water level.
  for (const moving of [striker, hanger]) moving.traverse((node) => node.layers.set(2));
  function update(time: number, age: number, night: number) {
    lamps.material.color
      .copy(silk)
      .lerp(flame, night)
      .multiplyScalar(1 + 0.044 * Math.sin(3.6 * time));
    const t = Math.max(0, age - 0.39);
    const swing =
      age < 0.39
        ? -Math.sin((age / 0.39) * Math.PI) * 0.155 + (0.12 * age) / 0.39
        : 0.12 * Math.cos(9 * t) * Math.exp(-3.1 * t);
    striker.rotation.z = swing;
    hanger.rotation.z = 0.108 * Math.sin(6.4 * t) * Math.exp(-1.18 * t);
    hanger.rotation.y = 0.028 * Math.sin(0.65 * time);
    return t < 3 ? Math.exp(-t * 1.62) * Math.max(0, Math.sin(6.4 * t)) : 0;
  }
  return { group, update };
}
