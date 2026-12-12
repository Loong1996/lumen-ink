import * as THREE from 'three';
import type { SceneContext } from './context';
import { smoothstep } from './math';

// The focus plane follows the maple. Sample the depth attachment rather than
// blurring a strip of the screen, keeping the crest and distant sky sharp.
export function createDepthOfField({ renderer, camera, scene, track, quality }: SceneContext) {
  const target = track(new THREE.WebGLRenderTarget(1, 1, { depthTexture: new THREE.DepthTexture(1, 1) }));
  const output = new THREE.Scene();
  const lens = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const uniforms = {
    frame: { value: target.texture },
    depth: { value: target.depthTexture },
    texel: { value: new THREE.Vector2() },
    focus: { value: 14 },
    aperture: { value: 0 },
    clips: { value: new THREE.Vector2(camera.near, camera.far) },
  };
  const material = track(
    new THREE.ShaderMaterial({
      uniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader: `
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = vec4(position.xy,0.,1.); }
    `,
      fragmentShader: `
      varying vec2 vUv;
      uniform sampler2D frame, depth;
      uniform vec2 texel, clips;
      uniform float focus, aperture;
      float distanceAt(vec2 p) {
        float z = texture2D(depth,p).r;
        return clips.x * clips.y / (clips.y - z * (clips.y-clips.x));
      }
      void main() {
        float d = distanceAt(vUv);
        float radius = smoothstep(0.15,0.55,1.0 - d/focus) * aperture * (1.0 - smoothstep(0.33,0.55,vUv.y));
        vec3 rgb = texture2D(frame,vUv).rgb;
        float weight = 1.;
        if(radius > .35) {
          vec2 ray = vec2(1.,0.);
          for(int i=0;i<14;i++) {
            ray = mat2(-.73737,.67549,-.67549,-.73737)*ray;
            vec2 uv = vUv + ray * texel * radius * sqrt((float(i)+.5)/14.);
            vec3 tap = texture2D(frame,uv).rgb;
            float w = (1.-smoothstep(.08,.28,abs(distanceAt(uv)-d)/focus)) * (1.+dot(tap,tap)*.55);
            rgb += tap*w;
            weight += w;
          }
        }
        float grain = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
        gl_FragColor = vec4(rgb/weight + grain * .063 * min(1.,aperture),1.);
      }
    `,
    })
  );
  output.add(new THREE.Mesh(track(new THREE.PlaneGeometry(2, 2)), material));
  return (journey: number) => {
    if (journey >= 0.32 || !quality.focus) return false;
    const { width, height } = renderer.domElement;
    const scale = Math.min(1, 2200 / Math.max(width, height));
    target.setSize(Math.round(width * scale), Math.round(height * scale));
    uniforms.focus.value = camera.position.z - 3.5;
    uniforms.texel.value.set(1 / target.width, 1 / target.height);
    uniforms.aperture.value = target.height * 0.0145 * quality.focus * (1 - smoothstep(0.04, 0.32, journey));
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(output, lens);
    return true;
  };
}
