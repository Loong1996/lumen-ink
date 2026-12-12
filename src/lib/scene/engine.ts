/**
 * Lumen Ink's five-stop WebGL2 scene, adapted for the site's live writing feed.
 * The shoreline and the CRT desk use the same renderer as the sky and pond.
 * See public/lettra/LICENSE-JOYCO.txt for the reference and asset credits.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import type { SceneContext, SceneCallbacks, SceneHandle } from './context';
import { createJourneyReader } from './journey';
import { createDepthOfField } from './depth-of-field';
import { createSky } from './sky';
import { createCameraRig } from './camera';
import { createCanopy } from './canopy';
import { createLeaves } from './leaves';
import { createPond } from './pond';
import { createFinale } from './finale';
import { drawPaper } from './paper';
import { smoothstep, clamp } from './math';

export function mountScene(
  backCanvas: HTMLCanvasElement,
  frontCanvas: HTMLCanvasElement,
  washiCanvas: HTMLCanvasElement,
  isHome: boolean,
  callbacks: SceneCallbacks = {}
): SceneHandle {
  const computeScrollJourney = isHome ? createJourneyReader() : () => 0;
  const abort = new AbortController();
  let disposed = false;
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(obj: T): T => {
    disposables.push(obj);
    return obj;
  };

  let width = window.innerWidth;
  let height = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  const getMode = (): 'sky' | 'washi' =>
    document.documentElement.dataset.scene === 'washi' ? 'washi' : 'sky';
  const getIsDark = (): boolean =>
    document.documentElement.classList.contains('dark') || document.documentElement.dataset.theme === 'dark';

  let renderer: THREE.WebGLRenderer | null = null;
  let fgRenderer: THREE.WebGLRenderer | null = null;

  try {
    const context = backCanvas.getContext('webgl2', {
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    if (!context) throw new Error('WebGL2 unavailable');
    renderer = new THREE.WebGLRenderer({ canvas: backCanvas, context, antialias: true });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);

    if (isHome) {
      fgRenderer = new THREE.WebGLRenderer({
        canvas: frontCanvas,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
      fgRenderer.outputColorSpace = THREE.SRGBColorSpace;
      fgRenderer.setClearColor(0x000000, 0);
      fgRenderer.setPixelRatio(dpr);
      fgRenderer.setSize(width, height, false);
      frontCanvas.style.display = 'block';
    } else {
      frontCanvas.style.display = 'none';
    }
  } catch (error) {
    renderer?.dispose();
    fgRenderer?.dispose();
    throw error;
  }

  const scene = new THREE.Scene();
  const fgScene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, width / Math.max(1, height), 0.1, 120);

  const uTime = { value: 0 };
  const uWindStrength = { value: 0.64 };
  const uWindGust = { value: 0 };
  const uNightMix = { value: getIsDark() ? 1 : 0 };
  let initialFrame = false;
  let assetsReady = !isHome;
  const loading = new THREE.LoadingManager();
  loading.onProgress = (_, loaded, total) => {
    if (!disposed && !initialFrame) callbacks.onProgress?.(loaded / total);
  };
  const imagesReady = new Promise<void>((resolve) => {
    loading.onLoad = resolve;
  });
  const texLoader = new THREE.TextureLoader(loading);
  const textures = new Map<string, THREE.Texture>();
  const loadTex = (url: string, srgb = true, repeat = false): THREE.Texture => {
    const key = [url, srgb, repeat].join('|');
    const cached = textures.get(key);
    if (cached) return cached;
    const t = track(texLoader.load(url));
    textures.set(key, t);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    if (repeat) {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
    }
    return t;
  };

  const pointerNdc = new THREE.Vector2(0, 0);
  const smoothPointer = new THREE.Vector2(0, 0);

  const ctx: SceneContext = {
    scene,
    camera,
    renderer,
    track,
    loadTex,
    uTime,
    uWindStrength,
    uWindGust,
    uNightMix,
    pointerNdc,
    smoothPointer,
    signal: abort.signal,
    computeScrollJourney,
    getMode,
    callbacks,
  };
  const depthOfField = isHome ? createDepthOfField(ctx) : undefined;
  const rig = createCameraRig(ctx, createSky(ctx));
  rig.resize(width, height);
  const leaves = createLeaves(ctx, fgScene, frontCanvas, isHome, rig);
  const pond = isHome ? createPond(ctx, rig.pondOrigin, leaves.fallingLeafTex) : undefined;
  let canopy: ReturnType<typeof createCanopy> | undefined;
  let finale: ReturnType<typeof createFinale> | undefined;
  const footer = document.getElementById('scene-footer');

  if (pond) {
    const dracoLoader = track(new DRACOLoader());
    dracoLoader.setDecoderPath('/lettra/draco/');
    const gltfLoader = new GLTFLoader();
    gltfLoader.setDRACOLoader(dracoLoader);
    finale = track(
      createFinale(gltfLoader, () => {
        backCanvas.dataset.fallback = 'desk';
      })
    );

    canopy = createCanopy(ctx, gltfLoader, pond.shore);
    void Promise.all([imagesReady, canopy.ready]).then(() => {
      assetsReady = true;
    });
  } else {
    window.addEventListener(
      'pointermove',
      (e) => {
        pointerNdc.set((2 * e.clientX) / width - 1, 1 - (2 * e.clientY) / height);
      },
      { passive: true, signal: abort.signal }
    );
  }
  function syncThemeAndMode() {
    const mode = getMode();
    callbacks.onJourney?.(computeScrollJourney());
    uNightMix.value = getIsDark() ? 1 : 0;
    if (mode === 'washi') {
      finale?.hidePreviews();
      drawPaper(washiCanvas);
      washiCanvas.style.opacity = '1';
      backCanvas.style.opacity = '0';
      frontCanvas.style.opacity = '0';
    } else {
      washiCanvas.style.opacity = '0';
      backCanvas.style.opacity = '1';
    }
  }

  syncThemeAndMode();
  let resizeTimer: ReturnType<typeof setTimeout>;
  window.addEventListener(
    'resize',
    () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        width = window.innerWidth;
        height = window.innerHeight;
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        renderer?.setPixelRatio(dpr);
        renderer?.setSize(width, height, false);
        fgRenderer?.setPixelRatio(dpr);
        fgRenderer?.setSize(width, height, false);
        rig.resize(width, height);
        if (getMode() === 'washi') drawPaper(washiCanvas);
      }, 100);
    },
    { passive: true, signal: abort.signal }
  );
  let rafId = 0;
  let lastNow = performance.now();
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let prevJourney = -1;
  function animate(now: number) {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);

    const dt = Math.min(0.05, (now - lastNow) / 1000);
    lastNow = now;

    const journey = computeScrollJourney();
    if (Math.abs(journey - prevJourney) > 0.0002) {
      prevJourney = journey;
      callbacks.onJourney?.(journey);
    }

    if (getMode() === 'washi' || !renderer) return;

    const motionDt = motion.matches ? 0 : dt;
    uTime.value += motionDt;

    const scrollGust = smoothstep(0.05, 0.4, journey) * (1 - smoothstep(0.95, 1.25, journey));
    uWindGust.value =
      Math.max(0, Math.sin(uTime.value * 0.37) * 0.2 + Math.sin(uTime.value * 0.83) * 0.09) +
      scrollGust * 0.65;
    if (motion.matches) smoothPointer.set(0, 0);
    else smoothPointer.lerp(pointerNdc, 1 - Math.exp(-4.0 * dt));

    rig.place(journey, width, pond?.shore.folio.update(dt) ?? 0);
    if (canopy) canopy.heroGroup.visible = journey < 1.55;
    if (journey > 1.2) finale?.prepare();
    const leafVisibility = leaves.update(journey, motionDt, width, pond?.landLeaf);
    pond?.update(journey, motionDt, width, !!finale?.ready);
    const footerProgress =
      journey >= 4 && footer ? clamp(1 - footer.getBoundingClientRect().top / height, 0, 1) : 0;
    if (
      !finale?.render(renderer, scene, camera, journey, footerProgress, motionDt) &&
      !depthOfField?.(journey)
    ) {
      renderer.render(scene, camera);
    }
    if (fgRenderer && isHome && leafVisibility > 0.02) {
      fgRenderer.render(fgScene, camera);
    }
    if (!initialFrame && assetsReady) {
      initialFrame = true;
      callbacks.onReady?.();
    }
  }

  rafId = requestAnimationFrame(animate);

  return {
    syncThemeAndMode,
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(resizeTimer);
      abort.abort();
      for (const d of disposables) {
        try {
          d.dispose();
        } catch {
          // ignore
        }
      }
      renderer?.dispose();
      fgRenderer?.dispose();
    },
  };
}
