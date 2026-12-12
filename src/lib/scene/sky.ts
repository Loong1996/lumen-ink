import * as THREE from 'three';
import type { SceneContext } from './context';

export function createSky(ctx: SceneContext) {
  const { scene, track, loadTex, uTime, uNightMix } = ctx;
  const uHorizon = { value: 0 };
  const cloudsTex = loadTex('/lettra/textures/hero-clouds-v2.webp', false, false);
  const uSkyCenter = { value: new THREE.Vector2(0, 0) };
  const uSkyHalf = { value: new THREE.Vector2(1.1, 0.62) };
  const uCamWorldMatrix = { value: new THREE.Matrix4() };
  const uCamInvProj = { value: new THREE.Matrix4() };

  const skyGeom = track(new THREE.PlaneGeometry(2, 2));
  const skyMat = track(
    new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uClouds: { value: cloudsTex },
        uTime,
        uNightMix,
        uHorizon,
        uSkyCenter,
        uSkyHalf,
        uCamWorldMatrix,
        uCamInvProj,
      },
      vertexShader: /* glsl */ `
        varying vec2 vNdc;
        void main() {
          vNdc = position.xy;
          gl_Position = vec4(position.xy, 0.9999, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec2 vNdc;
        uniform sampler2D uClouds;
        uniform float uTime;
        uniform float uNightMix;
        uniform float uHorizon;
        uniform vec2 uSkyCenter;
        uniform vec2 uSkyHalf;
        uniform mat4 uCamWorldMatrix;
        uniform mat4 uCamInvProj;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        float fbm(vec2 p) {
          float s = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            s += a * vnoise(p);
            p *= 2.07;
            a *= 0.5;
          }
          return s;
        }

        vec3 skyGradient(float deg) {
          vec3 c0 = vec3(143.0, 187.0, 226.0) / 255.0;
          vec3 c1 = vec3(104.0, 180.0, 248.0) / 255.0;
          vec3 c2 = vec3(55.0, 161.0, 255.0) / 255.0;
          vec3 c3 = vec3(30.0, 148.0, 255.0) / 255.0;
          vec3 c4 = vec3(11.0, 139.0, 254.0) / 255.0;
          vec3 c5 = vec3(2.0, 132.0, 252.0) / 255.0;
          vec3 c6 = vec3(0.0, 116.0, 232.0) / 255.0;
          vec3 c7 = vec3(0.0, 99.0, 210.0) / 255.0;
          vec3 c8 = vec3(0.0, 82.0, 186.0) / 255.0;

          vec3 col = c0;
          col = mix(col, c1, clamp((deg - (-2.0)) / 3.5, 0.0, 1.0));
          col = mix(col, c2, clamp((deg - 1.5) / 3.5, 0.0, 1.0));
          col = mix(col, c3, clamp((deg - 5.0) / 4.0, 0.0, 1.0));
          col = mix(col, c4, clamp((deg - 9.0) / 4.0, 0.0, 1.0));
          col = mix(col, c5, clamp((deg - 13.0) / 6.0, 0.0, 1.0));
          col = mix(col, c6, clamp((deg - 19.0) / 8.0, 0.0, 1.0));
          col = mix(col, c7, clamp((deg - 27.0) / 18.0, 0.0, 1.0));
          col = mix(col, c8, clamp((deg - 45.0) / 45.0, 0.0, 1.0));
          return col;
        }

        void main() {
          vec4 viewRayH = uCamInvProj * vec4(vNdc, -1.0, 1.0);
          vec3 viewDir = normalize(viewRayH.xyz / max(viewRayH.w, 1e-4));
          vec3 worldDir = normalize((uCamWorldMatrix * vec4(viewDir, 0.0)).xyz);

          float elev = asin(clamp(worldDir.y, -1.0, 1.0));
          float deg = elev * 57.2957795;
          vec3 sky = skyGradient(deg);


          if (worldDir.y > 0.01) {
            vec2 proj = worldDir.xz / (worldDir.y + 0.14);
            vec2 axis = vec2(-0.522687, -0.852524);
            vec2 E = vec2(
              dot(proj, vec2(axis.y, -axis.x)) * 5.6,
              (dot(proj, axis) + uTime * 0.014) * 0.38
            );
            float warp = vnoise(E * 0.35 + 7.3);
            float n = fbm(vec2(E.x + warp * 0.9, E.y)) + vnoise(vec2(E.x * 1.3, E.y * 5.0)) * 0.22;
            float streak = smoothstep(0.66, 0.86, n) * smoothstep(0.03, 0.24, worldDir.y);
            sky = mix(sky, vec3(0.91, 0.945, 1.0), streak * 0.58);
          }

          // Project real painted hero-clouds-v2.webp onto horizon view window
          float fwd = max(-viewDir.z, 1e-4);
          vec2 screenProj = (viewDir.xy / fwd - uSkyCenter) / (uSkyHalf * 2.0) + 0.5;
          vec2 uvMin = vec2(0.14531, 0.08188);
          vec2 uvMax = vec2(0.85469, 0.79146);
          vec2 cloudUv = uvMin + screenProj * (uvMax - uvMin);

          float inBounds = step(0.0, cloudUv.x) * step(cloudUv.x, 1.0) *
                           step(0.0, cloudUv.y) * step(cloudUv.y, 1.0) * step(0.0, -viewDir.z);
          vec2 feather2 = smoothstep(vec2(0.0), vec2(0.045), min(cloudUv, 1.0 - cloudUv));
          float edgeMask = feather2.x * feather2.y * inBounds;

          vec4 cloudSample = texture2D(uClouds, clamp(cloudUv, 0.0, 1.0));
          // hero-clouds-v2.webp stores linear/sRGB painted cumulus clouds
          sky = mix(sky, cloudSample.rgb, cloudSample.a * edgeMask);

          // Night-mode twilight transform if user toggles dark theme
          vec3 nightSky = sky * vec3(0.16, 0.22, 0.38) + vec3(0.02, 0.04, 0.09);
          sky = mix(sky, nightSky, uNightMix);

          // The bottom of the painted clouds and the far water share a horizon.
          float air = smoothstep(uHorizon, uHorizon + radians(1.5), elev);
          vec3 haze = vec3(143.0, 187.0, 226.0) / 255.0;
          haze = mix(haze, haze * vec3(0.16, 0.22, 0.38) + vec3(0.02, 0.04, 0.09), uNightMix);
          sky = mix(haze, sky, air);
          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    })
  );
  const skyQuad = new THREE.Mesh(skyGeom, skyMat);
  skyQuad.renderOrder = -1000;
  skyQuad.frustumCulled = false;
  scene.add(skyQuad);

  return { uHorizon, uSkyCenter, uSkyHalf, uCamWorldMatrix, uCamInvProj };
}
