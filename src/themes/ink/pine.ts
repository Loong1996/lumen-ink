import * as THREE from 'three';
import { randomStream } from './pigment';

type Cut = [number, number, number, number]; // local x, y, z and the radius of the cut
type Range = (min?: number, max?: number) => number;
const { PI, sin, cos } = Math;
const V = THREE.Vector3;

function variation(seed: number): Range {
  const sample = randomStream(seed);
  return (a = 0, b = 1) => a + (b - a) * sample();
}

// All the forks of one kind share a single indexed mesh.
class Strokes {
  positions: number[] = [];
  colors: number[] = [];
  uvs: number[] = [];
  indices: number[] = [];

  point(p: THREE.Vector3, color: THREE.Color, u?: number, v?: number) {
    this.positions.push(p.x, p.y, p.z);
    this.colors.push(color.r, color.g, color.b);
    if (u !== undefined && v !== undefined) this.uvs.push(u, v);
    return this.positions.length / 3 - 1;
  }

  mesh(name: string, options: THREE.MeshBasicMaterialParameters) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    if (options.map) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setIndex(this.indices);
    const material = new THREE.MeshBasicMaterial({ ...options, vertexColors: true });
    material.forceSinglePass = true;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    return mesh;
  }
}

function paper(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d')!;
}

