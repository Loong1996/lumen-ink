import { createLettering, sceneHeading } from './lettering';
import * as THREE from 'three';
import type { SceneContext } from './context';
import { SUN_DIR, lcg, smoothstep, warpedRange } from './math';
import type { createCameraRig } from './camera';

export function createLeaves(
  ctx: SceneContext,
  fgScene: THREE.Scene,
  frontCanvas: HTMLCanvasElement,
  isHome: boolean,
  rig: ReturnType<typeof createCameraRig>
) {
  const { track, loadTex, scene, camera, uTime, uNightMix, smoothPointer } = ctx;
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

  // The offscreen lens pass and the foreground canvas both expect display RGB.
  fallingLeafMat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <colorspace_fragment>',
      'gl_FragColor = sRGBTransferOETF(gl_FragColor);'
    );
  };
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
  const bgLeafCount = isHome ? 18 : 16;
  const fgLeafCount = isHome && !ctx.quality.compact ? 2 : 0;

  for (let i = 0; i < bgLeafCount + fgLeafCount; i++) {
    const isFg = i >= bgLeafCount;
    const mesh = new THREE.Mesh(curvedLeafGeom, fallingLeafMat);
    const depth = isFg ? 2.4 + leafRand() * 1.4 : 4.2 + leafRand() * 13.5;
    const scale = isFg ? 0.56 + leafRand() * 0.24 : 0.36 + leafRand() * 0.34;
    mesh.scale.setScalar(scale);

    const spanY = Math.tan((42 * Math.PI) / 360) * depth * 1.25;
    const spanX = spanY * camera.aspect * 1.25;

    const tl: TumblingLeaf = {
      mesh,
      fg: isFg,
      offset: new THREE.Vector3((leafRand() * 2 - 1) * spanX, (leafRand() * 2 - 1) * spanY, -depth),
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

  // Act II: Wind-Gust Leaves (/lettra/textures/gust-leaves.webp 3x2 atlas)
  let gustMesh: THREE.InstancedMesh | null = null;
  const uGustAirborne = { value: 0 };
  let messageLeafMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> | null = null;

  const gustCount = 240;
  function prepareFlight() {
    const gustTex = loadTex('/lettra/textures/gust-leaves.webp', true, false);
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

            // Leave the close-up leaf unobstructed during its pause.
            float clear = smoothstep(0.07, 0.235, length(vec2(x, y) / dist));
            vec3 local = position * (mix(0.28, 0.52, aGust.z) * alive * clear);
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
            #include <colorspace_fragment>
          }
        `,
      })
    );
    gustMesh = new THREE.InstancedMesh(gustGeom, gustMat, gustCount);
    gustMesh.frustumCulled = false;
    scene.add(gustMesh);

    // The stem extends 16% below the blade. Rotate around the blade's
    // centre so the tip and stem keep their proportions as the leaf rolls.
    const msgLeafTex = loadTex('/lettra/textures/message-leaf-stem.webp');
    const bladeHeight = 3.1;
    const stemHeight = bladeHeight * 0.16;
    const msgGeom = track(new THREE.PlaneGeometry(1.75, bladeHeight + stemHeight, 32, 60));
    msgGeom.translate(0, -stemHeight / 2, 0);
    const mPos = msgGeom.attributes.position;
    for (let i = 0; i < mPos.count; i++) {
      const x = mPos.getX(i);
      const y = mPos.getY(i);
      const curl = Math.sin(y * 1.55 + x * 0.9) * (Math.abs(x) * 0.14 + 0.04);
      mPos.setZ(i, curl + x * x * 0.08 - y * 0.03);
    }
    msgGeom.computeVertexNormals();
    const headline = track(createLettering(sceneHeading('sky'), 1024, 390, 700));
    const inkAngle = { value: 0.62 };
    const msgMat = track(
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        transparent: true,
        uniforms: {
          uMap: { value: msgLeafTex },
          uLetters: { value: headline },
          uAngle: inkAngle,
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
          uniform sampler2D uLetters;
          uniform float uAngle;
          uniform vec3 uSunDir;
          uniform float uNightMix;
          void main() {
            vec4 tex = texture2D(uMap, vUv);
            if (tex.a < 0.28) discard;
            vec3 normalW = gl_FrontFacing ? normalize(vNormalW) : -normalize(vNormalW);
            float ndl = smoothstep(-0.2, 0.8, dot(normalW, uSunDir));
            vec3 col = tex.rgb * mix(0.86, 1.06, ndl);
            col = mix(col, col * vec3(0.32, 0.38, 0.55), uNightMix);
            // Print onto the front of the curved blade, keeping the stem clear.
            vec2 blade = (vUv - vec2(.535, .518)) * vec2(1.75, 3.596);
            float c = cos(uAngle), s = sin(uAngle);
            vec2 words = mat2(-c, -s, s, -c) * blade / vec2(1.32, 0.52) + 0.5;
            float ink = texture2D(uLetters, words).a;
            if (gl_FrontFacing) col = mix(col, vec3(1.0, 0.94, 0.82), ink);
            gl_FragColor = vec4(col, tex.a);
            #include <colorspace_fragment>
          }
        `,
      })
    );
    messageLeafMesh = new THREE.Mesh(msgGeom, msgMat);
    messageLeafMesh.frustumCulled = false;
    messageLeafMesh.renderOrder = 7;
    msgRoot.add(messageLeafMesh);
    scene.add(msgAnchor);
  }
  const msgAnchor = new THREE.Group();
  msgAnchor.matrixAutoUpdate = false;
  const msgRoot = new THREE.Group();
  msgAnchor.add(msgRoot);

  const camRight = new THREE.Vector3();
  const camUp = new THREE.Vector3();
  const camFwd = new THREE.Vector3();
  const leafWorldTmp = new THREE.Vector3();
  let leafSplashed = false;
  let flutterClock = 0;

  function update(journey: number, dt: number, width: number, landLeaf?: (world: THREE.Vector3) => void) {
    if (isHome && journey > 0.005 && !gustMesh) prepareFlight();
    const { pondStopCamDummy, pondDistance: currentPondDist } = rig;
    uGustAirborne.value = warpedRange(journey, 0.08, 1.12);
    if (journey < 1.38) leafSplashed = false;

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

      const flight = warpedRange(journey, 0.36, 1.0);
      msgAnchor.visible = flight > 0.001;

      if (msgAnchor.visible) {
        const isMobile = width < 768;
        const baseDist = 4.1;
        const halfTan = Math.tan((camera.fov * Math.PI) / 360);

        const skyScale = isMobile
          ? Math.min(0.86, (0.52 * camera.aspect) / (402 / 872))
          : Math.min(1, camera.aspect * 0.85);
        const placeX = isMobile ? 0 : 0.06;
        const placeY = -0.04;
        const tiltZ = Math.PI + (isMobile ? 0.5 : 0.72);
        messageLeafMesh.material.uniforms.uAngle.value = isMobile ? 0.42 : 0.61;

        const arrival = 1 - Math.pow(1 - Math.min(1, flight / 0.5), 3);
        const exit = smoothstep(0, 1, Math.max(0, (flight - 0.5) / 0.5));
        const hover = arrival * (1 - exit);
        const descent = smoothstep(0.82, 1.5, journey);
        const landed = journey >= 1.5;

        const sway = Math.sin(flutterClock * 0.7);
        const lift = Math.cos(flutterClock * 1.4);
        const phase = flutterClock * 0.35 * Math.PI * 2;
        const traverse = (flight - 0.5) * 1.1;
        const drift = Math.min(0.21, camera.aspect * 0.21);

        const airX =
          (placeX +
            traverse -
            (1 - arrival) * 8.8 +
            1.05 * exit +
            sway * 0.025 * hover +
            drift * Math.sin(0.61 * phase) * hover) /
          baseDist;
        const airY =
          (placeY -
            (1 - arrival) * 1.4 +
            0.75 * Math.sin(arrival * Math.PI) +
            0.55 * exit +
            lift * 0.012 * hover +
            0.11 * Math.sin(0.43 * phase + 1.3) * hover) /
          baseDist;

        const landingDepth = Math.max(currentPondDist - 0.07, baseDist);
        const depth = baseDist * Math.pow(landingDepth / baseDist, descent);
        const swayX = 0.05 * Math.sin(descent * Math.PI * 3) * (1 - descent);
        const aim = smoothstep(0, 1, Math.min(1, 2 * descent));

        const targetPondNdcX = 0.42 * halfTan * camera.aspect;
        const targetPondNdcY = -0.38 * halfTan;

        const x = (airX + (targetPondNdcX - airX) * aim + swayX) * depth;
        const y = (airY + (targetPondNdcY - airY) * aim) * depth;
        msgRoot.position.set(x, y, -depth);
        msgRoot.scale.setScalar(THREE.MathUtils.lerp(skyScale, 1.28, descent));

        const floatBob = landed ? 0.045 * Math.sin(flutterClock * 0.3 * Math.PI * 2) : 0;
        msgRoot.rotation.set(
          0,
          0,
          tiltZ +
            (1 - arrival) * 1.6 -
            0.6 * exit +
            0.07 * Math.sin(0.29 * phase + 0.7) * hover +
            1.1 * descent +
            floatBob
        );

        messageLeafMesh.rotation.set(
          (0.07 - smoothPointer.y * 0.1 - 0.8 * exit + lift * 0.02 * hover) * (1 - descent) +
            (1 - arrival) * 2.6 -
            2.5 * descent * Math.PI * 2,
          (-0.49 + smoothPointer.x * 0.12 + sway * 0.04 * hover + 0.9 * exit) * (1 - descent) +
            (1 - arrival) * Math.PI * 2,
          0
        );
        msgRoot.updateMatrixWorld(true);

        // Splash ripple onto the pond water at the exact moment the Giant Leaf touches down (journey >= 1.5)!
        if (landed && !leafSplashed) {
          leafSplashed = true;
          msgRoot.getWorldPosition(leafWorldTmp);

          landLeaf?.(leafWorldTmp);
        }
      }
    }
    // Keep Gust Leaves locked in camera space during Act I -> Act II transition
    if (gustMesh) {
      gustMesh.count = Math.round(gustCount * ctx.quality.density);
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
    const leafVisibility = 1 - smoothstep(0.25, 0.6, journey);
    fallingLeafMat.opacity = leafVisibility;
    frontCanvas.style.opacity = isHome ? Math.max(0, 1 - smoothstep(0.24, 0.58, journey)).toFixed(3) : '0';

    if (leafVisibility > 0.01) {
      let remaining = Math.round(bgLeafCount * ctx.quality.density);
      for (const tl of tumblingLeaves) {
        tl.mesh.visible = tl.fg || remaining-- > 0;
        if (!tl.mesh.visible) continue;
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

    return leafVisibility;
  }
  return { update, fallingLeafTex };
}
