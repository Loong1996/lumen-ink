import * as THREE from 'three';
import { randomStream } from './pigment';
import { clamp, ease } from './voyage';

// Four taut silk panels billow between their bamboo ribs. Each face has its
// own full UV square, so the inscription can be read as the lantern turns.
function shell() {
  const xyz: number[] = [],
    uv: number[] = [],
    color: number[] = [],
    index: number[] = [];
  const columns = 10,
    rows = 12;
  for (let side = 0; side < 4; side++) {
    const a = side * Math.PI * 0.5;
    for (let row = 0; row <= rows; row++) {
      const t = row / rows;
      const width = 0.295 + 0.197 * Math.sin(t * 1.72) + 0.03 * Math.sin(t * Math.PI * 1.2);
      for (let column = 0; column <= columns; column++) {
        const u = column / columns;
        const x = (u * 2 - 1) * width,
          z = width + 0.068 * Math.sin(u * Math.PI) * (0.32 + Math.sin(t * Math.PI));
        const i = xyz.length / 3;
        xyz.push(
          x * Math.cos(a) + z * Math.sin(a),
          t * 1.4 - 0.68 + 0.049 * Math.sin(u * Math.PI) * t * t,
          z * Math.cos(a) - x * Math.sin(a)
        );
        uv.push(u, t);
        const light = [1, 0.64, 0.88, 0.72][side] * (1 - 0.21 * Math.abs(u - 0.6));
        color.push(light, light, light);
        if (row && column) index.push(i - columns - 2, i - columns - 1, i - 1, i - 1, i - columns - 1, i);
      }
    }
  }
  // The opening and the crown are both visible from below during the lift.
  for (const cap of [0, 1]) {
    const h = cap ? 0.72 : -0.68,
      w = cap ? 0.475 : 0.294;
    const i = xyz.length / 3;
    xyz.push(-w, h, w, w, h, w, w, h, -w, -w, h, -w);
    for (let j = 0; j < 4; j++) {
      uv.push(0.25 + 0.5 * (j % 2), cap ? 0.94 : 0.07);
      color.push(1, 1, 1);
    }
    index.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geometry.setIndex(index);
  return geometry;
}

function silk() {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 512;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const g = canvas.getContext('2d')!;
  function paint(text: string) {
    const random = randomStream(647);
    const light = g.createRadialGradient(191, 428, 18, 191, 371, 431);
    light.addColorStop(0, '#ffde7e');
    light.addColorStop(0.22, '#ffd273');
    light.addColorStop(0.47, '#ffaf43');
    light.addColorStop(0.86, '#ec4c20');
    light.addColorStop(1, '#9e281e');
    g.fillStyle = light;
    g.fillRect(0, 0, 384, 512);
    for (let i = 0; i < 2200; i++) {
      g.fillStyle = random() > 0.5 ? '#9b411112' : '#ffe5aa1a';
      g.fillRect(random() * 384, random() * 512, random() * 2, random() * 19);
    }
    g.fillStyle = '#752617bb';
    for (const x of [0, 378]) g.fillRect(x, 0, 6, 512);
    for (const y of [0, 16, 472, 484]) g.fillRect(0, y, 384, y === 484 ? 28 : 6);
    g.fillStyle = '#ffcf68';
    g.fillRect(0, 492, 384, 5);
    if (text) {
      const glyphs = Array.from(text);
      const lines =
        glyphs.length > 6
          ? [glyphs.slice(0, Math.ceil(glyphs.length / 2)), glyphs.slice(Math.ceil(glyphs.length / 2))]
          : [glyphs];
      const step = Math.min(126, 372 / lines[0].length);
      g.fillStyle = '#632313';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = String(step * 0.88) + 'px "Ink Inscription","Kaiti SC",KaiTi,"Songti SC",serif';
      lines.forEach((line, j) =>
        line.forEach((letter, i) =>
          g.fillText(
            letter,
            192 + (lines.length === 1 ? 0 : (0.5 - j) * step * 1.3),
            225 + (i - (line.length - 1) / 2) * step
          )
        )
      );
    }
    texture.needsUpdate = true;
  }
  paint('');
  return { texture, paint };
}

export function createLanterns(compact: boolean) {
  const random = randomStream(3118);
  const group = new THREE.Group();
  const geometry = shell();
  const material = new THREE.MeshBasicMaterial({
    map: silk().texture,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  const count = compact ? 57 : 91;
  const fleet = new THREE.InstancedMesh(geometry, material, count);
  fleet.frustumCulled = false;
  fleet.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const lamps = Array.from({ length: count }, (_, i) => ({
    x: (i % 2 ? -1 : 1) * (0.09 + random() * 0.92),
    phase: random(),
    rate: 0.015 + random() * 0.018,
    depth: i % 7 === 0 ? 5.8 + random() * 7 : 12 + random() * 26,
    size: 0.35 + random() * 0.72,
    wiggle: random() * 6.28,
  }));
  group.add(fleet);
  // Bound both GPU resources and the lifetime of any text typed by a visitor.
  const launches = Array.from({ length: 4 }, () => {
    const paper = silk();
    const lamp = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({ map: paper.texture, vertexColors: true, side: THREE.DoubleSide })
    );
    lamp.visible = false;
    group.add(lamp);
    return { lamp, paper, age: 99, side: 0, offset: 0 };
  });
  const temp = new THREE.Object3D();
  let next = 0;
  function place(origin: { x: number; y: number; z: number }, yaw: number) {
    group.position.set(origin.x, origin.y, origin.z);
    group.rotation.y = yaw;
  }
  function release(message: string, x = 0) {
    const item = launches[next % launches.length];
    item.age = 0;
    item.side = next++ % 2 ? -1 : 1;
    item.offset = x;
    item.paper.paint(Array.from(message.trim()).slice(0, 12).join(''));
    item.lamp.visible = true;
    for (const previous of launches) if (previous !== item && previous.age < 7) previous.age += 2.1;
  }
  function update(time: number, dt: number, aspect: number, portrait: number, weight: number) {
    group.visible = weight > 0.001;
    for (const item of launches) {
      if (item.age >= 14) continue;
      item.age += dt;
      if (item.age >= 14 || weight < 0.01) {
        item.age = 99;
        item.lamp.visible = false;
        item.paper.paint('');
        continue;
      }
      const u = item.age,
        retreat = ease(1, 11, u);
      const w = 1 - portrait * 0.32;
      const depth = 4.12 + retreat * 7.5;
      item.lamp.position.set(
        w * (item.offset * 0.88 + Math.sin(0.65 * u) * 0.22 + item.side * retreat * 2.2) - 0.248 * portrait,
        -3.15 +
          2.76 * ease(0, 2.1, u) +
          0.046 * u +
          retreat * 4.66 +
          Math.sin(u * 2.36) * 0.06 +
          u * u * 0.024,
        -depth
      );
      item.lamp.rotation.set(
        0.04 * Math.sin(u * 1.6),
        0.1 + 0.16 * Math.sin(time * 0.65) + item.side * u * 0.032,
        0.055 * Math.cos(u * 1.9)
      );
      item.lamp.scale.setScalar((0.96 - 0.12 * portrait) * weight);
    }
    if (!group.visible) return;
    lamps.forEach(({ x, phase, rate, depth, size, wiggle }, i) => {
      const k = (phase + time * rate) % 1;
      const range = clamp(aspect * 0.7 + 0.25);
      // Keep the upper-left inscription legible by sending the high lights
      // on that side deeper into the sky.
      const clearance = 1 - 0.81 * ease(0.42, 0.6, k) * (1 - ease(-0.57, 0.09 + portrait * 0.21, x));
      const alpha = ease(0, 0.17, k) * (1 - ease(0.88, 1, k)) * clearance;
      const z = depth + 0.39 * Math.cos(wiggle + 0.166 * time);
      const lane = x > 0.35 && x < 0.73 ? x - (x < 0.56 ? 0.23 : -0.27) : x;
      temp.position.set(
        lane * depth * aspect * (0.469 + 0.071 * portrait) + Math.sin(wiggle + time * 0.18) * 0.21,
        (-14.5 + k * 32.5) * (1 + 0.2 * portrait) + Math.sin(wiggle + time * 0.42) * 0.16,
        -z
      );
      temp.rotation.set(
        0.04 * Math.sin(time + wiggle),
        wiggle + time * 0.11,
        Math.sin(time * 1.4 + wiggle) * 0.1
      );
      temp.scale.setScalar(
        size * 0.62 * range * weight * alpha * (0.97 + 0.035 * Math.sin(time * 3.6 + wiggle))
      );
      temp.updateMatrix();
      fleet.setMatrixAt(i, temp.matrix);
    });
    fleet.instanceMatrix.needsUpdate = true;
  }
  return { group, place, release, update };
}
