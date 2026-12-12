import * as THREE from 'three';
import type { SceneContext } from './context';
import { clamp, smoothstep, cubicBezierVec3, warpGustJourney, WARP_AT_ONE } from './math';
import { HERO_CAMERA_BASE, SHORE_ORIGIN, SHEET_SURFACE_Z, WATER_LEVEL } from './data';
import type { createSky } from './sky';

export function createCameraRig(ctx: SceneContext, sky: ReturnType<typeof createSky>) {
  const { camera, smoothPointer } = ctx;
  const { uSkyHalf, uHorizon, uCamWorldMatrix, uCamInvProj, uSkyCenter } = sky;
  const shots = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const looks = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  let heroRollRad = 0;
  let currentPondDist = 23;
  const pondOrigin = new THREE.Vector3();
  const heroDirection = new THREE.Vector3();
  const projectedDirection = new THREE.Vector3();
  const pondStopCamDummy = new THREE.Object3D();
  function resize(width: number, height: number) {
    const aspect = width / Math.max(1, height);
    camera.aspect = aspect;
    camera.fov = 42;
    camera.updateProjectionMatrix();

    const isMobile = width < 768;
    const shortBoost = height < 600 ? 1.25 : 1;
    const fit =
      (isMobile ? clamp(1.35 / Math.max(aspect, 0.6), 1, 1.85) : Math.max(1, 1.35 / aspect)) * shortBoost;

    // Sky horizon UV scale (71399)
    const skyRatio = 1376 / 768;
    const halfH = Math.tan((42 * Math.PI) / 360) * Math.max(1, aspect / skyRatio);
    uSkyHalf.value.set(halfH * skyRatio, halfH);

    // Stop 0: Act I Hero (Tree on left, open cerulean sky on right)
    const basePos = new THREE.Vector3(
      HERO_CAMERA_BASE.position.x,
      HERO_CAMERA_BASE.position.y,
      HERO_CAMERA_BASE.position.z * fit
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

    // The tree framing adjustment belongs to stop 0 only. Applying its pan
    // to the open sky too turns the camera back towards the hill on the dive.
    heroDirection.subVectors(looks[0], shots[0]).normalize();
    shots[1].copy(basePos).add(new THREE.Vector3(38, 2, -1.5));
    looks[1].copy(baseLook).add(new THREE.Vector3(38, 4.2, -1.5));

    const pondDist = 23 * clamp(fit, 1, 1.65);
    currentPondDist = pondDist;
    pondOrigin.copy(shots[1]).add(new THREE.Vector3(12, -pondDist, 0));

    shots[2].copy(pondOrigin).add(new THREE.Vector3(0, pondDist, 0.05));
    looks[2].copy(pondOrigin);

    pondStopCamDummy.position.copy(shots[2]);
    pondStopCamDummy.up.set(0, 0.02, -1).normalize();
    pondStopCamDummy.lookAt(looks[2]);
    pondStopCamDummy.updateMatrix();
    pondStopCamDummy.updateMatrixWorld(true);

    // The shore is in pond-local XY, with Z pointing up. Keep the longer
    // edge of the page inside the frame when the viewport is in portrait.
    const reach = 6.8 * Math.max(1, 0.75 / aspect);
    const lean = THREE.MathUtils.degToRad(37);
    const turn = THREE.MathUtils.degToRad(-11);
    looks[3]
      .copy(pondOrigin)
      .add(new THREE.Vector3(SHORE_ORIGIN.x, SHEET_SURFACE_Z - WATER_LEVEL, -SHORE_ORIGIN.y));
    shots[3]
      .copy(looks[3])
      .add(
        new THREE.Vector3(
          reach * Math.sin(lean) * Math.sin(turn),
          reach * Math.cos(lean),
          reach * Math.sin(lean) * Math.cos(turn)
        )
      );
  }

  const tmpPos = new THREE.Vector3();
  const tmpLook = new THREE.Vector3();
  const c1 = new THREE.Vector3();
  const c2 = new THREE.Vector3();
  const dVec = new THREE.Vector3();
  const camFwd = new THREE.Vector3();
  function place(journey: number, width: number, editing: number) {
    if (journey <= 1.0) {
      const t = clamp(warpGustJourney(journey) / Math.max(1e-5, WARP_AT_ONE), 0, 1);
      tmpPos.lerpVectors(shots[0], shots[1], t);
      tmpLook.lerpVectors(looks[0], looks[1], t);
      camera.up.set(0, 1, 0);
    } else if (journey <= 1.5) {
      // P1 = start + (end - start)/3 + out, P2 = start + (end - start)*2/3 + in
      const t = clamp((journey - 1.0) / 0.5, 0, 1);

      dVec.subVectors(shots[2], shots[1]);
      c1.copy(shots[1])
        .addScaledVector(dVec, 1 / 3)
        .add(new THREE.Vector3(3.98, 0.42, -0.33));
      c2.copy(shots[1])
        .addScaledVector(dVec, 2 / 3)
        .add(new THREE.Vector3(4.0, 0.0, 0.02));
      cubicBezierVec3(shots[1], c1, c2, shots[2], t, tmpPos);

      dVec.subVectors(looks[2], looks[1]);
      c1.copy(looks[1])
        .addScaledVector(dVec, 1 / 3)
        .add(new THREE.Vector3(4.07, 9.82, -4.52));
      c2.copy(looks[1])
        .addScaledVector(dVec, 2 / 3)
        .add(new THREE.Vector3(3.92, -8.93, 4.2));
      cubicBezierVec3(looks[1], c1, c2, looks[2], t, tmpLook);

      camera.up.set(0, 1, 0);
    } else {
      const t = smoothstep(2.3, 2.7, journey);
      tmpPos.lerpVectors(shots[2], shots[3], t);
      tmpLook.lerpVectors(looks[2], looks[3], t);
      camera.up.set(0, 1, 0);
      if (journey >= 2.25) {
        dVec.subVectors(looks[3], shots[3]).setY(0).normalize();
        camera.up.set(0, 0, -1).lerp(dVec, t).normalize().setY(1);
      }
      const pull = smoothstep(3, 3.5, journey) * (width < 768 ? 1.2 : 0.45);
      tmpPos
        .sub(tmpLook)
        .multiplyScalar(1 + pull)
        .add(tmpLook);
    }

    if (editing > 0) {
      // Align both axes with the paper so the native text caret follows the surface.
      const pageWidth = Math.min(innerWidth * 0.93, innerHeight * 0.65);
      const dist = (3.1 * innerHeight) / pageWidth / (2 * Math.tan((camera.fov * Math.PI) / 360));
      c1.copy(looks[3]).add(dVec.set(0, dist + 0.015, 0));
      tmpPos.lerp(c1, editing);
      tmpLook.lerp(looks[3], editing);
      camera.up.lerp(dVec.set(-Math.sin(SHORE_ORIGIN.yaw), 0, -Math.cos(SHORE_ORIGIN.yaw)), editing);
    }

    // Subtle pointer sway in Acts I & II
    const swayWeight = 1 - smoothstep(1.1, 1.3, journey);
    camera.position.copy(tmpPos);
    camera.position.x += smoothPointer.x * 0.32 * swayWeight;
    camera.position.y += smoothPointer.y * 0.18 * swayWeight;

    camera.lookAt(tmpLook);
    const rollFade = 1 - smoothstep(0, 0.55, journey);
    if (heroRollRad !== 0 && rollFade > 0.001) {
      camera.rotateZ(heroRollRad * rollFade);
    }
    camera.updateMatrixWorld();

    uCamWorldMatrix.value.copy(camera.matrixWorld);
    uCamInvProj.value.copy(camera.projectionMatrixInverse);

    // Initially the clouds are fixed to the hero's viewing direction. Ease
    // their lower edge onto the water horizon before pitching down. Project
    // both rays using the same sign as the view ray in the sky shader.
    const horizon = -Math.asin(clamp((camera.position.y - pondOrigin.y) / camera.far, 0, 1));
    uHorizon.value = horizon;
    projectedDirection.copy(heroDirection).transformDirection(camera.matrixWorldInverse);
    const projectionDepth = Math.max(0.001, -projectedDirection.z);
    const cloudX = projectedDirection.x / projectionDepth;
    const cloudY = projectedDirection.y / projectionDepth;
    camera.getWorldDirection(camFwd).setY(0).normalize();
    projectedDirection
      .copy(camFwd)
      .multiplyScalar(Math.cos(horizon))
      .setY(Math.sin(horizon))
      .transformDirection(camera.matrixWorldInverse);
    const waterY = projectedDirection.y / Math.max(0.001, -projectedDirection.z);
    uSkyCenter.value.set(
      cloudX,
      THREE.MathUtils.lerp(cloudY, waterY + 0.92 * uSkyHalf.value.y, smoothstep(0.9, 1.02, journey))
    );
  }
  return {
    resize,
    place,
    pondOrigin,
    pondStopCamDummy,
    get pondDistance() {
      return currentPondDist;
    },
  };
}
