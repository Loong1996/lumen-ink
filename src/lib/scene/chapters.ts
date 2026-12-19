import { smoothstep } from './easing';
import { createJourneyReader } from './journey';

let homeAbort: AbortController | null = null;

function bindHomeInteractions() {
  homeAbort?.abort();
  homeAbort = new AbortController();
  const { signal } = homeAbort;

  if (!document.getElementById('lumen-cinema-track')) return;
  const readJourney = createJourneyReader();
  const stageHero = document.getElementById('stage-act-hero');
  const heroInner = document.getElementById('hero-stage');
  const heroScrollWrap = document.getElementById('hero-scroll-wrap');
  const stageSky = document.getElementById('stage-act-sky');
  const stagePond = document.getElementById('stage-act-pond');
  const pondCtaGroup = document.getElementById('pond-cta-group');
  const shoreLink = document.getElementById('shore-link');
  const desk = document.getElementById('scene-finale');
  const dotBtns = Array.from(document.querySelectorAll<HTMLElement>('.scene-dot'));

  let ptrX = 0;
  let ptrY = 0;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');

  function jumpTo(id: string) {
    document.getElementById(id)?.scrollIntoView({ behavior: motion.matches ? 'instant' : 'smooth' });
  }

  document.getElementById('hero-scroll-btn')?.addEventListener(
    'click',
    () => {
      if (document.documentElement.dataset.scene === 'washi') {
        document.getElementById('scene-toggle-btn')?.click();
        window.scrollTo({ top: 0, behavior: 'instant' });
      } else jumpTo('scene-sky');
    },
    { signal }
  );

  document.getElementById('skip-journey')?.addEventListener(
    'click',
    (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      const sheet = document.getElementById('scene-sheet');
      if (!sheet) return;
      event.preventDefault();
      sheet.scrollIntoView({ behavior: 'instant' });
      sheet.focus({ preventScroll: true });
    },
    { signal }
  );

  // 2. Hero Command Pill -> opens the global Cmd+K Search & AI Knowledge Modal
  document.getElementById('hero-cmd-pill')?.addEventListener(
    'click',
    () => {
      document.getElementById('open-search-btn')?.click();
    },
    { signal }
  );

  // 3. Scene navigation
  dotBtns.forEach((btn) => {
    btn.addEventListener(
      'click',
      () => {
        const id = btn.getAttribute('data-scene-jump') || '';
        jumpTo(id);
      },
      { signal }
    );
  });

  let lastActive = -1;
  let lastMode = '';
  // 4. Synchronize HTML with the WebGL camera
  function applyChoreography(journey: number) {
    const isWashi = document.documentElement.dataset.scene === 'washi';
    if (isWashi || motion.matches) ptrX = ptrY = 0;
    // --- Act I: Hero (0.00 -> 0.34) ---
    if (stageHero) {
      const heroOut = smoothstep(0.04, 0.34, journey);
      const heroAlpha = 1 - heroOut;
      stageHero.style.opacity = heroAlpha.toFixed(3);
      stageHero.style.visibility = heroAlpha < 0.01 ? 'hidden' : 'visible';
      stageHero.style.pointerEvents = heroAlpha > 0.25 ? 'auto' : 'none';
      if (heroInner && heroAlpha >= 0.01) {
        const tx = -heroOut * 135 + ptrX * (1 - heroOut);
        const ty = ptrY * (1 - heroOut);
        heroInner.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0)`;
      }
      if (heroScrollWrap) {
        const sdOut = smoothstep(0.0, 0.08, journey);
        heroScrollWrap.inert = sdOut > 0.95;
        heroScrollWrap.style.opacity = (1 - sdOut).toFixed(3);
        heroScrollWrap.style.transform = `translate3d(0, ${(sdOut * 14).toFixed(1)}px, 0)`;
      }
    }

    // --- Act II: Open Sky & Giant Curved Leaf (0.38 -> 1.02, holds around 0.68) ---
    if (stageSky) {
      const skyIn = smoothstep(0.38, 0.54, journey);
      const skyOut = smoothstep(0.84, 1.02, journey);
      const skyAlpha = skyIn * (1 - skyOut);
      stageSky.style.opacity = skyAlpha.toFixed(3);
      stageSky.style.visibility = skyAlpha < 0.01 ? 'hidden' : 'visible';
      stageSky.style.pointerEvents = skyAlpha > 0.35 ? 'auto' : 'none';
      if (skyAlpha >= 0.01) {
        const tx = (1 - skyIn) * 60;
        const ty = -skyOut * 54;
        stageSky.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0)`;
      }
    }

    // --- Act III: Top-Down Emerald Koi Pond (1.44 -> 2.34, holds 1.50 -> 2.30) ---
    // Note: stagePond itself stays pointer-events-none so open pond water receives clicks & ripples!
    if (stagePond) {
      const pondIn = smoothstep(1.44, 1.6, journey);
      const pondOut = smoothstep(2.15, 2.34, journey);
      const pondAlpha = pondIn * (1 - pondOut);
      stagePond.style.opacity = pondAlpha.toFixed(3);
      stagePond.style.visibility = pondAlpha < 0.01 ? 'hidden' : 'visible';
      if (pondCtaGroup) {
        pondCtaGroup.style.pointerEvents = pondAlpha > 0.35 ? 'auto' : 'none';
      }
      if (pondAlpha >= 0.01) {
        const ty = (1 - pondIn) * 36 - pondOut * 52;
        stagePond.style.transform = `translate3d(0, ${ty.toFixed(1)}px, 0)`;
      }
    }

    if (shoreLink) {
      const alpha = smoothstep(2.76, 2.86, journey);
      shoreLink.inert = alpha <= 0.02;
      shoreLink.style.visibility = alpha > 0.02 ? 'visible' : 'hidden';
      shoreLink.style.opacity = String(alpha);
    }

    if (desk) {
      const fog = isWashi ? 0 : smoothstep(3.72, 3.96, journey);
      desk.style.setProperty('--desk-fog', String(fog));
    }
    const activeIdx =
      journey >= 3.55 ? 4 : journey >= 2.35 ? 3 : journey >= 1.32 ? 2 : journey >= 0.36 ? 1 : 0;
    const mode = isWashi ? 'washi' : 'sky';
    if (activeIdx === lastActive && lastMode === mode) return;
    lastActive = activeIdx;
    lastMode = mode;
    dotBtns.forEach((btn, idx) => {
      const active = idx === activeIdx;
      btn.setAttribute('aria-current', String(active));
      btn.className = active
        ? isWashi
          ? 'scene-dot h-8 w-2 cursor-pointer rounded-full bg-accent transition-all duration-300'
          : 'scene-dot h-8 w-2 cursor-pointer rounded-full bg-white shadow-[0_0_12px_rgba(0,0,0,0.28)] transition-all duration-300'
        : isWashi
          ? 'scene-dot size-2 cursor-pointer rounded-full bg-neutral-5/45 hover:bg-accent transition-all duration-300'
          : 'scene-dot size-2 cursor-pointer rounded-full bg-white/55 hover:bg-white/95 transition-all duration-300';
    });
  }

  window.addEventListener(
    'pointermove',
    (e) => {
      if (
        motion.matches ||
        document.documentElement.dataset.scene === 'washi' ||
        window.scrollY > window.innerHeight * 0.6
      )
        return;
      ptrX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * -12;
      ptrY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * -8;
    },
    { passive: true, signal }
  );

  window.addEventListener(
    'lumen:journey',
    (ev) => {
      const j = (ev as CustomEvent<number>).detail;
      if (typeof j === 'number') applyChoreography(j);
    },
    { signal }
  );

  applyChoreography(readJourney());
}

document.addEventListener('astro:before-swap', () => {
  homeAbort?.abort();
  homeAbort = null;
});
document.addEventListener('astro:page-load', bindHomeInteractions);
