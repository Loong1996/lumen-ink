import { clamp } from './easing';
export { clamp, smoothstep } from './easing';
import * as THREE from 'three';
export { lcg } from './random';
export function cubicBezierVec3(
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

export const SUN_DIR = new THREE.Vector3(-0.82, 0.55, 0.38).normalize();
export function warpGustJourney(d: number): number {
  const centre = 0.68;
  const reach = 0.22;
  const slowest = 0.08;
  const t = clamp(d - (centre - reach), 0, 2 * reach);
  const a = 0.5 * (t - (reach / Math.PI) * Math.sin((Math.PI * t) / reach));
  return d - (1 - slowest) * a;
}
export const WARP_AT_ONE = warpGustJourney(1.0);
export function warpedRange(d: number, lo: number, hi: number): number {
  const w0 = warpGustJourney(lo);
  const w1 = warpGustJourney(hi);
  return clamp((warpGustJourney(d) - w0) / Math.max(1e-5, w1 - w0), 0, 1);
}
