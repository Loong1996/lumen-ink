import * as THREE from 'three';
import type { SceneContext } from './context';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { clamp, lcg } from './math';
import { waveCenterX, POND_DOMAIN } from './waves';

export function createKoi(ctx: SceneContext, pondGroup: THREE.Group, uKoiWakes: THREE.Vector4[]) {
  const { signal, track, uTime } = ctx;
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
  // 5C. Load Real Skeletal 3D Koi Model (/lettra/models/koi.glb) — 5 Swimming Breeds!
  const plainGltfLoader = new GLTFLoader();
  plainGltfLoader
    .loadAsync('/lettra/models/koi.glb')
    .then((koiGltf) => {
      if (signal.aborted) return;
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
        const sz = 1.95 + kRand() * 0.62;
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
    .catch((error) => {
      if (!signal.aborted) console.warn('Koi unavailable', error);
    });
  const spineAxis = new THREE.Vector3(0, 0, 1);
  const bendQuat = new THREE.Quaternion();

  function update(dt: number) {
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
        (noseX - waveCenterX) / POND_DOMAIN + 0.5,
        noseY / POND_DOMAIN + 0.5,
        0.022 * (1 + k.boost),
        0.006
      );
    });
  }
  track({
    dispose() {
      for (const k of koiAgents) k.mixer.stopAllAction();
    },
  });
  return { koiAgents, update };
}
