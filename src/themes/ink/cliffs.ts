import * as THREE from 'three';
import { createPine } from './pine';
import { ridge } from './coordinates';
import { palette, randomStream, type Pigments } from './pigment';

// A spine of displaced, fluted sections. The drawn coordinates follow each
// fold from the summit down, including the facets on the far side of the rock.
type Mass = [
  x: number,
  z: number,
  radius: number,
  height: number,
  lean: number,
  density: number,
  depth?: number,
  shoulder?: number,
  trees?: number,
];
const mainPeak: Mass = [ridge.x, ridge.z, 10, ridge.height, ridge.lean, 0.64, 0.68, 0.29, 32];
const masses: Mass[] = [
  // 越过白雾的远山
  [-91, -101, 43, 35, 5, 0.15],
  [-71, -129, 24, 32, 4, 0.14],
  [-55, -102, 27, 22, 6, 0.115],
  [-29, -101, 29, 18, -5, 0.125],
  [-8, -130, 32, 29, 1, 0.165],
  [8, -149, 24, 37, -3, 0.12],
  [30, -135, 39, 32, -7, 0.145],
  [73, -99, 38, 46, 9, 0.155],
  [111, -91, 37, 24, 5, 0.18],
  [-53, -65, 26, 27, 8, 0.265],
  [-38, -89, 18, 16, -4, 0.18],
  [-27, -78, 19, 16, -3, 0.18],
  [-15, -71, 13, 13, -0.4, 0.22],
  [-4, -90, 12, 22, 3, 0.225],
  [5, -77, 9, 19, 2, 0.25],
  [18, -71, 15, 31, -3, 0.26],
  [29, -80, 16, 34, -3, 0.28],
  [59, -71, 19, 39, 7, 0.27],
  [74, -61, 18, 33, -3, 0.25],
  // 江左的平远与谷口
  [-33, -38, 16, 17, 3, 0.39],
  [-29, -40, 8, 18.8, 1, 0.36],
  [-18, -41, 12, 10, -2, 0.285],
  [-10, -55, 8, 12, -1.4, 0.295],
  [-5, -60, 7, 12, 1.3, 0.345],
  [0.3, -57, 9, 9, 0.8, 0.27],
  [12, -67, 14, 20, 1.4, 0.39],
  // 主峰、肩峰、次峰
  [20, -49, 10, 27, -3.3, 0.48, 0.72, 0.34, 17],
  [14.6, -45, 7.5, 22, -1.1, 0.56, 0.86, 0.42, 22],
  mainPeak,
  [26, -39, 8, 27, 0.6, 0.63, 0.61, 0.27, 20],
  [34, -56, 12.5, 33, 1.2, 0.47, 0.78, 0.34, 28],
  [42, -36, 14, 23, -1, 0.46, 0.76, 0.41, 19],
  [47, -30, 8, 27, -0.8, 0.62, 0.91, 0.26, 17],
  [19, -33, 7, 19, 1.2, 0.61, 0.93, 0.22, 30],
  [12, -36, 6, 15, -1.5, 0.54, 0.65, 0.28, 27],
  [7, -35, 7, 11, -1, 0.42, 0.65, 0.44, 18],
  // 山腰的云和寺后的峭壁
  [27, -23, 10, 16, -1.2, 0.66, 0.78, 0.4, 52],
  [33, -19, 9.2, 18, 1.4, 0.76, 0.77, 0.36, 55],
  [20, -24, 10, 10, 1, 0.54, 0.85, 0.42, 30],
  [40, -14, 10, 24, 2.2, 0.74, 0.8, 0.27, 37],
  [22, -13, 6.1, 13, 0.7, 0.72, 0.78, 0.43, 21],
  [25, -11, 6, 14.2, -0.4, 0.75, 0.85, 0.32, 40],
  [14, -31, 7, 8, 1.5, 0.43, 0.83, 0.48, 10],
  // 近岸
  [-29, -16, 16, 8.7, -2, 0.51, 0.83, 0.59, 55],
  [-22, -13, 10, 7.5, -1.9, 0.52, 0.58, 0.44, 49],
  [-18, -14, 13, 4.7, -3, 0.47, 0.5, 0.7, 32],
  [-13, -9, 5.9, 3.1, -0.4, 0.59, 0.7, 0.61, 46],
  [-18, -1, 9.5, 4, -2, 0.68, 0.36, 0.63, 41],
  [-21, 3, 8.5, 7, 0.8, 0.67, 0.62, 0.41, 44],
  [-15, 6, 6.8, 2.3, 0.3, 0.72, 0.36, 0.61, 23],
  [-10, 5, 3.7, 0.65, -0.42, 0.76, 0.53, 0.45, 9],
  [19, -10, 9.5, 6.4, 1.8, 0.82, 0.65, 0.61, 87],
  [14, -13, 7.6, 4.4, 0.9, 0.79, 0.78, 0.57, 63],
  [12, -14, 6.4, 3.75, 0.55, 0.69, 0.53, 0.43, 42],
  [9, -12, 5, 2.72, 0.4, 0.8, 0.75, 0.52, 41],
  [7, -9, 3.1, 1.42, 0.52, 0.85, 0.85, 0.63, 23],
  [5.8, -9, 3.8, 0.38, 0.4, 0.75, 0.57, 0.46, 0],
  [22, 1, 8.7, 5.8, 0.3, 0.84, 0.6, 0.61, 55],
  [16, 2, 6.5, 2.5, 3, 0.86, 0.42, 0.78, 26],
  [14, 3, 6.4, 0.8, 1, 0.82, 0.32, 0.75, 15],
  [10, 3, 2.5, 0.34, 0.44, 0.79, 0.48, 0.62, 1],
  // 上游两岸延伸，运镜时露出
  [50, -6, 17, 10, 1, 0.6, 0.9, 0.62, 29],
  [1.7, -38, 7, 3.3, -1, 0.48, 0.6, 0.52, 22],
  [-7, -34, 10, 4, -3, 0.57, 0.65, 0.51, 31],
  [-17, -27, 8, 8, -3, 0.55, 0.6, 0.4, 39],
];

