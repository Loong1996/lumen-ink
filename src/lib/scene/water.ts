import { createLettering, sceneHeading } from './lettering';
import * as THREE from 'three';
import type { SceneContext } from './context';
import { POND_DOMAIN, waveCenterX, RIPPLE_RES, type createWaves } from './waves';

export function createWater(
  ctx: SceneContext,
  pondGroup: THREE.Group,
  waves: ReturnType<typeof createWaves>,
  waterNoiseTex: THREE.Texture
) {
  const { track, loadTex, uTime, uNightMix } = ctx;
  const voronoiTex = loadTex('/lettra/textures/voronoi-tiled.webp', false, true);
  // 5A. Expansive Mossy Stone Pond Bed (z = -1.65 in pondGroup space)
  const bedGeom = track(new THREE.PlaneGeometry(440, 440));
  const bedMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uVoronoi: { value: voronoiTex },
        uNoise: { value: waterNoiseTex },
        uTime,
        uNightMix,
      },
      vertexShader: /* glsl */ `
          varying vec2 vWorldXY;
          varying vec3 vMvPos;
          void main() {
            vWorldXY = position.xy;
            vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
            vMvPos = mvPos.xyz;
            gl_Position = projectionMatrix * mvPos;
          }
        `,
      fragmentShader: /* glsl */ `
          precision highp float;
          varying vec2 vWorldXY;
          varying vec3 vMvPos;
          uniform sampler2D uVoronoi;
          uniform sampler2D uNoise;
          uniform float uTime;
          uniform float uNightMix;
          void main() {
            vec2 p = vWorldXY * 0.22;
            vec2 drift = texture2D(uNoise, p * 0.35 + uTime * vec2(0.008, 0.006)).rg - 0.5;
            float stones = texture2D(uVoronoi, (vWorldXY + drift * 0.8) / 4.2).r;
            float mottle = texture2D(uNoise, vWorldXY * 0.09).b;

            vec3 deepBed = vec3(0.012, 0.145, 0.158);
            vec3 mossy   = vec3(0.03, 0.24, 0.198);
            vec3 pebble  = vec3(0.05, 0.29, 0.19);

            vec3 col = mix(deepBed, mossy, smoothstep(0.2, 0.75, mottle));
            col = mix(col, pebble, smoothstep(0.55, 0.85, 1.0 - stones) * 0.45);
            float vig = 1.0 - smoothstep(6.0, 32.0, length(vWorldXY * vec2(0.85, 1.0)));
            col *= mix(0.72, 1.06, vig);
            col = mix(col, col * 0.52, uNightMix);

            // Fog is measured along the view axis, ending at the far clip.
            float distanceT = smoothstep(16.0, 118.5, -vMvPos.z);
            vec3 haze = vec3(143.0, 187.0, 226.0) / 255.0;
            haze = mix(haze, haze * vec3(0.16, 0.22, 0.38) + vec3(0.02, 0.04, 0.09), uNightMix);
            gl_FragColor = vec4(mix(col, haze, distanceT * distanceT), 1.0);
          }
        `,
    })
  );
  const bedMesh = new THREE.Mesh(bedGeom, bedMat);
  bedMesh.position.z = -1.65;
  bedMesh.frustumCulled = false;
  bedMesh.renderOrder = 0;
  pondGroup.add(bedMesh);

  // 5B. Transparent Cel-Shaded Voronoi Caustics & Live Wave-Ripple Water Surface (z = 0)
  //     (Koi swim at z = -0.85 .. -0.35 BETWEEN bedMesh and waterSurface!)
  const title = track(createLettering(sceneHeading('pond'), 1024, 408, 450));
  const titleRect = new THREE.Vector4();
  const titleOpacity = { value: 0 };
  const waterGeom = track(new THREE.PlaneGeometry(440, 440));
  const waterMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uVoronoi: { value: voronoiTex },
        uNoise: { value: waterNoiseTex },
        uWaveTex: waves.uWaveTex,
        uLetters: { value: title },
        uTitleRect: { value: titleRect },
        uInk: titleOpacity,
        uTexel: { value: 1 / RIPPLE_RES },
        uDomain: { value: POND_DOMAIN },
        uTime,
        uNightMix,
      },
      vertexShader: /* glsl */ `
          varying vec2 vXY;
          varying vec3 vMvPos;
          void main() {
            vXY = position.xy;
            vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
            vMvPos = mvPos.xyz;
            gl_Position = projectionMatrix * mvPos;
          }
        `,
      fragmentShader: /* glsl */ `
          precision highp float;
          varying vec2 vXY;
          varying vec3 vMvPos;
          uniform sampler2D uVoronoi;
          uniform sampler2D uNoise;
          uniform sampler2D uWaveTex;
          uniform sampler2D uLetters;
          uniform vec4 uTitleRect;
          uniform float uInk;
          uniform float uTexel;
          uniform float uDomain;
          uniform float uTime;
          uniform float uNightMix;

          void main() {
            vec2 simUv = vec2(vXY.x - ${waveCenterX.toFixed(1)}, vXY.y) / uDomain + 0.5;
            float inSim = step(0.01, simUv.x) * step(simUv.x, 0.99) * step(0.01, simUv.y) * step(simUv.y, 0.99);
            float hC = texture2D(uWaveTex, clamp(simUv, 0.0, 1.0)).r * inSim;
            float hR = texture2D(uWaveTex, clamp(simUv + vec2(uTexel, 0.0), 0.0, 1.0)).r * inSim;
            float hU = texture2D(uWaveTex, clamp(simUv + vec2(0.0, uTexel), 0.0, 1.0)).r * inSim;
            vec2 slope = vec2(hR - hC, hU - hC) * 18.0;

            vec2 sampleXY = vXY * vec2(0.475, -0.475);
            vec2 p = sampleXY * 0.81;
            vec3 n1 = texture2D(uNoise, p * 0.32 + uTime * vec2(0.013, 0.008)).rgb;
            vec3 n2 = texture2D(uNoise, p * vec2(-0.24, 0.27) + uTime * vec2(-0.006, 0.012)).rgb;
            vec2 ambient = (n1.xy + n2.yx - 1.0) * 0.135;
            vec2 warped = p + (ambient + slope * 0.32) * 1.7;
            float cells = texture2D(uVoronoi, warped / 6.5).r;
            float grain = texture2D(uVoronoi, (warped * 7.4 + vec2(3.7, 1.3)) / 6.5).r;
            float blurred = textureLod(uVoronoi, warped / 6.5, 3.5).r;
            float edge = min(0.72 - cells + (0.25 - grain) * 0.33, 0.035 - cells + blurred);

            // A diagonal shaft of sunlight widens the bright caustics on
            // the right. The opposite bank stays in the tree's shadow.
            vec2 sunDelta = sampleXY - vec2(9.6, -13.8);
            float across = dot(sunDelta, vec2(0.995, 0.105)) / 4.7;
            float along = dot(sunDelta, vec2(0.105, -0.995)) / 15.0;
            float beam = (exp(-across * across) + 0.28 * exp(-0.35 * across * across))
                * exp(-max(0.0, along)) * smoothstep(-2.1, -0.25, along);
            float sun = clamp(sampleXY.x * 0.021 + 0.05 + beam * 0.59, 0.0, 0.86);
            float lace = 1.0 - smoothstep(-0.016, 0.008, edge - 0.034 * sun);
            float core = 1.0 - smoothstep(-0.054, -0.018, edge - 0.042 * sun);
            float crest = smoothstep(0.08, 0.48, abs(hC * 2.4 + dot(slope, vec2(-0.6, 0.8)) * 0.22));
            vec3 fill = mix(vec3(0.012, 0.19, 0.16), vec3(0.024, 0.43, 0.235), sun);
            vec3 rim = mix(vec3(0.014, 0.32, 0.19), vec3(0.72, 0.88, 0.23), sun);
            vec3 col = mix(fill, rim, lace);
            col = mix(col, vec3(0.98, 0.95, 0.73), core * sun * sun * 0.72 + crest * 0.5);
            float alpha = mix(0.35, 0.91, max(lace, crest));
            col *= mix(vec3(1.0), vec3(0.45, 0.58, 0.55), uNightMix);
            float haze = smoothstep(16.0, 118.5, -vMvPos.z);
            // Refract the lettering with the actual finger, leaf and koi wave field.
            vec2 labelUv = (vXY - uTitleRect.xy + ambient * 1.35 + clamp(slope, -1., 1.) * .21) / uTitleRect.zw + .5;
            vec2 border = min(labelUv, 1. - labelUv);
            float ink = texture2D(uLetters, labelUv).a * uInk * smoothstep(0., .012, min(border.x, border.y));
            vec3 pigment = mix(vec3(.08,.83,.66), vec3(.43,.95,.80), uNightMix);
            col = mix(col, pigment * (0.90 + 0.13 * lace + 0.18 * crest), ink);
            alpha = mix(alpha, .96, ink);
            gl_FragColor = vec4(col, alpha * (1.0 - haze * haze));
          }
        `,
    })
  );
  const waterMesh = new THREE.Mesh(waterGeom, waterMat);
  waterMesh.position.z = 0;
  waterMesh.frustumCulled = false;
  waterMesh.renderOrder = 4;
  pondGroup.add(waterMesh);

  return function updateWater(journey: number, mobile: boolean) {
    const { camera } = ctx;
    const height =
      2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * (camera.position.y - pondGroup.position.y);
    const width = height * camera.aspect;
    const scale = Math.min(width * (mobile ? 0.8 : 0.37), height * 0.69);
    titleRect.set(mobile ? 0 : -0.134 * width, mobile ? 0.075 * height : 0, scale, (scale * 408) / 1024);
    titleOpacity.value =
      THREE.MathUtils.smoothstep(journey, 1.32, 1.51) * (1 - THREE.MathUtils.smoothstep(journey, 2.39, 2.54));
    return titleRect;
  };
}
