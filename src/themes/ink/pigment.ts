import * as THREE from 'three';
import { cloudSea } from './clouds';

// Small repeating fields, shared by the water, clouds and paper. Their different
// spatial scales let a wash break into individual flecks without a per-fragment
// noise loop. A fixed seed keeps the brush marks coherent as the camera moves.
export function randomStream(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function paperNoise() {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  const random = randomStream(1743);
  function layer(n: number) {
    const grid = Float32Array.from({ length: n * n }, () => random());
    const step = n / size;
    return (x: number, y: number) => {
      x *= step;
      y *= step;
      const i = Math.floor(x);
      const j = Math.floor(y);
      const nx = (i + 1) % n;
      const ny = (j + 1) % n;
      let a = x - i;
      let b = y - j;
      a *= a * (3 - 2 * a);
      b *= b * (3 - 2 * b);
      return (
        (grid[j * n + i] * (1 - a) + grid[j * n + nx] * a) * (1 - b) +
        (grid[ny * n + i] * (1 - a) + grid[ny * n + nx] * a) * b
      );
    };
  }
  const f = [5, 11, 23, 47, 97].map(layer);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const d = random();
      const a = f[0](x, y);
      const b = f[1](x, y);
      const c = f[2](x, y);
      const e = f[3](x, y);
      const h = f[4](x, y);
      data[i] = 255 * (a * 0.46 + b * 0.25 + c * 0.14 + e * 0.08 + h * 0.05 + d * 0.02);
      data[i + 1] = 255 * (b * 0.48 + c * 0.27 + e * 0.14 + h * 0.085 + d * 0.025);
      data[i + 2] = 255 * (0.57 * h + 0.27 * e + 0.16 * d);
      data[i + 3] = 255 * d;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export function createPigments(brush: THREE.Texture) {
  brush.wrapS = brush.wrapT = THREE.MirroredRepeatWrapping;
  brush.colorSpace = THREE.NoColorSpace;
  return {
    uCun: { value: brush },
    uNoise: { value: paperNoise() },
    uTime: { value: 0 },
    uNight: { value: 0 },
    uJourney: { value: 0 },
    uPool: { value: 0 },
    uRain: { value: 0 },
    uHigh: { value: 0 },
    uSpread: { value: 1 },
    uDawn: { value: 0 },
    uHeightScale: { value: 1 },
    uGust: { value: 0 },
    uSize: { value: new THREE.Vector2() },
    uSun: { value: new THREE.Vector2() },
    uAspect: { value: 1 },
    uHull: { value: new THREE.Vector3() },
  };
}
export type Pigments = ReturnType<typeof createPigments>;

// Offscreen pigments are linear so they mix correctly with Three's meshes.
// The last pass maps their density onto warm paper or a moonlit blue ground.
export const palette = `
  uniform sampler2D uCun;
  uniform sampler2D uNoise;
  uniform float uTime;
  uniform float uNight;
  uniform float uJourney;
  uniform float uPool;
  uniform float uRain;
  uniform float uHigh;
  uniform float uDawn;
  uniform float uGust;
  uniform vec2 uSize;
  uniform vec2 uSun;
  uniform float uAspect;
  uniform vec3 uHull;
  vec3 ink(float d){
    float pigment = clamp(d,0.,1.);
    return pow(mix(vec3(1.),vec3(.035,.052,.055),pigment),vec3(2.2));
  }
  float clouds(vec2 coord) {
    vec2 p = coord + vec2(.0025*uTime + uGust*.06,0.);
    vec4 q = texture2D(uNoise,p*.76);
    return texture2D(uNoise,p+(q.rg-.5)*.235).r * .71 + q.g*.29;
  }
`;

const fullVertex = `
  varying vec2 vUv;
  void main(){
    vUv=uv;
    gl_Position=vec4(position.xy,0.99999,1.);
  }
`;

export function createSky(pigments: Pigments) {
  const material = new THREE.ShaderMaterial({
    uniforms: pigments,
    depthWrite: false,
    depthTest: false,
    vertexShader: fullVertex,
    fragmentShader:
      palette +
      `
      varying vec2 vUv;
      void main() {
        vec2 q = vec2((vUv.x - uSun.x) * uAspect,vUv.y - uSun.y);
        vec2 p = vec2(vUv.x * uAspect, vUv.y);
        float airy = clouds(p*vec2(.54,1.7));
        float age = texture2D(uNoise,p*.48).r;
        float band = clouds(p*vec2(.82,6.3)+.37);
        float radius = mix(.058,.041,1.-smoothstep(.5,1.3,uAspect));
        float d = length(q) / radius;
        float circle = 1.-smoothstep(.98,1.02, d + (texture2D(uNoise,p*1.9).g-.5)*.065);
        float haze = smoothstep(.45,.81,band*.64 + .36*airy - q.y*2.8 - .07);
        float moon = smoothstep(.06,.58,uNight);
        float vignette = .014 + .075 * smoothstep(.29,.77,airy);
        vec3 base = ink(vignette*smoothstep(.38,.96,vUv.y) + (age-.5)*.037);
        vec3 seal = mix(vec3(.80,.301,.19), vec3(1.,.928,.75),moon);
        seal += (texture2D(uNoise, q*3.).g-.48)*.12;
        seal = mix(seal,vec3(1.),smoothstep(.1,1.,d)*.041);
        float veil = mix(1.-haze*.57,1.,moon);
        base = mix(base,pow(seal,vec3(2.2)),circle*veil);
        base *= vec3(1.,1.-.052*exp(-d*.76),1.-.092*exp(-d*.76));
        if(uRain>.001){
          float front=clouds(p*vec2(.59,1.43)+vec2(.047*uTime,.18));
          base=mix(base,ink(.14+front*.65*max(.08,vUv.y-.21)),uRain*.93);
        }
        // Shaded sky behind cutout needles keeps the silhouette continuous.
        base*=1.-.963*uHigh*(1.-circle);
        gl_FragColor=vec4(base,1.);
      }
    `,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  quad.renderOrder = -100;
  return quad;
}

export function createPaperPass(pigments: Pigments, target: THREE.WebGLRenderTarget, compact: boolean) {
  const material = new THREE.ShaderMaterial({
    uniforms: { ...pigments, uPaint: { value: target.texture }, uDepth: { value: target.depthTexture } },
    defines: { STEPS: compact ? 18 : 28 },
    depthWrite: false,
    depthTest: false,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vSight;
      varying vec2 vClip;
      void main(){
        vUv = uv;
        vSight = vec3(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1],-1.)*mat3(viewMatrix);
        vClip = vec2(projectionMatrix[3][2],projectionMatrix[2][2]);
        gl_Position=vec4(position.xy,0.99999,1.);
      }
    `,
    fragmentShader:
      palette +
      `
      uniform sampler2D uPaint;
      float starSeed(vec2 p) { return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
      float stars(vec2 p) {
        vec2 c=floor(p);
        float a=starSeed(c);
        vec2 pos=fract(p)-vec2(starSeed(c+.284),starSeed(c+.631));
        return step(.76,a)*(1.-smoothstep(0.,.05+starSeed(c+3.)*.047,length(pos)))*
          (.42+.3*sin(uTime*1.4+37.*a));
      }
      ${cloudSea}
      varying vec2 vUv;
      void main() {
        vec2 uv = vUv;
        vec2 f = gl_FragCoord.xy;
        vec2 px = 1./uSize;
        vec4 rough = texture2D(uNoise,f/256.);
        vec4 dry = texture2D(uNoise,f/177.);
        float grain = rough.a * .6 + dry.b * .4 - .5;
        // Subpixel feathering and a slight bleed at dry, broken contours.
        vec2 fibre = ((rough.ab-.5)*1.03 + (dry.rg-.5)*1.7);
        vec2 sampleAt=uv+px*fibre;
        vec3 pigment = texture2D(uPaint,sampleAt).rgb;
        vec3 bleed = texture2D(uPaint,sampleAt+px*vec2(1.21,.54)).rgb;
        vec3 edge = texture2D(uPaint,sampleAt-px*vec2(.96,1.11)).rgb;
        float delta = length(bleed-edge);
        pigment = mix(pigment,(bleed+edge)*.5,.13);
        vec3 wash=pow(max(vec3(0.),pigment),vec3(1./2.2));
        float value = dot(wash,vec3(.28,.56,.16));
        float feather = (dry.g-.5)*.19 + (rough.b-.5)*.21;
        value -= min(1.,delta)*(.09+feather);
        value += (.032*grain + feather*.105)*(1.-value);
        float roughness = (texture2D(uNoise,f/550.).g-.5)*.028+grain*.041;
        float saturation = smoothstep(.085,.39,abs(wash.r-wash.b));
        vec3 paper = vec3(.976,.963,.921);
        vec3 darkInk = vec3(.042,.063,.065);
        vec3 day = mix(darkInk,paper,clamp(value*.38+.62*smoothstep(-.12,1.1,value),0.,1.));
        day += vec3(-.019,.014,.014)*sin(value*3.14159);
        vec3 night = mix(vec3(.037,.054,.067),vec3(.52,.61,.64),pow(max(.0,value),1.48));
        float atmospheric = smoothstep(.40,.95,vUv.y);
        float moonlight = exp(-length(vec2(uAspect,1.)*(uv-uSun))*6.);
        night = mix(night,vec3(.125,.195,.25),atmospheric*.94*smoothstep(.64,1.,value));
        night += vec3(.21,.21,.184)*moonlight*value;
        vec3 color = mix(day,night,uNight);
        float disc=1.-smoothstep(.967,1.02,length(vec2(uAspect,1.)*(uv-uSun))/mix(.041,.058,smoothstep(.5,1.3,uAspect)));
        color = mix(color,wash,max(saturation,disc*uNight*smoothstep(.085,.17,wash.r-wash.b)));
        if(uHigh>.0001)color=atmosphere(color,uv,sampleAt,wash,value,saturation,disc,grain);
        if(uDawn>.001){
          float haze=exp(-abs(normalize(vSight).y-.105)*3.3);
          color+=uDawn*haze*vec3(.264,.067,-.036)*smoothstep(.12,.93,value);
        }
        color=mix(color, vec3(.73,.80,.80),uRain*(.04+.105*uv.y));
        color += roughness * mix(.45,1.,value);
        gl_FragColor=vec4(color,1.);
      }
    `,
  });
  const paper = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  paper.frustumCulled = false;
  return paper;
}
