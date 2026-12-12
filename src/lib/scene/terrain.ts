import * as THREE from 'three';
import type { SceneContext } from './context';
import { lcg, SUN_DIR, clamp } from './math';
import { isInsideHill, TREE_ORIGIN, hillHeightAt, ROCK_KIND_RADIUS, HERO_ROCK_PLACEMENTS } from './data';
import { COMMON_GLSL_WIND } from './wind';

export function createTerrain(ctx: SceneContext, heroGroup: THREE.Group) {
  const { track, loadTex, uNightMix, uWindStrength, uWindGust, uTime } = ctx;
  // 3A. 3D Heightfield Terrain Mesh (PlaneGeometry 76x76, 179x179)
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
            float fine = gNoise(brushUv * 14.2 + warp * 2.0) * 0.19;
            float fleck = gNoise(vLocalPos.xz * 34.0 + warp);
            float sunlight = gFbm(vLocalPos.xz * vec2(1.35,2.25) + vec2(warp));

            float lookup = clamp(tone * 0.66 + fine + ndl * 0.34 - 0.06, 0.05, 1.0);
            vec3 col = autumnRamp(lookup) * mix(0.74, 1.04, ndl);

            // Canopy ground shadow pool around (TREE_ORIGIN + (1.4, -0.8))
            vec2 shadowCenter = vec2(2.0, -0.8);
            float dist = length((vLocalPos.xz - shadowCenter) * vec2(0.8, 1.2));
            float canopyShade = 1.0 - smoothstep(2.2, 5.4, dist + (sunlight-.48)*2.);
            col *= mix(1.0, 0.61, canopyShade);
            col *= .85 + .31 * fleck;
            col = mix(col, vec3(1.,.64,.29),smoothstep(.56,.76,sunlight + .08 * fleck) * .56);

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
        lean: -0.11 + grassRand() * 0.46,
      });
    }
  };
  for (let i = 0; i < 630; i++) {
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
  for (let i = 0; i < 115; i++) {
    addClump(-3.2 + grassRand() * 6.8, 6.2 + grassRand() * 4.2, 10, 0.42, 0.78, 0.3);
  }

  // Continue the grass along the descending ridge beyond the main clearing.
  for (let i = 0; i < 400; i++) {
    addClump(1 + grassRand() * 14, -2.4 + grassRand() * 5.2, 7, 0.22, 0.5, 0.25);
  }

  const bladeGeom = track(new THREE.PlaneGeometry(0.053, 1, 1, 4));
  bladeGeom.translate(0, 0.5, 0);
  const bPos = bladeGeom.attributes.position;
  for (let i = 0; i < bPos.count; i++) {
    const taper = 1 - Math.pow(clamp(bPos.getY(i), 0, 1), 1.35);
    bPos.setX(i, bPos.getX(i) * Math.max(0.08, taper));
  }
  const instData = new Float32Array(blades.length * 4);
  const instMeta = new Float32Array(blades.length * 3);
  blades.forEach((b, idx) => {
    instData.set([b.x, hillHeightAt(b.x, b.z) - 0.04, b.z, b.h * 0.84], idx * 4);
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
  const litterCount = 3350;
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
            vec3 lit = pow(tex.rgb,vec3(.52)) * vec3(1.23,.95,.63);
            lit.r = max(lit.r,lit.g*1.65);
            lit.g *= .86;
            vec3 col = mix(lit, lit * vec3(0.35, 0.4, 0.55), uNightMix);
            gl_FragColor = vec4(col, tex.a);
          }
        `,
    })
  );
  const litterMesh = new THREE.InstancedMesh(litterGeom, litterMat, litterCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < litterCount; i++) {
    const a = litterRand() * Math.PI * 2;
    const r = 0.8 + Math.pow(litterRand(), 0.65) * 12.4;
    const lx = TREE_ORIGIN.x + Math.cos(a) * r;
    const lz = TREE_ORIGIN.z + Math.sin(a) * r + 1.2;
    const ly = hillHeightAt(lx, lz) + 0.045;
    dummy.position.set(lx, ly, lz);
    const normal = new THREE.Vector3(
      hillHeightAt(lx - 0.05, lz) - hillHeightAt(lx + 0.05, lz),
      0.1,
      hillHeightAt(lx, lz - 0.05) - hillHeightAt(lx, lz + 0.05)
    ).normalize();
    dummy.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
    dummy.rotateY(litterRand() * Math.PI * 2);
    dummy.rotateX((litterRand() - 0.5) * 0.2);
    dummy.scale.setScalar(0.62 + litterRand() * 0.64);
    dummy.updateMatrix();
    litterMesh.setMatrixAt(i, dummy.matrix);
  }
  litterMesh.instanceMatrix.needsUpdate = true;
  heroGroup.add(litterMesh);
}
