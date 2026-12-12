import { createFolio } from './folio';
import * as THREE from 'three';
import {
  SHEET_SURFACE_Z,
  SHORE_ORIGIN,
  SHORE_ROCK_PLACEMENTS,
  WATER_LEVEL,
  shoreHeightAt,
  shoreToPondXY,
} from './data';

type Tracker = <T extends { dispose(): void }>(resource: T) => T;
type Rock = { geometry: THREE.BufferGeometry; map: THREE.Texture | null; normHeight: number };

const waterHeight = (x: number, y: number) => shoreHeightAt(x, y) - WATER_LEVEL;
const sheetZ = SHEET_SURFACE_Z - WATER_LEVEL;

// The landscape shaders output display RGB. Keep these built-in materials in
// the same space when rendering offscreen, so the cut to the CRT is invisible.
export function useDisplayColor(material: THREE.MeshBasicMaterial) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <colorspace_fragment>',
      'gl_FragColor = sRGBTransferOETF(gl_FragColor);'
    );
  };
}

function printFolio(titles: string[], brand: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 1086;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#412a19';
  ctx.font = 'italic 76px Georgia, serif';
  ctx.fillText(brand, 78, 154, 580);
  ctx.font = '26px Georgia, serif';
  ctx.fillText('近期笔墨    /    RECENT WRITING', 82, 216);
  ctx.fillRect(82, 244, 576, 2);
  titles.slice(0, 5).forEach((title, i) => {
    const y = 321 + 135 * i;
    ctx.font = 'italic 28px Georgia, serif';
    ctx.fillText('0' + (i + 1), 82, y);
    ctx.font = '32px "Songti SC", serif';
    let row = 0;
    let line = '';
    for (const char of title) {
      if (ctx.measureText(line + char).width > 476) {
        if (row === 1) {
          line += '…';
          break;
        }
        ctx.fillText(line, 151, y);
        row++;
        line = '';
      }
      line += char;
    }
    ctx.fillText(line, 151, y + row * 50);
  });
  return new THREE.CanvasTexture(canvas);
}

