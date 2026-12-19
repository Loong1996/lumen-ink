import type { createLandscape } from './scene';
import {
  chapters,
  lastChapter,
  chapterAt,
  atRest,
  tourAt,
  tourLength,
  tourStart,
  ease,
  captionOpacity,
} from './voyage';
import { bindWriting, type Position } from './writing';
import { makeSounds } from './sound';

interface Controls {
  request: () => void;
  resume: () => void;
  paused: () => boolean;
  reduced: () => boolean;
  show: () => void;
}

export function bindInteractions(
  root: HTMLElement,
  world: ReturnType<typeof createLandscape>,
  controls: Controls
) {
  const controller = new AbortController();
  const { signal } = controller;
  const el = <T extends HTMLElement = HTMLElement>(name: string) => root.querySelector<T>(name)!;
  const stage = el('.ink-scroll');
  const writer = bindWriting(root, world, signal, controls.request);
  const sounds = makeSounds();
  const voice = el<HTMLButtonElement>('.ink-sound');
  const tour = el<HTMLButtonElement>('.ink-tour');
  const toggle = el<HTMLButtonElement>('.ink-picker');
  const nav = el('.ink-indicator');
  const advance = el<HTMLButtonElement>('.ink-advance');
  const caption = el('.ink-caption');
  const act = el<HTMLButtonElement>('.ink-act');
  const hint = el('.ink-hint');
  const feedback = el('.ink-feedback');
  const wish = el<HTMLInputElement>('#ink-wish-input');
  const steps = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-stop]'));
  let ratio = 0;
  let chapter = -1;
  let playback: number | null = null;
  let flight: { from: number; to: number; age: number; duration: number; arrive?: () => void } | undefined;
  let performed = -1;
  let expected = -1;
  let enabled = root.dataset.audio === 'on' && !!window.AudioContext;
  let dragging = false,
    lastX = 0,
    startX = 0,
    dragId = -1;
  let reveal: Animation | undefined;
  let noticeTimer = 0;
  let bypassClick = false;
  voice.hidden = !enabled;
  tour.hidden = caption.hidden = false;
  const label = (b: HTMLElement, title: string) => {
    b.title = title;
    b.setAttribute('aria-label', title);
  };
  const tell = (s: string) => {
    window.clearTimeout(noticeTimer);
    feedback.textContent = s;
    noticeTimer = window.setTimeout(() => {
      feedback.textContent = '';
    }, 2200);
  };
  function stop() {
    if (flight) {
      flight = undefined;
      root.removeAttribute('data-flying');
      expected = -1;
    }
    if (playback === null) return;
    playback = null;
    expected = -1;
    tour.setAttribute('aria-pressed', 'false');
    label(tour, '自动游览');
    el('.ink-tour span').textContent = '自动游览';
    root.removeAttribute('data-touring');
  }
  function menu(on: boolean) {
    toggle.setAttribute('aria-expanded', String(on));
    nav.toggleAttribute('data-open', on);
  }
  function seek(p: number, instant: boolean) {
    const bounds = root.getBoundingClientRect();
    // Fractional viewport heights can put a rounded final stop just past the
    // sticky boundary, moving the controls as a tap is about to land.
    const length = bounds.height - stage.getBoundingClientRect().height;
    const top = Math.floor(scrollY + bounds.top + length * p);
    if (Math.abs(top - scrollY) > 0.45) window.scrollTo({ top, behavior: instant ? 'instant' : 'smooth' });
  }
  function travelTo(i: number, arrive?: () => void) {
    const to = atRest(i);
    const start = ratio * lastChapter;
    const span = Math.abs(start - i);
    const instant = controls.paused() || controls.reduced();
    // Use the same camera rail as manual scroll. Browser smooth scrolling
    // traverses an entire mountain in a fraction of a second.
    if (!instant && Math.min(chapter, i) >= 4 && span > 0.055) {
      // A visitor can stop midway and take the next leg in either direction.
      // Count the distance on each side of the summit, capping direct shortcuts.
      const descent = Math.abs(Math.max(start, 5) - Math.max(i, 5));
      const duration = Math.min(5, 3.1 * (span - descent) + 3.7 * descent);
      flight = { from: ratio, to, age: 0, duration, arrive };
      root.setAttribute('data-flying', '');
      controls.request();
      return;
    }
    seek(to, instant || !!arrive);
    arrive?.();
  }
  function jump(i: number) {
    stop();
    menu(false);
    writer.finish(false);
    travelTo(Math.max(0, Math.min(i, lastChapter)));
  }
  function move(p: number) {
    if (expected >= 0 && Math.abs(expected - p) > 0.018) stop();
    ratio = p;
    const i = chapterAt(p);
    if (
      writer.active &&
      (i !== lastChapter || p < 0.981 || root.getBoundingClientRect().bottom < stage.offsetHeight - 36)
    )
      writer.finish(false);
    const visibility = captionOpacity(p);
    if (reveal && (visibility < 1 || chapter !== i)) {
      reveal.cancel();
      reveal = undefined;
    }
    caption.style.opacity = String(visibility);
    if (caption.hidden !== (visibility === 0)) caption.hidden = visibility === 0;
    if (chapter === i) return;
    if (visibility === 1 && chapter >= 0 && !controls.reduced() && !controls.paused()) {
      // Keep tap and keyboard targets still while the new caption appears.
      reveal = caption.animate([{ opacity: 0.05 }, { opacity: 1 }], { duration: 510, easing: 'ease-out' });
    }
    chapter = i;
    if (i !== 5 && document.activeElement === wish) wish.blur();
    root.dataset.chapter = String(i);
    const current = chapters[chapter];
    const number = '一二三四五六七'[i];
    el('.ink-order').textContent = '第' + number + '幕';
    el('.ink-verse-title h2').textContent = current.name;
    el('.ink-picker span').textContent = number;
    label(toggle, '选择场景，当前为' + current.name);
    steps.forEach((step, k) => {
      if (i === k) step.setAttribute('aria-current', 'step');
      else step.removeAttribute('aria-current');
      step.toggleAttribute('data-seen', k < i);
    });
    el('.ink-advance span').textContent = current.next;
    el('.ink-advance b').textContent = i === lastChapter ? '卷首' : '下一幕';
    label(advance, current.next);
    advance.toggleAttribute('data-up', i === lastChapter);
    el('.ink-wish').hidden = i !== 5;
    el('.ink-act span').textContent = chapter === 3 && world.raining ? '收雨' : current.action;
    hint.textContent = current.hint;
    feedback.textContent = '';
    if (i !== 3) sounds.close();
    menu(false);
  }
  function trigger(point?: Position) {
    stop();
    menu(false);
    if (chapter === lastChapter) {
      controls.show();
      travelTo(lastChapter, writer.enter);
      return;
    }
    if (controls.paused()) controls.resume();
    // An early action should happen when its subject is actually in view.
    // Cancelling the flight also cancels the action and preserves any draft.
    if ((!point || chapter === 4 || chapter === 5) && Math.abs(ratio - atRest(chapter)) > 0.015) {
      const destination = chapter;
      travelTo(destination, () => {
        if (chapter === destination) perform(point);
      });
    } else perform(point);
  }
  function perform(point?: Position) {
    const text = chapter === 5 ? wish.value : '';
    world.act(chapter, point, text);
    if (chapter === 3) {
      el('.ink-act span').textContent = world.raining ? '收雨' : '唤雨';
      if (!world.raining) sounds.close();
    }
    if (chapter === 5) {
      wish.value = '';
      wish.blur();
      tell('灯已升空');
    }
    if (enabled) sounds.play(chapter, world.raining);
    controls.request();
  }

  voice.addEventListener(
    'click',
    () => {
      enabled = !enabled;
      if (!enabled) sounds.close();
      voice.setAttribute('aria-pressed', String(enabled));
      label(voice, enabled ? '关闭交互声' : '开启交互声');
    },
    { signal }
  );
  tour.addEventListener(
    'click',
    () => {
      if (playback !== null) {
        stop();
        return;
      }
      stop();
      if (controls.paused()) controls.resume();
      playback = tourStart(ratio);
      performed = -1;
      root.setAttribute('data-touring', '');
      tour.setAttribute('aria-pressed', 'true');
      label(tour, '停止游览');
      el('.ink-tour span').textContent = '停止游览';
      menu(false);
      controls.request();
    },
    { signal }
  );
  act.addEventListener('click', () => trigger(), { signal });
  wish.addEventListener('focus', stop, { signal });
  wish.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        trigger();
      }
      if (e.key === 'Escape') {
        e.stopPropagation();
        wish.blur();
      }
    },
    { signal }
  );
  toggle.addEventListener(
    'click',
    () => {
      stop();
      menu(!nav.hasAttribute('data-open'));
    },
    { signal }
  );
  steps.forEach((b, i) =>
    b.addEventListener(
      'click',
      () => {
        if (nav.hasAttribute('data-open')) toggle.focus({ preventScroll: true });
        jump(i);
      },
      { signal }
    )
  );
  advance.addEventListener('click', () => jump(chapter === lastChapter ? 0 : chapter + 1), { signal });
  el('.ink-read').addEventListener(
    'click',
    () => {
      stop();
      writer.finish(false);
    },
    { signal }
  );
  el('.ink-still').addEventListener('click', stop, { signal });
  function blocked(target: EventTarget | null) {
    return (
      target instanceof Element && target.closest('input, button, a, .ink-controls,.ink-writer,.ink-wish')
    );
  }
  function pos(x: number, y: number): Position {
    const r = stage.getBoundingClientRect();
    return [(2 * (x - r.left)) / r.width - 1, 1 - (2 * (y - r.top)) / r.height];
  }
  function release() {
    if (dragId < 0) return;
    if (stage.hasPointerCapture(dragId)) stage.releasePointerCapture(dragId);
    dragId = -1;
    world.drag(0, true);
    dragging = false;
    root.removeAttribute('data-dragging');
  }
  stage.addEventListener(
    'pointerdown',
    (e) => {
      bypassClick = false;
      if (!nav.contains(e.target as Node)) menu(false);
      if (blocked(e.target) || writer.active) return;
      stop();
      if (chapter === 1 && e.button === 0) {
        dragId = e.pointerId;
        lastX = startX = e.clientX;
        stage.setPointerCapture(dragId);
      }
    },
    { signal }
  );
  stage.addEventListener(
    'pointermove',
    (e) => {
      if (dragId !== e.pointerId || chapter !== 1) return;
      if (!dragging && Math.abs(e.clientX - startX) < 5) return;
      bypassClick = dragging = true;
      root.setAttribute('data-dragging', '');
      if (controls.paused()) controls.resume();
      world.drag((e.clientX - lastX) / stage.clientWidth);
      lastX = e.clientX;
      controls.request();
    },
    { signal }
  );
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    stage.addEventListener(
      name,
      (e) => {
        if (e.pointerId === dragId) release();
      },
      { signal }
    );
  stage.addEventListener(
    'click',
    (e) => {
      if (blocked(e.target) || writer.active || bypassClick || chapter < 0 || caption.hidden) return;
      const p = pos(e.clientX, e.clientY);
      if (chapter === 0 && world.onSun(...p)) {
        document.getElementById('theme-toggle-btn')?.click();
        return;
      }
      if (
        (chapter === 1 && world.onBoat(...p)) ||
        chapter === 2 ||
        chapter === 4 ||
        chapter === 5 ||
        (chapter === 0 && p[0] < -0.29 && p[1] < -0.1) ||
        (chapter === 3 && p[1] > -0.34) ||
        (chapter === 6 && world.paperPoint(...p))
      ) {
        trigger(p);
      } else if (!controls.paused() && chapter < 4) world.ripple(...p);
    },
    { signal }
  );
  window.addEventListener('wheel', stop, { passive: true, signal });
  window.addEventListener('touchmove', stop, { passive: true, signal });
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (!stage.contains(e.target as Node)) {
        menu(false);
        stop();
      }
    },
    { signal }
  );
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') {
        stop();
        menu(false);
        return;
      }
      if (e.altKey || e.ctrlKey || e.metaKey || writer.active || document.activeElement === wish) return;
      if (['ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown', ' '].includes(e.key)) stop();
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      if (e.target !== document.body && !stage.contains(e.target as Node)) return;
      const bounds = stage.getBoundingClientRect();
      if (bounds.top > 10 || bounds.bottom < innerHeight * 0.66) return;
      e.preventDefault();
      jump(chapter + (e.key === 'ArrowLeft' ? -1 : 1));
    },
    { signal }
  );
  function tick(dt: number) {
    writer.tick(dt, controls.paused() || controls.reduced());
    if (flight) {
      if (controls.paused()) return stop();
      const leg = flight;
      leg.age += dt;
      expected = leg.from + (leg.to - leg.from) * ease(0, leg.duration, leg.age);
      seek(expected, true);
      if (leg.age >= leg.duration) {
        stop();
        leg.arrive?.();
      }
      return;
    }
    if (playback === null) return;
    if (controls.paused()) return stop();
    playback += dt;
    const { ratio: p, rest, age } = tourAt(playback);
    expected = p;
    seek(p, true);
    if (controls.paused()) return;
    // The guide demonstrates the physical actions without audio or visitor data.
    if (rest !== -1 && rest !== performed && age > 0.7) {
      performed = rest;
      if (rest < lastChapter && !(rest === 3 && world.raining)) world.act(rest);
      if (rest === 3) el('.ink-act span').textContent = '收雨';
    }
    if (playback >= tourLength) stop();
  }
  function suspend() {
    stop();
    sounds.close();
    release();
    menu(false);
  }
  function dispose() {
    controller.abort();
    suspend();
    window.clearTimeout(noticeTimer);
    writer.finish(false);
    reveal?.cancel();
    caption.hidden = tour.hidden = voice.hidden = true;
    root.removeAttribute('data-chapter');
    root.removeAttribute('data-nib');
    wish.value = '';
  }
  return {
    move,
    tick,
    suspend,
    dispose,
    get focus() {
      return writer.focus;
    },
    get drawing() {
      return writer.active;
    },
    get touring() {
      return playback !== null;
    },
  };
}
