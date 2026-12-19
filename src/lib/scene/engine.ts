/**
 * Lumen Ink's five-stop WebGL2 scene, adapted for the site's live writing feed.
 * The shoreline and the CRT desk use the same renderer as the sky and pond.
 * See public/lettra/LICENSE-JOYCO.txt for the reference and asset credits.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import type { SceneContext, SceneCallbacks, SceneHandle } from './context';
import { createQuality } from './quality';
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
  computeScrollJourney: () => number,
  callbacks: SceneCallbacks = {}
): SceneHandle {
  const abort = new AbortController();
  let disposed = false;
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(obj: T): T => {
    disposables.push(obj);
    return obj;
  };

  let width = window.innerWidth;
  let height = window.innerHeight;
  const quality = createQuality();
  const dpr = quality.pixelRatio(width, height);
  backCanvas.dataset.quality = quality.name;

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

    if (!quality.compact) {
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
  let assetsReady = false;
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
    if (quality.compact && /\/(leaf-clumps|hero-clouds-v2|falling-leaf|message-leaf-stem)\.webp$/.test(url)) {
      url = url.replace('/textures/', '/compact/');
    }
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
    quality,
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
  const depthOfField = createDepthOfField(ctx);
  const rig = createCameraRig(ctx, createSky(ctx));
  rig.resize(width, height);
  const leaves = createLeaves(ctx, fgScene, frontCanvas, rig);
  let pond: ReturnType<typeof createPond> | undefined;
  let finale: ReturnType<typeof createFinale> | undefined;
  const footer = document.getElementById('scene-footer');

  const dracoLoader = track(new DRACOLoader());
  dracoLoader.setDecoderPath('/lettra/draco/');
  const gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(dracoLoader);
  const canopy = createCanopy(ctx, gltfLoader);
  void Promise.all([imagesReady, canopy.ready]).then(() => {
    assetsReady = true;
  });

  window.addEventListener(
    'pointermove',
    (e) => {
      pointerNdc.set((2 * e.clientX) / width - 1, 1 - (2 * e.clientY) / height);
    },
    { passive: true, signal: abort.signal }
  );
  let rafId = 0;
  let lastNow = performance.now();
  function schedule() {
    if (rafId || disposed || document.hidden || getMode() === 'washi') return;
    rafId = requestAnimationFrame(animate);
  }

  function syncThemeAndMode() {
    const mode = getMode();
    callbacks.onJourney?.(computeScrollJourney());
    uNightMix.value = getIsDark() ? 1 : 0;
    if (mode === 'washi') {
      cancelAnimationFrame(rafId);
      rafId = 0;
      finale?.hidePreviews();
      drawPaper(washiCanvas);
      washiCanvas.style.opacity = '1';
      backCanvas.style.opacity = '0';
      frontCanvas.style.opacity = '0';
    } else {
      washiCanvas.style.opacity = '0';
      backCanvas.style.opacity = '1';
      schedule();
    }
  }

  syncThemeAndMode();
  function resizeRenderers() {
    const ratio = quality.pixelRatio(width, height);
    backCanvas.dataset.quality = quality.name;
    for (const layer of [renderer, fgRenderer]) {
      layer?.setDrawingBufferSize(width, height, ratio);
    }
  }

  let resizeTimer: ReturnType<typeof setTimeout>;
  window.addEventListener(
    'resize',
    () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        width = window.innerWidth;
        height = window.innerHeight;
        resizeRenderers();
        rig.resize(width, height);
        if (getMode() === 'washi') drawPaper(washiCanvas);
        else schedule();
      }, 100);
    },
    { passive: true, signal: abort.signal }
  );
  window.addEventListener('scroll', schedule, { passive: true, signal: abort.signal });
  document.addEventListener('visibilitychange', schedule, { signal: abort.signal });
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let prevJourney = -1;
  function animate(now: number) {
    rafId = 0;
    if (disposed || document.hidden || getMode() === 'washi' || !renderer) return;

    const frameTime = (now - lastNow) / 1000;
    const dt = Math.min(0.05, frameTime);
    lastNow = now;

    const journey = computeScrollJourney();
    if (Math.abs(journey - prevJourney) > 0.0002) {
      prevJourney = journey;
      callbacks.onJourney?.(journey);
    }

    // Journey 3 is the entire reading sheet. A jump from the hero can land
    // here without ever visiting the pond. Keep the static sky and sleep
    // until another scroll, resize or theme change needs a frame.
    if (journey === 3 && !pond) {
      backCanvas.dataset.reading = '';
      if (!initialFrame) callbacks.onReady?.();
      return;
    }
    if (backCanvas.hasAttribute('data-reading')) delete backCanvas.dataset.reading;
    schedule();

    if (initialFrame && quality.sample(frameTime)) resizeRenderers();
    // Allocate the wave buffers, pond textures and koi only as the reader
    // approaches the dive. This also works for deep links and instant jumps.
    if (journey > 0.52 && !pond) {
      const bank = createPond(ctx, rig.pondOrigin, leaves.fallingLeafTex);
      pond = bank;
      void canopy.ready.then((rocks) => {
        if (rocks && !disposed) bank.shore.addRocks(rocks);
      });
    }
    const motionDt = motion.matches ? 0 : dt;
    uTime.value += motionDt;

    const scrollGust = smoothstep(0.05, 0.4, journey) * (1 - smoothstep(0.95, 1.25, journey));
    uWindGust.value =
      Math.max(0, Math.sin(uTime.value * 0.37) * 0.2 + Math.sin(uTime.value * 0.83) * 0.09) +
      scrollGust * 0.65;
    if (motion.matches) smoothPointer.set(0, 0);
    else smoothPointer.lerp(pointerNdc, 1 - Math.exp(-4.0 * dt));

    rig.place(journey, width, pond?.shore.folio.update(dt) ?? 0);
    canopy.heroGroup.visible = journey < 1.55;
    if (journey > 3 && !finale) {
      finale = track(
        createFinale(gltfLoader, () => {
          backCanvas.dataset.fallback = 'desk';
        })
      );
      finale.prepare();
    }
    const leafVisibility = leaves.update(journey, motionDt, width, pond?.landLeaf);
    pond?.update(journey, motionDt, width, !!finale?.ready);
    const footerProgress =
      journey >= 4 && footer ? clamp(1 - footer.getBoundingClientRect().top / height, 0, 1) : 0;
    if (
      !finale?.render(renderer, scene, camera, journey, footerProgress, motionDt) &&
      !depthOfField(journey)
    ) {
      renderer.render(scene, camera);
    }
    if (fgRenderer && leafVisibility > 0.02) {
      fgRenderer.render(fgScene, camera);
    }
    if (!initialFrame && assetsReady) {
      initialFrame = true;
      callbacks.onReady?.();
    }
  }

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
