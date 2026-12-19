import * as THREE from 'three';
import { createCarp, type CarpPose } from './carp';

const clamp = THREE.MathUtils.clamp;
const mix = THREE.MathUtils.lerp;
const smooth = THREE.MathUtils.smoothstep;

// X, Z, facing angle, nose-to-tail length and lane phase. The group opens into a diagonal
// between the flowers, with two smaller fish just behind the older pair.
const initial = [
  [1.35, -1.32, 2.2, 2.12, -0.78],
  [-1.14, 1.17, -0.62, 1.94, 1.99],
  [3.05, -0.14, -1.75, 1.77, 0.08],
  [-2.73, 0.06, 1.02, 1.63, -2.62],
  [-0.24, -2.17, 2.94, 1.48, -1.64],
  [0.76, 1.91, -0.26, 1.25, 1.09],
  [-2.48, 2.26, 0.26, 1.14, 2.85],
];

type Swimmer = CarpPose & { steering: number; pace: number; delay: number; bite: number };

function grains() {
  const count = 12;
  const geometry = new THREE.BufferGeometry();
  const colors: number[] = [],
    faces: number[] = [];
  const tint = new THREE.Color();
  const point = new THREE.BufferAttribute(new Float32Array(count * 6 * 3), 3);
  point.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', point);
  for (let i = 0; i < count; i++) {
    tint.setHex([0xb46f3a, 0xf1ad54, 0x9d5529][i % 3]);
    const start = 6 * i;
    for (let j = 0; j < 6; j++) colors.push(tint.r, tint.g, tint.b);
    for (let j = 0; j < 4; j++) {
      const a = start + j,
        b = start + ((j + 1) % 4);
      faces.push(a, b, start + 4, b, a, start + 5);
    }
  }
  geometry.setIndex(faces);
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const flakes = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ toneMapped: false, vertexColors: true, side: THREE.DoubleSide })
  );
  flakes.frustumCulled = false;
  flakes.visible = false;
  flakes.name = '投饵';
  function scatter(age: number, x: number, z: number, eaten: number) {
    flakes.visible = age < 5.8 && eaten < 1;
    if (!flakes.visible) return;
    const drop = clamp(age * 2.7, 0, 1);
    for (let i = 0; i < count; i++) {
      const angle = i * 2.4 + age * 0.14;
      const r = (0.055 + 0.033 * i) * (0.13 + 0.87 * drop);
      const u = x + Math.cos(angle) * r,
        v = z + Math.sin(angle) * r;
      const y = 0.032 + 0.17 * (1 - drop) + 0.23 * Math.sin(drop * Math.PI);
      const size = (0.028 + 0.008 * Math.sin(i * 12)) * (1 - smooth(eaten, i / count, (i + 1) / count));
      const dx = Math.cos(angle) * size,
        dz = Math.sin(angle) * size;
      const j = i * 6;
      point.setXYZ(j, u + dx * 1.36, y, v + dz * 1.36);
      point.setXYZ(j + 1, u - dz, y, v + dx);
      point.setXYZ(j + 2, u - dx * 1.36, y, v - dz * 1.36);
      point.setXYZ(j + 3, u + dz, y, v - dx);
      point.setXYZ(j + 4, u, y + size * 0.74, v);
      point.setXYZ(j + 5, u, y - size * 0.74, v);
    }
    point.needsUpdate = true;
  }
  return { flakes, scatter };
}

/**
 * The scene owns placement and disposal. Draw the fish into a transparent
 * target for refraction, then the surface in the regular pass. Feed positions
 * are local to the common waterline. Pass seconds and a 0..1 chapter reveal.
 */
