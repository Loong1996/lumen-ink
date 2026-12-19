import * as THREE from 'three';
import { palette, type Pigments } from './pigment';

// Two rocky steps interrupt the fall. Knots give the water speed along
// the ledges, then the drop follows y = y0 - 1/2 g t² over the precipice.
export function createCascade(uniforms: Pigments) {
  const path = [
    [11.36, 14.65, -35.28, 0.21, 0],
    [11.28, 14.02, -33.37, 0.31, 0.34],
    [11.06, 13.38, -33.15, 0.3, 0.48],
    [10.98, 12.08, -32.97, 0.26, 0.74],
    [10.86, 11.21, -32.89, 0.39, 0.88],
    [10.54, 10.9, -32.81, 0.42, 1.04],
    [10.4, 10.66, -32.47, 0.33, 1.11],
  ];
  for (let i = 1; i <= 28; i++) {
    const s = i / 28;
    path.push([
      10.4 - 0.52 * s - 0.23 * Math.sin(s * 3.2),
      10.66 - 0.39 * s - 8.36 * s * s,
      -32.47 + 1.98 * s,
      0.34 + 0.78 * s * s,
      1.11 + 1.3 * s,
    ]);
  }
  const positions: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  for (const [j, [x, y, z, w, t]] of path.entries()) {
    for (const k of [-1, 1]) {
      positions.push(x + k * w, y, z + 0.08 * k * w);
      uv.push(k, t);
    }
    if (j > 0) {
      const n = j * 2;
      indices.push(n - 2, n - 1, n, n - 1, n, n + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vP;
      void main(){
        vP=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:
      palette +
      `
      varying vec2 vP;
      void main(){
        float t=vP.y;
        float drops=texture2D(uNoise,vec2(vP.x*.33,t*.83-uTime*.28)).g;
        float winding=texture2D(uNoise,vec2(.63,t*.29)).g-.5;
        float run = t*.7-uTime*.53;
        float x = vP.x+winding*.6+.13*(drops-.5);
        float veil=texture2D(uNoise,vec2(x*.19,run*.14)).g;
        float width=.29 + veil*.28;
        float flow=1.-smoothstep(.05,width,abs(x));
        float lace = 1.-smoothstep(.01,.13,abs(x-.47-.24*winding));
        float spill=smoothstep(1.48,2.49,t);
        float spray=(1.-smoothstep(.12,.98,abs(x)))*spill;
        float edge=smoothstep(-.01,.41,t)*(1.-smoothstep(1.78,2.4,t));
        float ink=clamp(.4+veil*.48+drops*.42,0.,1.);
        float strength = ((flow+lace*.74)*ink + spray)*edge;
        gl_FragColor=vec4(vec3(1.),strength*.95);
      }`,
  });
  material.forceSinglePass = true;
  return new THREE.Mesh(geometry, material);
}
