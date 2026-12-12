import { createTerminal } from './terminal';
import { createWallTitle } from './wall';
import * as THREE from 'three';
import { createMonitorPreview } from './monitor-preview';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const channels = new Map([
  ['a_surface', 'sheet'],
  ['lettra', 'pond'],
  ['stay_curious', 'leaves'],
  ['tune_in', 'canopy'],
]);

// The glTF contains curved CRT surfaces without UVs. Project from the camera
// at the start of the pullback, then blend to screen-local coordinates.
function displayMaterial(
  texture: THREE.Texture,
  size: THREE.Vector3,
  isMain: boolean,
  terminal: THREE.Texture
) {
  return new THREE.ShaderMaterial({
    uniforms: {
      channel: { value: texture },
      terminal: { value: terminal },
      bounds: { value: new THREE.Vector2(size.x, size.y) },
      effect: { value: isMain ? 0 : 1 },
      switchChannel: { value: 0 },
      aspect: { value: isMain ? 1 : 16 / 9 },
    },
    vertexShader: `
      uniform vec2 bounds;
      varying vec2 vUv;
      varying vec4 vClip;
      void main() {
        vUv = position.xy / bounds + 0.5;
        vClip = projectionMatrix * modelViewMatrix * vec4(position,1.);
        gl_Position = vClip;
      }`,
    fragmentShader: `
      uniform sampler2D channel, terminal;
      uniform float effect, switchChannel, aspect;
      uniform vec2 bounds;
      varying vec2 vUv;
      varying vec4 vClip;
      void main() {
        vec2 screen = vClip.xy / vClip.w * 0.5 + 0.5;
        float ratio = bounds.x / bounds.y;
        vec2 scale = vec2(min(1.,ratio/aspect),min(1.,aspect/ratio));
        vec2 uv = mix(screen, (vUv - 0.5) * scale + 0.5, effect);
        vec3 color = texture2D(channel,uv).rgb;
        color = mix(color,texture2D(terminal,vUv).rgb,switchChannel);
        float line = sin(vUv.y * 1450.) * (1. - smoothstep(0.002,0.005,fwidth(vUv.y)));
        float edge = smoothstep(0.32,0.68,length(vUv-0.5));
        float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233)))*43758.5453);
        color = mix(color, color * (0.98 + line*0.12 - edge*0.36) + grain*0.065, effect);
        gl_FragColor = vec4(color,1.);
      }`,
  });
}

