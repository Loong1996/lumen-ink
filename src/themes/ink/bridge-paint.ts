import * as THREE from 'three';
import { randomStream } from './pigment';

export type Point = THREE.Vector3;
export const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export const tau = Math.PI * 2;

// All the stones, carved profiles and joints share one wash. A second mesh
// carries untextured brushwork. The faces have baked tones even under the vault.
export class Brush {
  private xyz: number[] = [];
  private shades: number[] = [];
  private index: number[] = [];
  private colors = new Map<number, THREE.Color>();

  get count() {
    return this.xyz.length / 3;
  }
  point(p: Point, color: number, tint = 1) {
    let c = this.colors.get(color);
    if (!c) {
      c = new THREE.Color(color);
      this.colors.set(color, c);
    }
    const k = tint * 65535;
    this.xyz.push(p.x, p.y, p.z);
    this.shades.push(Math.min(65535, c.r * k), Math.min(65535, c.g * k), Math.min(65535, c.b * k));
    return this.count - 1;
  }

  tri(a: Point, b: Point, c: Point, color: number, tint = 1) {
    this.index.push(this.point(a, color, tint), this.point(b, color, tint), this.point(c, color, tint));
  }
  face(a: number, b: number, c: number, d?: number) {
    this.index.push(a, b, c);
    if (d !== undefined) this.index.push(a, c, d);
  }
  quad(a: Point, b: Point, c: Point, d: Point, color: number, tint = 1, end = tint) {
    const i = this.point(a, color, tint);
    this.point(b, color, tint);
    this.point(c, color, end);
    this.point(d, color, end);
    this.index.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  join(a: number[], b: number[]) {
    for (let i = 0; i < a.length; i++) {
      const next = (i + 1) % a.length;
      this.index.push(a[i], b[i], b[next], a[i], b[next], a[next]);
    }
  }
  cap(ring: number[]) {
    for (let i = 2; i < ring.length; i++) this.index.push(ring[0], ring[i - 1], ring[i]);
  }

  // End points mark the lower edge of a sloping beam.
  beam(a: Point, b: Point, height: number, depth: number, color: number, ends = false) {
    const d = depth / 2;
    const section = (p: Point) => [
      v(p.x, p.y, p.z + d),
      v(p.x, p.y + height, p.z + d),
      v(p.x, p.y + height, p.z - d),
      v(p.x, p.y, p.z - d),
    ];
    const l = section(a),
      r = section(b);
    this.quad(l[0], r[0], r[1], l[1], color, 0.65, 0.94);
    this.quad(l[3], r[3], r[2], l[2], color, 0.43, 0.78);
    this.quad(l[1], r[1], r[2], l[2], color, 1.19);
    this.quad(l[0], r[0], r[3], l[3], color, 0.24);
    if (ends) {
      this.quad(l[0], l[1], l[2], l[3], color, 0.57);
      this.quad(r[0], r[1], r[2], r[3], color, 0.42);
    }
  }

  box(x: number, y: number, z: number, width: number, height: number, depth: number, color: number) {
    this.beam(v(x - width / 2, y, z), v(x + width / 2, y, z), height, depth, color, true);
  }

  ring(p: Point, rx: number, rz: number, color: number, sides: number, tint = 1) {
    const ring = [];
    for (let i = 0; i < sides; i++) {
      const a = ((i + 0.5) * tau) / sides;
      ring.push(
        this.point(
          v(p.x + rx * Math.cos(a), p.y, p.z + rz * Math.sin(a)),
          color,
          tint * (0.7 - 0.34 * Math.cos(a) + 0.12 * Math.sin(a))
        )
      );
    }
    return ring;
  }

  // For stone finials, fabric folds and rounded contours.
  turn(x: number, z: number, sections: [number, number, number][], sides: number, color: number) {
    let prev: number[] = [];
    for (const [y, r, tint] of sections) {
      const ring = this.ring(v(x, y, z), r, r, color, sides, tint);
      if (prev.length) this.join(prev, ring);
      else this.cap(ring);
      prev = ring;
    }
    this.cap(prev);
  }

  stroke(path: Point[], radius: number | number[], color: number, sides = 4) {
    const normal = v(0, 0, 1),
      right = new THREE.Vector3(),
      at = new THREE.Vector3();
    let last: number[] = [];
    for (let j = 0; j < path.length; j++) {
      const center = path[j];
      const tangent = path[Math.min(path.length - 1, j + 1)]
        .clone()
        .sub(path[Math.max(0, j - 1)])
        .normalize();
      if (Math.abs(normal.dot(tangent)) > 0.96) {
        if (Math.abs(tangent.z) > 0.8) normal.set(0, 1, 0);
        else normal.set(0, 0, 1);
      }
      right.crossVectors(tangent, normal).normalize();
      normal.crossVectors(right, tangent).normalize();
      const r = typeof radius === 'number' ? radius : radius[j];
      const ring = [];
      for (let i = 0; i < sides; i++) {
        const a = (tau * i) / sides;
        at.copy(center)
          .addScaledVector(normal, Math.cos(a) * r)
          .addScaledVector(right, Math.sin(a) * r);
        ring.push(this.point(at, color, 0.7 + 0.31 * Math.cos(a - 1.1)));
      }
      if (last.length) this.join(last, ring);
      last = ring;
    }
  }

  mesh(name: string, map?: THREE.Texture) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.xyz, 3));
    geometry.setAttribute('color', new THREE.Uint16BufferAttribute(this.shades, 3, true));
    if (map) {
      const uv = new Float32Array(this.count * 2);
      for (let i = 0; i < this.count; i++) {
        const x = this.xyz[i * 3],
          y = this.xyz[i * 3 + 1],
          z = this.xyz[i * 3 + 2];
        uv[2 * i] = (x + 0.54 * z + 0.05 * y) / 3.7;
        uv[2 * i + 1] = (y + 0.85 * z - 0.064 * x) / 3.7;
      }
      geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    }
    geometry.setIndex(this.index);
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({ map: map ?? null, vertexColors: true, side: THREE.DoubleSide })
    );
    mesh.name = name;
    return mesh;
  }
}

