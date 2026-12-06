/**
 * Lettra 4-Act 3D WebGL2 Scene Engine for Lumen Ink
 *
 * Ports JOYCO's MIT-licensed Lettra 3D experience (https://lettra.dev):
 *  - Act I   (journey 0.0) : 3D Maple Tree (hero-tree.glb + 8x7 leaf-clumps.webp), 15 sculpted 3D rocks
 *                            (hero-rocks.glb), 3D heightfield autumn hill, instanced wind-swaying 3D grass,
 *                            fallen leaf litter (litter-atlas.webp), sky elevation shader + hero-clouds-v2.webp
 *                            + procedural cirrus fBm, and multi-depth 3D curved falling leaves (falling-leaf.webp).
 *  - Act II  (journey 1.0) : Camera pans across open cerulean sky with 320 3D wind-gust leaves (gust-leaves.webp)
 *                            and the sculptural curved 3D hero leaf (message-leaf-stem.webp).
 *  - Act III (journey 2.3+): Camera arcs top-down into the 3D Emerald Koi Pond featuring a live GPU ping-pong
 *                            2D wave-equation ripple simulation, cel-shaded Voronoi/noise water caustics
 *                            (voronoi-tiled.webp + water-noise.webp), 5 skeletal-animated 3D Koi fish (koi.glb),
 *                            and 33 spring-bobbing floating blossoms & autumn leaves (pond-flowers.webp).
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  HERO_CAMERA_BASE,
  HERO_ROCK_PLACEMENTS,
  HERO_WORLD_OFFSET,
  LEAF_CLUMP_ATLAS,
  ROCK_KIND_RADIUS,
  TREE_ORIGIN,
  hillHeightAt,
  isInsideHill,
  isInsideTreeSilhouette,
} from './lettra-data';

function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 0x3c6ef35f) >>> 0;
    return s / 0x100000000;
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / Math.max(1e-5, e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function cubicBezierVec3(
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  p3: THREE.Vector3,
  t: number,
  out: THREE.Vector3
): THREE.Vector3 {
  const u = 1 - t;
  const b0 = u * u * u;
  const b1 = 3 * u * u * t;
  const b2 = 3 * u * t * t;
  const b3 = t * t * t;
  return out.set(
    p0.x * b0 + p1.x * b1 + p2.x * b2 + p3.x * b3,
    p0.y * b0 + p1.y * b1 + p2.y * b2 + p3.y * b3,
    p0.z * b0 + p1.z * b1 + p2.z * b2 + p3.z * b3
  );
}

const SUN_DIR = new THREE.Vector3(-0.82, 0.55, 0.38).normalize();

const COMMON_GLSL_WIND = /* glsl */ `
  uniform float uTime;
  uniform float uWindStrength;
  uniform float uWindGust;

  float windWave(vec3 p, float rate, float phase) {
    vec3 dir = normalize(vec3(1.0, 0.0, -0.25));
    float along = dot(p, dir) * 0.32;
    float w1 = sin(uTime * 0.85 * rate - along + phase);
    float w2 = sin(uTime * 0.27 - along * 0.3) * 0.25 + 0.75;
    return (w1 * 0.45 + 0.55) * w2;
  }

  vec3 treeWindOffset(vec3 p) {
    vec3 dir = normalize(vec3(1.0, 0.0, -0.25));
    float h = smoothstep(1.2, 8.0, p.y);
    float strength = uWindStrength + uWindGust * 4.0;
    vec3 sway = dir * (h * h * 0.07 * strength * windWave(p, 1.0, 0.0));
    vec3 gustPush = vec3(h * h * 1.1, -h * 1.1 * 0.15, 0.0) * uWindGust;
    return sway + gustPush;
  }
`;

export interface LettraEngineCallbacks {
  onRippleSound?: () => void;
  onJourney?: (journey: number) => void;
  onReady?: () => void;
}

export interface LettraEngineHandle {
  dispose: () => void;
  syncThemeAndMode: () => void;
}

