import * as THREE from 'three';
import type { SceneContext } from './context';

export const POND_DOMAIN = 54;
export const waveCenterX = 6;
export const RIPPLE_RES = 512;

export function createWaves(ctx: SceneContext) {
  const { track, renderer } = ctx;
  // Ping-pong 2D wave simulation render targets (R = current height, G = previous height)
  const rtOpts: THREE.RenderTargetOptions = {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    depthBuffer: false,
    stencilBuffer: false,
  };
  const waveRTs = [
    track(new THREE.WebGLRenderTarget(RIPPLE_RES, RIPPLE_RES, rtOpts)),
    track(new THREE.WebGLRenderTarget(RIPPLE_RES, RIPPLE_RES, rtOpts)),
  ];
  let waveIdx = 0;

  const uFingerPrev = { value: new THREE.Vector2(10, 10) };
  const uFingerCurr = { value: new THREE.Vector2(10, 10) };
  const uFingerStrength = { value: 0 };
  const uDropImpulse = { value: new THREE.Vector4(10, 10, 0, 0.025) }; // xy = uv, z = strength, w = radius
  const uKoiWakes = Array.from({ length: 5 }, () => new THREE.Vector4(10, 10, 0, 0.02));

  const waveSimScene = new THREE.Scene();
  const waveSimCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const waveSimMat = track(
    new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uPrevTex: { value: waveRTs[0].texture },
        uTexel: { value: 1 / RIPPLE_RES },
        uFingerPrev,
        uFingerCurr,
        uFingerStrength,
        uDrop: uDropImpulse,
        uKoi0: { value: uKoiWakes[0] },
        uKoi1: { value: uKoiWakes[1] },
        uKoi2: { value: uKoiWakes[2] },
        uKoi3: { value: uKoiWakes[3] },
        uKoi4: { value: uKoiWakes[4] },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec2 vUv;
        uniform sampler2D uPrevTex;
        uniform float uTexel;
        uniform vec2 uFingerPrev;
        uniform vec2 uFingerCurr;
        uniform float uFingerStrength;
        uniform vec4 uDrop;
        uniform vec4 uKoi0;
        uniform vec4 uKoi1;
        uniform vec4 uKoi2;
        uniform vec4 uKoi3;
        uniform vec4 uKoi4;

        float segGaussian(vec2 uv, vec2 a, vec2 b, float rad) {
          vec2 pa = uv - a;
          vec2 ba = b - a;
          float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-8), 0.0, 1.0);
          float d = length(pa - ba * h) / max(rad, uTexel * 2.0);
          float d2 = d * d;
          return exp(-d2 * 2.0) - exp(-d2 * 0.5) * 0.25;
        }

        float koiImpulse(vec2 uv, vec4 kw) {
          if (kw.z <= 0.0001) return 0.0;
          float d = length(uv - kw.xy) / max(kw.w, uTexel * 2.0);
          return kw.z * exp(-d * d * 1.8);
        }

        void main() {
          vec4 cur = texture2D(uPrevTex, vUv);
          float n = texture2D(uPrevTex, vUv + vec2(0.0, uTexel)).r;
          float s = texture2D(uPrevTex, vUv - vec2(0.0, uTexel)).r;
          float e = texture2D(uPrevTex, vUv + vec2(uTexel, 0.0)).r;
          float w = texture2D(uPrevTex, vUv - vec2(uTexel, 0.0)).r;
          float ne = texture2D(uPrevTex, vUv + vec2(uTexel, uTexel)).r;
          float nw = texture2D(uPrevTex, vUv + vec2(-uTexel, uTexel)).r;
          float se = texture2D(uPrevTex, vUv + vec2(uTexel, -uTexel)).r;
          float sw = texture2D(uPrevTex, vUv + vec2(-uTexel, -uTexel)).r;

          float lap = ((n + s + e + w) * 4.0 + (ne + nw + se + sw) - cur.r * 20.0) / 6.0;
          vec2 borderDist = min(vUv, 1.0 - vUv);
          float edgeAbsorb = mix(0.82, 1.0, smoothstep(0.0, 0.06, min(borderDist.x, borderDist.y)));

          float nextH = (cur.r * 2.0 - cur.g + lap * 0.48) * 0.962 * edgeAbsorb;

          if (uFingerStrength > 0.0001) {
            nextH -= uFingerStrength * segGaussian(vUv, uFingerPrev, uFingerCurr, 0.006);
          }
          if (uDrop.z > 0.0001) {
            float dr = length(vUv - uDrop.xy) / max(uDrop.w, uTexel * 3.0);
            nextH -= uDrop.z * cos(dr * 3.14159) * exp(-dr * dr);
          }

          nextH -= koiImpulse(vUv, uKoi0);
          nextH -= koiImpulse(vUv, uKoi1);
          nextH -= koiImpulse(vUv, uKoi2);
          nextH -= koiImpulse(vUv, uKoi3);
          nextH -= koiImpulse(vUv, uKoi4);

          nextH = clamp(nextH, -1.5, 1.5);
          gl_FragColor = vec4(nextH, cur.r, 0.0, 1.0);
        }
      `,
    })
  );
  waveSimScene.add(new THREE.Mesh(track(new THREE.PlaneGeometry(2, 2)), waveSimMat));

  const uWaveTex = { value: waveRTs[0].texture };
  function step() {
    const readRT = waveRTs[waveIdx];
    const writeRT = waveRTs[1 - waveIdx];
    waveSimMat.uniforms.uPrevTex.value = readRT.texture;
    renderer.setRenderTarget(writeRT);
    renderer.render(waveSimScene, waveSimCam);
    renderer.setRenderTarget(null);
    waveIdx = 1 - waveIdx;

    uWaveTex.value = writeRT.texture;
    uFingerStrength.value *= 0.6;
    uDropImpulse.value.z = 0;
  }
  return { step, uWaveTex, uFingerPrev, uFingerCurr, uFingerStrength, uDropImpulse, uKoiWakes };
}
