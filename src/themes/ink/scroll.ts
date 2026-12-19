type Landscape = typeof import('./scene');
type View = ReturnType<Landscape['createLandscape']>;
type Network = Navigator & { connection?: { saveData?: boolean } };

// Astro restores the scroll position during a history traversal, before
// the streamed scene has mounted. Reserve only the previously active length
// so a return to a post list can land below the canvas without loading it.
export function reserveScroll(doc: Document) {
  try {
    if (
      history.state?.inkTravel &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches &&
      !(navigator as Network).connection?.saveData &&
      window.WebGL2RenderingContext
    )
      doc.querySelector('.ink-journey:not([data-paper])')?.setAttribute('data-reserve', '');
  } catch {
    /* History can be unavailable in a private web view. */
  }
}

export function bindScroll(root: HTMLElement, load: (() => Promise<Landscape>) | null) {
  const controller = new AbortController();
  const { signal } = controller;
  const select = <T extends HTMLElement = HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const stage = select('.ink-scroll');
  const panel = select('.ink-controls');
  const canvas = select<HTMLCanvasElement>('#ink-world');
  const still = select<HTMLButtonElement>('.ink-still');
  const view = select<HTMLButtonElement>('.ink-view');
  const advance = select<HTMLButtonElement>('.ink-advance');
  let director: ReturnType<Landscape['bindInteractions']> | undefined;
  const meter = select('.ink-indicator');
  const read = select<HTMLAnchorElement>('.ink-read');
  const reading = document.getElementById('ink-reading')!;
  const html = document.documentElement;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const small = matchMedia('(max-width: 720px) or (pointer: coarse)');
  let paused = motion.matches || !!(navigator as Network).connection?.saveData;
  let hidden = false;
  let visible = false;
  let animation = 0;
  let lastPaint = 0,
    time = 0;
  let position = 0,
    destination = 0,
    pointerX = 0,
    pointerY = 0,
    mx = 0,
    my = 0;
  let width = 0,
    height = 0;
  let quality = 1;
  let slow = 0,
    stalls = 0;
  let manualPlay = false;
  let dirty = true;
  let busy = false;
  let failed = false;
  let world: View | undefined;
  const dark = () => Number(html.dataset.theme === 'dark');
  let night = dark();

  const enable = (button: HTMLButtonElement, label: string) => {
    button.title = label;
    button.setAttribute('aria-label', label);
  };
  function sync() {
    const ready = !!world;
    root.toggleAttribute('data-live', ready);
    root.toggleAttribute('data-paused', paused);
    root.toggleAttribute('data-clear', hidden);
    advance.hidden = meter.hidden = !ready;
    view.hidden = false;
    still.hidden = failed || !load || !canvas;
    view.setAttribute('aria-pressed', String(hidden));
    enable(view, hidden ? '显示题字' : '隐藏题字');
    enable(still, paused ? (ready ? '继续画面' : '开启动画') : '暂停画面');
  }
  // One turn of the phone can change the route's length by several thousand
  // pixels. Keep the camera at the same stop, or the text below at the same
  // distance from the fold, even if the browser has clamped scrollY already.
  let place: { length: number; height: number; offset: number } | undefined;
  function progress() {
    const bounds = root.getBoundingClientRect();
    const height = stage.getBoundingClientRect().height;
    const length = Math.floor(bounds.height - height);
    if (length <= 0) {
      place = undefined;
      return 0;
    }
    let offset = -bounds.top;
    if (place && place.length !== length && place.offset > 0) {
      const past = place.offset - place.length;
      const target =
        past <= 0
          ? (place.offset / place.length) * length
          : length + (past < place.height ? (past / place.height) * height : height + past - place.height);
      if (Math.abs(target - offset) >= 1) {
        scrollBy({ top: target - offset, behavior: 'instant' });
        offset = -root.getBoundingClientRect().top;
      }
    }
    place = { length, height, offset };
    return Math.min(1, Math.max(0, offset / length));
  }
  function schedule() {
    if (signal.aborted || !world || !visible || animation || document.hidden) return;
    animation = requestAnimationFrame(frame);
  }
  function requestUpdate() {
    dirty = true;
    schedule();
  }
  function onScroll() {
    if (!world && !root.hasAttribute('data-reserve')) return;
    destination = progress();
    if (!world || !visible) return;
    const p = destination;
    director?.move(p);
    panel.style.setProperty('--travel', String(p));
    root.style.setProperty('--unroll', String(Math.min(1, p * 12)));
    // Do not race through intervening scenes when a history restore or
    // an explicit jump takes the reader from one end to the other.
    if (paused || Math.abs(position - p) > 0.52) position = p;
    schedule();
  }
  function fit() {
    if (!world) return;
    const w = stage.clientWidth,
      h = stage.clientHeight;
    if (!w || !h || (width === w && height === h)) return;
    width = w;
    height = h;
    const cap = small.matches ? 1060000 : 2120000;
    const dpr = Math.min(devicePixelRatio || 1, small.matches ? 1.8 : 1.5, Math.sqrt(cap / (w * h)));
    world.resize(w, h, Math.max(0.5, dpr * quality));
    dirty = true;
  }
  function frame(now: number) {
    animation = 0;
    if (!world || !visible || document.hidden || signal.aborted) return;
    // A delayed GPU frame can carry a timestamp from before a resize or
    // a navigation. Never extrapolate the camera backwards from that tick.
    const gap = Math.max(0, now - lastPaint);
    const dt = Math.min(0.1, gap * 0.001);
    const moving = Math.abs(destination - position) > 0.0001;
    if (!paused && !dirty && !moving && gap < (small.matches ? 39 : 31)) return schedule();
    director?.tick(dt);
    if (!paused) {
      time += dt;
      position += (destination - position) * (1 - Math.exp(-16 * dt));
      if (!moving) position = destination;
      const lerp = 1 - Math.exp(-4 * dt);
      mx += (pointerX - mx) * lerp;
      my += (pointerY - my) * lerp;
    }
    if (!dirty && !paused && !manualPlay && quality <= 0.66 && !moving && gap < 900) {
      // If even the lowest resolution stalls for several seconds (typically
      // software-only WebGL), stop idle animation but retain on-demand travel.
      stalls = Math.max(0, stalls + (gap > 115 ? 1 : -0.5));
      if (stalls >= 16) return setPause(true);
    }
    if (!dirty && !paused && gap < 900 && quality > 0.66) {
      slow = Math.max(0, slow + (gap > 78 ? 1 : -0.5));
      if (slow >= 6) {
        quality = Math.max(0.65, quality * 0.81);
        slow = 0;
        width = 0;
      }
    }
    lastPaint = now;
    fit();
    const light = dark();
    night = paused || motion.matches ? light : night + Math.max(-dt * 1.4, Math.min(dt * 1.4, light - night));
    try {
      world.draw(position, time, night, mx, my, director?.focus);
    } catch {
      return unavailable();
    }
    if (canvas.dataset.progress !== position.toFixed(3)) canvas.dataset.progress = position.toFixed(3);
    dirty = false;
    if (!paused && !(director?.drawing && director.focus === 1)) schedule();
  }
  function remember(on: boolean) {
    try {
      if (history.state && history.state.inkTravel !== on)
        history.replaceState({ ...history.state, inkTravel: on }, '');
    } catch {
      /* Reading and interactions work without a history marker. */
    }
  }
  function collapse() {
    // Keep the current paragraph still if a GPU is lost below the fold.
    const shift = root.offsetHeight - stage.offsetHeight;
    const top = root.getBoundingClientRect().top;
    place = undefined;
    root.removeAttribute('data-reserve');
    remember(false);
    director?.dispose();
    director = undefined;
    world?.dispose();
    world = undefined;
    sync();
    if (top < 0 && shift > 0) scrollBy({ top: Math.max(top, -shift), behavior: 'instant' });
    root.style.removeProperty('--unroll');
  }
  function unavailable() {
    failed = true;
    paused = true;
    if (animation) cancelAnimationFrame(animation);
    animation = 0;
    collapse();
  }
  async function start() {
    if (!load || !canvas || paused || !visible || world || busy || failed || signal.aborted) return;
    busy = true;
    try {
      const gl =
        window.WebGL2RenderingContext &&
        canvas.getContext('webgl2', {
          alpha: false,
          antialias: false,
          stencil: false,
          powerPreference: 'low-power',
        });
      if (!gl) return unavailable();
      const module = await load();
      if (signal.aborted || paused) return;
      const renderer = await module.loadLandscape(canvas, small.matches, signal, gl);
      if (!renderer) return;
      if (signal.aborted || paused || !visible || root.getBoundingClientRect().bottom <= 0) {
        renderer.dispose();
        return;
      }
      world = renderer;
      director = module.bindInteractions(root, renderer, {
        request: requestUpdate,
        paused: () => paused,
        reduced: () => motion.matches,
        show: () => hideTitle(false),
        resume: () => {
          manualPlay = true;
          setPause(false);
        },
      });
      width = height = 0;
      fit();
      position = destination = progress();
      night = dark();
      world.draw(position, time, night, mx, my);
      canvas.dataset.progress = position.toFixed(3);
      sync();
      root.removeAttribute('data-reserve');
      remember(true);
      onScroll();
      lastPaint = performance.now();
      schedule();
    } catch {
      if (!signal.aborted) unavailable();
    } finally {
      busy = false;
    }
  }
  function setPause(value: boolean) {
    paused = value;
    sync();
    lastPaint = performance.now();
    if (!paused && !world) void start();
    if (paused) {
      position = destination;
      if (animation) cancelAnimationFrame(animation);
      animation = 0;
    }
    requestUpdate();
  }
  function hideTitle(value: boolean) {
    hidden = value;
    sync();
  }
  function readNow() {
    // A direct link can land before the WebGL import, while the painting
    // still occupies one screen. Reserve the full height before scrolling.
    if (!world && load && canvas && !paused && !failed && window.WebGL2RenderingContext) {
      root.setAttribute('data-reserve', '');
    }
    reading.focus({ preventScroll: true });
    reading.scrollIntoView({ block: 'start', behavior: 'instant' });
    // Record the reading position before a resize or the first scroll event.
    if (world || root.hasAttribute('data-reserve')) progress();
  }

  sync();
  // Keep bookmarks from the previous default theme working after upgrade.
  if (
    (location.hash === '#ink-reading' || location.hash === '#scene-sheet') &&
    !root.hasAttribute('data-reserve') &&
    reading.getBoundingClientRect().top >= 0
  ) {
    readNow();
  }
  window.addEventListener(
    'hashchange',
    () => {
      if (location.hash === '#scene-sheet') readNow();
    },
    { signal }
  );
  view.addEventListener('click', () => hideTitle(!hidden), { signal });
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape' && hidden) hideTitle(false);
    },
    { signal }
  );
  read.addEventListener(
    'click',
    (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      readNow();
    },
    { signal }
  );
  if (!canvas || !load) return () => controller.abort();

  still.addEventListener(
    'click',
    () => {
      if (paused) manualPlay = true;
      setPause(!paused);
    },
    { signal }
  );
  motion.addEventListener('change', () => setPause(motion.matches), { signal });
  canvas.addEventListener('webglcontextlost', unavailable, { signal });
  stage.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType !== 'mouse' || paused || small.matches) return;
      const r = stage.getBoundingClientRect();
      pointerX = ((event.clientX - r.left) / r.width - 0.5) * 2;
      pointerY = ((event.clientY - r.top) / r.height - 0.5) * 2;
    },
    { signal }
  );
  stage.addEventListener(
    'pointerleave',
    () => {
      pointerX = pointerY = 0;
    },
    { signal }
  );
  window.addEventListener('scroll', onScroll, { passive: true, signal });
  const size = new ResizeObserver(() => {
    onScroll();
    requestUpdate();
  });
  size.observe(stage);
  const theme = new MutationObserver(requestUpdate);
  theme.observe(html, { attributes: true, attributeFilter: ['data-theme'] });
  const observe = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (!visible) {
      director?.suspend();
      return;
    }
    lastPaint = performance.now();
    onScroll();
    if (!world) void start();
    else requestUpdate();
  });
  observe.observe(root);
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) director?.suspend();
      else {
        lastPaint = performance.now();
        requestUpdate();
      }
    },
    { signal }
  );
  return () => {
    controller.abort();
    observe.disconnect();
    theme.disconnect();
    size.disconnect();
    if (animation) cancelAnimationFrame(animation);
    director?.dispose();
    director = undefined;
    world?.dispose();
  };
}