export function mountLettra3DWorld(
  backCanvas: HTMLCanvasElement,
  frontCanvas: HTMLCanvasElement,
  washiCanvas: HTMLCanvasElement,
  isHome: boolean,
  callbacks: LettraEngineCallbacks = {}
): LettraEngineHandle {
  let disposed = false;
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(obj: T): T => {
    disposables.push(obj);
    return obj;
  };

  let width = window.innerWidth;
  let height = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  const getMode = (): 'sky' | 'washi' =>
    document.documentElement.dataset.scene === 'washi' ? 'washi' : 'sky';
  const getIsDark = (): boolean =>
    document.documentElement.classList.contains('dark') ||
    document.documentElement.dataset.theme === 'dark';

  // =========================================================================
  // 0. Handmade Washi 2D Fallback / Switchable Atmosphere Layer
  // =========================================================================
  const washiCtx = washiCanvas.getContext('2d');
  function drawWashiPaper() {
    if (!washiCtx) return;
    washiCanvas.width = Math.floor(width * dpr);
    washiCanvas.height = Math.floor(height * dpr);
    washiCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const isDark = getIsDark();
    const rand = lcg(20261207);
    washiCtx.fillStyle = isDark ? '#1c1c1e' : '#f7f3ef';
    washiCtx.fillRect(0, 0, width, height);

    const fiberCount = Math.floor((width * height) / 7600);
    for (let i = 0; i < fiberCount; i++) {
      const x0 = rand() * width;
      const y0 = rand() * height;
      const len = 34 + rand() * 96;
      const ang = rand() * Math.PI * 2;
      const bend = (rand() - 0.5) * 34;
      const x2 = x0 + Math.cos(ang) * len;
      const y2 = y0 + Math.sin(ang) * len;
      washiCtx.beginPath();
      washiCtx.moveTo(x0, y0);
      washiCtx.quadraticCurveTo(
        (x0 + x2) * 0.5 + Math.cos(ang + 1.57) * bend,
        (y0 + y2) * 0.5 + Math.sin(ang + 1.57) * bend,
        x2,
        y2
      );
      washiCtx.strokeStyle = isDark
        ? `rgba(255, 250, 240, ${0.02 + rand() * 0.03})`
        : `rgba(182, 169, 150, ${0.08 + rand() * 0.1})`;
      washiCtx.lineWidth = 0.65 + rand() * 0.6;
      washiCtx.stroke();
    }
  }

  // =========================================================================
  // 1. WebGL2 Renderers & Shared Uniforms
  // =========================================================================
  let renderer: THREE.WebGLRenderer | null = null;
  let fgRenderer: THREE.WebGLRenderer | null = null;

  try {
    renderer = new THREE.WebGLRenderer({
      canvas: backCanvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);

    if (isHome) {
      fgRenderer = new THREE.WebGLRenderer({
        canvas: frontCanvas,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
      fgRenderer.outputColorSpace = THREE.SRGBColorSpace;
      fgRenderer.setClearColor(0x000000, 0);
      fgRenderer.setPixelRatio(dpr);
      fgRenderer.setSize(width, height, false);
      frontCanvas.style.display = 'block';
    } else {
      frontCanvas.style.display = 'none';
    }
  } catch {
    drawWashiPaper();
    washiCanvas.style.opacity = '1';
    backCanvas.style.opacity = '0';
    frontCanvas.style.opacity = '0';
    return {
      dispose() {},
      syncThemeAndMode: drawWashiPaper,
    };
  }

  const scene = new THREE.Scene();
  const fgScene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, width / Math.max(1, height), 0.15, 620);

  const uTime = { value: 0 };
  const uWindStrength = { value: 0.64 };
  const uWindGust = { value: 0 };
  const uNightMix = { value: getIsDark() ? 1 : 0 };
  const uPondScrim = { value: 0 };

  // =========================================================================
  // 2. Exact Lettra Fullscreen Sky + Clouds + Procedural Cirrus Shader (71399)
  // =========================================================================
  const texLoader = new THREE.TextureLoader();
  const loadTex = (url: string, srgb = true, repeat = false): THREE.Texture => {
    const t = track(texLoader.load(url));
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    if (repeat) {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
    }
    return t;
  };

  const cloudsTex = loadTex('/lettra/textures/hero-clouds-v2.webp', false, false);
  const uSkyCenter = { value: new THREE.Vector2(0, 0) };
  const uSkyHalf = { value: new THREE.Vector2(1.1, 0.62) };
  const uCamWorldMatrix = { value: new THREE.Matrix4() };
  const uCamInvProj = { value: new THREE.Matrix4() };

  const skyGeom = track(new THREE.PlaneGeometry(2, 2));
  const skyMat = track(
    new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uClouds: { value: cloudsTex },
        uTime,
        uNightMix,
        uPondScrim,
        uSkyCenter,
        uSkyHalf,
        uCamWorldMatrix,
        uCamInvProj,
      },
      vertexShader: /* glsl */ `
        varying vec2 vNdc;
        void main() {
          vNdc = position.xy;
          gl_Position = vec4(position.xy, 0.9999, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec2 vNdc;
        uniform sampler2D uClouds;
        uniform float uTime;
        uniform float uNightMix;
        uniform float uPondScrim;
        uniform vec2 uSkyCenter;
        uniform vec2 uSkyHalf;
        uniform mat4 uCamWorldMatrix;
        uniform mat4 uCamInvProj;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        float fbm(vec2 p) {
          float s = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            s += a * vnoise(p);
            p *= 2.07;
            a *= 0.5;
          }
          return s;
        }

        vec3 skyGradient(float deg) {
          vec3 c0 = vec3(143.0, 187.0, 226.0) / 255.0;
          vec3 c1 = vec3(104.0, 180.0, 248.0) / 255.0;
          vec3 c2 = vec3(55.0, 161.0, 255.0) / 255.0;
          vec3 c3 = vec3(30.0, 148.0, 255.0) / 255.0;
          vec3 c4 = vec3(11.0, 139.0, 254.0) / 255.0;
          vec3 c5 = vec3(2.0, 132.0, 252.0) / 255.0;
          vec3 c6 = vec3(0.0, 116.0, 232.0) / 255.0;
          vec3 c7 = vec3(0.0, 99.0, 210.0) / 255.0;
          vec3 c8 = vec3(0.0, 82.0, 186.0) / 255.0;

          vec3 col = c0;
          col = mix(col, c1, clamp((deg - (-2.0)) / 3.5, 0.0, 1.0));
          col = mix(col, c2, clamp((deg - 1.5) / 3.5, 0.0, 1.0));
          col = mix(col, c3, clamp((deg - 5.0) / 4.0, 0.0, 1.0));
          col = mix(col, c4, clamp((deg - 9.0) / 4.0, 0.0, 1.0));
          col = mix(col, c5, clamp((deg - 13.0) / 6.0, 0.0, 1.0));
          col = mix(col, c6, clamp((deg - 19.0) / 8.0, 0.0, 1.0));
          col = mix(col, c7, clamp((deg - 27.0) / 18.0, 0.0, 1.0));
          col = mix(col, c8, clamp((deg - 45.0) / 45.0, 0.0, 1.0));
          return col;
        }

        void main() {
          vec4 viewRayH = uCamInvProj * vec4(vNdc, -1.0, 1.0);
          vec3 viewDir = normalize(viewRayH.xyz / max(viewRayH.w, 1e-4));
          vec3 worldDir = normalize((uCamWorldMatrix * vec4(viewDir, 0.0)).xyz);

          float elev = asin(clamp(worldDir.y, -1.0, 1.0));
          float deg = elev * 57.2957795;
          vec3 sky = skyGradient(deg);

          // Procedural diagonal cirrus streaks (exact Lettra vector [-0.5227, -0.8525])
          if (worldDir.y > 0.01) {
            vec2 proj = worldDir.xz / (worldDir.y + 0.14);
            vec2 axis = vec2(-0.522687, -0.852524);
            vec2 E = vec2(
              dot(proj, vec2(axis.y, -axis.x)) * 5.6,
              (dot(proj, axis) + uTime * 0.014) * 0.38
            );
            float warp = vnoise(E * 0.35 + 7.3);
            float n = fbm(vec2(E.x + warp * 0.9, E.y)) + vnoise(vec2(E.x * 1.3, E.y * 5.0)) * 0.22;
            float streak = smoothstep(0.66, 0.86, n) * smoothstep(0.03, 0.24, worldDir.y);
            sky = mix(sky, vec3(0.91, 0.945, 1.0), streak * 0.58);
          }

          // Project real painted hero-clouds-v2.webp onto horizon view window
          float fwd = max(-viewDir.z, 1e-4);
          vec2 screenProj = (viewDir.xy / fwd - uSkyCenter) / (uSkyHalf * 2.0) + 0.5;
          vec2 uvMin = vec2(0.14531, 0.08188);
          vec2 uvMax = vec2(0.85469, 0.79146);
          vec2 cloudUv = uvMin + screenProj * (uvMax - uvMin);

          float inBounds = step(0.0, cloudUv.x) * step(cloudUv.x, 1.0) *
                           step(0.0, cloudUv.y) * step(cloudUv.y, 1.0) * step(0.0, -viewDir.z);
          vec2 feather2 = smoothstep(vec2(0.0), vec2(0.045), min(cloudUv, 1.0 - cloudUv));
          float edgeMask = feather2.x * feather2.y * inBounds;

          vec4 cloudSample = texture2D(uClouds, clamp(cloudUv, 0.0, 1.0));
          // hero-clouds-v2.webp stores linear/sRGB painted cumulus clouds
          sky = mix(sky, cloudSample.rgb, cloudSample.a * edgeMask);

          // Night-mode twilight transform if user toggles dark theme
          vec3 nightSky = sky * vec3(0.16, 0.22, 0.38) + vec3(0.02, 0.04, 0.09);
          sky = mix(sky, nightSky, uNightMix);

          // Seamless deep emerald scrim when diving down into Act III Koi Pond
          vec3 pondDeep = mix(vec3(0.055, 0.22, 0.165), vec3(0.025, 0.11, 0.085), uNightMix);
          sky = mix(sky, pondDeep, uPondScrim);

          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    })
  );
  const skyQuad = new THREE.Mesh(skyGeom, skyMat);
  skyQuad.renderOrder = -1000;
  skyQuad.frustumCulled = false;
  scene.add(skyQuad);

  // =========================================================================
  // 3. Act I: 3D Hillside Terrain + Grass + Litter + GLB Tree & Rocks
  // =========================================================================
  const heroGroup = new THREE.Group();
  heroGroup.position.set(HERO_WORLD_OFFSET.x, HERO_WORLD_OFFSET.y, HERO_WORLD_OFFSET.z);
  scene.add(heroGroup);

  if (isHome) {
    // 3A. Exact 3D Heightfield Terrain Mesh (PlaneGeometry 76x76, 179x179)
    const hillGeom = track(new THREE.PlaneGeometry(76, 76, 179, 179));
    hillGeom.rotateX(-Math.PI / 2);
    const posAttr = hillGeom.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      posAttr.setY(i, hillHeightAt(posAttr.getX(i), posAttr.getZ(i)));
    }
    hillGeom.computeVertexNormals();
    const idxAttr = hillGeom.getIndex();
    if (idxAttr) {
      const inside = new Uint8Array(posAttr.count);
      for (let i = 0; i < posAttr.count; i++) {
        inside[i] = isInsideHill(posAttr.getX(i), posAttr.getZ(i)) ? 1 : 0;
      }
      const arr = idxAttr.array;
      const trimmed: number[] = [];
      for (let i = 0; i + 2 < idxAttr.count; i += 3) {
        const a = arr[i];
        const b = arr[i + 1];
        const c = arr[i + 2];
        if (inside[a] || inside[b] || inside[c]) {
          trimmed.push(a, b, c);
        }
      }
      hillGeom.setIndex(trimmed);
    }

    const hillMat = track(
      new THREE.ShaderMaterial({
        uniforms: {
          uSunDir: { value: SUN_DIR },
          uNightMix,
        },
        vertexShader: /* glsl */ `
          varying vec3 vLocalPos;
          varying vec3 vNormalW;
          void main() {
            vLocalPos = position;
            vNormalW = normalize(normal);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          precision highp float;
          varying vec3 vLocalPos;
          varying vec3 vNormalW;
          uniform vec3 uSunDir;
          uniform float uNightMix;

          float hash2(vec2 p) {
            p = fract(p * vec2(123.34, 456.21));
            p += dot(p, p + 45.32);
            return fract(p.x * p.y);
          }

          float gNoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
              mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x),
              f.y
            );
          }

          float gFbm(vec2 p) {
            float v = 0.0;
            float a = 0.52;
            mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
            for (int i = 0; i < 4; i++) {
              v += a * gNoise(p);
              p = rot * p * 2.05;
              a *= 0.5;
            }
            return v;
          }

          vec3 autumnRamp(float t) {
            vec3 c0 = vec3(0.443, 0.188, 0.102); // #71301a
            vec3 c1 = vec3(0.671, 0.255, 0.122); // #ab411f
            vec3 c2 = vec3(0.843, 0.404, 0.200); // #d76733
            vec3 c3 = vec3(0.949, 0.600, 0.310); // #f2994f
            vec3 c4 = vec3(0.918, 0.737, 0.584); // #eabc95
            vec3 r = c0;
            r = mix(r, c1, smoothstep(0.0, 0.3, t));
            r = mix(r, c2, smoothstep(0.3, 0.55, t));
            r = mix(r, c3, smoothstep(0.55, 0.78, t));
            r = mix(r, c4, smoothstep(0.78, 0.95, t));
            return r;
          }

          void main() {
            float ndl = dot(normalize(vNormalW), uSunDir) * 0.5 + 0.5;
            vec2 brushUv = vec2(vLocalPos.x * 0.42 + vLocalPos.z * 0.18, vLocalPos.z * 0.52 - vLocalPos.x * 0.14);
            float warp = gFbm(brushUv * 0.65 + 2.3);
            float tone = gFbm(brushUv * 1.45 + vec2(warp * 1.1, -warp * 0.8));
            float fine = gNoise(brushUv * 5.2 + warp * 2.0) * 0.12;

            float lookup = clamp(tone * 0.66 + fine + ndl * 0.34 - 0.06, 0.05, 1.0);
            vec3 col = autumnRamp(lookup) * mix(0.74, 1.04, ndl);

            // Canopy ground shadow pool around (TREE_ORIGIN + (1.4, -0.8))
            vec2 shadowCenter = vec2(2.0, -0.8);
            float dist = length((vLocalPos.xz - shadowCenter) * vec2(0.8, 1.2));
            float canopyShade = smoothstep(5.4, 2.2, dist);
            col *= mix(1.0, 0.54, canopyShade);

            col = mix(col, col * vec3(0.34, 0.38, 0.52), uNightMix);
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      })
    );
    const hillMesh = new THREE.Mesh(hillGeom, hillMat);
    heroGroup.add(hillMesh);

    // 3B. Instanced 3D Wind-Swaying Autumn Grass Blades on the Hill (14372)
    const grassRand = lcg(4711);
    const blades: { x: number; z: number; h: number; yaw: number; lean: number }[] = [];
    const addClump = (cx: number, cz: number, count: number, hMin: number, hMax: number, rad: number) => {
      for (let i = 0; i < count; i++) {
        const a = grassRand() * Math.PI * 2;
        const r = Math.sqrt(grassRand()) * rad;
        const bx = cx + Math.cos(a) * r;
        const bz = cz + Math.sin(a) * r;
        if (!isInsideHill(bx, bz)) continue;
        blades.push({
          x: bx,
          z: bz,
          h: hMin + (hMax - hMin) * grassRand(),
          yaw: grassRand() * Math.PI,
          lean: 0.14 + grassRand() * 0.32,
        });
      }
    };
    for (let i = 0; i < 160; i++) {
      const a = grassRand() * Math.PI * 2;
      const r = 1.3 + grassRand() * 9.5;
      addClump(Math.cos(a) * r, Math.sin(a) * r, 5, 0.24, 0.48, 0.22);
    }
    for (const rk of HERO_ROCK_PLACEMENTS) {
      const rr = ROCK_KIND_RADIUS[rk.kind] * rk.size;
      for (let k = 0; k < 4; k++) {
        const a = grassRand() * Math.PI * 2;
        addClump(rk.x + Math.cos(a) * rr, rk.z + Math.sin(a) * rr, 8, 0.3, 0.56, 0.24);
      }
    }
    for (let i = 0; i < 28; i++) {
      addClump(-3.2 + grassRand() * 6.8, 6.2 + grassRand() * 4.2, 10, 0.42, 0.78, 0.3);
    }

    const bladeGeom = track(new THREE.PlaneGeometry(0.065, 1, 1, 4));
    bladeGeom.translate(0, 0.5, 0);
    const bPos = bladeGeom.attributes.position;
    for (let i = 0; i < bPos.count; i++) {
      const taper = 1 - Math.pow(clamp(bPos.getY(i), 0, 1), 1.35);
      bPos.setX(i, bPos.getX(i) * Math.max(0.08, taper));
    }
    const instData = new Float32Array(blades.length * 4);
    const instMeta = new Float32Array(blades.length * 3);
    blades.forEach((b, idx) => {
      instData.set([b.x, hillHeightAt(b.x, b.z) - 0.04, b.z, b.h], idx * 4);
      instMeta.set([b.yaw, b.lean, grassRand()], idx * 3);
    });
    bladeGeom.setAttribute('aBladePos', new THREE.InstancedBufferAttribute(instData, 4));
    bladeGeom.setAttribute('aBladeMeta', new THREE.InstancedBufferAttribute(instMeta, 3));

    const grassMat = track(
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: {
          uTime,
          uWindStrength,
          uWindGust,
          uNightMix,
        },
        vertexShader: /* glsl */ `
          attribute vec4 aBladePos;
          attribute vec3 aBladeMeta;
          varying float vY;
          varying float vSeed;
          ${COMMON_GLSL_WIND}
          void main() {
            vY = clamp(position.y, 0.0, 1.0);
            vSeed = aBladeMeta.z;
            float yaw = aBladeMeta.x;
            float lean = aBladeMeta.y;
            float h = aBladePos.w;

            vec3 local = vec3(position.x, position.y * h, 0.0);
            float cy = cos(yaw), sy = sin(yaw);
            vec3 rotated = vec3(local.x * cy, local.y, local.x * sy);

            float gust = (uWindStrength + uWindGust * 2.8) * windWave(aBladePos.xyz, 1.5, vSeed * 6.28);
            float bend = (lean + gust * 0.38) * vY * vY * h;
            rotated.x += bend * 0.92;
            rotated.z -= bend * 0.25;
            rotated.y -= bend * bend * 0.18;

            vec3 worldP = aBladePos.xyz + rotated;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(worldP, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          precision highp float;
          varying float vY;
          varying float vSeed;
          uniform float uNightMix;
          void main() {
            vec3 rootCol = vec3(0.420, 0.141, 0.063); // #6b2410
            vec3 bodyCol = mix(vec3(0.753, 0.439, 0.173), vec3(0.769, 0.314, 0.165), step(0.6, vSeed));
            vec3 tipCol  = vec3(0.941, 0.722, 0.384); // #f0b862
            vec3 col = mix(rootCol, bodyCol, smoothstep(0.0, 0.52, vY));
            col = mix(col, tipCol, smoothstep(0.48, 1.0, vY));
            col = mix(col, col * vec3(0.35, 0.4, 0.55), uNightMix);
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      })
    );
    const grassMesh = new THREE.InstancedMesh(bladeGeom, grassMat, blades.length);
    grassMesh.frustumCulled = false;
    heroGroup.add(grassMesh);

    // 3C. Fallen Hillside Leaf Litter (/lettra/textures/litter-atlas.webp)
    const litterTex = loadTex('/lettra/textures/litter-atlas.webp', true, false);
    const litterRand = lcg(8821);
    const litterCount = 220;
    const litterGeom = track(new THREE.PlaneGeometry(0.42, 0.42, 2, 2));
    litterGeom.rotateX(-Math.PI / 2);
    const litterCells = new Float32Array(litterCount * 2);
    for (let i = 0; i < litterCount; i++) {
      const cellIdx = Math.floor(litterRand() * 6);
      litterCells.set([cellIdx % 3, Math.floor(cellIdx / 3)], i * 2);
    }
    litterGeom.setAttribute('aCell', new THREE.InstancedBufferAttribute(litterCells, 2));
    const litterMat = track(
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        transparent: true,
        uniforms: {
          uMap: { value: litterTex },
          uNightMix,
        },
        vertexShader: /* glsl */ `
          attribute vec2 aCell;
          varying vec2 vUv;
          varying vec2 vCell;
          void main() {
            vUv = uv;
            vCell = aCell;
            vec3 p = position;
            p.y += (p.x * p.x) * 0.25;
            gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          precision highp float;
          varying vec2 vUv;
          varying vec2 vCell;
          uniform sampler2D uMap;
          uniform float uNightMix;
          void main() {
            vec2 uv = (vUv + vCell) / vec2(3.0, 2.0);
            vec4 tex = texture2D(uMap, uv);
            if (tex.a < 0.45) discard;
            vec3 col = mix(tex.rgb, tex.rgb * vec3(0.35, 0.4, 0.55), uNightMix);
            gl_FragColor = vec4(col, tex.a);
          }
        `,
      })
    );
    const litterMesh = new THREE.InstancedMesh(litterGeom, litterMat, litterCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < litterCount; i++) {
      const a = litterRand() * Math.PI * 2;
      const r = 0.8 + Math.pow(litterRand(), 0.75) * 9.8;
      const lx = TREE_ORIGIN.x + Math.cos(a) * r;
      const lz = TREE_ORIGIN.z + Math.sin(a) * r + 1.2;
      const ly = hillHeightAt(lx, lz) + 0.045;
      dummy.position.set(lx, ly, lz);
      dummy.rotation.set((litterRand() - 0.5) * 0.3, litterRand() * Math.PI * 2, (litterRand() - 0.5) * 0.3);
      dummy.scale.setScalar(0.7 + litterRand() * 0.85);
      dummy.updateMatrix();
      litterMesh.setMatrixAt(i, dummy.matrix);
    }
    litterMesh.instanceMatrix.needsUpdate = true;
    heroGroup.add(litterMesh);

    // 3D. Load Real 3D Draco GLB Models: hero-tree.glb + leaf-clumps.webp & hero-rocks.glb
    const dracoLoader = track(new DRACOLoader());
    dracoLoader.setDecoderPath('/lettra/draco/');
    const gltfLoader = new GLTFLoader();
    gltfLoader.setDRACOLoader(dracoLoader);

    const leafClumpsTex = loadTex('/lettra/textures/leaf-clumps.webp', true, false);

    Promise.all([
      gltfLoader.loadAsync('/lettra/models/hero-tree.glb'),
      gltfLoader.loadAsync('/lettra/models/hero-rocks.glb'),
    ])
      .then(([treeGltf, rocksGltf]) => {
        if (disposed) return;

        // --- Assemble Hero Rocks (15 exact Lettra placements) ---
        rocksGltf.scene.updateMatrixWorld(true);
        const rockDefs = new Map<
          string,
          { geometry: THREE.BufferGeometry; map: THREE.Texture | null; normHeight: number }
        >();

        rocksGltf.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            const box = new THREE.Box3().setFromObject(obj);
            const sz = box.getSize(new THREE.Vector3());
            const maxDim = Math.max(sz.x, sz.y, sz.z, 1e-4);
            const g = track(obj.geometry.clone());
            g.applyMatrix4(obj.matrixWorld);
            g.translate(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
            g.scale(1 / maxDim, 1 / maxDim, 1 / maxDim);
            const stdMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
            const albedo = (stdMat as THREE.MeshStandardMaterial)?.map ?? null;
            if (albedo) {
              albedo.colorSpace = THREE.SRGBColorSpace;
              track(albedo);
            }
            rockDefs.set(obj.name, { geometry: g, map: albedo, normHeight: sz.y / maxDim });
          }
        });

        for (const rp of HERO_ROCK_PLACEMENTS) {
          const def = rockDefs.get(rp.kind);
          if (!def) continue;
          const rMat = track(
            new THREE.ShaderMaterial({
              uniforms: {
                uMap: { value: def.map },
                uHasMap: { value: def.map ? 1 : 0 },
                uSunDir: { value: SUN_DIR },
                uNightMix,
              },
              vertexShader: /* glsl */ `
                varying vec2 vUv;
                varying vec3 vNormalW;
                varying float vLocalY;
                void main() {
                  vUv = uv;
                  vLocalY = position.y;
                  vNormalW = normalize(mat3(modelMatrix) * normal);
                  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
              `,
              fragmentShader: /* glsl */ `
                precision highp float;
                varying vec2 vUv;
                varying vec3 vNormalW;
                varying float vLocalY;
                uniform sampler2D uMap;
                uniform float uHasMap;
                uniform vec3 uSunDir;
                uniform float uNightMix;
                void main() {
                  vec3 base = uHasMap > 0.5 ? texture2D(uMap, vUv).rgb : vec3(0.62, 0.54, 0.48);
                  base *= vec3(0.86, 0.72, 0.60);
                  float ndl = dot(normalize(vNormalW), uSunDir) * 0.5 + 0.5;
                  float ao = smoothstep(-0.08, 0.55, vLocalY) * 0.32 + 0.68;
                  vec3 col = base * mix(0.55, 1.08, smoothstep(0.25, 0.85, ndl)) * ao;
                  col = mix(col, col * vec3(0.36, 0.42, 0.58), uNightMix);
                  gl_FragColor = vec4(col, 1.0);
                }
              `,
            })
          );
          const rMesh = new THREE.Mesh(def.geometry, rMat);
          const groundY = hillHeightAt(rp.x, rp.z) - rp.sink * rp.size * def.normHeight * 0.65;
          rMesh.position.set(rp.x, groundY, rp.z);
          rMesh.rotation.y = rp.yaw;
          rMesh.scale.setScalar(rp.size);
          heroGroup.add(rMesh);
        }

        // --- Assemble Hero Maple Tree (bark mesh + 8x7 leaf-clumps.webp billboard crown) ---
        let barkMesh: THREE.Mesh | null = null;
        let canopySource: THREE.Object3D | null = null;
        treeGltf.scene.traverse((obj) => {
          if (!barkMesh && obj instanceof THREE.Mesh && obj.name.includes('bark')) {
            barkMesh = obj;
          } else if (!canopySource && obj.name.includes('canopy')) {
            canopySource = obj;
          }
        });

        const treeHolder = new THREE.Group();
        treeHolder.position.set(
          TREE_ORIGIN.x,
          hillHeightAt(TREE_ORIGIN.x, TREE_ORIGIN.z) - 0.36,
          TREE_ORIGIN.z
        );
        treeHolder.scale.setScalar(0.8);

        if (barkMesh) {
          const bMesh = barkMesh as THREE.Mesh;
          const bGeom = track(bMesh.geometry.clone());
          bGeom.rotateY(Math.PI);
          const origMat = Array.isArray(bMesh.material) ? bMesh.material[0] : bMesh.material;
          const barkTex = (origMat as THREE.MeshStandardMaterial)?.map ?? null;
          if (barkTex) {
            barkTex.colorSpace = THREE.SRGBColorSpace;
            track(barkTex);
          }

          const barkShader = track(
            new THREE.ShaderMaterial({
              side: THREE.DoubleSide,
              uniforms: {
                uMap: { value: barkTex },
                uHasMap: { value: barkTex ? 1 : 0 },
                uSunDir: { value: SUN_DIR },
                uTime,
                uWindStrength,
                uWindGust,
                uNightMix,
              },
              vertexShader: /* glsl */ `
                varying vec2 vUv;
                varying vec3 vNormalW;
                varying vec3 vPosL;
                ${COMMON_GLSL_WIND}
                void main() {
                  vUv = uv;
                  vPosL = position;
                  vec3 swayed = position + treeWindOffset(position);
                  vNormalW = normalize(mat3(modelMatrix) * normal);
                  gl_Position = projectionMatrix * modelViewMatrix * vec4(swayed, 1.0);
                }
              `,
              fragmentShader: /* glsl */ `
                precision highp float;
                varying vec2 vUv;
                varying vec3 vNormalW;
                varying vec3 vPosL;
                uniform sampler2D uMap;
                uniform float uHasMap;
                uniform vec3 uSunDir;
                uniform float uNightMix;
                void main() {
                  vec3 raw = uHasMap > 0.5 ? texture2D(uMap, vUv).rgb : vec3(0.427, 0.216, 0.122);
                  raw.g = min(raw.g, raw.r * 0.92);
                  float lum = dot(raw, vec3(0.299, 0.587, 0.114));
                  vec3 shadowC = vec3(0.290, 0.125, 0.055); // #4a200e
                  vec3 baseC   = vec3(0.427, 0.216, 0.122); // #6d371f
                  vec3 litC    = vec3(0.655, 0.345, 0.180); // #a7582e
                  vec3 dappleC = vec3(0.933, 0.667, 0.451); // #eeaa73

                  vec3 mapped = mix(mix(shadowC, baseC, smoothstep(0.12, 0.3, lum)), litC, smoothstep(0.3, 0.55, lum));
                  vec3 base = mix(raw, mapped, 0.6);
                  float ndl = dot(normalize(vNormalW), uSunDir) * 0.5 + 0.5;
                  float shade = mix(0.62, 1.18, smoothstep(0.3, 0.75, ndl));
                  float dapple = smoothstep(0.4, 0.7, sin(vPosL.x * 2.6) * cos(vPosL.y * 2.4)) * smoothstep(0.55, 0.75, ndl);
                  vec3 col = mix(base * shade, dappleC, dapple * 0.48);
                  col = mix(col, col * vec3(0.34, 0.38, 0.54), uNightMix);
                  gl_FragColor = vec4(col, 1.0);
                }
              `,
            })
          );
          treeHolder.add(new THREE.Mesh(bGeom, barkShader));
        }

        if (canopySource && (canopySource as THREE.Mesh).geometry) {
          const cAttr = (canopySource as THREE.Mesh).geometry.getAttribute('position');
          const yAxis = new THREE.Vector3(0, 1, 0);
          const rawPts: THREE.Vector3[] = [];
          for (let i = 0; i < cAttr.count; i++) {
            rawPts.push(new THREE.Vector3().fromBufferAttribute(cAttr, i).applyAxisAngle(yAxis, Math.PI));
          }
          const minV = rawPts.reduce((acc, p) => acc.min(p), rawPts[0].clone());
          const maxV = rawPts.reduce((acc, p) => acc.max(p), rawPts[0].clone());
          const center = minV.clone().add(maxV).multiplyScalar(0.5);
          const halfExt = maxV.clone().sub(minV).multiplyScalar(0.5);

          const rand = lcg(9);
          const shuffled = [...rawPts].sort(() => rand() - 0.5);
          const grid = new Map<string, THREE.Vector3[]>();
          const cellOf = (p: THREE.Vector3): [number, number, number] => [
            Math.floor(p.x / 0.55),
            Math.floor(p.y / 0.55),
            Math.floor(p.z / 0.55),
          ];
          const tooClose = (p: THREE.Vector3): boolean => {
            const [cx, cy, cz] = cellOf(p);
            for (let dx = -1; dx <= 1; dx++) {
              for (let dy = -1; dy <= 1; dy++) {
                for (let dz = -1; dz <= 1; dz++) {
                  const list = grid.get(`${cx + dx},${cy + dy},${cz + dz}`);
                  if (list?.some((q) => q.distanceTo(p) < 0.55)) return true;
                }
              }
            }
            return false;
          };

          const sizeRanges = {
            round: { min: 1.5, max: 2.3 },
            airy: { min: 1.3, max: 2.0 },
          };
          const toneScale: Record<0 | 1 | 2, { round: number; airy: number }> = {
            0: { round: 1, airy: 1 },
            1: { round: 1, airy: 1 },
            2: { round: 0.55, airy: 0.75 },
          };

          interface ClumpInstance {
            position: THREE.Vector3;
            size: number;
            cell: [number, number];
            roll: number;
            light: number;
          }
          const clumps: ClumpInstance[] = [];

          for (const p of shuffled) {
            if (!isInsideTreeSilhouette(p.x, p.y, 8.6) || tooClose(p)) continue;
            const key = cellOf(p).join(',');
            const arr = grid.get(key) ?? [];
            arr.push(p);
            grid.set(key, arr);

            const rel = p.clone().sub(center);
            const normDist = Math.min(
              1,
              new THREE.Vector3(rel.x / halfExt.x, rel.y / halfExt.y, rel.z / halfExt.z).length()
            );
            const light =
              (0.5 * rel.clone().normalize().dot(SUN_DIR) + 0.5) * 0.7 +
              0.2 * normDist +
              0.1 * Math.max(0, rel.z / halfExt.z) +
              (rand() - 0.5) * 0.16;
            const tone: 0 | 1 | 2 = light < 0.5 ? 0 : light < 0.82 ? 1 : 2;
            const shape: 'round' | 'airy' = normDist > 0.75 && rand() < 0.7 ? 'airy' : 'round';
            const candidates = LEAF_CLUMP_ATLAS.sprites.filter(
              (sp) => sp.tone === tone && sp.shape === shape
            );
            const chosen = candidates[Math.floor(rand() * candidates.length)] ?? LEAF_CLUMP_ATLAS.sprites[0];
            const sr = sizeRanges[shape];
            const zFactor = clamp(rel.z / halfExt.z, -1, 1);
            clumps.push({
              position: p,
              size: (sr.min + (sr.max - sr.min) * rand()) * toneScale[tone][shape] * (1 - 0.18 * zFactor),
              cell: chosen.cell,
              roll: (rand() - 0.5) * 0.9,
              light,
            });
          }

          clumps.sort((a, b) => a.position.z - b.position.z);

          const placementBuf = new Float32Array(clumps.length * 4);
          const lookBuf = new Float32Array(clumps.length * 4);
          clumps.forEach((c, idx) => {
            placementBuf.set([c.position.x, c.position.y, c.position.z, c.size], idx * 4);
            lookBuf.set([c.cell[0], c.cell[1], c.roll, c.light], idx * 4);
          });

          const clumpGeom = track(new THREE.PlaneGeometry(1, 1));
          clumpGeom.setAttribute('clumpPlacement', new THREE.InstancedBufferAttribute(placementBuf, 4));
          clumpGeom.setAttribute('clumpLook', new THREE.InstancedBufferAttribute(lookBuf, 4));

          const clumpMat = track(
            new THREE.ShaderMaterial({
              side: THREE.DoubleSide,
              transparent: true,
              depthWrite: true,
              uniforms: {
                uAtlas: { value: leafClumpsTex },
                uTime,
                uWindStrength,
                uWindGust,
                uNightMix,
              },
              vertexShader: /* glsl */ `
                attribute vec4 clumpPlacement;
                attribute vec4 clumpLook;
                varying vec2 vUv;
                varying vec2 vCell;
                varying float vLight;
                ${COMMON_GLSL_WIND}
                void main() {
                  vUv = uv;
                  vCell = clumpLook.xy;
                  vLight = clumpLook.w;

                  float idHash = fract(sin(float(gl_InstanceID) * 12.9898) * 43758.5453);
                  float flutter = windWave(clumpPlacement.xyz, 2.2, idHash * 5.6) * (uWindStrength + uWindGust * 2.0);
                  vec3 centerPos = clumpPlacement.xyz + treeWindOffset(clumpPlacement.xyz) + normalize(vec3(1.0, 0.0, -0.25)) * (flutter * 0.035);

                  float roll = clumpLook.z - flutter * 0.055;
                  float cr = cos(roll), sr = sin(roll);
                  vec2 quad = vec2(
                    position.x * cr - position.y * sr,
                    position.x * sr + position.y * cr
                  ) * (clumpPlacement.w * 0.8);

                  vec4 viewCenter = modelViewMatrix * vec4(centerPos, 1.0);
                  float dist = length(viewCenter.xyz);
                  float pushForward = max(dist - 0.9, 0.1) / max(dist, 0.001);
                  vec3 billboardView = viewCenter.xyz * pushForward + vec3(quad * pushForward, 0.0);
                  gl_Position = projectionMatrix * vec4(billboardView, 1.0);
                }
              `,
              fragmentShader: /* glsl */ `
                precision highp float;
                varying vec2 vUv;
                varying vec2 vCell;
                varying float vLight;
                uniform sampler2D uAtlas;
                uniform float uNightMix;
                void main() {
                  vec2 cellCoord = vec2(vCell.x, 6.0 - vCell.y);
                  vec2 uv = (vUv + cellCoord) / vec2(8.0, 7.0);
                  vec4 tex = texture2D(uAtlas, uv);
                  if (tex.a < 0.34) discard;
                  vec3 col = tex.rgb;
                  col.g = min(col.g, col.r * 0.92);
                  col *= mix(0.86, 1.08, clamp(vLight, 0.0, 1.0));
                  col = mix(col, col * vec3(0.36, 0.38, 0.54), uNightMix);
                  gl_FragColor = vec4(col, tex.a);
                }
              `,
            })
          );

          const crownMesh = new THREE.InstancedMesh(clumpGeom, clumpMat, clumps.length);
          crownMesh.frustumCulled = false;
          treeHolder.add(crownMesh);
        }

        heroGroup.add(treeHolder);
        callbacks.onReady?.();
      })
      .catch(() => {
        callbacks.onReady?.();
      });
  }

  // =========================================================================
  // 4. Multi-Depth 3D Curved Falling Leaves (/lettra/textures/falling-leaf.webp)
  //    + Act II 320 Gust Leaves (/lettra/textures/gust-leaves.webp)
  //    + Act II Giant Curved Message Leaf (/lettra/textures/message-leaf-stem.webp)
  // =========================================================================
  const fallingLeafTex = loadTex('/lettra/textures/falling-leaf.webp', true, false);
  const curvedLeafGeom = track(new THREE.PlaneGeometry(0.52, 1.0, 6, 12));
  const clPos = curvedLeafGeom.attributes.position;
  for (let i = 0; i < clPos.count; i++) {
    const x = clPos.getX(i);
    const y = clPos.getY(i);
    clPos.setZ(i, x * x * 0.42 + Math.sin(y * 3.1) * 0.07);
  }
  curvedLeafGeom.computeVertexNormals();

  const fallingLeafMat = track(
    new THREE.MeshBasicMaterial({
      map: fallingLeafTex,
      side: THREE.DoubleSide,
      transparent: true,
      alphaTest: 0.38,
    })
  );

  interface TumblingLeaf {
    mesh: THREE.Mesh;
    fg: boolean;
    offset: THREE.Vector3;
    vel: THREE.Vector3;
    rot: THREE.Vector3;
    vRot: THREE.Vector3;
    phase: number;
    spanX: number;
    spanY: number;
  }
  const tumblingLeaves: TumblingLeaf[] = [];
  const leafRand = lcg(99173);
  const bgLeafCount = isHome ? 46 : 22;
  const fgLeafCount = isHome ? 4 : 0;

  for (let i = 0; i < bgLeafCount + fgLeafCount; i++) {
    const isFg = i >= bgLeafCount;
    const mesh = new THREE.Mesh(curvedLeafGeom, fallingLeafMat);
    const depth = isFg ? 2.4 + leafRand() * 1.4 : 4.2 + leafRand() * 13.5;
    const scale = isFg ? 0.56 + leafRand() * 0.24 : 0.36 + leafRand() * 0.34;
    mesh.scale.setScalar(scale);

    const spanY = Math.tan((42 * Math.PI) / 360) * depth * 1.25;
    const spanX = spanY * (width / Math.max(1, height)) * 1.25;

    const tl: TumblingLeaf = {
      mesh,
      fg: isFg,
      offset: new THREE.Vector3(
        (leafRand() * 2 - 1) * spanX,
        (leafRand() * 2 - 1) * spanY,
        -depth
      ),
      vel: new THREE.Vector3(0.85 + leafRand() * 1.15, -(0.55 + leafRand() * 0.85), 0),
      rot: new THREE.Vector3(leafRand() * 6.28, leafRand() * 6.28, leafRand() * 6.28),
      vRot: new THREE.Vector3(
        (0.7 + leafRand() * 1.3) * (leafRand() > 0.5 ? 1 : -1),
        (0.6 + leafRand() * 1.2) * (leafRand() > 0.5 ? 1 : -1),
        (0.4 + leafRand() * 1.0) * (leafRand() > 0.5 ? 1 : -1)
      ),
      phase: leafRand() * Math.PI * 2,
      spanX,
      spanY,
    };

    if (isFg) fgScene.add(mesh);
    else scene.add(mesh);
    tumblingLeaves.push(tl);
  }

  // Act II: 320 Wind-Gust Leaves (/lettra/textures/gust-leaves.webp 3x2 atlas)
  let gustMesh: THREE.InstancedMesh | null = null;
  const uGustAirborne = { value: 0 };
  let messageLeafMesh: THREE.Mesh | null = null;

  if (isHome) {
    const gustTex = loadTex('/lettra/textures/gust-leaves.webp', true, false);
    const gustCount = 240;
    const gustGeom = track(new THREE.PlaneGeometry(0.46, 1.0, 4, 8));
    const gSeeds = new Float32Array(gustCount * 4);
    const gRand = lcg(75428);
    for (let i = 0; i < gustCount; i++) {
      gSeeds.set([gRand(), gRand(), gRand(), Math.floor(gRand() * 6)], i * 4);
    }
    gustGeom.setAttribute('aGust', new THREE.InstancedBufferAttribute(gSeeds, 4));

    const gustMat = track(
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        transparent: true,
        uniforms: {
          uMap: { value: gustTex },
          uTime,
          uAirborne: uGustAirborne,
          uNightMix,
        },
        vertexShader: /* glsl */ `
          attribute vec4 aGust;
          varying vec2 vUv;
          varying float vCell;
          varying float vVis;
          uniform float uTime;
          uniform float uAirborne;

          vec3 rotXYZ(vec3 p, vec3 r) {
            float cx = cos(r.x), sx = sin(r.x);
            float cy = cos(r.y), sy = sin(r.y);
            float cz = cos(r.z), sz = sin(r.z);
            vec3 p1 = vec3(p.x, p.y * cx - p.z * sx, p.y * sx + p.z * cx);
            vec3 p2 = vec3(p1.x * cy + p1.z * sy, p1.y, -p1.x * sy + p1.z * cy);
            return vec3(p2.x * cz - p2.y * sz, p2.x * sz + p2.y * cz, p2.z);
          }

          void main() {
            vUv = uv;
            vCell = aGust.w;

            float dist = mix(2.2, 18.0, pow(aGust.x, 1.25));
            float startT = pow(aGust.y, 1.15) * 0.72;
            float spanT = mix(0.36, 0.20, smoothstep(18.0, 2.2, dist));
            float b = clamp((uAirborne - startT) / spanT, 0.0, 1.0);
            float alive = step(0.001, b) * step(b, 0.999);
            vVis = alive;

            float spanX = dist * 0.92;
            float x = mix(-spanX * 1.25, spanX * 1.25, b);
            float y = (aGust.z - 0.5) * dist * 0.82 + sin(b * 3.14159) * dist * 0.11;
            float z = -dist;

            vec3 local = position * (mix(0.28, 0.52, aGust.z) * alive);
            local.z += local.x * local.x * 0.35 + sin(local.y * 3.0 + uTime * 2.2) * 0.05;

            vec3 angles = vec3(
              aGust.y * 6.28 + b * 14.0,
              aGust.z * 6.28 + uTime * 0.8,
              sin(uTime + aGust.x * 6.28) * 0.4 + b * 2.0
            );
            vec3 viewPos = vec3(x, y, z) + rotXYZ(local, angles);
            gl_Position = projectionMatrix * vec4(viewPos, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          precision highp float;
          varying vec2 vUv;
          varying float vCell;
          varying float vVis;
          uniform sampler2D uMap;
          uniform float uNightMix;
          void main() {
            if (vVis < 0.5) discard;
            float colIdx = mod(vCell, 3.0);
            float rowIdx = floor(vCell / 3.0);
            vec2 uv = (vUv + vec2(colIdx, rowIdx)) / vec2(3.0, 2.0);
            vec4 tex = texture2D(uMap, uv);
            if (tex.a < 0.45) discard;
            vec3 col = mix(tex.rgb, tex.rgb * vec3(0.4, 0.45, 0.62), uNightMix);
            gl_FragColor = vec4(col, tex.a);
          }
        `,
      })
    );
    gustMesh = new THREE.InstancedMesh(gustGeom, gustMat, gustCount);
    gustMesh.frustumCulled = false;
    scene.add(gustMesh);

    // Act II -> Act III: Giant Sculptural Curved 3D Leaf (/lettra/textures/message-leaf-stem.webp)
    // Follows Lettra module 28199 & 99189: sweeps in from left at 0.36..0.68, hovers in slow-motion
    // beside "From every angle.", then tumbles 2.5x down onto the Koi Pond water over 0.82..1.50!
    const msgLeafTex = loadTex('/lettra/textures/message-leaf-stem.webp', true, false);
    const msgGeom = track(new THREE.PlaneGeometry(2.35, 2.75, 24, 36));
    const mPos = msgGeom.attributes.position;
    for (let i = 0; i < mPos.count; i++) {
      const x = mPos.getX(i);
      const y = mPos.getY(i);
      const curl = Math.sin(y * 1.55 + x * 0.9) * (Math.abs(x) * 0.45 + 0.08);
      mPos.setZ(i, curl + x * x * 0.14 - y * 0.03);
    }
    msgGeom.computeVertexNormals();
    const msgMat = track(
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        transparent: true,
        uniforms: {
          uMap: { value: msgLeafTex },
          uSunDir: { value: SUN_DIR },
          uNightMix,
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vNormalW;
          void main() {
            vUv = uv;
            vNormalW = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          precision highp float;
          varying vec2 vUv;
          varying vec3 vNormalW;
          uniform sampler2D uMap;
          uniform vec3 uSunDir;
          uniform float uNightMix;
          void main() {
            vec4 tex = texture2D(uMap, vUv);
            if (tex.a < 0.28) discard;
            vec3 normalW = gl_FrontFacing ? normalize(vNormalW) : -normalize(vNormalW);
            float ndl = smoothstep(-0.2, 0.8, dot(normalW, uSunDir));
            float luma = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
            vec3 warmLeaf = mix(vec3(luma), tex.rgb, 0.52) * vec3(0.92, 0.72, 0.56);
            vec3 col = mix(tex.rgb, warmLeaf, 0.32) * mix(0.84, 1.08, ndl);
            col = mix(col, col * vec3(0.42, 0.48, 0.64), uNightMix);
            gl_FragColor = vec4(col, tex.a);
          }
        `,
      })
    );
    messageLeafMesh = new THREE.Mesh(msgGeom, msgMat);
    messageLeafMesh.frustumCulled = false;
    messageLeafMesh.renderOrder = 7;
  }

  // =========================================================================
  // 5. Act III: 3D Emerald Koi Pond + GPU 2D Wave Ripple Simulation + 5 3D Koi
  // =========================================================================
  const pondGroup = new THREE.Group();
  pondGroup.rotation.x = -Math.PI / 2; // Local XY plane lies horizontally in World XZ!
  scene.add(pondGroup);

  const POND_DOMAIN = 26.0;
  const RIPPLE_RES = 256;

  // Ping-pong 2D wave simulation render targets (R = current height, G = previous height)
  const rtOpts: THREE.RenderTargetOptions = {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    depthBuffer: false,
    stencilBuffer: false,
  };
  let waveRTs = [
    track(new THREE.WebGLRenderTarget(RIPPLE_RES, RIPPLE_RES, rtOpts)),
    track(new THREE.WebGLRenderTarget(RIPPLE_RES, RIPPLE_RES, rtOpts)),
  ];
  let waveIdx = 0;

  const uFingerPrev = { value: new THREE.Vector2(10, 10) };
  const uFingerCurr = { value: new THREE.Vector2(10, 10) };
  const uFingerStrength = { value: 0 };
  const uDropImpulse = { value: new THREE.Vector4(10, 10, 0, 0.025) }; // xy = uv, z = strength, w = radius
  const uKoiWakes = Array.from({ length: 5 }, () => new THREE.Vector4(10, 10, 0, 0.02));

  const waveSimScene = new THREE.Scene();
  const waveSimCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const waveSimMat = track(
    new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uPrevTex: { value: waveRTs[0].texture },
        uTexel: { value: 1 / RIPPLE_RES },
        uFingerPrev,
        uFingerCurr,
        uFingerStrength,
        uDrop: uDropImpulse,
        uKoi0: { value: uKoiWakes[0] },
        uKoi1: { value: uKoiWakes[1] },
        uKoi2: { value: uKoiWakes[2] },
        uKoi3: { value: uKoiWakes[3] },
        uKoi4: { value: uKoiWakes[4] },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec2 vUv;
        uniform sampler2D uPrevTex;
        uniform float uTexel;
        uniform vec2 uFingerPrev;
        uniform vec2 uFingerCurr;
        uniform float uFingerStrength;
        uniform vec4 uDrop;
        uniform vec4 uKoi0;
        uniform vec4 uKoi1;
        uniform vec4 uKoi2;
        uniform vec4 uKoi3;
        uniform vec4 uKoi4;

        float segGaussian(vec2 uv, vec2 a, vec2 b, float rad) {
          vec2 pa = uv - a;
          vec2 ba = b - a;
          float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-8), 0.0, 1.0);
          float d = length(pa - ba * h) / max(rad, uTexel * 2.0);
          float d2 = d * d;
          return exp(-d2 * 2.0) - exp(-d2 * 0.5) * 0.25;
        }

        float koiImpulse(vec2 uv, vec4 kw) {
          if (kw.z <= 0.0001) return 0.0;
          float d = length(uv - kw.xy) / max(kw.w, uTexel * 2.0);
          return kw.z * exp(-d * d * 1.8);
        }

        void main() {
          vec4 cur = texture2D(uPrevTex, vUv);
          float n = texture2D(uPrevTex, vUv + vec2(0.0, uTexel)).r;
          float s = texture2D(uPrevTex, vUv - vec2(0.0, uTexel)).r;
          float e = texture2D(uPrevTex, vUv + vec2(uTexel, 0.0)).r;
          float w = texture2D(uPrevTex, vUv - vec2(uTexel, 0.0)).r;
          float ne = texture2D(uPrevTex, vUv + vec2(uTexel, uTexel)).r;
          float nw = texture2D(uPrevTex, vUv + vec2(-uTexel, uTexel)).r;
          float se = texture2D(uPrevTex, vUv + vec2(uTexel, -uTexel)).r;
          float sw = texture2D(uPrevTex, vUv + vec2(-uTexel, -uTexel)).r;

          float lap = ((n + s + e + w) * 4.0 + (ne + nw + se + sw) - cur.r * 20.0) / 6.0;
          vec2 borderDist = min(vUv, 1.0 - vUv);
          float edgeAbsorb = mix(0.82, 1.0, smoothstep(0.0, 0.06, min(borderDist.x, borderDist.y)));

          float nextH = (cur.r * 2.0 - cur.g + lap * 0.48) * 0.962 * edgeAbsorb;

          if (uFingerStrength > 0.0001) {
            nextH -= uFingerStrength * segGaussian(vUv, uFingerPrev, uFingerCurr, 0.012);
          }
          if (uDrop.z > 0.0001) {
            float dr = length(vUv - uDrop.xy) / max(uDrop.w, uTexel * 3.0);
            nextH -= uDrop.z * cos(dr * 3.14159) * exp(-dr * dr);
          }

          nextH -= koiImpulse(vUv, uKoi0);
          nextH -= koiImpulse(vUv, uKoi1);
          nextH -= koiImpulse(vUv, uKoi2);
          nextH -= koiImpulse(vUv, uKoi3);
          nextH -= koiImpulse(vUv, uKoi4);

          nextH = clamp(nextH, -1.5, 1.5);
          gl_FragColor = vec4(nextH, cur.r, 0.0, 1.0);
        }
      `,
    })
  );
  waveSimScene.add(new THREE.Mesh(track(new THREE.PlaneGeometry(2, 2)), waveSimMat));

  interface KoiAgent {
    holder: THREE.Group;
    shadow: THREE.Mesh;
    mixer: THREE.AnimationMixer;
    spineBones: THREE.Object3D[];
    baseQuats: THREE.Quaternion[];
    x: number;
    y: number;
    heading: number;
    tx: number;
    ty: number;
    speed: number;
    boost: number;
    bend: number;
    size: number;
    depth: number;
    seed: number;
  }
  const koiAgents: KoiAgent[] = [];

  interface FloatingPetal {
    mesh: THREE.Mesh;
    baseX: number;
    baseY: number;
    dx: number;
    dy: number;
    vx: number;
    vy: number;
    rot: number;
    spin: number;
  }
  const floatingPetals: FloatingPetal[] = [];
  let waterMat: THREE.ShaderMaterial | null = null;

  if (isHome) {
    const voronoiTex = loadTex('/lettra/textures/voronoi-tiled.webp', false, true);
    const waterNoiseTex = loadTex('/lettra/textures/water-noise.webp', false, true);
    const pondFlowersTex = loadTex('/lettra/textures/pond-flowers.webp', true, false);
    const pondLeavesTex = loadTex('/lettra/textures/gust-leaves.webp', true, false);

    // 5A. Expansive Mossy Stone Pond Bed (z = -1.65 in pondGroup space)
    //     440x440 plane blending smoothly into exact #8fbbe2 sky horizon fog (pond.json fog 16..118.5)
    //     so pitching the camera down from Act II Sky into Act III Pond has ZERO horizon seam!
    const bedGeom = track(new THREE.PlaneGeometry(440, 440));
    const bedMat = track(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          uVoronoi: { value: voronoiTex },
          uNoise: { value: waterNoiseTex },
          uTime,
          uNightMix,
        },
        vertexShader: /* glsl */ `
          varying vec2 vWorldXY;
          varying vec3 vMvPos;
          void main() {
            vWorldXY = position.xy;
            vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
            vMvPos = mvPos.xyz;
            gl_Position = projectionMatrix * mvPos;
          }
        `,
        fragmentShader: /* glsl */ `
          precision highp float;
          varying vec2 vWorldXY;
          varying vec3 vMvPos;
          uniform sampler2D uVoronoi;
          uniform sampler2D uNoise;
          uniform float uTime;
          uniform float uNightMix;
          void main() {
            vec2 p = vWorldXY * 0.22;
            vec2 drift = texture2D(uNoise, p * 0.35 + uTime * vec2(0.008, 0.006)).rg - 0.5;
            float stones = texture2D(uVoronoi, (vWorldXY + drift * 0.8) / 4.2).r;
            float mottle = texture2D(uNoise, vWorldXY * 0.09).b;

            vec3 deepBed = vec3(0.045, 0.255, 0.165);
            vec3 mossy   = vec3(0.095, 0.365, 0.215);
            vec3 pebble  = vec3(0.165, 0.440, 0.255);

            vec3 col = mix(deepBed, mossy, smoothstep(0.2, 0.75, mottle));
            col = mix(col, pebble, smoothstep(0.55, 0.85, 1.0 - stones) * 0.45);
            float vig = smoothstep(32.0, 6.0, length(vWorldXY * vec2(0.85, 1.0)));
            col *= mix(0.72, 1.06, vig);
            col = mix(col, col * 0.52, uNightMix);

            // Exact per-pixel #8fbbe2 sky-horizon mist + feathered alpha so painted horizon clouds never clip!
            vec3 horizonDay = vec3(143.0, 187.0, 226.0) / 255.0;
            vec3 horizonNight = horizonDay * vec3(0.16, 0.22, 0.38) + vec3(0.02, 0.04, 0.09);
            vec3 horizonCol = mix(horizonDay, horizonNight, uNightMix);
            float camDist = length(vMvPos);
            float fogColorT = smoothstep(36.0, 78.0, camDist);
            float fogAlpha  = 1.0 - smoothstep(46.0, 96.0, camDist);
            col = mix(col, horizonCol, fogColorT);

            gl_FragColor = vec4(col, fogAlpha);
          }
        `,
      })
    );
    const bedMesh = new THREE.Mesh(bedGeom, bedMat);
    bedMesh.position.z = -1.65;
    bedMesh.frustumCulled = false;
    bedMesh.renderOrder = 0;
    pondGroup.add(bedMesh);

    // 5B. Transparent Cel-Shaded Voronoi Caustics & Live Wave-Ripple Water Surface (z = 0)
    //     (Koi swim at z = -0.85 .. -0.35 BETWEEN bedMesh and waterSurface!)
    const waterGeom = track(new THREE.PlaneGeometry(440, 440));
    waterMat = track(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          uVoronoi: { value: voronoiTex },
          uNoise: { value: waterNoiseTex },
          uWaveTex: { value: waveRTs[0].texture },
          uTexel: { value: 1 / RIPPLE_RES },
          uDomain: { value: POND_DOMAIN },
          uTime,
          uNightMix,
        },
        vertexShader: /* glsl */ `
          varying vec2 vXY;
          varying vec3 vMvPos;
          void main() {
            vXY = position.xy;
            vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
            vMvPos = mvPos.xyz;
            gl_Position = projectionMatrix * mvPos;
          }
        `,
        fragmentShader: /* glsl */ `
          precision highp float;
          varying vec2 vXY;
          varying vec3 vMvPos;
          uniform sampler2D uVoronoi;
          uniform sampler2D uNoise;
          uniform sampler2D uWaveTex;
          uniform float uTexel;
          uniform float uDomain;
          uniform float uTime;
          uniform float uNightMix;

          void main() {
            vec2 simUv = vXY / uDomain + 0.5;
            float inSim = step(0.01, simUv.x) * step(simUv.x, 0.99) * step(0.01, simUv.y) * step(simUv.y, 0.99);
            float hC = texture2D(uWaveTex, clamp(simUv, 0.0, 1.0)).r * inSim;
            float hR = texture2D(uWaveTex, clamp(simUv + vec2(uTexel, 0.0), 0.0, 1.0)).r * inSim;
            float hU = texture2D(uWaveTex, clamp(simUv + vec2(0.0, uTexel), 0.0, 1.0)).r * inSim;
            vec2 slope = vec2(hR - hC, hU - hC) * 18.0;

            vec2 p = vXY * 0.81;
            vec3 n1 = texture2D(uNoise, p * 0.32 + uTime * vec2(0.013, 0.008)).rgb;
            vec3 n2 = texture2D(uNoise, p * vec2(-0.24, 0.27) + uTime * vec2(-0.006, 0.012)).rgb;
            vec2 ambient = (n1.xy + n2.yx - 1.0) * 0.185;
            vec2 warped = p + ambient + slope * 0.45;

            // Exact Lettra Voronoi cellular lace & sunlit celadon caustic rings (pond.json)
            float vBase = texture2D(uVoronoi, warped / 5.4).r;
            float vFine = texture2D(uVoronoi, (warped * 2.1 + vec2(1.9, 3.1)) / 5.4).r;

            float laceOuter = smoothstep(0.16, 0.04, abs(vBase - 0.52));
            float laceCore  = smoothstep(0.055, 0.008, abs(vBase - 0.52));
            float subNet    = smoothstep(0.11, 0.02, abs(vFine - 0.55)) * 0.45;

            float rippleHighlight = clamp(hC * 3.2 + dot(slope, normalize(vec2(-0.6, 0.8))) * 0.55, -0.4, 1.0);
            float rippleRing = smoothstep(0.06, 0.28, abs(rippleHighlight));

            // Exact Lettra pond.json emerald -> jade -> celadon-lime palette
            vec3 fillTint = vec3(0.071, 0.506, 0.290); // #12814a
            vec3 laceCol  = vec3(0.271, 0.624, 0.298); // #459f4c
            vec3 coreCol  = vec3(0.561, 0.737, 0.322); // #8fbc52
            vec3 sunCol   = vec3(0.925, 0.945, 0.680); // #ecf1ad

            vec3 col = mix(fillTint, laceCol, clamp(laceOuter + subNet, 0.0, 1.0));
            col = mix(col, coreCol, laceCore);
            col = mix(col, sunCol, clamp(rippleRing * 0.72 + laceCore * 0.24, 0.0, 1.0));

            // Translucent water body so 3D Koi swimming underneath remain richly visible & refracted!
            float alpha = 0.36 + laceOuter * 0.26 + laceCore * 0.28 + rippleRing * 0.34;
            col = mix(col, col * vec3(0.45, 0.58, 0.55), uNightMix);

            // Fade water caustics smoothly into per-pixel #8fbbe2 horizon mist with distance
            vec3 horizonDay = vec3(143.0, 187.0, 226.0) / 255.0;
            vec3 horizonNight = horizonDay * vec3(0.16, 0.22, 0.38) + vec3(0.02, 0.04, 0.09);
            vec3 horizonCol = mix(horizonDay, horizonNight, uNightMix);
            float camDist = length(vMvPos);
            float fogFactor = smoothstep(38.0, 102.0, camDist);
            col = mix(col, horizonCol, fogFactor);
            alpha = mix(clamp(alpha, 0.0, 0.9), 0.0, fogFactor);

            gl_FragColor = vec4(col, alpha);
          }
        `,
      })
    );
    const waterMesh = new THREE.Mesh(waterGeom, waterMat);
    waterMesh.position.z = 0;
    waterMesh.frustumCulled = false;
    waterMesh.renderOrder = 4;
    pondGroup.add(waterMesh);

    // 5C. Load Real Skeletal 3D Koi Model (/lettra/models/koi.glb) — 5 Swimming Breeds!
    const plainGltfLoader = new GLTFLoader();
    plainGltfLoader
      .loadAsync('/lettra/models/koi.glb')
      .then((koiGltf) => {
        if (disposed) return;
        const swimClip = koiGltf.animations.find((a) => a.name === 'swim') ?? koiGltf.animations[0];
        const breeds = [
          // Kohaku (warm ivory + vermilion patches)
          { base: '#f7f1e6', patch: '#d93b24', spot: '#d93b24', patchAmt: 1.0, spotAmt: 0.0 },
          // Sanke (ivory + vermilion + ink sumi spots)
          { base: '#f6f0e4', patch: '#dc4128', spot: '#1d1f21', patchAmt: 0.95, spotAmt: 0.85 },
          // Yamabuki Ogon (luminous golden koi)
          { base: '#f4b63f', patch: '#ffd978', spot: '#e08922', patchAmt: 0.65, spotAmt: 0.0 },
          // Showa
          { base: '#f2ece0', patch: '#d43622', spot: '#1e2022', patchAmt: 1.0, spotAmt: 1.0 },
          // Kohaku 2
          { base: '#f8f2e8', patch: '#e24a2b', spot: '#e24a2b', patchAmt: 0.92, spotAmt: 0.0 },
        ];

        const shadowGeom = track(new THREE.PlaneGeometry(1.7, 0.62));
        const shadowMat = track(
          new THREE.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            vertexShader: /* glsl */ `
              varying vec2 vUv;
              void main() {
                vUv = uv;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
              }
            `,
            fragmentShader: /* glsl */ `
              precision highp float;
              varying vec2 vUv;
              void main() {
                vec2 p = (vUv - 0.5) * vec2(2.0, 2.2);
                float d = length(p);
                float a = smoothstep(1.0, 0.15, d) * 0.38;
                gl_FragColor = vec4(0.01, 0.09, 0.06, a);
              }
            `,
          })
        );

        const kRand = lcg(32245);
        for (let i = 0; i < 5; i++) {
          const b = breeds[i % breeds.length];
          const cloned = cloneSkeleton(koiGltf.scene);
          cloned.rotation.x = Math.PI / 2;

          const seed = 10 + i * 23.7;
          const makeKoiMat = (isFin: boolean) =>
            track(
              new THREE.MeshBasicMaterial({
                side: isFin ? THREE.DoubleSide : THREE.FrontSide,
                transparent: true,
                opacity: isFin ? 0.72 : 0.98,
              })
            );

          const bodyShader = makeKoiMat(false);
          const finShader = makeKoiMat(true);
          const cBase = new THREE.Color(b.base);
          const cPatch = new THREE.Color(b.patch);
          const cSpot = new THREE.Color(b.spot);

          bodyShader.onBeforeCompile = (shader) => {
            shader.uniforms.uBase = { value: cBase };
            shader.uniforms.uPatch = { value: cPatch };
            shader.uniforms.uSpot = { value: cSpot };
            shader.uniforms.uPatchAmt = { value: b.patchAmt };
            shader.uniforms.uSpotAmt = { value: b.spotAmt };
            shader.uniforms.uSeed = { value: seed };
            shader.vertexShader =
              'varying vec3 vRestPos;\n' +
              shader.vertexShader.replace(
                '#include <begin_vertex>',
                '#include <begin_vertex>\nvRestPos = position;'
              );
            shader.fragmentShader =
              `
              varying vec3 vRestPos;
              uniform vec3 uBase;
              uniform vec3 uPatch;
              uniform vec3 uSpot;
              uniform float uPatchAmt;
              uniform float uSpotAmt;
              uniform float uSeed;
              float kHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
              float kNoise(vec2 p) {
                vec2 i = floor(p), f = fract(p);
                f = f * f * (3.0 - 2.0 * f);
                return mix(mix(kHash(i), kHash(i + vec2(1.0, 0.0)), f.x),
                           mix(kHash(i + vec2(0.0, 1.0)), kHash(i + vec2(1.0, 1.0)), f.x), f.y);
              }
              ` +
              shader.fragmentShader.replace(
                'vec4 diffuseColor = vec4( diffuse, opacity );',
                `
                vec2 kp = vRestPos.xz * vec2(2.2, 3.6) + uSeed;
                float n1 = kNoise(kp) * 0.7 + kNoise(kp * 2.1 + 3.1) * 0.3;
                float patchMask = smoothstep(0.47, 0.56, n1) * uPatchAmt;
                float spotMask = smoothstep(0.68, 0.75, kNoise(vRestPos.xz * 7.5 + uSeed * 1.7)) * uSpotAmt;
                vec3 koiCol = mix(uBase, uPatch, patchMask);
                koiCol = mix(koiCol, uSpot, spotMask);
                vec4 diffuseColor = vec4(koiCol, opacity);
                `
              );
          };
          finShader.color.copy(cBase);

          cloned.traverse((node) => {
            if (node instanceof THREE.Mesh) {
              const isFin = node.material?.name === 'Koi_Fin';
              node.material = isFin ? finShader : bodyShader;
              node.frustumCulled = false;
              node.renderOrder = isFin ? 2.1 : 2.0;
            }
          });

          const holder = new THREE.Group();
          holder.add(cloned);

          const spineNames = ['spine.2', 'spine.3', 'spine.4', 'tail'];
          const spineBones = spineNames
            .map((nm) => cloned.getObjectByName(nm))
            .filter((x): x is THREE.Object3D => !!x);

          const mixer = new THREE.AnimationMixer(cloned);
          if (swimClip) {
            const act = mixer.clipAction(swimClip);
            act.play();
            act.time = kRand() * 1.8;
          }

          const ang = kRand() * Math.PI * 2;
          const rad = 2.5 + kRand() * 5.8;
          const kx = Math.cos(ang) * rad * 1.25;
          const ky = Math.sin(ang) * rad;
          const sz = 1.38 + kRand() * 0.46;
          const depth = 0.22 + kRand() * 0.26;

          holder.position.set(kx, ky, -depth);
          holder.rotation.z = kRand() * Math.PI * 2;
          holder.scale.setScalar(sz / 1.488);
          pondGroup.add(holder);

          const shadow = new THREE.Mesh(shadowGeom, shadowMat);
          shadow.position.set(kx + 0.25, ky - 0.32, -1.55);
          shadow.scale.setScalar(sz);
          shadow.renderOrder = 1;
          pondGroup.add(shadow);

          const tAng = kRand() * Math.PI * 2;
          koiAgents.push({
            holder,
            shadow,
            mixer,
            spineBones,
            baseQuats: spineBones.map((bn) => bn.quaternion.clone()),
            x: kx,
            y: ky,
            heading: holder.rotation.z,
            tx: Math.cos(tAng) * 7.5,
            ty: Math.sin(tAng) * 6.0,
            speed: 1.35 + kRand() * 0.55,
            boost: 0,
            bend: 0,
            size: sz,
            depth,
            seed,
          });
        }
      })
      .catch(() => {});

    // 5D. 28 Floating Pond Flowers (/lettra/textures/pond-flowers.webp) & Surface Autumn Leaves
    const fRand = lcg(9086);
    const makeAtlasPlane = (tex: THREE.Texture, cellIdx: number, aspect: number) => {
      const g = track(new THREE.PlaneGeometry(aspect, 1));
      const uv = g.attributes.uv;
      const col = cellIdx % 3;
      const row = 1 - Math.floor(cellIdx / 3);
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, (uv.getX(i) + col) / 3, (uv.getY(i) + row) / 2);
      }
      const m = track(
        new THREE.MeshBasicMaterial({
          map: tex,
          side: THREE.DoubleSide,
          transparent: true,
          alphaTest: 0.42,
        })
      );
      return new THREE.Mesh(g, m);
    };

    for (let i = 0; i < 28; i++) {
      const isFlower = i < 12;
      const mesh = makeAtlasPlane(
        isFlower ? pondFlowersTex : pondLeavesTex,
        i % 6,
        isFlower ? 1.0 : 0.46
      );
      const a = fRand() * Math.PI * 2;
      const r = 2.2 + Math.sqrt(fRand()) * 9.5;
      const px = Math.cos(a) * r * 1.2;
      const py = Math.sin(a) * r * 0.92;
      const sc = isFlower ? 0.65 + fRand() * 0.45 : 0.95 + fRand() * 0.55;
      const rot = fRand() * Math.PI * 2;
      mesh.position.set(px, py, 0.04 + i * 0.002);
      mesh.scale.setScalar(sc);
      mesh.rotation.z = rot;
      mesh.renderOrder = 6;
      pondGroup.add(mesh);

      floatingPetals.push({
        mesh,
        baseX: px,
        baseY: py,
        dx: 0,
        dy: 0,
        vx: 0,
        vy: 0,
        rot,
        spin: 0,
      });
    }
  }

  // =========================================================================
  // 6. Exact 4-Stop Lettra Camera Waypoints & Scroll Journey Mapping (6925 + 28199)
  // =========================================================================
  const shots = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const looks = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  let heroRollRad = 0;
  let currentPondDist = 21.5;
  const pondOrigin = new THREE.Vector3();
  const pondStopCamDummy = new THREE.Object3D();

  // Hierarchy for Message Leaf (module 28199): msgAnchor (camera/pond-locked) -> msgRoot -> messageLeafMesh
  const msgAnchor = new THREE.Group();
  msgAnchor.matrixAutoUpdate = false;
  const msgRoot = new THREE.Group();
  msgAnchor.add(msgRoot);
  if (messageLeafMesh) {
    msgRoot.add(messageLeafMesh);
    scene.add(msgAnchor);
  }

  // Exact Lettra time-dilation warp around Perspective stop (centre = 0.68, reach = 0.22, slowest = 0.08)
  function warpGustJourney(d: number): number {
    const centre = 0.68;
    const reach = 0.22;
    const slowest = 0.08;
    const t = clamp(d - (centre - reach), 0, 2 * reach);
    const a = 0.5 * (t - (reach / Math.PI) * Math.sin((Math.PI * t) / reach));
    return d - (1 - slowest) * a;
  }
  const WARP_AT_ONE = warpGustJourney(1.0);
  function warpedRange(d: number, lo: number, hi: number): number {
    const w0 = warpGustJourney(lo);
    const w1 = warpGustJourney(hi);
    return clamp((warpGustJourney(d) - w0) / Math.max(1e-5, w1 - w0), 0, 1);
  }

  function updateCameraWaypoints() {
    const aspect = width / Math.max(1, height);
    camera.aspect = aspect;
    camera.fov = 42;
    camera.updateProjectionMatrix();

    const isMobile = width < 768;
    const shortBoost = height < 600 ? 1.22 : 1;
    const fit = (isMobile ? clamp(1.35 / Math.max(aspect, 0.6), 1, 1.85) : Math.max(1, 1.35 / aspect)) * shortBoost;

    // Sky horizon UV scale (71399)
    const skyRatio = 1376 / 768;
    const halfH = Math.tan((42 * Math.PI) / 360) * Math.max(1, aspect / skyRatio);
    uSkyHalf.value.set(halfH * skyRatio, halfH);

    // Stop 0: Act I Hero (Tree on left, open cerulean sky on right)
    const basePos = new THREE.Vector3(
      HERO_CAMERA_BASE.position.x,
      HERO_CAMERA_BASE.position.y,
      12.6 * fit + HERO_WORLD_OFFSET.z
    );
    const baseLook = new THREE.Vector3(
      HERO_CAMERA_BASE.target.x,
      HERO_CAMERA_BASE.target.y,
      HERO_CAMERA_BASE.target.z
    );

    shots[0].copy(basePos);
    looks[0].copy(baseLook);

    if (!isMobile) {
      const df = HERO_CAMERA_BASE.desktopFraming;
      shots[0].sub(baseLook).multiplyScalar(df.pull).add(baseLook);
      shots[0].x += df.pan;
      shots[0].y += df.lift;
      looks[0].x += df.pan;
      heroRollRad = (df.rollDeg * Math.PI) / 180;
    } else {
      shots[0].x += 1.4;
      looks[0].x += 1.4;
      heroRollRad = 0;
    }

    // Stop 1: Act II Open Sky & Giant Curved Message Leaf (g[1] = g[0] + (38, 2, -1.5))
    shots[1].copy(shots[0]).add(new THREE.Vector3(38, 2, -1.5));
    looks[1].copy(baseLook).add(new THREE.Vector3(38, 4.2, -1.5));

    // Stop 2: Act III Top-Down Emerald Koi Pond (held stationary over journey 1.5 -> 2.3!)
    const pondDist = 21.5 * clamp(fit, 0.95, 1.45);
    currentPondDist = pondDist;
    pondOrigin.copy(shots[1]).add(new THREE.Vector3(12, -pondDist, 0));
    pondGroup.position.copy(pondOrigin);

    shots[2].copy(pondOrigin).add(new THREE.Vector3(0, pondDist, 0.08));
    looks[2].copy(pondOrigin);

    pondStopCamDummy.position.copy(shots[2]);
    pondStopCamDummy.up.set(0, 0.02, -1).normalize();
    pondStopCamDummy.lookAt(looks[2]);
    pondStopCamDummy.updateMatrix();
    pondStopCamDummy.updateMatrixWorld(true);

    // Stop 3: Act IV Floating Editorial Sheet over the Koi Pond (journey 2.3 -> 2.7..3.0)
    const sheetHeight = pondDist * 0.84;
    shots[3].copy(pondOrigin).add(new THREE.Vector3(0, sheetHeight, 2.8));
    looks[3].copy(pondOrigin).add(new THREE.Vector3(0, 0, -0.35));
  }

  function computeScrollJourney(): number {
    if (!isHome) return 0;
    const sy = Math.max(0, window.scrollY);
    const trackEl = document.getElementById('lettra-cinema-track');

    if (trackEl) {
      const trackTop = trackEl.offsetTop;
      const trackScrollSpan = Math.max(1, trackEl.offsetHeight - height);
      const rel = sy - trackTop;
      if (rel <= trackScrollSpan) {
        // Inside the sticky 100svh 3-chapter cinema track: maps 0 .. trackScrollSpan -> 0.0 .. 2.38
        return clamp((rel / trackScrollSpan) * 2.38, 0, 2.38);
      }
      // Scrolling past the sticky cinema track into #scene-sheet-section: maps 2.38 -> 3.0
      const after = rel - trackScrollSpan;
      return 2.38 + clamp(after / Math.max(1, height * 0.85), 0, 1) * 0.62;
    }

    return clamp(sy / Math.max(1, height * 1.15), 0, 3);
  }

  const tmpPos = new THREE.Vector3();
  const tmpLook = new THREE.Vector3();
  const c1 = new THREE.Vector3();
  const c2 = new THREE.Vector3();
  const dVec = new THREE.Vector3();
  const camRight = new THREE.Vector3();
  const camUp = new THREE.Vector3();
  const camFwd = new THREE.Vector3();

  const pointerNdc = new THREE.Vector2(0, 0);
  const smoothPointer = new THREE.Vector2(0, 0);
  const raycaster = new THREE.Raycaster();
  const pondPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const pondHit = new THREE.Vector3();
  const leafWorldTmp = new THREE.Vector3();
  let hasLastPondUv = false;
  const lastPondUv = new THREE.Vector2(0.5, 0.5);

  function placeCameraForJourney(journey: number) {
    if (journey <= 1.0) {
      // Segment 0 (toGust): exact Lettra time-dilated pan from Maple Tree into Open Sky
      const t = clamp(warpGustJourney(journey) / Math.max(1e-5, WARP_AT_ONE), 0, 1);
      tmpPos.lerpVectors(shots[0], shots[1], t);
      tmpLook.lerpVectors(looks[0], looks[1], t);
      camera.up.set(0, 1, 0);
    } else if (journey <= 1.5) {
      // Segment 1 (toPond, 1.0 -> 1.5): exact Lettra camera.json cubic Bezier arc diving into Pond!
      // P1 = start + (end - start)/3 + out, P2 = start + (end - start)*2/3 + in
      const t = clamp((journey - 1.0) / 0.5, 0, 1);

      dVec.subVectors(shots[2], shots[1]);
      c1.copy(shots[1]).addScaledVector(dVec, 1 / 3).add(new THREE.Vector3(3.98, 0.42, -0.33));
      c2.copy(shots[1]).addScaledVector(dVec, 2 / 3).add(new THREE.Vector3(4.0, 0.0, 0.02));
      cubicBezierVec3(shots[1], c1, c2, shots[2], t, tmpPos);

      dVec.subVectors(looks[2], looks[1]);
      c1.copy(looks[1]).addScaledVector(dVec, 1 / 3).add(new THREE.Vector3(4.07, 9.82, -4.52));
      c2.copy(looks[1]).addScaledVector(dVec, 2 / 3).add(new THREE.Vector3(3.92, -8.93, 4.2));
      cubicBezierVec3(looks[1], c1, c2, looks[2], t, tmpLook);

      const upBlend = smoothstep(0.62, 1.0, t);
      camera.up.set(0, 1 - upBlend * 0.98, -upBlend).normalize();
    } else if (journey <= 2.3) {
      // Pond Hold (1.5 -> 2.3): camera stays completely steady top-down over the Koi Pond!
      tmpPos.copy(shots[2]);
      tmpLook.copy(looks[2]);
      camera.up.set(0, 0.02, -1).normalize();
    } else {
      // Segment 2 (toSheet, 2.3 -> 2.75..3.0): smoothstep settle for the Floating Folio Sheet
      const t = smoothstep(2.3, 2.8, journey);
      tmpPos.lerpVectors(shots[2], shots[3], t);
      tmpLook.lerpVectors(looks[2], looks[3], t);
      camera.up.set(0, 0.02 + 0.14 * t, -1).normalize();
    }

    // Subtle pointer sway in Acts I & II
    const swayWeight = 1 - smoothstep(1.05, 1.48, journey);
    camera.position.copy(tmpPos);
    camera.position.x += smoothPointer.x * 0.32 * swayWeight;
    camera.position.y += smoothPointer.y * 0.18 * swayWeight;

    camera.lookAt(tmpLook);
    const rollFade = 1 - smoothstep(0, 0.55, journey);
    if (heroRollRad !== 0 && rollFade > 0.001) {
      camera.rotateZ(heroRollRad * rollFade);
    }
    camera.updateMatrixWorld();

    // Update sky projection horizon center
    uCamWorldMatrix.value.copy(camera.matrixWorld);
    uCamInvProj.value.copy(camera.projectionMatrixInverse);
    camera.getWorldDirection(camFwd);
    const horizonDir = new THREE.Vector3(camFwd.x, 0, camFwd.z).normalize();
    horizonDir.transformDirection(camera.matrixWorldInverse);
    if (horizonDir.z < -0.02) {
      uSkyCenter.value.set(-horizonDir.x / -horizonDir.z, -horizonDir.y / -horizonDir.z);
    }

    // Zero artificial green scrim — pond emerges 100% organically from #8fbbe2 3D horizon fog!
    uPondScrim.value = 0;
    uGustAirborne.value = warpedRange(journey, 0.08, 1.3);
  }

  function syncThemeAndMode() {
    const mode = getMode();
    uNightMix.value = getIsDark() ? 1 : 0;
    if (mode === 'washi') {
      drawWashiPaper();
      washiCanvas.style.opacity = '1';
      backCanvas.style.opacity = '0';
      frontCanvas.style.opacity = '0';
    } else {
      washiCanvas.style.opacity = '0';
      backCanvas.style.opacity = '1';
    }
  }

  updateCameraWaypoints();
  syncThemeAndMode();

  // =========================================================================
  // 7. Pointer Ripples, Clicks & Koi Flee Interactions
  // =========================================================================
  const abort = new AbortController();

  function raycastPondLocal(ndcX: number, ndcY: number): THREE.Vector2 | null {
    if (!isHome) return null;
    pondPlane.constant = -pondOrigin.y;
    raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
    if (!raycaster.ray.intersectPlane(pondPlane, pondHit)) return null;
    const lx = pondHit.x - pondOrigin.x;
    const ly = -(pondHit.z - pondOrigin.z); // pondGroup rotated -90° around X
    if (Math.abs(lx) > POND_DOMAIN * 0.5 || Math.abs(ly) > POND_DOMAIN * 0.5) return null;
    return new THREE.Vector2(lx, ly);
  }

  window.addEventListener(
    'pointermove',
    (e) => {
      pointerNdc.set((e.clientX / Math.max(1, width)) * 2 - 1, -(e.clientY / Math.max(1, height)) * 2 + 1);

      const journey = computeScrollJourney();
      if (journey > 1.45) {
        const hit = raycastPondLocal(pointerNdc.x, pointerNdc.y);
        if (hit) {
          const uvX = hit.x / POND_DOMAIN + 0.5;
          const uvY = hit.y / POND_DOMAIN + 0.5;
          if (!hasLastPondUv) {
            lastPondUv.set(uvX, uvY);
            hasLastPondUv = true;
          }
          uFingerPrev.value.copy(lastPondUv);
          uFingerCurr.value.set(uvX, uvY);
          const dist = uFingerCurr.value.distanceTo(uFingerPrev.value);
          uFingerStrength.value = clamp(dist * 7.5, 0.02, 0.24);
          lastPondUv.set(uvX, uvY);

          // Push floating blossoms & gently alert nearby Koi
          for (const fp of floatingPetals) {
            const dx = fp.baseX + fp.dx - hit.x;
            const dy = fp.baseY + fp.dy - hit.y;
            const d = Math.hypot(dx, dy);
            if (d < 1.35 && d > 1e-3) {
              const push = (1 - d / 1.35) * 2.4;
              fp.vx += (dx / d) * push;
              fp.vy += (dy / d) * push;
              fp.spin += (dx > 0 ? 1 : -1) * push * 0.5;
            }
          }
          for (const k of koiAgents) {
            const dx = k.x - hit.x;
            const dy = k.y - hit.y;
            const d = Math.hypot(dx, dy);
            if (d < 2.6 && d > 1e-3) {
              k.tx = clamp(k.x + (dx / d) * 5.5, -10, 10);
              k.ty = clamp(k.y + (dy / d) * 4.5, -8, 8);
              k.boost = Math.max(k.boost, 0.75);
            }
          }
        } else {
          hasLastPondUv = false;
        }
      } else {
        hasLastPondUv = false;
      }
    },
    { passive: true, signal: abort.signal }
  );

  window.addEventListener(
    'pointerdown',
    (e) => {
      // Ignore clicks on interactive UI links/buttons/floating sheet
      const target = e.target as HTMLElement | null;
      if (target?.closest('a, button, input, textarea, #scene-sheet, #site-header')) return;
      const journey = computeScrollJourney();
      if (journey > 1.45) {
        const nx = (e.clientX / Math.max(1, width)) * 2 - 1;
        const ny = -(e.clientY / Math.max(1, height)) * 2 + 1;
        const hit = raycastPondLocal(nx, ny);
        if (hit) {
          uDropImpulse.value.set(hit.x / POND_DOMAIN + 0.5, hit.y / POND_DOMAIN + 0.5, 0.65, 0.022);
          callbacks.onRippleSound?.();
          for (const k of koiAgents) {
            const dx = k.x - hit.x;
            const dy = k.y - hit.y;
            const d = Math.hypot(dx, dy);
            if (d < 4.5 && d > 1e-3) {
              k.tx = clamp(k.x + (dx / d) * 7.5, -10.5, 10.5);
              k.ty = clamp(k.y + (dy / d) * 6.0, -8.5, 8.5);
              k.boost = 1.35;
            }
          }
        }
      }
    },
    { passive: true, signal: abort.signal }
  );

  let resizeTimer: ReturnType<typeof setTimeout>;
  window.addEventListener(
    'resize',
    () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        width = window.innerWidth;
        height = window.innerHeight;
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        renderer?.setPixelRatio(dpr);
        renderer?.setSize(width, height, false);
        fgRenderer?.setPixelRatio(dpr);
        fgRenderer?.setSize(width, height, false);
        updateCameraWaypoints();
        if (getMode() === 'washi') drawWashiPaper();
      }, 100);
    },
    { passive: true, signal: abort.signal }
  );

  // =========================================================================
  // 8. Main 60-120fps Render Loop
  // =========================================================================
  let rafId = 0;
  let lastNow = performance.now();
  let prevJourney = -1;
  let leafSplashed = false;
  let sheetSplashed = false;
  let flutterClock = 0;
  const spineAxis = new THREE.Vector3(0, 0, 1);
  const bendQuat = new THREE.Quaternion();

  function animate(now: number) {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);

    const dt = Math.min(0.05, (now - lastNow) / 1000);
    lastNow = now;

    const journey = computeScrollJourney();
    if (Math.abs(journey - prevJourney) > 0.0002) {
      prevJourney = journey;
      (window as unknown as { __lettraJourney?: number }).__lettraJourney = journey;
      callbacks.onJourney?.(journey);
    }

    if (getMode() === 'washi' || !renderer) return;

    uTime.value = now * 0.001;

    // Gentle periodic autumn wind gusts + scroll-triggered tree gust (module 28199: [0.05..0.4] -> [0.95..1.25])
    const scrollGust = smoothstep(0.05, 0.4, journey) * (1 - smoothstep(0.95, 1.25, journey));
    uWindGust.value =
      Math.max(0, Math.sin(uTime.value * 0.37) * 0.2 + Math.sin(uTime.value * 0.83) * 0.09) +
      scrollGust * 0.65;
    smoothPointer.lerp(pointerNdc, 1 - Math.exp(-4.0 * dt));

    placeCameraForJourney(journey);

    // Animate Act II -> Act III Giant Curved Message Leaf (exact Lettra module 28199!)
    if (messageLeafMesh) {
      const slowRatio =
        Math.abs(journey - 0.68) / 0.22 >= 1
          ? 1
          : 1 - (1 - 0.08) * 0.5 * (1 + Math.cos((Math.PI * Math.abs(journey - 0.68)) / 0.22));
      flutterClock += dt * Math.max(slowRatio, 0.4);

      if (journey <= 1.5) {
        msgAnchor.matrix.copy(camera.matrixWorld);
        msgAnchor.matrixWorld.copy(camera.matrixWorld);
      } else {
        msgAnchor.matrix.copy(pondStopCamDummy.matrixWorld);
        msgAnchor.matrixWorld.copy(pondStopCamDummy.matrixWorld);
      }

      const H = warpedRange(journey, 0.36, 1.0);
      msgAnchor.visible = H > 0.001;

      if (msgAnchor.visible) {
        const isMobile = width < 768;
        const placeX = isMobile ? -0.15 : -1.15;
        const placeY = isMobile ? 0.55 : -0.08;
        const baseDist = 4.1;
        const tiltZ = 0.72 + Math.PI;

        const U = 1 - Math.pow(1 - Math.min(1, H / 0.5), 3);
        const G = smoothstep(0, 1, Math.max(0, (H - 0.5) / 0.5));
        const Q = U * (1 - G);
        const V = smoothstep(0.82, 1.5, journey);
        const landed = journey >= 1.5;

        const Z = Math.sin(flutterClock * 0.7);
        const q = Math.cos(flutterClock * 1.4);
        const J = flutterClock * 0.35 * Math.PI * 2;
        const et = (H - 0.5) * 1.1;

        const ea =
          (placeX + et - (1 - U) * 8.8 + 1.05 * G + Z * 0.025 * Q + 0.2 * Math.sin(0.61 * J) * Q) /
          baseDist;
        const ei =
          (placeY - (1 - U) * 1.4 + 0.75 * Math.sin(U * Math.PI) + 0.55 * G + q * 0.012 * Q + 0.11 * Math.sin(0.43 * J + 1.3) * Q) /
          baseDist;

        const en = Math.max(currentPondDist - 0.07, baseDist);
        const el = baseDist * Math.pow(en / baseDist, V);
        const swayX = 0.05 * Math.sin(V * Math.PI * 3) * (1 - V);
        const eo = smoothstep(0, 1, Math.min(1, 2 * V));
        const halfTan = Math.tan((camera.fov * Math.PI) / 360);

        const targetPondNdcX = 0.42 * halfTan * camera.aspect;
        const targetPondNdcY = -0.38 * halfTan;

        const vx = (ea + (targetPondNdcX - ea) * eo + swayX) * el;
        const vy = (ei + (targetPondNdcY - ei) * eo) * el;
        msgRoot.position.set(vx, vy, -el);
        msgRoot.scale.setScalar(1.0 + 0.28 * V);

        const floatBob = landed ? 0.045 * Math.sin(flutterClock * 0.3 * Math.PI * 2) : 0;
        msgRoot.rotation.set(
          0,
          0,
          tiltZ + (1 - U) * 1.6 - 0.6 * G + 0.07 * Math.sin(0.29 * J + 0.7) * Q + 1.1 * V + floatBob
        );

        messageLeafMesh.rotation.set(
          (0.07 - smoothPointer.y * 0.1 - 0.8 * G + q * 0.02 * Q) * (1 - V) +
            (1 - U) * 2.6 -
            2.5 * V * Math.PI * 2,
          (-0.46 + smoothPointer.x * 0.16 + Z * 0.04 * Q + 0.9 * G) * (1 - V) +
            (1 - U) * Math.PI * 2,
          0
        );
        msgRoot.updateMatrixWorld(true);

        // Splash ripple onto the pond water at the exact moment the Giant Leaf touches down (journey >= 1.5)!
        if (landed && !leafSplashed) {
          leafSplashed = true;
          msgRoot.getWorldPosition(leafWorldTmp);
          const lx = leafWorldTmp.x - pondOrigin.x;
          const ly = -(leafWorldTmp.z - pondOrigin.z);
          uDropImpulse.value.set(
            clamp(lx / POND_DOMAIN + 0.5, 0.08, 0.92),
            clamp(ly / POND_DOMAIN + 0.5, 0.08, 0.92),
            0.72,
            0.026
          );
          callbacks.onRippleSound?.();
        } else if (journey < 1.38) {
          leafSplashed = false;
        }
      }
    }

    // Trigger gentle pond landing ripple + Koi alert when the Floating Folio Sheet settles (journey >= 2.66)
    if (journey >= 2.66 && !sheetSplashed) {
      sheetSplashed = true;
      uDropImpulse.value.set(0.5, 0.48, 0.62, 0.038);
      for (const k of koiAgents) {
        k.boost = Math.max(k.boost, 0.65);
      }
    } else if (journey < 2.38) {
      sheetSplashed = false;
    }

    // Keep Gust Leaves locked in camera space during Act I -> Act II transition
    if (gustMesh) {
      gustMesh.visible = uGustAirborne.value > 0.005 && uGustAirborne.value < 0.995;
      if (gustMesh.visible) {
        if (journey <= 1.0) {
          gustMesh.position.copy(camera.position);
          gustMesh.quaternion.copy(camera.quaternion);
        }
      }
    }

    // Update 3D Tumbling Falling Leaves in camera view frustum
    camera.matrixWorld.extractBasis(camRight, camUp, camFwd);
    const leafVisibility = 1 - smoothstep(1.18, 1.52, journey);
    frontCanvas.style.opacity = isHome ? Math.max(0, 1 - smoothstep(0.96, 1.38, journey)).toFixed(3) : '0';

    if (leafVisibility > 0.01) {
      for (const tl of tumblingLeaves) {
        tl.mesh.visible = true;
        const flutter = Math.sin(uTime.value * 1.4 + tl.phase) * 0.55;
        tl.offset.x += (tl.vel.x + flutter) * dt;
        tl.offset.y += (tl.vel.y + Math.cos(uTime.value * 1.1 + tl.phase) * 0.22) * dt;

        if (tl.offset.x > tl.spanX) tl.offset.x = -tl.spanX;
        if (tl.offset.y < -tl.spanY) {
          tl.offset.y = tl.spanY;
          tl.offset.x = ((tl.offset.x + tl.spanX * 1.37) % (tl.spanX * 2)) - tl.spanX;
        }

        tl.rot.x += tl.vRot.x * dt;
        tl.rot.y += tl.vRot.y * dt;
        tl.rot.z += tl.vRot.z * dt;

        tl.mesh.position
          .copy(camera.position)
          .addScaledVector(camRight, tl.offset.x)
          .addScaledVector(camUp, tl.offset.y)
          .addScaledVector(camFwd, tl.offset.z);
        tl.mesh.rotation.set(tl.rot.x, tl.rot.y, tl.rot.z);
      }
    } else {
      for (const tl of tumblingLeaves) tl.mesh.visible = false;
    }

    // Update Act III Koi Pond Physics, Skeletal Koi & GPU 2D Wave Equation
    // Activate at journey > 0.88 so as camera pitches down at 1.0 -> 1.5, the pond emerges seamlessly from #8fbbe2 horizon!
    const pondActive = isHome && journey > 0.88;
    pondGroup.visible = pondActive;
    heroGroup.visible = journey < 1.55;

    if (pondActive) {
      // 1. Update 5 Swimming 3D Koi Fish
      koiAgents.forEach((k, idx) => {
        const dx = k.tx - k.x;
        const dy = k.ty - k.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 1.5) {
          const na = ((uTime.value * 0.7 + k.seed) % 1) * Math.PI * 2;
          k.tx = Math.cos(na) * (4.5 + (idx % 3) * 2.4);
          k.ty = Math.sin(na) * (3.8 + ((idx + 1) % 3) * 1.9);
        }

        let steerX = dx / Math.max(dist, 0.01);
        let steerY = dy / Math.max(dist, 0.01);
        for (let j = 0; j < koiAgents.length; j++) {
          if (j === idx) continue;
          const ox = k.x - koiAgents[j].x;
          const oy = k.y - koiAgents[j].y;
          const od = Math.hypot(ox, oy);
          if (od < 2.2 && od > 0.01) {
            steerX += (ox / od) * (1 - od / 2.2) * 1.4;
            steerY += (oy / od) * (1 - od / 2.2) * 1.4;
          }
        }

        let diff = Math.atan2(steerY, steerX) - k.heading;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        const maxTurn = 1.35 * (1 + k.boost) * dt;
        k.heading += clamp(diff, -maxTurn, maxTurn);

        const curSpeed = k.speed * (1 + k.boost);
        k.boost = Math.max(0, k.boost - 0.9 * dt);
        k.x += Math.cos(k.heading) * curSpeed * dt;
        k.y += Math.sin(k.heading) * curSpeed * dt;

        k.holder.position.set(k.x, k.y, -k.depth);
        k.holder.rotation.z = k.heading;
        k.shadow.position.set(k.x + 0.25, k.y - 0.32, -1.55);
        k.shadow.rotation.z = k.heading;

        // Skeletal swim animation + procedural spine turn bend
        k.bend += (clamp(diff * 1.1, -0.9, 0.9) - k.bend) * Math.min(1, 3.2 * dt);
        k.spineBones.forEach((bn, bi) => bn.quaternion.copy(k.baseQuats[bi]));
        k.mixer.update(dt * (1.1 + curSpeed * 0.42));
        bendQuat.setFromAxisAngle(spineAxis, -k.bend * (0.42 / Math.max(1, k.spineBones.length)));
        k.spineBones.forEach((bn, bi) => {
          k.baseQuats[bi].copy(bn.quaternion);
          bn.quaternion.multiply(bendQuat);
        });

        // Inject subtle Koi surface wake into GPU wave simulation
        const noseX = k.x + Math.cos(k.heading) * k.size * 0.38;
        const noseY = k.y + Math.sin(k.heading) * k.size * 0.38;
        uKoiWakes[idx].set(
          noseX / POND_DOMAIN + 0.5,
          noseY / POND_DOMAIN + 0.5,
          0.022 * (1 + k.boost),
          0.014
        );
      });

      // 2. Spring-bobbing Floating Blossoms & Pond Leaves
      for (const fp of floatingPetals) {
        const springK = 2.8;
        const damp = 3.2;
        fp.vx += (-springK * fp.dx - damp * fp.vx) * dt;
        fp.vy += (-springK * fp.dy - damp * fp.vy) * dt;
        fp.dx += fp.vx * dt;
        fp.dy += fp.vy * dt;
        fp.spin *= Math.exp(-2.4 * dt);
        fp.rot += (fp.spin + 0.04 * Math.sin(uTime.value * 0.6 + fp.baseX)) * dt;

        fp.mesh.position.x = fp.baseX + fp.dx + Math.sin(uTime.value * 0.7 + fp.baseY) * 0.06;
        fp.mesh.position.y = fp.baseY + fp.dy + Math.cos(uTime.value * 0.6 + fp.baseX) * 0.06;
        fp.mesh.rotation.z = fp.rot;
      }

      // 3. Step Ping-Pong 2D Wave Simulation on GPU
      const readRT = waveRTs[waveIdx];
      const writeRT = waveRTs[1 - waveIdx];
      waveSimMat.uniforms.uPrevTex.value = readRT.texture;
      renderer.setRenderTarget(writeRT);
      renderer.render(waveSimScene, waveSimCam);
      renderer.setRenderTarget(null);
      waveIdx = 1 - waveIdx;

      if (waterMat) {
        waterMat.uniforms.uWaveTex.value = writeRT.texture;
      }
      uFingerStrength.value *= 0.6;
      uDropImpulse.value.z = 0;
    }

    renderer.render(scene, camera);
    if (fgRenderer && isHome && leafVisibility > 0.02) {
      fgRenderer.render(fgScene, camera);
    }
  }

  rafId = requestAnimationFrame(animate);

  return {
    syncThemeAndMode,
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(resizeTimer);
      abort.abort();
      for (const k of koiAgents) {
        k.mixer.stopAllAction();
      }
      for (const d of disposables) {
        try {
          d.dispose();
        } catch {
          // ignore
        }
      }
      renderer?.dispose();
      fgRenderer?.dispose();
    },
  };
}
