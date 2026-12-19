import * as THREE from 'three';
import { Paint } from './study-model';
import { grain, makeRoom } from './study-room';
import type { makeRoute } from './camera';
import { paperY } from './coordinates';
import { makeDesk } from './study-desk';

const { lerp, smoothstep } = THREE.MathUtils;

export function createStudy(compact: boolean, art: THREE.Texture) {
  const scene = new THREE.Group();
  scene.name = '烟岚渡 · 月下书斋';
  const boards = new Paint(grain(compact));
  makeRoom(scene, boards, compact);
  const { rack, plum, lamp, silk, bounce, spill, glow } = makeDesk(scene, boards, compact);
  boards.build(scene, '书斋 · 木纹');
  const paper = new THREE.Mesh(
    new THREE.PlaneGeometry(3, 2),
    new THREE.MeshBasicMaterial({ map: art, toneMapped: false })
  );
  paper.name = '书斋 · 宣纸';
  paper.rotation.x = -Math.PI / 2;
  paper.position.y = paperY;
  scene.add(paper);

  scene.traverse((node) => node.layers.set(3));
  const localRotation = new THREE.Quaternion();
  function place(layout: ReturnType<typeof makeRoute>['study']) {
    const { x, y, z, yaw, phone } = layout;
    scene.position.set(x, y, z);
    scene.rotation.y = yaw;
    lamp.position.set(lerp(-2.282, -1.62, phone), 0, lerp(-0.951, -1.537, phone));
    lamp.scale.setScalar(1 - 0.17 * phone);
    rack.position.set(lerp(2.352, 1.698, phone), 0, -1.504);
    rack.scale.setScalar(1 - 0.239 * phone);
    rack.rotation.y = -0.129;
    plum.position.set(lerp(3.603, 2.63, phone), 0, -1.212 - phone * 0.594);
    plum.scale.set(0.99 - 0.2 * phone, 0.992, 0.97);
  }
  function update(focus: number, time: number, night: number, camera: THREE.Camera) {
    const pulse = 1 + 0.026 * Math.sin(time * 2.94) + 0.017 * Math.sin(time * 7.52);
    silk.material.color.setScalar(pulse * (1.02 + night * 0.15));
    glow.material.opacity = (0.208 + night * 0.23) * pulse;
    glow.material.opacity *= 1 - smoothstep(focus, 0.18, 0.78);
    glow.visible = glow.material.opacity > 0;
    glow.quaternion.copy(localRotation.copy(scene.quaternion).invert()).multiply(camera.quaternion);
    bounce.material.opacity = (0.174 + night * 0.186) * pulse;
    spill.material.opacity = (0.051 + night * 0.103) * pulse;
    // Keep the warm paper separate from the cool night wash.
    paper.material.color.setRGB(1, 1 - 0.128 * night, 0.98 - 0.51 * night);
  }
  return { scene, paper, place, update };
}
