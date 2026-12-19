import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Euler, PerspectiveCamera, Vector3 } from 'three';
import { makeRoute } from '../src/themes/ink/camera.ts';
import { windowY, windowZ, windowRadius, paperY, river } from '../src/themes/ink/coordinates.ts';
import {
  atRest,
  captionOpacity,
  chapterAt,
  chapters,
  lastChapter,
  tourAt,
  tourLength,
  tourStart,
} from '../src/themes/ink/voyage.ts';

test('the ink guide visits every stop in order and offers time to interact', () => {
  const seen = new Map();
  let previous = 0;
  for (let tick = 0; tick <= tourLength * 60; tick++) {
    const { ratio, rest } = tourAt(tick / 60);
    assert.ok(ratio >= previous && ratio <= 1 && ratio - previous < 0.001);
    assert.ok(chapterAt(ratio) >= chapterAt(previous), 'the next destination must never flash backwards');
    if (rest !== -1) {
      assert.equal(chapterAt(ratio), rest);
      seen.set(rest, (seen.get(rest) || 0) + 1);
    }
    previous = ratio;
  }
  assert.equal(tourLength, 84);
  assert.deepEqual(
    [...seen.keys()],
    chapters.map((_, i) => i)
  );
  assert.ok([...seen.values()].every((ticks) => ticks >= 240));
  assert.equal(tourAt(tourLength).ratio, 1);
});

test('the ink guide continues from the current camera position and restarts from the study', () => {
  for (let i = 0; i < lastChapter; i++) {
    assert.equal(tourAt(tourStart(atRest(i))).rest, i);
  }
  for (let i = 0; i < 990; i++) {
    const ratio = i / 1000;
    assert.ok(Math.abs(tourAt(tourStart(ratio)).ratio - ratio) < 0.002);
  }
  assert.equal(tourStart(1), 0);
});

const viewports = [
  [320, 680],
  [390, 844],
  [768, 1024],
  [1024, 768],
  [1440, 900],
  [1920, 1080],
  [844, 390],
];

test('the same arch and belfry are in view from the pine, boat, bridge and study', () => {
  for (const [width, height] of viewports) {
    const camera = new PerspectiveCamera(42, width / height, 0.09, 310);
    const route = makeRoute(camera.aspect);
    const { bridge, bell, temple } = route;
    const crown = new Vector3(bridge.x, 4.61 * bridge.scale, bridge.z);
    const bronze = new Vector3(bell.x, bell.y - 0.5 * bell.scale, bell.z);
    const pagoda = new Vector3(temple.x, temple.y + 3 * temple.scale, temple.z);
    const inView = (point, stop) => {
      const { x, y, z } = point.clone().project(camera);
      assert.ok(
        Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) < 1,
        'lost landmark at ' + width + 'x' + height + ' stop ' + stop
      );
      return x;
    };
    for (const stop of [0, 1, 3, 3.7, 4, 6]) {
      const [, x, y, z, pitch, yaw, fov] = route.at(stop);
      camera.position.set(x, y, z);
      camera.rotation.set(pitch, yaw, 0, 'YXZ');
      camera.fov = fov;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      const bellX = inView(bronze, stop);
      if (stop <= 3 || stop === 6) assert.ok(inView(crown, stop) < bellX);
      if (stop !== 3) assert.ok(bellX < inView(pagoda, stop));
    }
  }
});

test('the camera passes beneath the stone vault once, with clearance in both directions', () => {
  for (const [width, height] of viewports) {
    const route = makeRoute(width / height);
    const { bridge } = route;
    let under = 0;
    for (let tick = 300; tick <= 400; tick++) {
      const [, x, y, z] = route.at(tick / 100);
      if (Math.abs(z - bridge.z) > bridge.scale * 0.85) continue;
      under++;
      // The arch is a circle of radius 4.005 with its centre below the water.
      const radial = Math.hypot((x - bridge.x) / bridge.scale, y / bridge.scale + 0.205);
      assert.ok(y > 0.2 && radial < 3.5);
    }
    assert.ok(under > 1);
    assert.ok(route.at(3)[3] > bridge.z && route.at(4)[3] < bridge.z);
  }
});

test('one summit stays framed from the ascent to the return through the circular window', () => {
  for (const [w, h] of viewports) {
    const camera = new PerspectiveCamera(45, w / h, 0.09, 310);
    const route = makeRoute(camera.aspect);
    const { peak, study } = route;
    const local = (p) =>
      p
        .clone()
        .sub(study)
        .applyEuler(new Euler(0, -study.yaw, 0));
    const summit = new Vector3(peak.x, peak.y, peak.z);
    let last = null,
      crossings = 0,
      inside = false;
    for (let i = 430; i <= 600; i++) {
      const [, x, y, z, pitch, yaw, fov] = route.at(i / 100);
      assert.ok(z < river.downstream, 'the camera has crossed the end of the water plane');
      camera.position.set(x, y, z);
      camera.rotation.set(pitch, yaw, 0, 'YXZ');
      camera.fov = fov;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      const projected = summit.clone().project(camera);
      assert.ok(Math.max(Math.abs(projected.x), Math.abs(projected.y)) < 0.98);
      if (last) assert.ok(last.distanceTo(projected) < 0.07, 'discontinuous projected summit');
      last = projected;
      const eye = local(camera.position);
      if (eye.z >= windowZ) {
        if (!inside) crossings++;
        inside = true;
        // Trace the sightline from the moving eye through the physical wall.
        const target = local(summit);
        const p = eye.lerp(target, (windowZ - eye.z) / (target.z - eye.z));
        assert.ok(Math.hypot(p.x, p.y - windowY) < windowRadius, 'wall eclipses the ridge');
      } else inside = false;
    }
    assert.ok(inside && crossings === 1);
    assert.ok(route.at(5)[2] > peak.y);
    const [, x, y, z, pitch] = route.at(6, 1);
    const pen = local(new Vector3(x, y, z));
    assert.ok(Math.hypot(pen.x, pen.z) < 1e-6 && pen.y > paperY);
    assert.ok(Math.abs(pitch + Math.PI * 0.5) < 1e-6);
  }
});

test('the mountain crossing leaves a clear view until the next action is within reach', () => {
  for (const chapter of [4, 5, 6]) assert.equal(captionOpacity(atRest(chapter)), 1);
  for (const leg of [4.36, 4.6, 5.4, 5.67, 5.8]) assert.equal(captionOpacity(leg / 6), 0);
  for (const leg of [5.499, 5.5, 5.501, 5.67]) assert.equal(chapterAt(leg / 6), 5);
  assert.equal(chapterAt(5.91 / 6), 6);
});