export function createShore(
  track: Tracker,
  load: (url: string, srgb?: boolean, repeat?: boolean) => THREE.Texture,
  noise: THREE.Texture,
  maple: THREE.Texture,
  night: { value: number },
  time: { value: number },
  random: () => number,
  signal: AbortSignal
) {
  const root = new THREE.Group();
  const bank = track(new THREE.PlaneGeometry(32, 40, 224, 240));
  bank.translate(SHORE_ORIGIN.x + 6, SHORE_ORIGIN.y, 0);
  const positions = bank.attributes.position;
  const shadows = new THREE.BufferAttribute(new Float32Array(positions.count), 1);
  const rocks = SHORE_ROCK_PLACEMENTS.map((rock) => ({
    ...rock,
    ...shoreToPondXY(rock.sx, rock.sy),
  }));
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const y = positions.getY(i);
    positions.setZ(i, waterHeight(x, y));
    let shadow = 0;
    for (const rock of rocks) {
      const dx = (x - rock.x - 0.14 * rock.size) / rock.size;
      const dy = (y - rock.y + 0.13 * rock.size) / rock.size;
      shadow = Math.max(shadow, Math.exp(-3.6 * (dx * dx + dy * dy)));
    }
    shadows.setX(i, shadow);
  }
  bank.setAttribute('shade', shadows);
  bank.computeVertexNormals();

  // Depth testing puts the actual water plane in front of submerged sand.
  // Match the deep end to the bed, then warm it towards the moving waterline.
  const sand = track(
    new THREE.ShaderMaterial({
      uniforms: { noise: { value: noise }, night, time },
      vertexShader: `
      attribute float shade;
      varying float vShadow;
      varying vec3 vPosition;
      void main() {
        vShadow = shade;
        vPosition = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
      fragmentShader: `
      uniform sampler2D noise;
      uniform float night, time;
      varying vec3 vPosition;
      varying float vShadow;
      void main() {
        vec2 p = vPosition.xy;
        float fine = texture2D(noise, p * 3.5).r;
        float patches = texture2D(noise, p * 0.18 + vec2(time * 0.001, 0.)).r;
        float leafShade = smoothstep(0.35, 0.68, patches);
        float h = vPosition.z + sin(time * 0.7 + patches * 4.0) * 0.013;
        vec3 col = mix(vec3(0.55,0.27,0.10),vec3(1.0,0.69,0.34),leafShade);
        col *= 0.84 + 0.28 * fine;
        col *= 0.75 + 0.25 * smoothstep(0.01,0.065,h);
        col = mix(vec3(0.025,0.22,0.16), col, smoothstep(-0.32,0.01,h));
        col += vec3(0.53,0.49,0.28) * (1.0 - smoothstep(0.012,0.040,abs(h)));
        col *= 1.0 - 0.76 * vShadow;
        gl_FragColor = vec4(col * mix(vec3(1.),vec3(0.42,0.5,0.64),night),1.);
      }`,
    })
  );
  root.add(new THREE.Mesh(bank, sand));

  function addRocks(defs: Map<string, Rock>) {
    for (const rock of rocks) {
      const def = defs.get(rock.kind);
      if (!def) continue;
      const mat = track(
        new THREE.ShaderMaterial({
          uniforms: { albedo: { value: def.map }, hasMap: { value: !!def.map }, night },
          vertexShader: `
          varying vec2 vUv;
          varying vec3 vNormal;
          void main() {
            vUv = uv;
            vNormal = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
          }`,
          fragmentShader: `
          varying vec2 vUv;
          varying vec3 vNormal;
          uniform sampler2D albedo;
          uniform bool hasMap;
          uniform float night;
          void main() {
            vec3 tex = hasMap ? sqrt(texture2D(albedo, vUv).rgb) : vec3(0.75);
            float sun = max(0.,dot(normalize(vNormal),normalize(vec3(-0.6,1.,-0.3))));
            vec3 stone = mix(tex,vec3(0.78,0.72,0.68),0.6) * (0.57 + 0.64*sun);
            gl_FragColor = vec4(stone * (1. - night * 0.5), 1.);
          }`,
        })
      );
      const mesh = new THREE.Mesh(def.geometry, mat);
      const z = Math.max(-0.04, waterHeight(rock.x, rock.y));
      mesh.position.set(rock.x, rock.y, z - rock.size * def.normHeight * rock.sink * rock.squash);
      mesh.scale.set(rock.size, rock.size * rock.squash, rock.size);
      mesh.rotation.set(Math.PI / 2 + rock.tilt, rock.yaw, 0, 'XYZ');
      root.add(mesh);
    }
  }

  const leaf = track(new THREE.PlaneGeometry(1, 1, 4, 4));
  const points = leaf.attributes.position;
  for (let i = 0; i < points.count; i++) points.setZ(i, points.getX(i) ** 2 * 0.15);
  const litterMat = track(
    new THREE.MeshBasicMaterial({ map: maple, alphaTest: 0.45, side: THREE.DoubleSide })
  );
  useDisplayColor(litterMat);
  const litter = track(new THREE.InstancedMesh(leaf, litterMat, 1300));
  const transform = new THREE.Object3D();
  const tint = new THREE.Color();
  let count = 0;
  for (let i = 0; i < 1300; i++) {
    const sx = random() * 11 - 2.2;
    const sy = random() * 16 - 8;
    const { x, y } = shoreToPondXY(sx, sy);
    const h = waterHeight(x, y);
    if (h < 0.08 || (Math.abs(sx) < 1.45 && Math.abs(sy) < 2.15)) continue;
    if (sx < 1.8 && Math.abs(sy) < 3 && random() < 0.85) continue;
    transform.position.set(x, y, h + 0.01 + random() * 0.035);
    transform.rotation.set(random() * 0.18, random() * 0.14, random() * 6.28);
    transform.scale.setScalar(0.28 + random() * 0.64);
    transform.updateMatrix();
    litter.setMatrixAt(count, transform.matrix);
    tint.setRGB(0.25 + random() * 0.82, 0.06 + random() ** 2 * 0.95, 0.08 + random() * 0.3);
    litter.setColorAt(count++, tint);
  }
  litter.count = count;
  root.add(litter);

  const page = track(new THREE.PlaneGeometry(3.1, 4.38, 32, 44));
  const paper = load('/lettra/textures/sheet-paper.webp', false);
  const edge = load('/lettra/textures/paper-edge.webp', false);
  const titles = JSON.parse(document.getElementById('scene-sheet')?.dataset.titles || '[]');
  const brand = document.body.dataset.brand || document.title;
  const ink = track(printFolio(titles, brand));
  const folio = createFolio(ink, titles, brand, signal);
  const flutter = { value: 0 };
  const paperMat = track(
    new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: {
        paper: { value: paper },
        edge: { value: edge },
        ink: { value: ink },
        night,
        flutter,
        inkVisible: folio.visible,
      },
      vertexShader: `
      varying vec2 vUv;
      uniform float flutter;
      void main() {
        vUv = uv;
        vec3 p = position;
        p.z += (0.015 + flutter * 0.15) * (1.0 + sin(p.x * 2.5 + p.y + flutter * 8.));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
      }`,
      fragmentShader: `
      varying vec2 vUv;
      uniform sampler2D paper, edge, ink;
      uniform float inkVisible;
      uniform float night;
      void main() {
        vec2 d = min(vUv,1. - vUv);
        vec3 n = texture2D(edge,vUv).rgb;
        float ragged = 0.018 * n.b + 0.012 * n.r;
        float tear = smoothstep(0.55,0.95,vUv.x) * (0.5 + 0.5 * sin(17.0*vUv.y)) * n.r;
        if (min(d.x - 0.12 * tear,d.y) < ragged) discard;
        vec3 stock = texture2D(paper,vUv).rgb * (0.89 + 0.15*n.g);
        vec4 text = texture2D(ink,vUv);
        vec3 color = mix(stock,text.rgb,text.a * inkVisible * (gl_FrontFacing ? 1.0 : 0.12));
        gl_FragColor = vec4(color * mix(vec3(1.),vec3(0.60,0.65,0.8),night),1.);
      }`,
    })
  );
  const sheet = new THREE.Mesh(page, paperMat);
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      color: 0x381700,
    })
  );
  useDisplayColor(shadowMat);
  const shadow = new THREE.Mesh(page, shadowMat);
  shadow.renderOrder = 5;
  root.add(sheet, shadow);

  function update(journey: number, mobile: boolean) {
    root.visible = journey >= 2.3;
    if (!root.visible) return;
    litterMat.color.setScalar(1 - night.value * 0.58);
    const start = mobile ? 2.45 : 2.5;
    const t = THREE.MathUtils.clamp((journey - start) / (2.8 - start), 0, 1);
    const damping = (1 - t) ** 1.6;
    const phase = 5 * Math.PI * t;
    const swing = Math.sin(phase) * damping;
    const scale = mobile ? 0.3 : 1;
    const x = (-29.18 * (1 - t) ** 3 + 2.2 * swing) * scale;
    const y = (-0.82 * (1 - t) + 3 * t * (1 - t) ** 2 * 22.6) * scale;
    const lift = 16.44 * (1 - t) ** 3 * scale + 3 * t * t * (1 - t);
    sheet.visible = t > 0;
    flutter.value = damping;
    sheet.position.set(SHORE_ORIGIN.x + x, SHORE_ORIGIN.y + y, sheetZ + lift);
    sheet.rotation.set(0.22 * swing, 0.5 * swing, SHORE_ORIGIN.yaw + 1.6 * damping);
    shadow.visible = lift < 1;
    shadow.position.set(sheet.position.x + 0.045, sheet.position.y - 0.055, sheetZ - 0.006);
    shadow.rotation.z = sheet.rotation.z;
    shadowMat.opacity = 0.22 * (1 - Math.min(lift, 1));
  }
  return { root, addRocks, update, folio };
}