// Broken, overlapping scales and exposed strands of pale wood. Their size
// follows the girth of each branch, not its length.
function barkMap(random: Range) {
  const w = 384,
    h = 768;
  const ink = paper(w, h);
  ink.fillStyle = '#4c524d';
  ink.fillRect(0, 0, w, h);
  function mark(x: number, y: number, dx: number, dy: number, weight: number, color: string) {
    ink.beginPath();
    ink.moveTo(x, y);
    const mx = x + dx * 0.5 + random(-6, 6);
    const my = y + dy * 0.5;
    ink.quadraticCurveTo(mx - weight, my, x + dx, y + dy);
    ink.quadraticCurveTo(mx + weight, my, x, y);
    ink.fillStyle = color;
    ink.fill();
  }
  for (let i = 0; i < 180; i++) {
    mark(
      random(0, w),
      random(-180, h),
      random(-32, 32),
      random(55, 290),
      random(3, 16),
      i % 4 ? '#101b19aa' : '#d4cebcaa'
    );
  }
  for (let i = 0; i < 225; i++) {
    ink.save();
    ink.translate(random(-5, w + 4), random(-5, h + 5));
    ink.rotate(random(-0.52, 0.5));
    ink.scale(random(0.38, 1.32), random(0.38, 1.5));
    ink.beginPath();
    const points = 7;
    for (let j = 0; j < points; j++) {
      const a = (j * PI * 2) / points;
      ink.lineTo(cos(a) * random(9, 23), sin(a) * random(15, 33));
    }
    ink.fillStyle = ['#5159558a', '#898977cc', '#b6b8a7aa', '#1b2625ba', '#55655a99'][
      Math.floor(random(0, 5))
    ];
    ink.fill();
    ink.strokeStyle = '#0b1716c6';
    ink.lineWidth = random(1.2, 5.8);
    ink.stroke();
    const bent = random(-9, 9);
    for (let k = 0; k < 8; k++) {
      mark(
        random(-17, 14),
        random(-26, 18),
        bent,
        random(4, 23),
        random(0.5, 2.2),
        k < 4 ? '#0d1919da' : '#ebe7d79a'
      );
    }
    ink.restore();
  }
  for (let i = 0; i < 60; i++) {
    const x = random(0, w),
      y = random(-120, h),
      dy = random(60, 222),
      dx = random(-29, 29);
    const pale = i % 3 === 0;
    for (let k = 0; k < 7; k++) {
      const t = random(0, 0.6);
      mark(
        x + dx * t + random(-8, 8),
        y + dy * t,
        dx * (1 - t),
        dy * (1 - t) * random(0.5, 1.1),
        random(0.6, 3),
        pale ? '#f9f0d6ce' : '#0e1a19c9'
      );
    }
  }
  // Small, uneven voids in the dark wash keep the surface from looking polished.
  for (let k = 0; k < 4200; k++) {
    ink.fillStyle = k % 4 ? '#0d1716ad' : '#ddd8c2aa';
    ink.fillRect(random(0, w), random(0, h), random(0.7, 2.8), random(0.8, 4.6));
  }
  const map = new THREE.CanvasTexture(ink.canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  // Mirror the grain across pairs of repeats, keeping dry marks continuous
  // at the seam without reading the canvas back to the CPU.
  map.wrapS = map.wrapT = THREE.MirroredRepeatWrapping;
  return map;
}

// One tile is a small spray of needles. Gather the strokes at a bud and
// split them into uneven fans. Varying the pressure leaves broken edges.
function needleMap(random: Range) {
  const unit = 192;
  const ink = paper(unit * 4, unit * 4);
  ink.fillStyle = '#ffffff';
  for (let tile = 0; tile < 16; tile++) {
    ink.save();
    ink.translate(((tile % 4) + 0.5) * unit, (Math.floor(tile / 4) + 0.65) * unit);
    const count = Math.floor(random(4, 11));
    const start = random(-2.08, -1.1);
    const spread = random(2.36, 3.89);
    for (let b = 0; b < count; b++) {
      const bearing = start + ((b + 0.4) / count) * spread;
      const reach = random(50, 84);
      const root = random(0, 13);
      const flex = random(-10, 10);
      const strokes = random(7, 18);
      for (let i = 0; i < strokes; i++) {
        const theta = bearing + random(-0.24, 0.24);
        const dx = sin(theta),
          dy = -cos(theta);
        const length = Math.min(85, reach * random(0.45, 1.21)) * (dy > 0.45 ? 0.56 : 1);
        const bend = flex + random(-2, 3);
        const pressure = random(0.82, 5.2);
        const x = dx * root + random(-4, 4),
          y = dy * root + random(-3, 4);
        const mx = dx * length * 0.54 - dy * bend,
          my = dy * length * 0.54 + dx * bend;
        ink.globalAlpha = random(0.49, 1);
        ink.beginPath();
        ink.moveTo(x, y);
        ink.quadraticCurveTo(mx - dy * pressure, my + dx * pressure, dx * length, dy * length);
        ink.quadraticCurveTo(mx + dy * pressure, my - dx * pressure, x, y);
        ink.fill();
      }
    }
    ink.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 145; i++) {
      ink.globalAlpha = random(0.13, 0.84);
      ink.fillRect(random(-60, 60), random(-60, 24), random(0.8, 3.2), random(0.75, 1.8));
    }
    ink.restore();
  }
  const map = new THREE.CanvasTexture(ink.canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

export function createPine(seed: number): THREE.Group {
  const random = variation(seed);
  const grain = variation(seed ^ 0x124769);
  const wood = new Strokes(),
    needles = new Strokes(),
    wisps = new Strokes();
  const key = new V(-0.65, 0.74, 0.45).normalize();
  const side = new V(),
    radial = new V(),
    tangent = new V(),
    position = new V();
  const shade = new THREE.Color();

  // Follow the ridges of the actual bark in 3D. Short tapered marks alternate
  // with longer strokes of untouched paper, especially on the old trunk.
  function weather(base: number, sides: number, line: THREE.Vector3[]) {
    const palette = [0x111a18, 0x101816, 0x111811, 0x27312d, 0x424b42, 0x8b8b78, 0xb8b8a5];
    const count = Math.floor(line.length * sides * 0.48);
    const a = new V(),
      b = new V();
    const onRing = (i: number, angle: number) => {
      const k = (angle + sides * 2) % sides;
      const offset = (base + i * (sides + 1) + Math.floor(k)) * 3;
      a.fromArray(wood.positions, offset).lerp(b.fromArray(wood.positions, offset + 3), k % 1);
      return a.sub(line[i]).multiplyScalar(1.024).add(line[i]);
    };
    for (let i = 0; i < count; i++) {
      let angle = grain(0, sides);
      const start = Math.floor(grain(0, line.length - 1));
      const end = Math.min(line.length - 1, start + Math.floor(grain(1, 5)));
      const wet = grain() > 0.24;
      const tone = new THREE.Color(palette[Math.floor(wet ? grain(0, 4) : grain(4, 7))]);
      const stroke = grain(0.03, 0.19) * (wet ? 1 : 0.65);
      for (let j = start; j <= end; j++) {
        const edge = j === start || j === end;
        const d = stroke * grain(0.35, 1.27) * (edge && end - start > 1 ? 0.11 : 1);
        const n = wisps.point(onRing(j, angle - d), tone);
        wisps.point(onRing(j, angle + d), tone);
        if (j > start) wisps.indices.push(n - 2, n - 1, n, n, n - 1, n + 1);
        angle += grain(-0.29, 0.24);
      }
    }
  }

  // Parallel-transport the ring along the branch. Keeping the knots explicit
  // gives the tree its characteristic rhythm of long pulls and sharp elbows.
  function branch(cuts: Cut[]) {
    const base = wood.positions.length / 3;
    const radius = cuts[0][3];
    const sides = radius > 0.115 ? 13 : radius > 0.035 ? 8 : radius > 0.017 ? 6 : 4;
    const steps = (cuts.length - 1) * (radius > 0.07 ? 4 : radius > 0.027 ? 2 : 1);
    const points = cuts.map(([x, y, z]) => new V(x, y, z));
    const line =
      steps === points.length - 1
        ? points
        : new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.33).getPoints(steps);
    const normal = new V(0, 0, 1);
    const knots = Array.from({ length: sides }, () => random(0.82, 1.19));
    const phase = random(0, 1);
    let v = random();
    for (let i = 0; i <= steps; i++) {
      const at = line[i];
      const t = (i / steps) * (cuts.length - 1),
        j = Math.min(cuts.length - 2, Math.floor(t));
      const r = THREE.MathUtils.lerp(cuts[j][3], cuts[j + 1][3], t - j) * random(0.95, 1.05);
      tangent.subVectors(line[Math.min(steps, i + 1)], line[Math.max(0, i - 1)]).normalize();
      if (Math.abs(tangent.dot(normal)) > 0.96) {
        if (Math.abs(tangent.z) > 0.8) normal.set(0, 1, 0);
        else normal.set(0, 0, 1);
      }
      side.crossVectors(tangent, normal).normalize();
      normal.crossVectors(side, tangent).normalize();
      if (i) v += at.distanceTo(line[i - 1]) / Math.max(0.37, r * (radius > 0.15 ? 8 : 13));
      for (let k = 0; k <= sides; k++) {
        const angle = (k / sides) * PI * 2;
        radial.copy(normal).multiplyScalar(cos(angle)).addScaledVector(side, sin(angle));
        const scale = knots[k % sides] + sin(angle * 4 + i * 0.57) * 0.09;
        position.copy(at).addScaledVector(radial, r * scale);
        const light = Math.max(0, radial.dot(key));
        const bounce = Math.max(0, radial.z + 0.28 * radial.x);
        shade.setScalar(
          (0.035 + 0.313 * light + 0.28 * bounce + random(0, 0.055)) * (radius < 0.03 ? 0.36 : 1)
        );
        const n = wood.point(position, shade, phase + (k / sides) * 2 + i * 0.013, v);
        if (i && k) wood.indices.push(n - sides - 2, n - sides - 1, n - 1, n - 1, n - sides - 1, n);
      }
    }
    if (radius > 0.02) {
      const top = base + steps * (sides + 1);
      for (let j = 1; j < sides - 1; j++) {
        wood.indices.push(base, base + j + 1, base + j, top, top + j, top + j + 1);
      }
    }
    if (radius > 0.044) weather(base, sides, line);
    return line[steps];
  }

  const tuftList: [THREE.Vector3, number, THREE.Color, number][] = [];
  function spray(at: THREE.Vector3, size: number, tone: THREE.Color, yaw: number) {
    const cell = Math.floor(random(0, 16));
    const u = (cell % 4) * 0.25,
      v = 0.75 - Math.floor(cell / 4) * 0.25;
    const across = new V(cos(yaw), random(-0.28, 0.28), sin(yaw)).normalize().multiplyScalar(size);
    const up = new V(random(-0.54, 0.54), 1, random(-0.65, 0.65))
      .normalize()
      .multiplyScalar(size * random(0.64, 1.04));
    const origin = at.clone().addScaledVector(up, -0.35).addScaledVector(across, -0.5);
    const n = needles.point(origin, tone, u, v);
    needles.point(position.copy(origin).add(across), tone, u + 0.25, v);
    needles.point(position.add(up), tone, u + 0.25, v + 0.25);
    needles.point(position.copy(origin).add(up), tone, u, v + 0.25);
    needles.indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }

  function filament(at: THREE.Vector3, direction: number, tone: THREE.Color) {
    const length = random(0.068, 0.218);
    const x = sin(direction),
      y = cos(direction);
    const r = random(0.005, 0.0094);
    const n = wisps.point(at, tone);
    wisps.point(position.copy(at).add(new V(-y * r, x * r, r * 0.55)), tone);
    wisps.point(position.copy(at).add(new V(x * length, y * length, random(-0.12, 0.12))), tone);
    wisps.indices.push(n, n + 1, n + 2);
  }

  // Branchlets carry their own sprigs in depth across each flattened crown.
  function shelf(at: THREE.Vector3, width: number, depth: number, tilt = 0) {
    const count = Math.round(8 + width * depth * 54);
    const skew = random(-0.1, 0.07);
    const dim = new THREE.Color(0x5a615d);
    const palette = [0x071211, 0x0d1918, 0x141e1d, 0x111f1e, 0x1e322e, 0x303f39];
    const spurs: Cut[][] = [];
    for (let side = -1; side <= 1; side += 2) {
      const dx = width * side;
      const dz = depth * random(-0.62, 0.62);
      const y = at.y + dx * tilt;
      const stem: Cut[] = [
        [at.x, at.y, at.z, 0.022],
        [at.x + dx * 0.33, y + random(0.014, 0.087), at.z + dz * 0.32, 0.015],
        [at.x + dx * 0.64, y + random(-0.017, 0.09), at.z + dz, 0.009],
        [at.x + dx * 0.95, y + random(0.06, 0.12), at.z + dz * 0.71, 0.004],
      ];
      spurs.push(stem);
      branch(stem);
    }
    for (let i = 0; i < count; i++) {
      const d = random(-1, 1);
      const x = d * width;
      const z = random(-1, 1) * Math.sqrt(1 - d * d) * depth;
      const y = random(0.026, 0.165) + x * tilt + skew * 0.55 + (1 - d * d) * 0.066;
      const bud = at.clone().add(new V(x, y, z));
      const start = spurs[Number(d > 0)][Math.floor(Math.abs(d) * 2.9)];
      branch([
        [start[0], start[1], start[2], 0.0095],
        [
          (start[0] + bud.x) * 0.5 + random(-0.05, 0.05),
          (start[1] + bud.y) * 0.5 - 0.038,
          (start[2] + bud.z) * 0.5,
          0.007,
        ],
        [bud.x, bud.y, bud.z, 0.002],
      ]);
      const tone = new THREE.Color(palette[Math.floor(random(0, palette.length))]);
      tone.lerp(dim, Math.max(0, -bud.z) * 0.22);
      const scale = random(0.29, 0.49) * (0.78 + width * 0.53);
      for (let j = 0; j < 4; j++) {
        const p = bud.clone().add(new V(random(-0.083, 0.083), random(-0.065, 0.046), random(-0.08, 0.08)));
        tuftList.push([p, scale * random(0.83, 1.24), tone, random(-1.3, 1.3)]);
      }
      for (let j = 0; j < 8; j++) filament(bud, random(-2.13, 2.13), tone);
    }
  }

  function bough(cuts: Cut[], width: number, depth: number, tilt = 0) {
    shelf(branch(cuts), width, depth, tilt);
  }

  outline(branch, bough);
  // Sort the fixed sprays back to front along the initial camera axis.
  tuftList.sort(([a], [b]) => a.z - b.z + 0.38 * (a.x - b.x));
  for (const args of tuftList) spray(...args);
  const tree = new THREE.Group();
  tree.name = 'Welcoming pine';
  tree.add(
    wood.mesh('Pine • bark', { map: barkMap(random) }),
    wisps.mesh('Pine • fine strokes', { side: THREE.DoubleSide }),
    needles.mesh('Pine • needle sprays', {
      map: needleMap(random),
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      alphaTest: 0.147,
    })
  );
  return tree;
}

// Each stroke lists its successive cross sections. Boughs also supply
// half-width, depth and slope of the terminal mass of needles.
// prettier-ignore
function outline(
  branch: (cuts: Cut[]) => void,
  bough: (cuts: Cut[], width: number, depth: number, tilt?: number) => void
) {
  // Roots grip the stone on both sides of the trunk.
  branch([
    [.06, .3, .05, .19], [-.18, .17, .04, .158], [-.31, .055, .13, .13],
    [-.62, .02, .24, .081], [-.8, -.14, .3, .048], [-.93, -.2, .38, .015]
  ]);
  branch([
    [.14, .27, .04, .17], [.28, .17, .16, .119], [.53, .16, .28, .092],
    [.67, .03, .3, .073], [.95, -.05, .31, .04], [1.11, -.18, .41, .012]
  ]);
  branch([[.08, .29, .01, .145], [.16, .14, -.2, .101], [.39, .05, -.42, .072], [.67, -.02, -.55, .023]]);
  branch([[.04, .24, .09, .134], [-.06, .16, .29, .106], [-.18, .07, .48, .075], [-.33, .08, .62, .052], [-.52, -.16, .8, .02]]);
  branch([[.31, .16, .19, .082], [.34, .11, .48, .069], [.68, -.05, .65, .024], [.73, -.18, .86, .007]]);
  branch([[-.31, .08, .12, .071], [-.51, .08, -.11, .062], [-.82, -.06, -.32, .03], [-.93, -.27, -.31, .008]]);

  branch([[-.34, .07, .12, .045], [-.47, -.04, .27, .038], [-.51, -.12, .35, .016], [-.74, -.27, .32, .003]]);
  branch([[.56, .14, .29, .042], [.66, .09, .34, .038], [.71, -.07, .44, .02], [.84, -.18, .46, .006]]);
  branch([[.69, .01, .31, .033], [.8, .035, .48, .024], [1.01, -.09, .51, .012], [1.11, -.08, .57, .002]]);
  branch([[.05, .19, .18, .072], [-.08, .05, .31, .051], [-.18, -.16, .37, .032], [-.11, -.28, .48, .01]]);

  bough([
    [-.04, -.1, 0, .252], [.03, .17, .04, .239], [.18, .34, .075, .213], [.42, .47, .11, .203],
    [.53, .7, .17, .192], [.76, .89, .11, .167], [.82, 1.09, .07, .166], [.76, 1.32, .02, .162],
    [.87, 1.54, -.055, .152], [.81, 1.78, -.074, .139], [.65, 1.98, -.05, .128], [.63, 2.22, .051, .127],
    [.78, 2.45, .156, .103], [1.02, 2.61, .18, .094], [1.16, 2.85, .152, .079], [1.13, 3.03, .03, .064],
    [1.34, 3.21, -.057, .052], [1.56, 3.33, -.15, .038], [1.84, 3.39, -.25, .017]
  ], .59, .37, .018);

  // The long, descending arm turns back up over open water.
  bough([
    [.77, 1.32, .01, .14], [1.03, 1.51, -.1, .126], [1.31, 1.57, -.15, .115], [1.64, 1.48, -.17, .094],
    [1.9, 1.33, -.08, .09], [2.13, 1.28, .04, .085], [2.41, 1.32, .17, .079], [2.76, 1.48, .29, .066],
    [3.01, 1.44, .32, .067], [3.26, 1.39, .29, .052], [3.58, 1.54, .15, .047], [3.93, 1.58, .1, .036],
    [4.16, 1.76, .11, .03], [4.38, 1.8, .06, .018]
  ], .425, .32, -.045);
  bough([[3.4, 1.46, .24, .044], [3.61, 1.43, .38, .034], [3.92, 1.36, .6, .025], [4.17, 1.44, .68, .013]], .39, .21);
  bough([[3.04, 1.44, .33, .046], [3.29, 1.62, .19, .044], [3.32, 1.79, .03, .033], [3.59, 1.94, -.05, .018]], .46, .33, .056);
  bough([[2.51, 1.37, .2, .061], [2.72, 1.55, -.05, .05], [2.96, 1.67, -.34, .03], [3.15, 1.72, -.52, .012]], .34, .22);
  bough([
    [2.15, 1.29, .05, .058], [2.41, 1.26, .27, .056], [2.62, 1.12, .6, .046],
    [2.89, 1.1, .74, .037], [3.16, 1.2, .86, .013]
  ], .38, .26, .07);
  bough([[2.39, 1.32, .16, .042], [2.5, 1.5, .3, .034], [2.43, 1.64, .46, .027], [2.52, 1.64, .67, .011]], .32, .21, .19);
  branch([[1.43, 1.55, -.16, .044], [1.66, 1.6, -.34, .026], [1.77, 1.74, -.42, .016], [1.89, 1.78, -.4, .011], [1.95, 1.94, -.39, .002]]);
  branch([[1.737, 1.694, -.399, .011], [1.71, 1.8, -.39, .007], [1.79, 1.86, -.45, .002]]);
  bough([[1.02, 1.5, -.06, .056], [1.24, 1.61, .19, .04], [1.42, 1.59, .43, .033], [1.67, 1.69, .61, .019]], .32, .22, -.12);

  // Counterweights on the cliff side. Leave the elbows exposed between tiers.
  bough([
    [.67, 1.96, -.04, .092], [.34, 2.02, -.14, .084], [.02, 1.95, -.23, .061],
    [-.28, 1.87, -.18, .047], [-.66, 1.91, -.09, .035], [-.94, 2.03, -.08, .013]
  ], .445, .31, .12);
  bough([[.12, 1.98, -.2, .047], [-.19, 2.14, -.4, .034], [-.46, 2.22, -.56, .02]], .42, .3, .07);
  bough([[.31, 2.02, -.1, .068], [.12, 1.88, .23, .054], [.04, 1.75, .51, .042], [-.22, 1.75, .72, .025]], .43, .28, -.12);
  bough([[.81, 1.12, .08, .063], [.52, 1.09, -.27, .05], [.21, 1.13, -.32, .032], [-.12, 1.24, -.53, .02]], .32, .22, .19);
  bough([[.68, 2.27, .08, .075], [.74, 2.37, -.18, .061], [.67, 2.39, -.46, .037], [.47, 2.49, -.75, .019]], .38, .31, -.12);

  // The upper crown turns independently of the long arm.
  bough([
    [.73, 2.37, .13, .082], [1.04, 2.46, .21, .073], [1.35, 2.42, .32, .064],
    [1.69, 2.33, .32, .058], [1.95, 2.38, .22, .048], [2.27, 2.35, .13, .04],
    [2.56, 2.54, .07, .022], [2.83, 2.57, .03, .013]
  ], .43, .23, -.02);
  bough([[1.84, 2.37, .25, .044], [2.07, 2.5, .06, .039], [2.12, 2.65, -.24, .028], [2.32, 2.71, -.42, .014]], .4, .3, .09);
  bough([[1.34, 2.43, .3, .054], [1.49, 2.57, .32, .042], [1.64, 2.55, .65, .033], [1.85, 2.61, .85, .019]], .41, .28, -.09);
  bough([
    [1.15, 2.83, .16, .06], [.84, 2.94, .23, .051], [.46, 2.85, .13, .046],
    [.21, 2.79, .04, .039], [-.04, 2.85, -.15, .034], [-.37, 2.91, -.21, .025],
    [-.66, 3.0, -.24, .012]
  ], .42, .26, -.03);
  bough([[.21, 2.79, .02, .042], [.21, 2.94, -.21, .035], [.12, 3.04, -.51, .016]], .42, .28, .13);
  bough([[1.12, 3.01, .06, .051], [.95, 3.15, .12, .036], [.72, 3.24, -.04, .019]], .44, .32, .095);
  bough([[1.31, 3.19, -.06, .034], [1.35, 3.3, .12, .026], [1.27, 3.32, .4, .017]], .32, .25);
  bough([[1.55, 3.32, -.14, .033], [1.87, 3.23, .07, .028], [2.2, 3.26, .21, .018]], .4, .25, -.11);
  bough([[1.12, 2.73, .2, .047], [1.48, 2.84, .02, .047], [1.67, 3, -.25, .029], [1.91, 3.03, -.65, .013]], .42, .2);

  bough([[1.65, 1.47, -.08, .039], [1.85, 1.42, .2, .033], [1.98, 1.25, .37, .022], [2.31, 1.2, .58, .013]], .32, .21, -.17);
  bough([[2.856, 1.1, .725, .032], [2.97, .97, .84, .025], [3.39, .94, 1, .015]], .32, .2, -.08);
  bough([[3.83, 1.57, .14, .026], [4.05, 1.64, -.18, .021], [4.23, 1.71, -.51, .012]], .4, .21, -.14);
  bough([[.8, 1.86, -.04, .044], [.51, 1.79, .28, .035], [.28, 1.67, .54, .022], [.15, 1.51, .61, .013]], .32, .25, -.035);
  bough([[1.33, 2.45, .32, .038], [1.42, 2.32, .55, .03], [1.59, 2.24, .83, .02]], .39, .27, -.07);
  branch([[2.216, 2.348, .144, .046], [2.42, 2.43, .4, .036], [2.53, 2.38, .44, .025], [2.81, 2.43, .5, .015], [2.96, 2.53, .47, .002]]);
  bough([[1.148, 2.922, .108, .042], [.9, 2.88, .37, .037], [.72, 2.84, .61, .021]], .33, .28, -.12);
  bough([[-.09, 2.84, -.16, .038], [-.34, 2.75, .12, .021], [-.48, 2.61, .16, .016]], .45, .29, .12);
  bough([[1.14, 2.98, .06, .045], [1.48, 3.09, .35, .031], [1.74, 3.1, .56, .014]], .48, .32, .08);

  // A few worn tips stay bare.
  branch([[.47, .57, .16, .071], [.29, .69, .25, .044], [.22, .72, .35, .027], [.16, .85, .32, .002]]);
  branch([[1.63, 1.5, -.15, .026], [1.78, 1.61, -.1, .017], [1.92, 1.64, -.1, .012], [1.98, 1.7, -.1, .002]]);
  branch([[2.75, 1.47, .27, .025], [2.91, 1.54, .46, .019], [3.02, 1.52, .56, .012], [3.09, 1.59, .58, .001]]);
  branch([[1.15, 2.83, .13, .033], [1.34, 2.99, .16, .021], [1.35, 3.09, .11, .012], [1.44, 3.17, .13, .004]]);

  branch([[.3, .69, .25, .038], [.12, .77, .32, .025], [-.09, .73, .36, .014], [-.22, .79, .45, .003]]);
  branch([[.07, .76, .33, .01], [.015, .82, .35, .008], [-.031, .83, .4, .005], [-.057, .89, .41, .001]]);
  branch([[.87, 1.53, -.11, .028], [.93, 1.76, .017, .019], [1.02, 1.87, .02, .013], [1.21, 1.92, .12, .007], [1.25, 1.96, .17, .002]]);
  branch([[.94, 1.74, .02, .015], [1.03, 1.78, .16, .009], [1.16, 1.77, .19, .003]]);
  branch([[1.96, 1.32, -.06, .023], [2.17, 1.19, .02, .016], [2.23, 1.06, .09, .007], [2.32, 1.05, .08, .002]]);
  branch([[3.45, 1.46, .16, .023], [3.66, 1.45, .32, .019], [3.71, 1.32, .49, .014], [3.91, 1.23, .54, .006], [3.94, 1.16, .54, .002]]);
  branch([[3.73, 1.31, .49, .009], [3.84, 1.33, .54, .004], [3.92, 1.31, .55, .001]]);
  branch([[4.12, 1.73, .13, .02], [4.32, 1.66, .17, .013], [4.61, 1.65, .19, .008], [4.72, 1.74, .2, .002]]);
  branch([[4.5, 1.65, .19, .008], [4.6, 1.58, .24, .004], [4.7, 1.57, .26, .001]]);
  branch([[2.61, 2.4, .44, .012], [2.74, 2.34, .47, .009], [2.92, 2.35, .49, .003]]);
  branch([[1.05, 2.62, .18, .02], [1.21, 2.68, .27, .015], [1.31, 2.66, .31, .009], [1.43, 2.71, .29, .003]]);
  branch([[1.2, 2.68, .27, .009], [1.23, 2.74, .24, .005], [1.28, 2.77, .21, .002]]);
  branch([[-.12, .74, .39, .009], [-.21, .7, .4, .006], [-.29, .72, .41, .002]]);
}
