import * as THREE from 'three';
import { river } from './coordinates';
import { palette, type Pigments } from './pigment';

// The image under the banks is rendered by a camera reflected through y = 0.
// Broken horizontal strokes let the paper show through the reflected ink.
export function createRiver(pigments: Pigments, reflection: THREE.Texture) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      ...pigments,
      uReflection: { value: reflection },
      uFish: { value: null as THREE.Texture | null },
      uDrops: { value: Array.from({ length: 3 }, () => new THREE.Vector3(0, 0, -20)) },
    },
    vertexShader: `
      varying vec3 vWorld;
      void main(){
        vWorld=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
      }`,
    fragmentShader:
      palette +
      `
      varying vec3 vWorld;
      uniform sampler2D uReflection;
      uniform vec3 uDrops[3];
      uniform sampler2D uFish;
      float raindrop(vec2 p,float rate){
        vec2 cell=floor(p);
        float seed=fract(sin(dot(cell,vec2(41.545,31.184)))*33547.145);
        float age=fract(seed+uTime*rate);
        vec2 offset=fract(p)-.5-.4*(fract(seed*vec2(4.36,8.52))-.5);
        float dist=length(offset);
        return (1.-smoothstep(.0,.037,abs(dist-age*.36)))*(1.-age);
      }
      float wave(vec2 p, vec3 drop) {
        float age=uTime-drop.z;
        if(age<0. || age>2.8) return 0.;
        float r=distance(p,drop.xy);
        float crest = r - 1.38*age;
        float front = smoothstep(-1.54,.03,crest)*(1.-smoothstep(.0,.27,crest));
        return cos(crest*17.)*front*(1.-smoothstep(.04,2.8,age));
      }
      void main() {
        vec2 uv = gl_FragCoord.xy / uSize;
        vec2 p = vWorld.xz;
        float d = length(p - cameraPosition.xz);
        float depth = 1.-smoothstep(26.,84.,d);
        vec2 drift=vec2(uTime*.017,uTime*.007);
        vec4 pool = texture2D(uNoise, p*vec2(.012,.19)+drift);
        vec4 line = texture2D(uNoise, p*vec2(.037,.53)+vec2(pool.r*.02,.02*pool.r)+drift*.61);
        vec4 thread=texture2D(uNoise, p*vec2(.013,.049)-drift*.37);
        float wash = (pool.r-.5)*.46+(thread.r-.5)*.7+(line.g-.5)*.26;
        float gleam = smoothstep(.52,.81,line.g*.61+pool.r*.39);
        float dab = smoothstep(.48,.71, line.r*.4+thread.r*.3+pool.g*.3);
        vec2 relative = (p-uHull.xz)*vec2(1.,1.6);
        float ripple = length(relative);
        float h = cos(ripple*14.-uTime*2.3);
        float wake = exp(-abs(relative.y)*1.9)*exp(-abs(relative.x)*.33);
        float oar = exp(-.64*ripple)*h;
        float rings = wave(p,uDrops[0]) + wave(p,uDrops[1]) + wave(p,uDrops[2]);
        vec2 bent = vec2(uv.x,1.-uv.y) + vec2((pool.g-.5)*.015,wash*.148+.027*oar+.03*rings)*depth;
        vec3 reflected = texture2D(uReflection,clamp(bent,0.,1.)).rgb;
        float black = 1.-pow(reflected.g,.46);
        float lift=clamp(.54+(thread.g-.5)*.54+(pool.r-.5)*.73-.34*gleam,.12,.93);
        float amount = black*lift*mix(.48,.91,depth)+.038+.12*dab+.021*wash;
        amount += smoothstep(.68,.84,pool.g)*.24*depth;
        amount += oar*.14 + wake*.38 + rings*.44;
        if(uRain>.0){
          float spray=raindrop(p*.72,.88)+raindrop(p*1.12+.11,1.46);
          amount+=uRain*(.14+wash*.4-.39*spray+.18*smoothstep(.75,.85,line.b));
        }
        float sunset = exp(-abs((uv.x-uSun.x)*uAspect+wash*.10)*25.)*smoothstep(.12,.74,gleam+thread.g*.38);
        amount *= 1.-smoothstep(38.,122.,d);
        vec3 water = ink(amount);
        water *= vec3(1.,1.-.19*sunset,1.-.39*sunset);
        water=mix(water,vec3(1.),gleam*.64);
        if(uPool>.001){
          vec2 refractUv=uv+vec2((pool.g-.5)*.004,(wash*.009+.009*rings))*vec2(1./uAspect,1.);
          vec4 carp=texture2D(uFish,refractUv);
          float shadow=texture2D(uFish,refractUv+vec2(.007/uAspect,.018)).a;
          float shade=clouds(p*.033+thread.r*.026);
          vec3 cell=vec3(.61,.735,.685)+vec3(.41,.29,.27)*(shade-.38)+vec3(wash*.19);
          cell-=vec3(.155*shadow);
          vec3 wet=mix(cell,carp.rgb/max(.02,carp.a),.962*carp.a);
          wet+=.032*line.r+.14*gleam-.28*rings;
          water=mix(water,wet,uPool);
        }
        gl_FragColor=vec4(water,1.);
      }
    `,
  });
  // Keep the water continuous beneath the window, including the deeper
  // pullback needed on portrait screens.
  const { upstream, downstream } = river;
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(410, downstream - upstream), material);
  sheet.rotation.x = -Math.PI / 2;
  sheet.position.z = (downstream + upstream) / 2;
  return sheet;
}
