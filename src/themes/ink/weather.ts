import * as THREE from 'three';
import { randomStream } from './pigment';
import { ease } from './voyage';

export function createWeather(compact: boolean) {
  const random = randomStream(8703);
  const rainCount = compact ? 680 : 1480;
  const needles = compact ? 34 : 56;
  const seeds = Float32Array.from({ length: rainCount * 5 }, random);
  function strokes(count: number, shade: number) {
    const g = new THREE.BufferGeometry();
    const buf = new THREE.BufferAttribute(new Float32Array(count * 6), 3);
    buf.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', buf);
    const m = new THREE.LineBasicMaterial({ color: shade, transparent: true, depthWrite: false });
    const lines = new THREE.LineSegments(g, m);
    lines.layers.set(2);
    lines.frustumCulled = false;
    return { lines, buf, m };
  }
  const rain = strokes(rainCount, 0x435653);
  const wind = strokes(needles, 0x293b32);
  function shower(time: number, strength: number, night: number, dx: number) {
    rain.lines.visible = strength > 0.005;
    if (!rain.lines.visible) return;
    rain.m.opacity = (0.34 + night * 0.17) * strength;
    rain.m.color.set(night > 0.6 ? 0xbdcdde : 0x435653);
    const drift = 0.12 + 0.085 * Math.sin(0.94 * time) + dx * 0.095;
    for (let i = 0; i < rainCount; i++) {
      const m = i * 5;
      const y = (seeds[m] * 14 - time * (6.6 + 3.5 * seeds[m + 1])) % 14;
      const h = y < 0 ? y + 14 : y;
      const x = seeds[m + 2] * 22 - 11 + h * drift;
      const z = seeds[m + 3] * 22 - 16.5;
      const dy = 0.17 + 0.28 * seeds[m + 4];
      rain.buf.setXYZ(i * 2, x, h, z);
      rain.buf.setXYZ(i * 2 + 1, x + dy * drift, h + dy, z + 0.013);
    }
    rain.buf.needsUpdate = true;
  }

  function breeze(age: number, pine: THREE.Group) {
    wind.lines.visible = age < 5;
    if (!wind.lines.visible) return;
    wind.m.opacity = 0.91 * (1 - ease(2.3, 4.9, age));
    const ratio = pine.scale.x;
    for (let i = 0; i < needles; i++) {
      const j = i * 5;
      const e = Math.max(0, age - seeds[j] * 0.65);
      const a = e * 5.9 + seeds[j + 2] * 6.28;
      const x =
        pine.position.x +
        (seeds[j + 1] * 3 + 0.35 + e * (1.42 + 1.67 * seeds[j + 3]) + 0.25 * Math.cos(a)) * ratio;
      const y = pine.position.y + (2.3 + seeds[j + 3] + 0.23 * Math.sin(a) - 0.58 * e * e) * ratio;
      const z = pine.position.z + 0.9 + e * seeds[j + 4];
      wind.buf.setXYZ(i * 2, x, y, z);
      wind.buf.setXYZ(i * 2 + 1, x + 0.12 * ratio * Math.sin(a), y + 0.08 * ratio * Math.cos(a), z - 0.03);
    }
    wind.buf.needsUpdate = true;
  }
  return { rain: rain.lines, wind: wind.lines, shower, breeze };
}
