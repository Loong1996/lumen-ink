import * as THREE from 'three';

export type Point = [number, number, number];
export type Ring = [height: number, radius: number, color: number];
export const tau = Math.PI * 2;
export const black = 0x16191a,
  shadow = 0x261c1a,
  wood = 0x5b3624,
  amber = 0xa16a37,
  brass = 0xca9752,
  glint = 0xecc583,
  ivory = 0xf6e8cc,
  cinnabar = 0xaa3320;

// Local frames let the same geometry describe carved fretwork, sloping
// branches, brush shafts and the wire ribs of the oil lamp.
function offset(a: Point, b: Point): Point {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
function times(a: Point, k: number): Point {
  return [a[0] * k, a[1] * k, a[2] * k];
}
function cross(a: Point, b: Point): Point {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function unit(a: Point) {
  return times(a, 1 / Math.hypot(...a));
}
export function frame(x: number, y: number, z: number, yaw = 0) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  return (u: number, h: number, v: number): Point => [x + u * c + v * s, y + h, z - u * s + v * c];
}

// Bake the facet tones into normalized linear color attributes. Geometry is
// grouped by material, so the joinery and grain need no runtime lights.
export class Paint {
  private xyz: number[] = [];
  private rgb: number[] = [];
  private uv: number[] = [];
  private indices: number[] = [];
  private colors = new Map<number, THREE.Color>();

  constructor(private map?: THREE.Texture) {}
  private vertex(a: Point, hex: number, light: number, u: number, v: number) {
    let c = this.colors.get(hex);
    if (!c) {
      c = new THREE.Color(hex);
      this.colors.set(hex, c);
    }
    this.xyz.push(...a);
    const f = 65535 * light;
    this.rgb.push(Math.min(65535, c.r * f), Math.min(65535, c.g * f), Math.min(65535, c.b * f));
    if (this.map) this.uv.push(u, v);
  }
  tri(a: Point, b: Point, c: Point, hex: number, light = 1) {
    const first = this.xyz.length / 3;
    this.vertex(a, hex, light, 0, 0);
    this.vertex(b, hex, light, 1, 0);
    this.vertex(c, hex, light, 0.5, 1);
    this.indices.push(first, first + 1, first + 2);
  }
  quad(
    a: Point,
    b: Point,
    c: Point,
    d: Point,
    hex: number,
    light = 1,
    end = light,
    u = 0,
    v = 0,
    u2 = 1,
    v2 = 1
  ) {
    const first = this.xyz.length / 3;
    this.vertex(a, hex, light, u, v);
    this.vertex(b, hex, light, u2, v);
    this.vertex(c, hex, end, u2, v2);
    this.vertex(d, hex, end, u, v2);
    this.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  // Width and depth are full dimensions. The base starts at y.
  box(x: number, y: number, z: number, w: number, h: number, d: number, hex: number, yaw = 0, light = 1) {
    const f = frame(x, y, z, yaw);
    const a = f(-w / 2, 0, d / 2),
      b = f(w / 2, 0, d / 2),
      c = f(w / 2, 0, -d / 2),
      e = f(-w / 2, 0, -d / 2);
    const A = f(-w / 2, h, d / 2),
      B = f(w / 2, h, d / 2),
      C = f(w / 2, h, -d / 2),
      E = f(-w / 2, h, -d / 2);
    this.quad(a, b, B, A, hex, light * 0.7, light * 0.98);
    this.quad(b, c, C, B, hex, light * 0.33, light * 0.53);
    this.quad(c, e, E, C, hex, light * 0.58);
    this.quad(e, a, A, E, hex, light * 0.91, light * 1.13);
    this.quad(a, b, c, e, hex, light * 0.32);
    this.quad(A, B, C, E, hex, light * 1.22);
  }
  rod(a: Point, b: Point, r: number, hex: number, end = r, steps = 7) {
    const axis = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    const right = unit(cross(axis, Math.abs(axis[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0]));
    const up = cross(right, axis);
    const edge = (i: number) =>
      offset(times(right, Math.cos((i * tau) / steps)), times(up, Math.sin((i * tau) / steps)));
    let prev = edge(0);
    for (let i = 1; i <= steps; i++) {
      const dir = edge(i);
      const shade = 0.8 + 0.31 * dir[1] - 0.23 * dir[0] + 0.22 * dir[2];
      const p = offset(a, times(prev, r)),
        q = offset(a, times(dir, r));
      if (!end) this.tri(p, q, b, hex, shade);
      else this.quad(p, q, offset(b, times(dir, end)), offset(b, times(prev, end)), hex, shade);
      prev = dir;
    }
  }
  // A zero-radius ring closes a tip. Profiles can turn inward to model a bowl.
  lathe(x: number, z: number, rings: Ring[], n = 16, ratio = 1, yaw = 0) {
    const f = frame(x, 0, z, yaw);
    const point = (i: number, j: number): Point => {
      const [h, r] = rings[j];
      return f(r * Math.sin((i * tau) / n), h, ratio * r * Math.cos((i * tau) / n));
    };
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) * tau) / n;
      const shade = 0.69 + 0.31 * Math.cos(a + 0.72) + 0.28 * Math.max(0, Math.cos(2 * a + 0.36)) ** 8;
      let p = point(i, 0),
        q = point(i + 1, 0);
      for (let j = 1; j < rings.length; j++) {
        const t = point(i, j),
          u = point(i + 1, j);
        const color = rings[j][2];
        const light = rings[j - 1][0] === rings[j][0] ? 0.94 + 0.12 * Math.cos(a) : shade;
        if (!rings[j - 1][1]) this.tri(q, u, t, color, light);
        else if (!rings[j][1]) this.tri(p, q, u, color, light);
        else this.quad(p, q, u, t, color, light);
        p = t;
        q = u;
      }
    }
  }
  build(parent: THREE.Object3D, name: string, transparent = false) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.xyz, 3));
    g.setAttribute('color', new THREE.Uint16BufferAttribute(this.rgb, 3, true));
    if (this.map) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.indices);
    const m = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      toneMapped: false,
      map: this.map ?? null,
      transparent,
      depthWrite: !transparent,
    });
    m.forceSinglePass = true;
    const mesh = new THREE.Mesh(g, m);
    mesh.name = name;
    parent.add(mesh);
    return mesh;
  }
}

export function canvasMap(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法绘制书斋纹理');
  draw(ctx);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
