import * as THREE from 'three';
import { Brush, v, type Point } from './bridge-paint';
import type { makeRoute } from './camera';

// A path climbs from the eastern landing to the bell pavilion. The last
// flight continues over the saddle and meets the steps of the western hall.
export function createTemplePath(site: ReturnType<typeof makeRoute>) {
  const { spread: s, bridge, bell, temple } = site;
  const brush = new Brush();
  const size = bell.scale;
  const wood = 0x7e7865,
    tile = 0xabae9d,
    ink = 0x635f52;
  const door = v(bell.x, bell.y - 2.4 * size, bell.z);
  const opening = v(Math.cos(bell.yaw), 0, -Math.sin(bell.yaw));
  const gate = door.clone().addScaledVector(opening, 1.73 * size);
  const landing = gate.clone().addScaledVector(opening, 0.69 * size);
  const start = v(bridge.x + 10.3 * bridge.scale, 0.81 * bridge.scale, bridge.z);
  const end = v(temple.x - 2.44 * temple.scale, temple.y + 0.09, temple.z + 0.71 * temple.scale);

  function steps(points: Point[], count: number) {
    const route = new THREE.CatmullRomCurve3(points);
    const sides: [Point[], Point[]] = [[], []];
    const width = 0.355 * size;
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const p = route.getPointAt(t);
      const dir = route.getTangentAt(t);
      const normal = v(-dir.z, 0, dir.x).normalize();
      sides[0].push(p.clone().addScaledVector(normal, -width));
      sides[1].push(p.clone().addScaledVector(normal, width));
    }
    for (let i = 0; i < count; i++) {
      const a = sides[0][i],
        b = sides[1][i];
      const c = sides[1][i + 1].clone().setY(a.y),
        d = sides[0][i + 1].clone().setY(a.y);
      brush.quad(a, b, c, d, i % 2 ? tile : 0x989c8f);
      brush.quad(c, d, sides[0][i + 1], sides[1][i + 1], ink);
      for (const path of sides) {
        const from = path[i],
          to = path[i + 1];
        brush.quad(from, to, to.clone().setY(a.y - 0.135), from.clone().setY(a.y - 0.135), ink, 0.94, 0.71);
      }
    }
    for (const path of sides) {
      const rail = [];
      for (let i = 0; i <= count; i += 4) {
        const point = path[i];
        const top = point.y + size * 0.412;
        const r = size * 0.034;
        brush.box(point.x, point.y - 0.094, point.z, 2 * r, top - point.y + 0.094, 2 * r, wood);
        if (i % 8 === 0) brush.box(point.x, -0.1, point.z, 2.87 * r, point.y, 2.87 * r, ink);
        brush.box(point.x, top, point.z, 2.44 * r, 0.025, 2.44 * r, 0xb1a07b);
        rail.push(point.clone().setY(top - 0.021));
      }
      brush.stroke(rail, size * 0.032, wood);
    }
  }

  steps(
    [
      start,
      v(5.16 * s, 0.62, bridge.z - 1.43),
      v(5.34 * s, 1.12, -8.96),
      v(6.23 * s, 1.62, -9.65),
      v(6.75 * s, 2.13, -10.65),
      v(6.19 * s, landing.y - 0.72, -11.58),
      landing.clone().add(v(0.69 * s, -0.21, 0.27)),
      landing,
    ],
    56
  );
  steps(
    [
      gate,
      landing,
      v(6.11 * s, landing.y - 0.01, -13.87),
      v(7.27 * s, landing.y + 0.26, -15.21),
      v(8.61 * s, end.y - 0.54, -16.95),
      end.clone().add(v(-0.45 * s, -0.12, 0.42)),
      end,
    ],
    44
  );
  const path = brush.mesh('沿山石阶');
  path.layers.set(2);
  return path;
}
