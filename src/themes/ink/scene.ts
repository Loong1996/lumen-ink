import * as THREE from 'three';
export { bindInteractions } from './interaction';
import { makeRoute } from './camera';
import { createLandmarks } from './landmarks';
import { clamp, ease, lastChapter } from './voyage';
import { createStudy } from './study';
import { createWeather } from './weather';
import { createWriting } from './brush';
import { createInkPond } from './pond';
import { createLotus } from './lotus';
import { createLanterns } from './lanterns';
import { createPigments, createSky, createPaperPass } from './pigment';
import { createRiver } from './river';
import { createSkiff } from './skiff';
import { createCascade } from './cascade';
import { createPine } from './pine';
import { createGeese } from './geese';
import { createValley } from './cliffs';

export async function loadLandscape(
  canvas: HTMLCanvasElement,
  compact: boolean,
  signal: AbortSignal,
  context: WebGL2RenderingContext
) {
  const brush = await new THREE.TextureLoader().loadAsync('/themes/ink/cun.webp');
  if (signal.aborted) {
    brush.dispose();
    return;
  }
  return createLandscape(canvas, brush, compact, context);
}

export function createLandscape(
  canvas: HTMLCanvasElement,
  brush: THREE.Texture,
  compact: boolean,
  context?: WebGL2RenderingContext
) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    context,
    antialias: false,
    alpha: false,
    powerPreference: 'low-power',
    stencil: false,
  });
  renderer.debug.onShaderError = () => {
    throw new Error('无法渲染水墨场景');
  };
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.09, 310);
  const reflected = new THREE.PerspectiveCamera();
  const pigments = createPigments(brush);
  const rt = new THREE.WebGLRenderTarget(1, 1, { colorSpace: THREE.SRGBColorSpace });
  const mirror = new THREE.WebGLRenderTarget(1, 1, { colorSpace: THREE.SRGBColorSpace });
  const sky = createSky(pigments);
  const river = createRiver(pigments, mirror.texture);
  const valley = createValley(pigments, compact);
  valley.add(createCascade(pigments));
  const pine = createPine(812);
  const geese = createGeese();
  const landmarks = createLandmarks(pigments, compact);
  const flowers = createLotus(compact);
  const boat = createSkiff();
  const weather = createWeather(compact);
  rt.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
  const paper = createPaperPass(pigments, rt, compact);
  const solar = new THREE.Vector3();
  scene.add(
    sky,
    valley,
    landmarks.group,
    flowers.object,
    river,
    pine,
    geese.flock,
    boat.object,
    weather.rain,
    weather.wind
  );
  // Layer 0 is shared. The reflected camera only needs the simpler
  // silhouettes on layer 1. Water, rain and foreground details use layer 2.
  camera.layers.enable(2);
  river.layers.set(2);
  sky.layers.set(2);
  pine.traverse((node) => node.layers.set(2));
  renderer.setClearColor(0xffffff);
  renderer.info.autoReset = false;

  // The underwater pass, sky lanterns and study are still loaded on demand.
  const underwater = new THREE.Scene();
  let pool: ReturnType<typeof createInkPond> | undefined;
  let fishTarget: THREE.WebGLRenderTarget | undefined;
  let lamps: ReturnType<typeof createLanterns> | undefined;
  let study: ReturnType<typeof createStudy> | undefined;
  let writing: ReturnType<typeof createWriting> | undefined;
  let texture: THREE.CanvasTexture | undefined;
  let route = makeRoute(1);
  let portrait = 0,
    spread = 1;
  let lastTime = 0,
    gustAt = -100,
    strikeAt = -100,
    strokeAt = -100;
  let rain = false,
    wet = 0,
    offset = 0,
    pull = 0,
    pullAngle = 0,
    travel = 0;
  let roll = 0,
    dragging = false;
  const aim = new THREE.Vector2();
  const ray = new THREE.Raycaster();
  ray.layers.enable(3);
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();
  let drop = 0;
  function ring(x: number, z: number) {
    const drops = river.material.uniforms.uDrops.value;
    drops[drop].set(x, z, pigments.uTime.value);
    drop = (drop + 1) % drops.length;
  }

  function getPool() {
    if (!pool) {
      pool = createInkPond(compact);
      scene.add(pool.surface);
      underwater.add(pool.fish);
      fishTarget = new THREE.WebGLRenderTarget(1, 1, { colorSpace: THREE.SRGBColorSpace });
      river.material.uniforms.uFish.value = fishTarget.texture;
      fitPool();
    }
    return pool;
  }
  function getStudy() {
    if (!study) {
      writing = createWriting();
      texture = new THREE.CanvasTexture(writing.canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.minFilter = THREE.LinearFilter;
      texture.generateMipmaps = false;
      study = createStudy(compact, texture);
      study.place(route.study);
      scene.add(study.scene);
    }
    return study;
  }
  function getLamps() {
    if (!lamps) {
      lamps = createLanterns(compact);
      lamps.group.traverse((node) => node.layers.set(2));
      lamps.place(route.lookout, route.skyYaw);
      scene.add(lamps.group);
    }
    return lamps;
  }
  function fitPool() {
    if (!pool) return;
    for (const node of [pool.surface, pool.fish]) {
      node.position.copy(flowers.object.position);
      node.scale.copy(flowers.object.scale);
    }
  }
  function resize(width: number, height: number, dpr: number) {
    camera.aspect = width / height;
    route = makeRoute(camera.aspect);
    portrait = route.portrait;
    spread = route.spread;
    const w = Math.round(width * dpr),
      h = Math.round(height * dpr);
    pigments.uSize.value.set(w, h);
    pigments.uAspect.value = camera.aspect;
    renderer.setSize(w, h, false);
    rt.setSize(w, h);
    mirror.setSize(Math.max(128, Math.round(w * 0.48)), Math.max(128, Math.round(h * 0.48)));
    valley.scale.set(spread, 1 + portrait * 0.2, 1);
    pigments.uHeightScale.value = valley.scale.y;
    pigments.uSpread.value = spread;
    landmarks.arrange(route);
    lamps?.place(route.lookout, route.skyYaw);
    study?.place(route.study);
    flowers.object.position.set(route.pool.x, 0, route.pool.z);
    flowers.object.scale.setScalar(route.pool.scale);
    fitPool();
    boat.object.scale.setScalar(Math.pow(spread, 0.38));
    pine.position.set(-8.38 * spread, 1.02 + 0.18 * portrait, 14.28);
    pine.scale.setScalar(Math.min(1.12, 0.96 * Math.pow(spread, 0.64)));
  }

  function renderFish() {
    if (!pool || !fishTarget) return;
    const factor = compact ? 0.79 : 0.9;
    fishTarget.setSize(Math.round(rt.width * factor), Math.round(rt.height * factor));
    renderer.setClearColor(0, 0);
    renderer.setRenderTarget(fishTarget);
    renderer.render(underwater, camera);
    renderer.setClearColor(0xffffff);
  }

  function draw(progress: number, time: number, night: number, mx = 0, my = 0, focus = 0) {
    renderer.info.reset();
    const dt = Math.min(0.1, Math.max(0, time - lastTime));
    lastTime = time;
    const [q, x, y, z, pitch, yaw, fov] = route.at(clamp(progress) * lastChapter, focus);
    travel = q;
    const v = portrait,
      s = spread;
    const high = ease(9, 27, y / valley.scale.y) * (1 - ease(-16, 48, z));
    const room = ease(5.5, 5.78, q);
    const pond = ease(1.23, 1.83, q) * (1 - ease(2.25, 2.69, q));
    const storm = ease(2.4, 2.88, q) * (1 - ease(3.38, 3.91, q));
    const dusk = ease(3.51, 4.69, q) * (1 - ease(5.03, 5.85, q));
    const tint = night + (1 - night) * (dusk * 0.66 + high * 0.34);
    const gust = time - gustAt,
      toll = time - strikeAt;
    const crossing = ease(2.65, 3.05, q) * (1 - ease(4.24, 4.42, q));
    const shift = (1 - v * 0.77) * (1 - pond * 0.9) * (1 - focus) * (1 - crossing * 0.55) * (1 - room * 0.78);
    const wind = gust < 5 ? Math.sin(gust * 4.41) * Math.exp(-gust * 0.86) : 0;
    const shock = toll < 3 ? Math.exp(-toll * 2) * Math.sin(toll * 18) * 0.012 : 0;

    camera.position.set(x + mx * 0.62 * shift, y + my * 0.31 * shift + shock, z);
    camera.rotation.order = 'YXZ';
    camera.rotation.y = yaw + mx * 0.014 * shift;
    camera.rotation.x = pitch + my * 0.007 * shift;
    camera.fov = fov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const dawn = ease(5.08, 5.72, q);
    const moon = ease(4.13, 4.71, q) * (1 - dawn);
    solar
      .set(
        (-0.032 + 0.099 * v) * s * (1 - moon) + (0.21 + 0.095 * v) * moon + dawn * (0.044 - 0.11 * v) * s,
        0.239 + 0.154 * v - (0.06 + 0.158 * v) * moon - dawn * (0.1 + 0.149 * v),
        -1
      )
      .multiplyScalar(260)
      .add(camera.position)
      .project(camera);
    const sun = pigments.uSun.value;
    sun.set(solar.x * 0.5 + 0.5, solar.y * 0.5 + 0.5);
    if (pitch < -0.76) sun.set(0.5, 2.5);
    const bow = ease(0.33, 0.95, q) * (1 - ease(1.08, 1.38, q));
    const belfry = ease(3.64, 3.95, q) * (1 - ease(4.13, 4.39, q));
    sun.x += (-0.135 * (1 - v) - 0.1 * v) * storm - 0.18 * v * bow - 0.012 * v * belfry;
    sun.y += 0.077 * (1 - v) * storm - 0.105 * v * bow + 0.14 * v * belfry;
    wet += ((rain ? 1 : 0) - wet) * (1 - Math.exp(-3.5 * dt));
    const shower = wet * storm;
    pigments.uTime.value = time;
    pigments.uNight.value = tint;
    pigments.uJourney.value = ease(2.6, 4, q) * (1 - room);
    pigments.uPool.value = pond;
    pigments.uRain.value = shower;
    pigments.uHigh.value = high;
    pigments.uDawn.value = (1 - night) * 4 * dawn * (1 - dawn);
    pigments.uGust.value = wind;
    pine.visible = q < 0.87 || q > 5.35;
    pine.rotation.z = wind * 0.065;
    weather.breeze(gust, pine);
    weather.wind.visible &&= q < 0.81;
    weather.shower(time, shower, tint, mx);
    const nearTemple = q > 3.55 && q < 4.53;
    geese.update(time, s, v, nearTemple ? toll - 0.39 : gust, nearTemple);
    geese.flock.visible &&= pond < 0.44 && (!nearTemple || (toll > 0.39 && toll <= 6.87));
    // The flock emerges gradually below the cloud shelf on the way back.
    geese.flock.material.opacity *= 1 - ease(0.035, 0.28, high);
    geese.flock.visible &&= geese.flock.material.opacity > 0.004;

    const hull = boat.object;
    const comingHome = ease(5.3, 5.58, q);
    const approach = ease(0, 1, q) * (1 - comingHome);
    const beat = time - strokeAt;
    if (!dragging) pull *= Math.exp(-dt * 0.48);
    offset += (pull - offset) * (1 - Math.exp(-dt * 9));
    pullAngle *= Math.exp(-dt * 2.3);
    roll *= Math.exp(-dt * 1.9);
    const thrust = beat < 4 ? ease(0, 1.42, beat) * (1 - ease(1.46, 4, beat)) : 0;
    // Leave the hull in the channel while the camera turns into the cove.
    hull.visible = z > route.boatZ - 2;
    hull.position.set(
      (1.36 - 1.0 * approach - Math.sin(time * 0.078) * (0.84 - 0.57 * approach)) * s +
        (offset - 0.68 * thrust) * s,
      0.017 * Math.sin(time * 1.15),
      route.boatZ + 0.12 * Math.sin(time * 0.29)
    );
    hull.rotation.set(
      0.012 * Math.sin(time * 1.22),
      0.13 + 0.04 * Math.sin(time * 0.27) + pullAngle,
      0.009 * Math.sin(time * 1.42 + 0.83) + roll
    );
    if (hull.visible) boat.update(time + 6.8 * ease(0, 2.36, beat), tint);
    pigments.uHull.value.copy(hull.position);

    flowers.update(time, v, pond);
    if (pond > 0) {
      const bed = getPool();
      bed.update(time, dt, tint, v, pond);
      renderFish();
    }
    if (pool) pool.surface.visible = pond > 0.01;
    landmarks.update(time, tint, shower, toll);
    if (high > 0.002) getLamps();
    lamps?.update(time, dt, camera.aspect, v, ease(0.002, 0.45, high));
    // Build the furniture during the pause at the lanterns, before the
    // descent. Direct jumps into the room still initialize it on demand.
    if (!study && Math.abs(q - 5) < 0.002) getStudy();
    // The wall and the valley share the depth buffer and the same camera.
    if (room > 0) getStudy().update(focus, time, tint, camera);
    if (study) study.scene.visible = room > 0;
    // In the overhead writing pose the room covers all four viewport
    // corners at ordinary aspect ratios, so omit both landscape passes.
    const covered = focus >= 0.999 && room > 0.99 && camera.aspect >= 0.42 && camera.aspect < 4;
    if (!covered && pond < 0.999 && high < 0.998) {
      reflected.copy(camera);
      reflected.layers.disable(2);
      reflected.layers.enable(1);
      reflected.position.y *= -1;
      reflected.rotation.x *= -1;
      reflected.updateMatrixWorld();
      renderer.setRenderTarget(mirror);
      const start = pitch > 0.0 ? Math.floor(mirror.height * 0.26) : 0;
      renderer.setScissor(0, start, mirror.width, mirror.height - start);
      renderer.setScissorTest(true);
      renderer.render(scene, reflected);
      renderer.setScissorTest(false);
    }
    renderer.setRenderTarget(rt);
    camera.layers.enable(3);
    if (covered) camera.layers.set(3);
    renderer.render(scene, camera);
    camera.layers.set(0);
    camera.layers.enable(2);
    renderer.setRenderTarget(null);
    renderer.render(paper, camera);
  }

  function hitWater(x: number, y: number) {
    ray.setFromCamera(aim.set(x, y), camera);
    return ray.ray.intersectPlane(plane, hit) && hit.distanceToSquared(camera.position) < 66 * 66;
  }
  function ripple(x: number, y: number) {
    if (hitWater(x, y)) ring(hit.x, hit.z);
  }
  function act(index: number, point?: [number, number], message = '') {
    switch (index) {
      case 0:
        gustAt = lastTime;
        break;
      case 1:
        strokeAt = lastTime;
        roll = 0.028;
        ring(boat.object.position.x - 1.6, boat.object.position.z + 0.61);
        break;
      case 2: {
        const bed = getPool();
        if (point && hitWater(...point)) {
          bed.feed((hit.x - route.pool.x) / route.pool.scale, (hit.z - route.pool.z) / route.pool.scale);
          ring(hit.x, hit.z);
        } else {
          bed.feed(0, 0);
          ring(bed.fish.position.x, bed.fish.position.z);
        }
        break;
      }
      case 3:
        rain = !rain;
        break;
      case 4:
        strikeAt = lastTime;
        break;
      case 5:
        getLamps().release(message, point?.[0]);
        break;
    }
  }
  function drag(delta: number, released = false) {
    if (released) {
      dragging = false;
      return;
    }
    dragging = true;
    const change = delta * 6;
    pull = Math.max(-1.6, Math.min(1.6, pull + change));
    roll = Math.min(0.055, Math.max(-0.055, change * 0.09));
    pullAngle = Math.min(0.18, Math.max(-0.18, change * 0.27));
  }
  function onSun(x: number, y: number) {
    const pos = pigments.uSun.value;
    return Math.hypot(camera.aspect * (x * 0.5 + 0.5 - pos.x), y * 0.5 + 0.5 - pos.y) < 0.076;
  }
  function onBoat(x: number, y: number) {
    aim.set(x, y);
    ray.setFromCamera(aim, camera);
    return ray.intersectObject(boat.object, true).length > 0;
  }
  function paperPoint(x: number, y: number) {
    if (!study) return;
    ray.setFromCamera(aim.set(x, y), camera);
    const uv = ray.intersectObject(study.paper)[0]?.uv;
    return uv ? ([uv.x, 1 - uv.y] as const) : undefined;
  }
  function dispose() {
    const materials = new Set<THREE.Material>();
    const buffers = new Set<THREE.BufferGeometry>();
    const textures = new Set<THREE.Texture>([pigments.uNoise.value, brush]);
    for (const root of [scene, paper, underwater])
      root?.traverse((node) => {
        if (node instanceof THREE.InstancedMesh) node.dispose();
        if (node instanceof THREE.Mesh || node instanceof THREE.Line || node instanceof THREE.Points) {
          buffers.add(node.geometry);
          for (const mat of Array.isArray(node.material) ? node.material : [node.material])
            materials.add(mat);
        }
      });
    for (const material of materials) {
      for (const property of Object.values(material))
        if (property instanceof THREE.Texture) textures.add(property);
      material.dispose();
    }
    for (const geometry of buffers) geometry.dispose();
    for (const item of textures) item.dispose();
    rt.dispose();
    mirror.dispose();
    fishTarget?.dispose();
    renderer.dispose();
  }
  return {
    resize,
    draw,
    ripple,
    act,
    drag,
    onBoat,
    onSun,
    paperPoint,
    dispose,
    info: renderer.info,
    get raining() {
      return rain;
    },
    get sheet() {
      return writing;
    },
    get current() {
      return travel;
    },
    repaint() {
      if (texture) texture.needsUpdate = true;
    },
  };
}
