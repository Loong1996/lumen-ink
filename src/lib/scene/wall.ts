import * as THREE from 'three';
import { createLettering } from './lettering';

// A slightly raised two-tone print, aligned with the back wall in model space.
export function createWallTitle(root: THREE.Group) {
  const wall = root.getObjectByName('WALL');
  const plane = new THREE.PlaneGeometry(3.56, 1.39);
  const letters = createLettering(['Now it’s', 'your turn.'], 1280, 496, 700);
  const reveal = { value: 0 };
  const paint = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { letters: { value: letters }, reveal },
    vertexShader: `
      varying vec2 coords;
      void main() {
        coords = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }
    `,
    fragmentShader: `
      uniform sampler2D letters;
      uniform float reveal;
      varying vec2 coords;
      void main() {
        float ink = texture2D(letters,coords).a;
        float highlight = max(0., texture2D(letters,coords+vec2(-.003,.009)).a-ink);
        float shade = max(0.,texture2D(letters,coords+vec2(.004,-.013)).a-ink);
        float grain = fract(sin(dot(floor(coords*vec2(960.,430.)),vec2(12.9898,78.233)))*43758.5);
        float edge = coords.x*.88 + .09*grain + .025*sin(coords.y*93.);
        float coverage = smoothstep(edge,edge+.055,reveal*1.06);
        vec3 color = mix(vec3(.105,.071,.041), vec3(1.,.842,.59),highlight);
        gl_FragColor = vec4(color,coverage*(ink*(.70+grain*.26)+.95*highlight+.4*shade));
      }
    `,
  });
  const title = new THREE.Mesh(plane, paint);
  if (wall) {
    const bounds = new THREE.Box3().setFromObject(wall);
    title.position.set(-0.27, 9.44, bounds.max.z + 0.012);
    root.add(title);
  }
  return {
    update(progress: number, aspect: number) {
      reveal.value = THREE.MathUtils.smoothstep(progress, 3.83, 3.998);
      title.visible = reveal.value > 0;
      const narrow = Math.min(1.45, Math.max(0, 1.78 / aspect - 1));
      title.position.y = 9.58 + narrow * 0.3;
      title.scale.setScalar(1 + narrow * 0.11);
    },
    dispose() {
      plane.dispose();
      paint.dispose();
      letters.dispose();
    },
  };
}