type Plant = [x: number, y: number, z: number, h: number, shade: number];
const halfTurn = Math.PI;
const circle = halfTurn * 2;
const { sin, cos, pow } = Math;

function makeSurface(pigments: Pigments) {
  return new THREE.ShaderMaterial({
    uniforms: pigments,
    side: THREE.DoubleSide,
    vertexShader: `
      attribute vec3 brush;
      varying vec3 vPoint, vNormal, vBrush;
      varying vec2 vPen;
      void main() {
        vec4 w=modelMatrix*vec4(position,1.);
        vPoint=w.xyz;
        // Convert back to world space so a pan never relights the rock face.
        vNormal=normalize((normalMatrix*normal)*mat3(viewMatrix));
        vBrush=brush;
        vPen=uv;
        gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader:
      palette +
      `
      varying vec3 vPoint, vNormal, vBrush;
      varying vec2 vPen;
      void main(){
        float strength=vBrush.x;
        float h=clamp(vBrush.y,0.,1.);
        float range=length(vPoint.xz-cameraPosition.xz);
        float brush;
        if(vBrush.z < .0) {
          brush = .91 + .16 * vPen.x;
        } else {
          vec3 n=normalize(vNormal);
          vec2 tex=vPen;
          vec4 mix1=texture2D(uNoise,tex*.67);
          vec2 at=tex + (mix1.rg-.5)*vec2(.105,.06);
          float axe=texture2D(uCun,at).g;
          float fine=texture2D(uCun,vec2(-1.79,1.46)*at + vec2(.24,.61)).g;
          // Secondary brush laid across several planes, with a scale independent of the mountain radius.
          vec2 vein=vec2(vPoint.x + .36*vPoint.z + .095*vPoint.y, vPoint.y+.19*vPoint.z);
          vein *= vec2(.053,.049);
          vec4 rag=texture2D(uNoise,vein);
          float face = texture2D(uCun,vein+(rag.rg-.5)*.096).g;
          float cut = smoothstep(.18,.97,axe*.39+fine*.21+face*.40);
          float depth = .55 * vBrush.z + .45 * smoothstep(-.65,.88,n.x-n.y*.55);
          float pigment=1.-cut;
          float crack = 1.-smoothstep(.012,.068,abs(mix1.g-.54));
          brush = .077 + .05*h + .55*depth + .76*pigment + .27*(.58-face) + .19*crack*depth;
          brush += .095*(.58-rag.b)+.19*(1.-smoothstep(.18,.56,min(face,fine)));
          brush += .10*(1.-smoothstep(.025,.16,abs(depth-.65)));
          brush += .24*smoothstep(.68,.94,depth);
          brush += .11 * smoothstep(.44,.62, mix1.r) - .11*smoothstep(.34,.66, mix1.g);
          brush = mix(brush,brush*.89 + .135,smoothstep(.61,1.,strength));
          brush = mix(brush,.59+brush*.55,smoothstep(54.,136.,range));
          brush += .085*(1.-smoothstep(.10,.66,abs(n.z)));
        }
        vec2 p=vec2(vPoint.x*.018 + vPoint.z*.024, vPoint.y*.075+vPoint.z*.006);
        float mist=clouds(p);
        float height=vPoint.y+(mist-.49)*(2.6+.064*range);
        float skirt=smoothstep(0.,max(2.,range*.188),height);
        float fog=mix(.17, 1., skirt);
        float stratum = 1.-smoothstep(.0,2.6+range*.038,abs(height - (.82+.151*range)));
        fog *= 1.-.68*stratum*(.53+mist);
        float arch=smoothstep(25.,64.,range);
        float farFade=mix(1.,1.34, uJourney * smoothstep(42.,96.,range));
        float density=strength*brush*mix(1.,fog,arch)*farFade;
        density *= mix(1.,1.34,smoothstep(27.,80.,range));
        if(vBrush.z<0.) density *= mix(.95,.72,smoothstep(28.,59.,range));
        float leftBank = (1.-smoothstep(-4.,-.6,vPoint.x))*(1.-smoothstep(7.,12.,vPoint.z));
        density *= mix(1.,.56,leftBank);
        density *= mix(.85,1.,smoothstep(0.,.055,vPoint.y));
        density*=1.-uRain*.49*smoothstep(7.,42.,range);
        gl_FragColor=vec4(ink(density),1.);
      }`,
  });
}

export function createValley(
  pigments: Pigments,
  compact: boolean,
  site: 'river' | 'temple' | 'pavilion' = 'river'
) {
  const terrace = site !== 'river';
  const random = randomStream(site === 'pavilion' ? 37157 : 15363);
  const group = new THREE.Group();
  const material = makeSurface(pigments);
  const positions: number[] = [],
    uvs: number[] = [],
    brush: number[] = [],
    indices: number[] = [];
  const reflection: number[] = [];
  const batches: { z: number; first: number; end: number }[] = [];
  const plant: Plant[] = [];
  function point(x: number, y: number, z: number, u: number, v: number, s: number, p: number, g: number) {
    positions.push(x, y, z);
    uvs.push(u, v);
    brush.push(s, p, g);
    return positions.length / 3 - 1;
  }
  function crag([x, z, r, height, lean, weight, depth = 0.77, power = 0.37, trees = 0]: Mass) {
    const first = indices.length;
    const far = z < -60;
    const n = r < 0.8 ? 9 : r < 1.56 ? 16 : far ? 30 : compact ? 40 : 52,
      m = r < 0.8 ? 4 : r < 1.56 ? 8 : far ? 12 : compact ? 17 : 24;
    const a = random() * circle,
      b = random() * circle,
      c = random() * circle;
    const d = random() * 5,
      e = random() * 6;
    const rake = random() * 0.3 - 0.15;
    const reach = lean / r;
    const level = positions.length / 3;
    const flip = random() < 0.5 ? -1 : 1;
    for (let j = 0; j <= m; j++) {
      const t = 1 - pow(1 - j / m, 1.48);
      const radius = pow(1 - t, power + 0.085) * (0.85 + 0.15 * pow(1 - t, 5));
      const xcore = x + lean * t + r * 0.052 * sin(t * 8.5 + a) + r * 0.024 * sin(t * 15 + b);
      const zcore = z + depth * r * 0.126 * sin(t * 4 + b);
      for (let i = 0; i <= n; i++) {
        const theta = (i / n) * circle - halfTurn * 0.5;
        const phi = theta + rake * t + 0.082 * sin(6 * t + a) + 0.025 * cos(11 * t + b);
        const ridge =
          0.134 * sin(phi * 3 + a) +
          0.129 * cos(phi * 5 + b - t * 1.77) +
          0.083 * sin(phi * 8 + c + t * 3) +
          0.056 * sin(phi * 15 + a + 3 * t);
        const rough =
          0.012 * sin(theta * 19 + 18 * t + a) +
          0.019 * sin(phi * 11 - 14 * t + b) +
          0.017 * sin(phi * 7 + t * 31 + c);
        const dist = radius * (1 + ridge + rough * 1.38 + (random() - 0.5) * 0.069);
        const cx = cos(theta) * dist;
        const cz = sin(theta) * dist;
        const px = xcore + r * cx;
        const pz = zcore + r * depth * cz;
        const y =
          height *
            (t +
              Math.min(t * 4, radius) *
                (0.079 * cos(phi * 3 + a) + rough * 1.21 + 0.031 * sin(phi * 6 + t * 5 + b))) -
          0.13 * (1 - t);
        const u = d + flip * ((theta * 0.315 - 0.105 * cx) * 1.01 + t * 0.23 * reach);
        const v = e + t * 0.73 + rough * 0.28 + cz * 0.19;
        const shade = 0.56 + 0.19 * sin(phi * 4 + b) + 0.145 * cos(phi * 11 + a + 1.8 * t) - ridge * 0.58;
        point(px, y, pz, u, v, weight, t, shade);
        if (j && i) {
          const k = level + j * (n + 1) + i;
          indices.push(k - n - 2, k - 1, k - n - 1, k - 1, k, k - n - 1);
        }
      }
    }
    // The river needs the silhouette, not every crevice. Reuse the original
    // vertex buffers with a sparse index for the lower-resolution reflection.
    const step = far ? 5 : 3;
    for (let j = 0; j < m; j += step) {
      for (let i = 0; i < n; i += step) {
        const a = level + j * (n + 1) + i,
          b = a + Math.min(step, n - i);
        const next = Math.min(step, m - j) * (n + 1);
        reflection.push(a, a + next, b, a + next, b + next, b);
      }
    }
    batches.push({ z, first, end: indices.length });
    for (let i = 0; i < trees; i++) {
      let j = Math.floor(Math.sqrt(random()) * m);
      if (i % 3 === 0) j = Math.floor(random() * m * 0.77);
      const k = (level + j * (n + 1) + Math.floor(random() * n * 0.68 + n * 0.16)) * 3;
      const length = (0.19 + 0.83 * random()) * Math.min(1.42, 0.72 + height * 0.013);
      plant.push([
        positions[k],
        positions[k + 1] - 0.05,
        positions[k + 2],
        length,
        Math.min(1, weight * 1.3 + 0.06),
      ]);
    }
  }
  if (terrace) {
    // The abbey and this projecting spur share a transform. The stone plinths
    // are sunk into the upper ring even in the narrower portrait composition.
    const profile = [
      [-7.8, 6.5, 3.9],
      [-4.1, 6.1, 3.2],
      [-3.55, 5.65, 3.5],
      [-2.45, 5.1, 3.33],
      [-1.33, 5.2, 2.74],
      [-0.71, 4.96, 2.82],
      [-0.38, 4.6, 2.46],
      [0.025, 4.32, 2.14],
      [0.01, 3.04, 1.54],
      [0.046, 0.01, 0.01],
    ];
    const n = 64;
    for (const [j, [h, w, d]] of profile.entries()) {
      for (let i = 0; i <= n; i++) {
        const a = ((i % n) / n) * circle;
        const r = 1 + 0.056 * cos(a * 13) + 0.04 * sin(a * 23 + h * 0.8) + 0.027 * cos(a * 31 + h * 0.52);
        const x = w * r * cos(a);
        const z = d * r * sin(a);
        const y = h + Math.min(1, Math.abs(h) * 2) * (0.16 * cos(a * 7) + 0.12 * sin(a * 21));
        const k = point(x, y, z, 0.64 + 0.19 * x + 0.19 * z, y * 0.14 + 0.36, 0.86, 0.1, 0.7);
        if (j && i) indices.push(k - n - 2, k - 1, k - n - 1, k - 1, k, k - n - 1);
      }
    }
    reflection.push(...indices);
    batches.push({ z: 0, first: 0, end: indices.length });
    if (site === 'temple')
      for (const item of [
        [-2.3, -2, 1.41, 1.54],
        [2.2, -1.71, 1.31, 2.12],
        [-4.28, -3, 0.48, 1.34],
        [-3.57, -0.24, 1.62, 1.41],
        [1.84, -0.23, 1.57, 1.23],
        [3.57, -0.07, 0.4, 2.13],
        [2.93, -0.11, -1.07, 2.73],
        [-3.17, -0.05, -1.36, 2.47],
        [4.14, -0.34, 0.6, 1.72],
      ])
        plant.push([item[0], item[1], item[2], item[3], 0.93]);
    // Keep the belfry entrance and the view through the timber frame open.
    // Scrub takes root below the floor, outside the stone footings.
    for (let i = 0; i < (site === 'pavilion' ? 21 : 45); i++) {
      const a = random() * circle;
      const t = sin(a);
      const w = random();
      plant.push([
        cos(a) * 4.51,
        site === 'pavilion' ? -0.62 : -0.46,
        t * 2.28,
        site === 'pavilion' ? 0.12 + w * 0.37 : 0.29 + w * (t < 0.3 ? 1.58 : 0.61),
        0.78 + random() * 0.21,
      ]);
    }
    for (let j = 0; j < 26; j++) {
      const a = random() * Math.PI;
      const mass = 0.53 + random() * 0.88;
      const scale = cos(a);
      const slot = positions.length;
      crag([scale * 4.47, sin(a) * 2.4, mass, mass * 0.94, 0.17 * scale, 0.76 + random() * 0.17, 0.78, 0.48]);
      for (let i = slot; i < positions.length; i += 3) {
        // Bind the undersides to the escarpment instead of leaving a cut face.
        if (positions[i + 1] < 0) {
          positions[i] *= 0.82;
          positions[i + 2] *= 0.47;
          positions[i + 1] -= 1.41 + 0.23 * sin(i);
        }
        positions[i + 1] -= 1.14;
      }
    }
  } else {
    for (const part of masses) {
      crag(part);
      if (part === mainPeak) {
        // The last ring collapses to one summit. Plant the root in that
        // vertex, including the small offset from the rock's fluting.
        const summit = createPine(310);
        const i = positions.length - 3;
        summit.name = '峰顶松';
        summit.position.set(positions[i] - 0.055, positions[i + 1] - 0.107, positions[i + 2]);
        summit.scale.set(-0.73, 0.61, 0.6);
        summit.rotation.y = -0.37;
        summit.traverse((node) => {
          node.layers.set(2);
          if (node instanceof THREE.Mesh && node.material.transparent) {
            node.material.transparent = false;
            node.material.depthWrite = true;
            node.material.alphaTest = 0.26;
          }
        });
        group.add(summit);
      }
    }

    // Rocks forming a pine-covered outcrop along the lower left bank.
    const near: Mass[] = [
      [-10, 13, 4.2, 1.5, -0.44, 0.96, 0.78, 0.44, 7],
      [-8.7, 14.25, 2.8, 1.18, -0.36, 0.95, 0.84, 0.4, 3],
      [-6.94, 14.52, 1.8, 0.67, -0.13, 0.91, 0.6, 0.52, 1],
      [-5.61, 13.62, 1.09, 0.31, -0.27, 0.97, 0.66, 0.37],
      [-4.74, 13.8, 0.74, 0.16, -0.21, 0.8, 0.73, 0.36],
    ];
    for (const part of near) crag(part);
    // The spur rises from the eastern landing to the bell pavilion.
    crag([-9.76, -6.3, 4.85, 1.33, -1.4, 0.76, 0.71, 0.72, 21]);
    crag([-8.1, -6.97, 3.05, 0.86, -0.6, 0.7, 0.7, 0.56, 12]);
    crag([5.73, -8.6, 1.95, 1.21, 0.09, 0.72, 0.95, 0.53, 5]);
    crag([7.13, -10.46, 2.21, 2.27, 0.14, 0.76, 1.11, 0.61, 11]);
    crag([5.87, -12.62, 2.46, 3.23, 0.29, 0.74, 1.21, 0.36, 5]);
    crag([6.44, -14.31, 2.27, 3.51, 0.35, 0.76, 1.13, 0.63, 7]);
    crag([4.97, -14.58, 3.6, 2.88, 0.46, 0.73, 1.07, 0.45, 14]);
    crag([6.8, -16.23, 3.9, 3.47, 0.58, 0.75, 1.13, 0.35, 12]);
    crag([8.9, -17.6, 3.94, 3.99, 0.53, 0.77, 0.85, 0.48, 19]);
    const shore = randomStream(917);
    for (const [x, z, span] of [
      [8, -7, 5.3],
      [14, 4, 4.4],
      [-13, 7, 5.3],
      [-7, 12, 3.3],
    ]) {
      for (let i = 0; i < 26; i++) {
        const r = 0.084 + shore() ** 2 * 0.54;
        crag([
          x + (shore() - 0.5) * 2 * span,
          z + shore() * 2,
          r,
          r * (0.27 + shore() * 0.63),
          -0.18 * r,
          0.62 + shore() * 0.34,
          0.61,
          0.55,
        ]);
      }
    }
  }

  const branchesAt = indices.length;
  // 点景林木. Bent trunks, sparse tiered crowns and broken tips are solid
  // strokes scattered along the three-dimensional crests, not a skyline card.
  function sprig(x: number, y: number, z: number, h: number, density: number) {
    const q = (random() - 0.5) * h * 0.66;
    const lift = (r: number) => x + r * q + 0.047 * h * sin(6 * r);
    const vertex = (u: number, v: number, w: number = 0) => point(u, v, z + w, random(), 0, density, 0, -1);
    const line = (a: number, b: number, c: number, d: number, width: number) => {
      indices.push(vertex(a - width, b), vertex(c, d), vertex(a + width, b));
    };
    line(x, y, lift(1), y + h, h * 0.034);
    const n = compact ? 4 : 6;
    for (let i = 0; i < n; i++) {
      const s = (i + 0.15) / n;
      const r = 0.38 + s * 0.65;
      const dx = (i % 2 ? -1 : 1) * h * (0.13 + 0.25 * random()) * (1 - 0.65 * s);
      const px = lift(r) + dx,
        py = y + h * r;
      line(lift(r - 0.18), py - 0.18 * h, px, py, h * 0.023);
      const w = h * (0.21 + 0.27 * random()) * (1 - 0.5 * s) * (terrace ? 0.82 : 1);
      const th = h * (0.09 + 0.1 * random());
      const c = vertex(px, py + th * 0.32);
      const steps = terrace ? 16 : compact ? 6 : 9;
      let p = 0;
      for (let k = 0; k <= steps; k++) {
        const a = (circle * k) / steps;
        const b = vertex(
          px + w * cos(a) * (0.56 + random() * 0.55),
          py + th * (0.34 + sin(a) * (0.38 + random() * 0.56)),
          w * random() * 0.39
        );
        if (terrace && h > 0.78 && k % 2 === 1) {
          for (let dab = 0; dab < 5; dab++) {
            const u = px + (random() - 0.5) * w * 2.11,
              v = py + th * (0.03 + 0.77 * random()),
              r = 0.023 + random() * 0.074 * h;
            indices.push(
              vertex(u - r, v - 0.36 * r),
              vertex(u + 0.78 * r, v + r),
              vertex(u + 0.94 * r, v - 0.33 * r)
            );
          }
        }
        if (k) indices.push(c, p, b);
        p = b;
      }
    }
  }
  for (const [x, y, z, h, d] of plant) {
    // Leave the western hall's approach clear for the stone steps.
    if (site === 'temple' && x < -1.56 && z > 0.78 && x > -4.73) continue;
    if (site === 'river' && x > 5.3 && x < 11.9 && z < -11.6 && z > -19.12 && y + h > 3.21) continue;
    sprig(x, y, z, h, d);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('brush', new THREE.Float32BufferAttribute(brush, 3));
  // Near slopes occlude their neighbours. Avoid shading distant rock
  // fragments that would otherwise be repainted by several closer ranges.
  const ordered = new Uint32Array(indices.length);
  let offset = 0;
  for (const { first, end } of batches.sort((a, b) => b.z - a.z)) {
    for (let i = first; i < end; i++) ordered[offset++] = indices[i];
  }
  for (let i = branchesAt; i < indices.length; i++) ordered[offset++] = indices[i];
  geometry.setIndex(new THREE.BufferAttribute(ordered, 1));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = terrace ? '寺前石台' : '云崖';
  mesh.layers.set(2);
  const reflected = new THREE.BufferGeometry();
  for (const [key, value] of Object.entries(geometry.attributes)) {
    reflected.setAttribute(key, value);
  }
  reflected.setIndex(reflection);
  const bank = new THREE.Mesh(reflected, material);
  bank.layers.set(1);
  group.add(mesh, bank);
  return group;
}