// Dry strokes, mineral inclusions, water tracks and flaking stone. The drawing
// runs once at construction. Both sides of every joint share the same scale.
export function stoneWash() {
  const random = randomStream(1807);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 768;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f1f2ee';
  ctx.fillRect(0, 0, 768, 768);
  const grain = document.createElement('canvas');
  const field = grain.getContext('2d')!;
  for (const [w, h, opacity] of [
    [8, 6, 0.27],
    [29, 14, 0.14],
    [63, 91, 0.22],
    [184, 246, 0.19],
    [512, 512, 0.14],
  ]) {
    grain.width = w;
    grain.height = h;
    const tile = field.createImageData(w, h);
    for (let i = 0; i < tile.data.length; i += 4) {
      const shade = 255 - Math.pow(random(), 4) * 248;
      tile.data[i] = tile.data[i + 1] = tile.data[i + 2] = shade;
      tile.data[i + 3] = 255;
    }
    field.putImageData(tile, 0, 0);
    ctx.globalAlpha = opacity;
    ctx.drawImage(grain, 0, 0, 768, 768);
  }
  for (let i = 0; i < 1260; i++) {
    const x = random() * 820 - 30,
      y = random() * 820 - 30;
    const stain = i < 240;
    const radius = stain ? 38 + random() * 81 : 3 + random() * 54;
    ctx.fillStyle = i % 3 ? '#131917' : '#ffffff';
    ctx.globalAlpha = stain ? 0.023 + random() * 0.052 : random() * 0.24;
    ctx.beginPath();
    const angle = stain ? random() * Math.PI : random() * 0.41 - 0.22;
    ctx.ellipse(
      x,
      y,
      radius,
      radius * (stain ? 0.12 + random() * 0.52 : 0.012 + random() * 0.06),
      angle,
      0,
      tau
    );
    ctx.fill();
  }
  for (let i = 0; i < 126; i++) {
    let x = random() * 768,
      y = random() * 768;
    ctx.globalAlpha = 0.07 + random() * 0.31;
    ctx.strokeStyle = i % 3 ? '#132321' : '#fff';
    ctx.lineWidth = 0.42 + random() * 1.3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    const lean = random() * 2 - 1;
    for (let j = 0; j < 9; j++) ctx.lineTo((x += lean * 4 + random() * 9 - 4.5), (y += random() * 8));
    ctx.stroke();
  }
  for (let i = 0; i < 8200; i++) {
    ctx.fillStyle = i % 2 ? '#161c18' : '#fff';
    ctx.globalAlpha = random() * 0.51;
    ctx.fillRect(random() * 768, random() * 768, random() * 2.4 + 0.5, random() * 1.6 + 0.5);
  }
  const out = new THREE.CanvasTexture(canvas);
  out.colorSpace = THREE.SRGBColorSpace;
  out.wrapS = out.wrapT = THREE.MirroredRepeatWrapping;
  return out;
}
