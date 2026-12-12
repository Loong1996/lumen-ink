import * as THREE from 'three';
import type { SceneContext } from './context';
import { createShore, useDisplayColor } from './shore';
import { createKoi } from './koi';
import { createWaves, POND_DOMAIN, waveCenterX } from './waves';
import { createWater } from './water';
import { SHORE_ORIGIN, shoreToPondXY, shoreHeightAt, WATER_LEVEL } from './data';
import { clamp, lcg, smoothstep } from './math';

export function createPond(ctx: SceneContext, pondOrigin: THREE.Vector3, fallingLeafTex: THREE.Texture) {
  const {
    scene,
    camera,
    loadTex,
    track,
    uTime,
    uNightMix,
    callbacks,
    signal,
    getMode,
    pointerNdc,
    computeScrollJourney,
  } = ctx;
  const pondGroup = new THREE.Group();
  pondGroup.rotation.x = -Math.PI / 2; // Local XY plane lies horizontally in World XZ!
  scene.add(pondGroup);

  const waves = createWaves(ctx);
  const { uFingerPrev, uFingerCurr, uFingerStrength, uDropImpulse } = waves;
  const koi = createKoi(ctx, pondGroup, waves.uKoiWakes);
  const { koiAgents } = koi;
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
    size: number;
    landing: number;
  }
  const floatingPetals: FloatingPetal[] = [];
  const waterNoiseTex = loadTex('/lettra/textures/water-noise.webp', false, true);
  const pondFlowersTex = loadTex('/lettra/textures/pond-flowers.webp', true, false);
  const pondLeavesTex = loadTex('/lettra/textures/gust-leaves.webp', true, false);

  const shore = createShore(
    track,
    loadTex,
    waterNoiseTex,
    fallingLeafTex,
    uNightMix,
    uTime,
    lcg(3807),
    signal
  );
  pondGroup.add(shore.root);

  const updateWater = createWater(ctx, pondGroup, waves, waterNoiseTex);
  // 5D. Floating Pond Flowers (/lettra/textures/pond-flowers.webp) & Surface Autumn Leaves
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
    useDisplayColor(m);
    return new THREE.Mesh(g, m);
  };

  for (const [sx, sy, sc, turn, cell] of [
    [-2.55, 1.6, 0.8, 0.6, 0],
    [-3.3, 0.3, 0.95, 2.4, 2],
    [-2.7, -1.2, 0.75, 4.1, 4],
    [-3.6, 2.4, 0.7, 1.3, 1],
    [-3.4, -2.4, 0.85, 5.2, 3],
    [-2.9, 0.9, 0.45, 0.9, -1],
    [-3.8, -0.8, 0.42, 3.3, -1],
    [-2.6, -2.9, 0.4, 2, -1],
  ]) {
    const mesh = makeAtlasPlane(
      cell < 0 ? pondFlowersTex : pondLeavesTex,
      Math.max(cell, 0),
      cell < 0 ? 1 : 0.46
    );
    const { x, y } = shoreToPondXY(sx, sy);
    mesh.position.set(x, y, 0.03);
    mesh.rotation.z = turn;
    mesh.scale.setScalar(sc);
    mesh.renderOrder = 6;
    pondGroup.add(mesh);
    floatingPetals.push({
      mesh,
      baseX: x,
      baseY: y,
      dx: 0,
      dy: 0,
      vx: 0,
      vy: 0,
      rot: turn,
      spin: 0,
      size: sc,
      landing: 0,
    });
  }

  const occupied: THREE.Vector2[] = [];
  for (let i = 0; i < 33; i++) {
    const isFlower = i < 9;
    const mesh = makeAtlasPlane(isFlower ? pondFlowersTex : pondLeavesTex, i % 6, isFlower ? 1.0 : 0.46);
    const point = new THREE.Vector2();
    for (let trial = 0; trial < 60; trial++) {
      point.set((fRand() - 0.5) * 27, (fRand() - 0.5) * 22);
      if (point.x < -2 && point.y > -1 && point.y < 8) continue;
      if (occupied.every((p) => p.distanceTo(point) > (isFlower ? 1.9 : 2.2))) break;
    }
    occupied.push(point);
    const { x: px, y: py } = point;
    const sc = isFlower ? 0.96 + fRand() * 0.45 : 1.88 + fRand() * 1.2;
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
      size: sc,
      landing: isFlower ? 0 : 1.32 + fRand() * 0.65,
    });
  }
  const raycaster = new THREE.Raycaster();
  const pondPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const pondHit = new THREE.Vector3();
  let hasLastPondUv = false;
  const lastPondUv = new THREE.Vector2(0.5, 0.5);
  function raycastPondLocal(ndcX: number, ndcY: number): THREE.Vector2 | null {
    pondPlane.constant = -pondOrigin.y;
    raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
    if (!raycaster.ray.intersectPlane(pondPlane, pondHit)) return null;
    const lx = pondHit.x - pondOrigin.x;
    const ly = -(pondHit.z - pondOrigin.z); // pondGroup rotated -90° around X
    if (lx > 15 && shoreHeightAt(lx, ly) > WATER_LEVEL) return null;
    if (Math.abs(lx - waveCenterX) > POND_DOMAIN * 0.5 || Math.abs(ly) > POND_DOMAIN * 0.5) return null;
    return new THREE.Vector2(lx, ly);
  }

  window.addEventListener(
    'pointermove',
    (e) => {
      pointerNdc.set(
        (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1,
        -(e.clientY / Math.max(1, window.innerHeight)) * 2 + 1
      );

      const journey = computeScrollJourney();
      if (
        !document.querySelector('#folio-dialog[open]') &&
        journey > 1.45 &&
        journey <= 3 &&
        getMode() === 'sky'
      ) {
        const hit = raycastPondLocal(pointerNdc.x, pointerNdc.y);
        if (hit) {
          const uvX = (hit.x - waveCenterX) / POND_DOMAIN + 0.5;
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
    { passive: true, signal }
  );

  window.addEventListener(
    'pointerdown',
    (e) => {
      // Ignore clicks on interactive UI links/buttons/floating sheet
      const target = e.target as HTMLElement | null;
      if (target?.closest('a, button, input, textarea, #scene-sheet, #site-header')) return;
      const journey = computeScrollJourney();
      if (
        !document.querySelector('#folio-dialog[open]') &&
        journey > 1.45 &&
        journey <= 3 &&
        getMode() === 'sky'
      ) {
        const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
        const ny = -(e.clientY / Math.max(1, window.innerHeight)) * 2 + 1;
        const hit = raycastPondLocal(nx, ny);
        if (hit) {
          uDropImpulse.value.set(
            (hit.x - waveCenterX) / POND_DOMAIN + 0.5,
            hit.y / POND_DOMAIN + 0.5,
            0.65,
            0.011
          );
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
    { passive: true, signal }
  );

  function landLeaf(leafWorldTmp: THREE.Vector3) {
    const lx = leafWorldTmp.x - pondOrigin.x;
    const ly = -(leafWorldTmp.z - pondOrigin.z);
    uDropImpulse.value.set(
      clamp((lx - waveCenterX) / POND_DOMAIN + 0.5, 0.08, 0.92),
      clamp(ly / POND_DOMAIN + 0.5, 0.08, 0.92),
      0.43,
      0.01
    );
    callbacks.onRippleSound?.();
  }
  let sheetSplashed = false;
  function update(journey: number, dt: number, width: number, deskReady: boolean) {
    pondGroup.position.copy(pondOrigin);
    pondGroup.visible = journey > 0.95 && (!deskReady || journey < 3.86);
    shore.update(journey, width < 768);
    if (!pondGroup.visible) {
      sheetSplashed = journey >= 2.78;
      return;
    }
    // The page touches the water along the left edge of the bank.
    if (journey >= 2.78 && !sheetSplashed) {
      sheetSplashed = true;
      uDropImpulse.value.set(
        (SHORE_ORIGIN.x - 1.65 - waveCenterX) / POND_DOMAIN + 0.5,
        SHORE_ORIGIN.y / POND_DOMAIN + 0.5,
        0.45,
        0.016
      );
      for (const k of koiAgents) {
        k.boost = Math.max(k.boost, 0.65);
      }
    } else if (journey < 2.38) {
      sheetSplashed = false;
    }

    const title = updateWater(journey, width < 768 || camera.aspect <= 1);
    const lettering = smoothstep(1.18, 1.44, journey) * (1 - smoothstep(2.3, 2.44, journey));
    koi.update(dt);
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
      // Keep a clear band for the title at every aspect ratio, allowing
      // pointer impulses to move the floating leaves through it naturally.
      if (lettering && Math.abs(fp.baseX - title.x) < title.z / 2 + fp.size * 0.4) {
        const delta = fp.baseY - title.y;
        const inset = Math.max(0, title.w / 2 + fp.size * 0.5 - Math.abs(delta));
        fp.mesh.position.y += (delta < 0 ? -1 : 1) * inset * lettering;
      }
      const fall = fp.landing ? 1 - smoothstep(fp.landing - 0.2, fp.landing, journey) : 0;
      fp.mesh.visible = fall < 1;
      fp.mesh.position.z = 0.07 + fall * 7;
      fp.mesh.scale.setScalar(fp.size * (1 - fall * fall));
      fp.mesh.rotation.set(fall * 4, fall * 3, fp.rot + fall * 2);
    }

    waves.step();
  }
  return { shore, landLeaf, update };
}