export function createFinale(loader: GLTFLoader, onFailure: () => void) {
  const desk = new THREE.Scene();
  desk.background = new THREE.Color('#090b0b');
  const camera = new THREE.PerspectiveCamera(34, 1, 0.01, 100);
  const target = new THREE.WebGLRenderTarget(1, 1);
  const resources = new Set<{ dispose(): void }>([target]);
  const previews: ReturnType<typeof createMonitorPreview>[] = [];
  let terminal: ReturnType<typeof createTerminal> | undefined;
  let wallTitle: ReturnType<typeof createWallTitle> | undefined;
  let lastView = '';
  let zoom = 0;
  const closeUp = new THREE.Vector3();
  const textures = new THREE.TextureLoader();
  const frame = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const orientation = new THREE.Quaternion();
  const dimensions = new THREE.Vector3();
  let hero: THREE.Mesh | undefined;
  let screen: THREE.ShaderMaterial | undefined;
  let authored: THREE.PerspectiveCamera | undefined;
  let mixer: THREE.AnimationMixer | undefined;
  let duration = 0;
  let started = false;
  let disposed = false;

  async function load() {
    // A direct jump can reach the desk before its posters have decoded.
    // Start them with the model and keep the shore visible until both are ready.
    const posters = new Map<string, THREE.Texture>();
    const images = Array.from(channels.values(), async (channel) => {
      try {
        const image = await textures.loadAsync('/lettra/posters/' + channel + '.webp');
        if (disposed) return image.dispose();
        posters.set(channel, image);
        resources.add(image);
      } catch {
        // A missing cover can use the terminal until its preview is played.
      }
    });
    const [gltf] = await Promise.all([loader.loadAsync('/lettra/models/tv-stack.glb'), ...images]);
    const root = gltf.scene;
    if (disposed) {
      root.traverse((node) => {
        if (node instanceof THREE.Mesh) {
          node.geometry.dispose();
          node.material.dispose();
          for (const value of Object.values(node.material))
            if (value instanceof THREE.Texture) value.dispose();
        }
      });
      return;
    }
    terminal = createTerminal(root, camera);
    resources.add(terminal);
    const terminalMap = terminal.texture;
    root.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      resources.add(node.geometry);
      const material = node.material as THREE.MeshStandardMaterial;
      resources.add(material);
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) resources.add(value);
      }
      const name = (node.userData.name || node.name).replace(/\.?\d+$/, '');
      if (name.startsWith('screen_glass_')) {
        node.visible = false;
      } else if (name.startsWith('screen_')) {
        const key = name.slice('screen_'.length);
        const main = key === 'hero';
        const poster = channels.get(key);
        if (!main && !poster) return;
        const texture = poster ? (posters.get(poster) ?? terminalMap) : target.texture;
        node.geometry.computeBoundingBox();
        const size = node.geometry.boundingBox.getSize(new THREE.Vector3());
        const display = displayMaterial(texture, size, main, terminalMap);
        resources.add(display);
        node.material = display;
        if (main) {
          hero = node;
          screen = display;
          dimensions.copy(size);
        } else if (poster && !disposed) {
          const link = document.querySelector<HTMLAnchorElement>(`[data-monitor="${poster}"]`);
          if (link) {
            const preview = createMonitorPreview(node, display, link, poster);
            previews.push(preview);
            resources.add(preview);
          }
        }
      } else if (material.emissiveMap) {
        // Lighting and contact shadows are baked into the model.
        const baked = new THREE.MeshBasicMaterial({ map: material.emissiveMap });
        resources.add(baked);
        node.material = baked;
      }
    });
    if (disposed) {
      resources.forEach((resource) => resource.dispose());
      return;
    }
    const modelCamera = gltf.cameras[0];
    if (!hero || !screen || !(modelCamera instanceof THREE.PerspectiveCamera)) {
      throw new Error('Missing desk camera or main screen');
    }
    authored = modelCamera;
    desk.add(root);
    wallTitle = createWallTitle(root);
    resources.add(wallTitle);
    mixer = new THREE.AnimationMixer(root);
    for (const clip of gltf.animations) {
      duration = Math.max(duration, clip.duration);
      mixer.clipAction(clip).play();
    }
  }

  function prepare() {
    if (started) return;
    started = true;
    load().catch((error) => {
      if (!disposed) {
        console.warn('Desk scene unavailable', error);
        onFailure();
      }
    });
  }

  function hidePreviews() {
    if (!lastView) return;
    zoom = 0;
    terminal?.hide();
    for (const preview of previews) preview.hide();
    lastView = '';
  }

  function render(
    renderer: THREE.WebGLRenderer,
    landscape: THREE.Scene,
    view: THREE.PerspectiveCamera,
    journey: number,
    footer: number,
    motionDt: number
  ) {
    // The footer may peek into view even at the chapter anchor on mobile.
    const showPreviews = journey >= 3.86 && footer < 0.25;
    if (!showPreviews) hidePreviews();
    if (journey <= 3 || !hero || !screen || !authored || !mixer) return false;
    const aspect = view.aspect;
    const exit = THREE.MathUtils.smoothstep(journey, 3, 3.55);
    const fly = THREE.MathUtils.clamp((journey - 3.55) / 0.45, 0, 1);
    const handoff = THREE.MathUtils.smoothstep(fly, 0, 0.3);
    // Scrub the camera and all objects together, including on reverse scroll.
    // Keep the very last sample just inside the clips so they don't wrap to 0.
    mixer.setTime(fly * (duration - 0.00001));
    desk.updateMatrixWorld(true);
    hero.getWorldPosition(frame);
    hero.getWorldQuaternion(orientation);
    hero.getWorldScale(axis);
    const screenWidth = dimensions.x * axis.x;
    const screenHeight = dimensions.y * axis.y;
    const lens = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const distance = (Math.min(screenWidth / aspect, screenHeight) / lens) * 0.87;
    axis.set(0, 0, 1).applyQuaternion(orientation);
    camera.position.copy(frame).addScaledVector(axis, distance * (1 + 0.31 * exit));
    camera.quaternion.copy(orientation);
    camera.position.lerp(authored.position, handoff);
    camera.quaternion.slerp(authored.quaternion, handoff);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    // Preserve the authored desktop composition, fitting the desk on narrow screens.
    const fit = Math.max(0, 1.78 / aspect - 1);
    camera.translateZ(camera.position.distanceTo(frame) * Math.min(fit, 1.45) * handoff);
    camera.translateY(-2.25 * footer * (1 + Math.min(fit, 1.45)));
    // Keep the screen legible above a phone's software keyboard. The visual
    // viewport may shrink independently of the WebGL canvas.
    const focus = terminal?.focused && (innerWidth < 768 || aspect < 0.8);
    const step = motionDt > 0 ? motionDt / 0.24 : 1;
    zoom = THREE.MathUtils.clamp(zoom + (focus ? step : -step), 0, 1);
    const viewport = window.visualViewport;
    const visibleHeight = viewport?.height ?? innerHeight;
    const top = viewport?.offsetTop ?? 0;
    if (zoom > 0) {
      const blend = THREE.MathUtils.smoothstep(zoom, 0, 1);
      const fitHeight = Math.max(
        screenWidth / (aspect * 0.82),
        (screenHeight * innerHeight) / (visibleHeight * 0.74)
      );
      closeUp.copy(frame).addScaledVector(axis, fitHeight / lens + 0.04);
      camera.position.lerp(closeUp, blend);
      camera.quaternion.slerp(orientation, blend);
      camera.translateY(((top + visibleHeight / 2) / innerHeight - 0.5) * fitHeight * blend);
    }
    camera.updateMatrixWorld(true);

    if (showPreviews) {
      const key = `${journey}:${footer}:${innerWidth}:${innerHeight}:${aspect}:${zoom}:${visibleHeight}:${top}`;
      if (lastView !== key) {
        for (const preview of previews) {
          if (zoom > 0) preview.hide();
          else preview.position(camera);
        }
        terminal?.position(hero);
        lastView = key;
      }
    }

    wallTitle?.update(journey, aspect);
    if (showPreviews) terminal?.update();
    screen.uniforms.effect.value = exit;
    screen.uniforms.aspect.value = aspect;
    screen.uniforms.switchChannel.value = THREE.MathUtils.smoothstep(journey, 3.79, 3.86);
    if (journey < 3.86) {
      const w = Math.max(1, Math.min(renderer.domElement.width, 2048, Math.round(2048 * aspect)));
      const h = Math.max(1, Math.round(w / aspect));
      target.setSize(w, h);
      renderer.setRenderTarget(target);
      renderer.render(landscape, view);
      renderer.setRenderTarget(null);
    }
    renderer.render(desk, camera);
    return true;
  }

  return {
    prepare,
    render,
    hidePreviews,
    get ready() {
      return !!mixer;
    },
    dispose() {
      disposed = true;
      mixer?.stopAllAction();
      resources.forEach((resource) => resource.dispose());
    },
  };
}
