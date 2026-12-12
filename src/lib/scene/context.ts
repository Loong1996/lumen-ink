import type { createQuality } from './quality';
import type * as THREE from 'three';

export interface SceneCallbacks {
  onRippleSound?: () => void;
  onJourney?: (journey: number) => void;
  onProgress?: (progress: number) => void;
  onReady?: () => void;
}

export interface SceneHandle {
  dispose: () => void;
  syncThemeAndMode: () => void;
}

export interface SceneContext {
  quality: ReturnType<typeof createQuality>;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  track: <T extends { dispose(): void }>(item: T) => T;
  loadTex: (url: string, srgb?: boolean, repeat?: boolean) => THREE.Texture;
  uTime: { value: number };
  uWindStrength: { value: number };
  uWindGust: { value: number };
  uNightMix: { value: number };
  pointerNdc: THREE.Vector2;
  smoothPointer: THREE.Vector2;
  computeScrollJourney: () => number;
  getMode: () => 'sky' | 'washi';
  signal: AbortSignal;
  callbacks: SceneCallbacks;
}