export function createInkPond(compact: boolean) {
  const surface = new THREE.Group();
  const bait = grains();
  surface.add(bait.flakes);
  const count = compact ? 6 : initial.length;
  const carp = createCarp(count, compact);
  const school: Swimmer[] = initial.slice(0, count).map(([x, z, heading, length], i) => ({
    x,
    z,
    heading,
    length,
    beat: i * 2.21,
    speed: 0.44,
    turn: 0.65 * Math.cos(i * 3.3),
    depth: 0.51,
    steering: 0,
    pace: 0.44 + 0.075 * Math.sin(8 * i),
    delay: 0,
    bite: 0,
  }));
  let width = 5.04,
    height = 3.07,
    scale = 1;
  let age = 10,
    targetX = 0,
    targetZ = 0,
    eaten = 1;
  let lastTime = Number.NaN,
    lastNight = 0,
    lastReveal = 1;

  function feed(x: number, z: number) {
    if (!Number.isFinite(Math.fround(x)) || !Number.isFinite(Math.fround(z))) return;
    age = 0;
    eaten = 0;
    // Keep the floating grain on the same point as the water ripple. Only
    // the pursuit is bounded, in case a tap arrives during a camera move.
    targetX = x;
    targetZ = z;
    school.forEach((f, i) => {
      f.delay = 0.04 + 0.064 * Math.hypot(f.x - targetX, f.z - targetZ) + 0.11 * (i % 3);
      f.bite = 0;
    });
    bait.scatter(age, targetX, targetZ, eaten);
  }

  const edge = (p: number, limit: number) =>
    Math.sign(p) * smooth(Math.abs(p), limit - 0.69 * scale, limit + 0.14 * scale);

  function steer(f: Swimmer, i: number, t: number, dt: number, goalX: number, goalZ: number) {
    const chase = smooth(age - f.delay, 0, 0.35) * (1 - smooth(age, 4.08 + 0.32 * (i % 3), 6.35));
    // Each fish follows a gently wandering point on the same broad circuit.
    // Different radii leave space between the leaders and the smaller koi.
    const pace = initial[i][4] - 0.117 * t + 0.2 * Math.cos(t * 0.287 + i);
    let vx = Math.cos(pace) * width * (0.609 + 0.185 * Math.cos(t * 0.154 + i * 2.55)) - f.x;
    let vz = Math.sin(pace) * height * (0.671 + 0.153 * Math.sin(t * 0.138 + i * 2.13)) - f.z;
    const dist = Math.max(0.001, Math.hypot(vx, vz));
    vx = vx / dist + 0.32 * Math.sin(pace);
    vz = vz / dist - 0.32 * Math.cos(pace);
    const fx = goalX - f.x,
      fz = goalZ - f.z;
    const range = Math.max(0.001, Math.hypot(fx, fz));
    const near = 1 - smooth(range, 0.41 * scale, 1.29 * scale);
    const swirl = 0.12 + 0.79 * near;
    const lane = 0.47 * f.length + 0.18 * Math.sin(age * 2 + i * 1.94);
    const radial = clamp((range - lane) / (0.52 * scale), -0.86, 1);
    vx = mix(vx, (radial * fx - swirl * fz) / range, chase);
    vz = mix(vz, (radial * fz + swirl * fx) / range, chase);

    // Anticipate the path of a neighbour with the nose, so two turning
    // fish can pass each other without reversing or sliding sideways.
    const hx = Math.cos(f.heading),
      hz = Math.sin(f.heading);
    const noseX = f.x + 0.28 * f.length * hx,
      noseZ = f.z + 0.28 * f.length * hz;
    let room = 1;
    for (const other of school)
      if (other !== f) {
        const c = Math.cos(other.heading),
          s = Math.sin(other.heading);
        const leading = clamp(
          (noseX - other.x) * c + (noseZ - other.z) * s,
          -0.22 * other.length,
          0.21 * other.length
        );
        const dx = noseX - other.x - c * leading,
          dz = noseZ - other.z - s * leading;
        const reach = (f.length + other.length) * (0.29 - 0.115 * chase);
        const distance = Math.max(0.001, Math.hypot(dx, dz));
        if (distance < reach) {
          const push = (1 - distance / reach) ** 2 * 3.7;
          vx += (push * dx) / distance;
          vz += (push * dz) / distance;
          if (dx * hx + dz * hz < 0) room = Math.min(room, 0.32 + (0.68 * distance) / reach);
        }
      }
    // Lead the turn before the snout reaches the edge of the visible pond.
    vx -= edge(noseX, Math.max(width, (Math.abs(goalX) + 0.18) * chase)) * 2.22;
    vz -= edge(noseZ, Math.max(height, (Math.abs(goalZ) + 0.18) * chase)) * 2.22;
    const delta = Math.atan2(vz * hx - vx * hz, vx * hx + vz * hz);
    const limit = 1.19 + chase * 1.08;
    f.steering = clamp(delta * 2.72, -limit, limit);
    const idle = (0.36 + 0.86 * smooth(dist, 0.14, 1.22)) * (f.pace + 0.08 * Math.sin(t * 1.53 + i));
    const desired = mix(idle, 0.51 + 1.39 * smooth(range, 0.68, 2.85), chase) * room;
    f.speed +=
      ((1 - 0.53 * smooth(Math.abs(delta), 0.69, 2.9)) * desired - f.speed) * (1 - Math.exp(-3.8 * dt));

    if (age < 5.8 && Math.hypot(noseX - targetX, noseZ - targetZ) < 0.49 * scale) {
      f.bite = 1;
      eaten += 0.36 * dt;
    }
  }

  // A short, soft contact constraint catches tight turns near the feed.
  // The cheeks, belly and tailstock each have a small contact radius.
  function separate(a: Swimmer, b: Swimmer, step: number) {
    const dx = a.x - b.x,
      dz = a.z - b.z;
    const span = a.length + b.length;
    if (dx * dx + dz * dz > 0.13 * span * span) return;
    const ax = 0.202 * a.length * Math.cos(a.heading),
      az = 0.202 * a.length * Math.sin(a.heading);
    const bx = 0.202 * b.length * Math.cos(b.heading),
      bz = 0.202 * b.length * Math.sin(b.heading);
    let best = Number.POSITIVE_INFINITY,
      x = 0,
      z = 0;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const u = dx + i * ax - j * bx,
          v = dz + i * az - j * bz;
        const d = u * u + v * v;
        if (d < best) {
          best = d;
          x = u;
          z = v;
        }
      }
    const min = 0.113 * span;
    if (best >= min * min || best < 1e-8) return;
    const gain = (min / Math.sqrt(best) - 1) * (1 - Math.exp(-36 * step)) * 0.5;
    a.x += gain * x;
    a.z += gain * z;
    b.x -= gain * x;
    b.z -= gain * z;
  }

  function update(time: number, dt: number, night: number, portrait: number, reveal = 1) {
    const p = clamp(portrait, 0, 1);
    const w = mix(5.04, 1.98, p),
      h = mix(3.07, 4.62, p);
    if (dt === 0 && time === lastTime && night === lastNight && w === width && reveal === lastReveal) return;
    lastTime = time;
    lastNight = night;
    lastReveal = reveal;
    if (w !== width) {
      scale = 1 - 0.14 * p;
      school.forEach((f, i) => {
        f.x *= w / width;
        f.z *= h / height;
        f.length = initial[i][3] * scale;
      });
      width = w;
      height = h;
    }
    const elapsed = clamp(dt, 0, 0.12);
    const steps = Math.ceil(elapsed / 0.04);
    const goalX = clamp(targetX, -1.34 * width, 1.34 * width);
    const goalZ = clamp(targetZ, -1.27 * height, 1.27 * height);
    for (let s = 0; s < steps; s++) {
      const step = elapsed / steps;
      age += step;
      for (let i = 0; i < count; i++) steer(school[i], i, time, step, goalX, goalZ);
      // Advance all centres together after evaluating the separation forces.
      for (const f of school) {
        f.turn += (f.steering - f.turn) * (1 - Math.exp(-6 * step));
        f.heading += f.turn * step;
        f.x += f.speed * step * Math.cos(f.heading);
        f.z += f.speed * step * Math.sin(f.heading);
        f.beat += step * (2.68 + f.speed * 2.7 + Math.abs(f.turn) * 0.51);
        f.bite = Math.max(0, f.bite - step * 1.52);
      }
      for (let i = 0; i < count; i++)
        for (let j = i + 1; j < count; j++) separate(school[i], school[j], step);
    }
    for (let i = 0; i < count; i++) {
      const f = school[i];
      // Even on the strongest turn, the raised caudal lobe stays immersed.
      f.depth = f.length * 0.19 + 0.032 + (0.083 + 0.053 * Math.cos(time * 0.76 + i * 1.31)) * (1 - f.bite);
    }
    eaten = Math.max(eaten, smooth(age, 1.35, 5.71));
    bait.scatter(age, targetX, targetZ, eaten);
    bait.flakes.visible &&= reveal > 0.22;
    carp.swim(school, night);
  }
  update(0, 0, 0, 0);
  return { surface, fish: carp.object, update, feed };
}
