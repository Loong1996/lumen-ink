import * as THREE from 'three';
import { createBridge } from './bridge';
import { createBell } from './bell';
import { createTemple } from './temple';
import { createTemplePath } from './path';
import { createValley } from './cliffs';
import type { makeRoute } from './camera';
import type { Pigments } from './pigment';

type Route = ReturnType<typeof makeRoute>;

// Thin the ink with optical distance in both the main and reflected cameras.
// This grades the actual stone and timber. There is no separate backdrop.
function mist(root: THREE.Object3D) {
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || !(node.material instanceof THREE.MeshBasicMaterial)) return;
    const material: THREE.MeshBasicMaterial = node.material;
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        float range = 1.0 / gl_FragCoord.w;
        float depth = smoothstep(9.,25.,range)*.13 + smoothstep(16.,46.,range)*.19;
        outgoingLight = mix(outgoingLight,vec3(.915),depth);
        #include <opaque_fragment>
      `
      );
    };
  });
}

// Keep a single crossing and hilltop in the world from the first view to the
// last. Only a change of aspect ratio can recompose the banks of the river.
export function createLandmarks(pigments: Pigments, compact: boolean) {
  const group = new THREE.Group();
  const bridge = createBridge(compact);
  const bell = createBell(compact);
  const temple = createTemple(224);
  temple.object.add(createValley(pigments, compact, 'temple'));
  const bluff = createValley(pigments, compact, 'pavilion');
  bluff.position.set(-0.41, -3.03, 0);
  bluff.scale.set(0.685, 1.62, 1.05);
  bell.group.add(bluff);
  mist(bridge.object);
  mist(bell.group);
  group.add(bridge.object, bell.group, temple.object);

  let path: ReturnType<typeof createTemplePath> | undefined;
  let layout: Route | undefined;
  function arrange(route: Route) {
    if (layout && route.spread === layout.spread && route.portrait === layout.portrait) return;
    const { bridge: arch, bell: tower, temple: abbey } = route;
    bridge.object.position.set(arch.x, 0, arch.z);
    bridge.object.scale.setScalar(arch.scale);
    bell.group.rotation.y = tower.yaw;
    bell.group.position.set(tower.x, tower.y, tower.z);
    bell.group.scale.setScalar(tower.scale);
    temple.object.rotation.y = abbey.yaw;
    temple.object.position.set(abbey.x, abbey.y, abbey.z);
    temple.object.scale.setScalar(abbey.scale);
    if (path) {
      group.remove(path);
      path.material.dispose();
      path.geometry.dispose();
    }
    path = createTemplePath(route);
    mist(path);
    group.add(path);
    layout = route;
  }
  function update(time: number, night: number, rain: number, toll: number) {
    // The traveller starts on the west bank and reaches the crest as the
    // guided camera approaches. Reversing the scroll never restarts the walk.
    bridge.update((time - 33) * 0.5, night, rain);
    const glow = bell.update(time, toll, night);
    temple.update(time, Math.min(1, night + glow));
  }
  return { group, arrange, update };
}
