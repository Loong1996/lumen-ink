import * as THREE from 'three';
import type { SceneContext } from './context';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { lcg, SUN_DIR, clamp } from './math';
import {
  HERO_ROCK_PLACEMENTS,
  HERO_WORLD_OFFSET,
  TREE_ORIGIN,
  LEAF_CLUMP_ATLAS,
  hillHeightAt,
  isInsideTreeSilhouette,
} from './data';
import { COMMON_GLSL_WIND } from './wind';
import { createTerrain } from './terrain';
import type { createShore } from './shore';

export function createCanopy(
  ctx: SceneContext,
  gltfLoader: GLTFLoader,
  shore: ReturnType<typeof createShore>
) {
  const { scene, track, loadTex, uNightMix, uWindStrength, uWindGust, uTime, signal } = ctx;
  const heroGroup = new THREE.Group();
  heroGroup.position.set(HERO_WORLD_OFFSET.x, HERO_WORLD_OFFSET.y, HERO_WORLD_OFFSET.z);
  scene.add(heroGroup);

  createTerrain(ctx, heroGroup);
  const leafClumpsTex = loadTex('/lettra/textures/leaf-clumps.webp', true, false);

  const ready = Promise.all([
    gltfLoader.loadAsync('/lettra/models/hero-tree.glb'),
    gltfLoader.loadAsync('/lettra/models/hero-rocks.glb'),
  ])
    .then(([treeGltf, rocksGltf]) => {
      if (signal.aborted) return;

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

      shore.addRocks(rockDefs);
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
                  base = sqrt(base) * vec3(1.10, 0.95, 0.78);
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
        rMesh.scale.set(rp.size, rp.size * 0.68, rp.size);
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
                  vec3 base = mix(sqrt(raw), mapped, 0.55);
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
          const candidates = LEAF_CLUMP_ATLAS.sprites.filter((sp) => sp.tone === tone && sp.shape === shape);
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
                  // Warm transmitted light at the crown edge and sun-facing clumps.
                  float sun = smoothstep(.24,.97,vLight);
                  vec3 col = pow(tex.rgb,vec3(.61)) * vec3(1.16,1.04,.88);
                  col += vec3(.26,.17,.06) * sun * sun;
                  col *= 0.91 + 0.20*sun;
                  col.r += .085*(1.-sun)*tex.a;
                  col.g = min(col.g, col.r * 0.92);
                  col *= mix(0.90, 1.09, clamp(vLight, 0.0, 1.0));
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
    })
    .catch((error) => {
      if (!signal.aborted) console.warn('Landscape models unavailable', error);
    });
  return { heroGroup, ready };
}
