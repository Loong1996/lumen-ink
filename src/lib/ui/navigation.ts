function rememberPreference(key: 'theme' | 'scene', value: string) {
  if (document.documentElement.hasAttribute('data-theme-preview')) {
    const preview = new URL(location.href);
    preview.searchParams.set(key, value);
    history.replaceState(history.state, '', preview);
    return;
  }
  // Even if storage is unavailable the current tab can switch normally.
  try {
    localStorage.setItem('lumen-' + key, value);
  } catch {
    // Some privacy modes disallow storage entirely.
  }
  const url = new URL(location.href);
  if (url.searchParams.has(key)) url.searchParams.set(key, value);
  if (key === 'scene' && value === 'washi' && /^#scene-(sky|pond|shore|finale)$/.test(url.hash)) {
    url.hash = '';
  }
  if (url.href !== location.href) history.replaceState(history.state, '', url);
}

export function bindNavigation(signal: AbortSignal) {
  const siteHeader = document.getElementById('site-header');
  const capsule = document.getElementById('mobile-capsule');
  const dock = document.getElementById('mobile-dock');
  const sheet = document.getElementById('scene-sheet');
  const isHome = siteHeader?.dataset.isHome === '1';
  const bridge = siteHeader?.querySelector<HTMLElement>('.lumen-dock-bridge');
  if (bridge) {
    const groups = Array.from(bridge.querySelectorAll<HTMLElement>('.lumen-dock-pill'));
    // Cut two mirrored curves at each gap in a single frosted surface.
    // The group widths change with fonts, the site name and optional controls.
    const outline = new ResizeObserver(() => {
      const { width, height, left } = bridge.getBoundingClientRect();
      if (!width) return;
      const boxes = groups.map((group) => group.getBoundingClientRect());
      const joins = boxes.slice(1).map((box, i) => (boxes[i].right + box.left) / 2 - left);
      const edge = (x: number, y: number, sign: number) => {
        const r = (sign * height) / 2;
        return `H ${x - 0.94 * r}
          C ${x - 0.62 * r} ${y} ${x - 0.34 * r} ${y + 0.15 * r} ${x - 0.155 * r} ${y + 0.38 * r}
          C ${x - 0.09 * r} ${y + 0.47 * r} ${x + 0.09 * r} ${y + 0.47 * r} ${x + 0.155 * r} ${y + 0.38 * r}
          C ${x + 0.34 * r} ${y + 0.15 * r} ${x + 0.62 * r} ${y} ${x + 0.94 * r} ${y}`;
      };
      const top = joins.map((x) => edge(x, 0, 1)).join(' ');
      const bottom = joins
        .reverse()
        .map((x) => edge(x, height, -1))
        .join(' ');
      const path = `M 0 0 ${top} H ${width} V ${height} ${bottom} H 0 Z`.replace(/\s+/g, ' ');
      bridge.style.setProperty('--dock-outline', `path("${path}")`);
    });
    [bridge, ...groups].forEach((group) => outline.observe(group));
    signal.addEventListener('abort', () => outline.disconnect(), { once: true });
  }

  const finale = document.getElementById('scene-finale');
  const footer = document.getElementById('scene-footer');
  const returnLink = finale?.querySelector<HTMLElement>('.finale-links');
  const sceneCanvas = document.getElementById('lumen-webgl-back');
  const sheets = Array.from(document.querySelectorAll<HTMLElement>('.lumen-floating-sheet'));
  let lastY = scrollY;
  let readingPosition: { top: number; height: number } | undefined;
  const syncDockTone = () => {
    if (!siteHeader) return;
    const isSky = document.documentElement.dataset.scene === 'sky';
    // Change the menu as the camera clears the TV screen and reveals the desk.
    const atDesk = isSky && finale && finale.getBoundingClientRect().top <= innerHeight * 0.55;
    const atFooter =
      footer &&
      window.scrollY > 0 &&
      (footer.getBoundingClientRect().top <= innerHeight * 0.55 ||
        window.scrollY + innerHeight >= document.documentElement.scrollHeight - 1);
    if (returnLink && footer) {
      const covered =
        isSky && !sceneCanvas?.dataset.fallback && footer.getBoundingClientRect().top < innerHeight * 0.64;
      returnLink.inert = covered;
      returnLink.style.opacity = covered ? '0' : '1';
    }
    let tone = 'glass';
    if (atDesk || atFooter) {
      tone = 'black';
    } else if (document.documentElement.classList.contains('dark')) {
      tone = 'glass-night';
    } else if (
      !isSky ||
      sheets.some((sheet) => {
        const rect = sheet.getBoundingClientRect();
        return rect.top <= 52 && rect.bottom >= 28;
      })
    ) {
      tone = 'glass-ink';
    }
    if (siteHeader.dataset.tone !== tone) siteHeader.dataset.tone = tone;
    if (capsule && capsule.dataset.tone !== tone) capsule.dataset.tone = tone;
    if (dock) {
      const rect = sheet?.getBoundingClientRect();
      readingPosition =
        isSky && rect && rect.top <= 110 && rect.bottom >= 0
          ? { top: rect.top, height: rect.height }
          : undefined;
      const reading = !isHome || !isSky || !!(rect && rect.top < innerHeight - 70 && rect.bottom > 0);
      // On an article, leave the last visible line unobstructed. A small
      // upward scroll or keyboard navigation always brings the menu back.
      if (!reading || !dock.hasAttribute('data-reading') || scrollY < 72 || atFooter) {
        dock.removeAttribute('data-collapsed');
        lastY = scrollY;
      } else if (Math.abs(scrollY - lastY) > 8) {
        dock.toggleAttribute('data-collapsed', scrollY > lastY);
        lastY = scrollY;
      }
      dock.toggleAttribute('data-reading', reading);
    }
  };

  const toggleTheme = () => {
    const isDark = document.documentElement.classList.contains('dark');
    const next = isDark ? 'light' : 'dark';
    rememberPreference('theme', next);
    document.documentElement.dataset.theme = next;
    document.documentElement.classList.toggle('dark', next === 'dark');
    syncDockTone();
  };

  document.getElementById('theme-toggle-btn')?.addEventListener('click', toggleTheme, { signal });
  document.getElementById('mob-theme-btn')?.addEventListener('click', toggleTheme, { signal });

  // Scene Vibe Switcher (Sky <-> Handmade Washi)
  const sceneLabel = document.getElementById('scene-toggle-label');
  const desktopScene = document.getElementById('scene-toggle-btn');
  const mobileScene = document.getElementById('mob-scene-btn');
  const syncSceneLabel = () => {
    const cur = document.documentElement.dataset.scene === 'washi' ? 'washi' : 'sky';
    const current = cur === 'sky' ? '晴空' : '宣纸';
    if (sceneLabel) sceneLabel.textContent = current;
    const target = cur === 'sky' ? '宣纸' : '晴空';
    if (mobileScene) mobileScene.textContent = target;
    if (desktopScene) desktopScene.title = '切换到' + target;
    desktopScene?.setAttribute('aria-label', '当前为' + current + '，切换到' + target);
    mobileScene?.setAttribute('aria-label', '切换到' + target);
    syncDockTone();
  };
  syncSceneLabel();
  window.addEventListener('scroll', syncDockTone, { passive: true, signal });
  window.addEventListener(
    'resize',
    () => {
      // The tour above the sheet spans several viewport heights. A rotation
      // must not send a reader back into the middle of an unrelated chapter.
      if (sheet && readingPosition && document.documentElement.dataset.scene === 'sky') {
        const rect = sheet.getBoundingClientRect();
        const top =
          readingPosition.top < 0
            ? (readingPosition.top * rect.height) / readingPosition.height
            : readingPosition.top;
        if (Math.abs(rect.top - top) >= 1) window.scrollBy({ top: rect.top - top, behavior: 'instant' });
      }
      syncDockTone();
      if (innerWidth >= 768 && capsule?.dataset.open === 'true') setMobileOpen(false);
    },
    { signal }
  );

  // Follow a visible heading or the footer across the two different page
  // layouts. Toggling back without scrolling restores the exact camera stop.
  function readingAnchor() {
    if (!isHome || !sheet || scrollY < 8) return null;
    if (footer && footer.getBoundingClientRect().top < innerHeight / 2) return footer;
    if (finale && finale.getBoundingClientRect().top <= 100) return finale;
    const rect = sheet.getBoundingClientRect();
    if (rect.top > 110 || rect.bottom < 0) return null;
    const headings = Array.from(sheet.querySelectorAll<HTMLElement>('h3, h4'));
    return headings.findLast((heading) => heading.getBoundingClientRect().top <= 120) || sheet;
  }
  let previous: { y: number; after: number; width: number; height: number } | undefined;
  const toggleScene = () => {
    const cur = document.documentElement.dataset.scene === 'washi' ? 'washi' : 'sky';
    const next = cur === 'sky' ? 'washi' : 'sky';
    const y = scrollY;
    const anchor = readingAnchor();
    const oldTop = anchor?.getBoundingClientRect().top ?? 0;
    rememberPreference('scene', next);
    document.documentElement.dataset.scene = next;
    if (isHome) {
      if (
        previous &&
        Math.abs(y - previous.after) < 2 &&
        innerWidth === previous.width &&
        innerHeight === previous.height
      ) {
        window.scrollTo({ top: previous.y, behavior: 'instant' });
      } else if (anchor) {
        window.scrollBy({ top: anchor.getBoundingClientRect().top - oldTop, behavior: 'instant' });
      } else {
        window.scrollTo({ top: 0, behavior: 'instant' });
      }
      previous = { y, after: scrollY, width: innerWidth, height: innerHeight };
    }
    syncSceneLabel();
    setMobileOpen(false);
  };
  desktopScene?.addEventListener('click', toggleScene, { signal });
  mobileScene?.addEventListener('click', toggleScene, { signal });
  document.getElementById('footer-scene-btn')?.addEventListener('click', toggleScene, { signal });
  // Mobile menu
  const menuGrid = document.getElementById('mobile-menu-grid');
  const scrim = document.getElementById('mobile-scrim');
  const mobBtn = document.getElementById('mobile-menu-btn');
  const mobBrand = document.getElementById('mobile-brand-trigger');
  const iconBars = document.getElementById('mob-icon-bars');
  const iconClose = document.getElementById('mob-icon-close');

  function setMobileOpen(open: boolean) {
    if (!capsule || !menuGrid || !scrim || !mobBtn) return;
    const returnFocus = menuGrid.contains(document.activeElement);
    capsule.dataset.open = open ? 'true' : 'false';
    menuGrid.inert = !open;
    mobBtn.setAttribute('aria-expanded', String(open));
    mobBtn.setAttribute('aria-label', open ? '收起导航菜单' : '展开导航菜单');
    mobBrand?.setAttribute('aria-expanded', String(open));

    if (open) {
      dock?.removeAttribute('data-collapsed');
      capsule.style.width = '100%';
      capsule.style.maxWidth = '100%';
      capsule.style.borderRadius = '20px';
      menuGrid.classList.replace('grid-rows-[0fr]', 'grid-rows-[1fr]');
      menuGrid.classList.replace('opacity-0', 'opacity-100');
      scrim.classList.remove('pointer-events-none', 'opacity-0');
      scrim.classList.add('pointer-events-auto', 'opacity-100');
      iconBars?.classList.add('scale-75', 'opacity-0');
      iconClose?.classList.remove('scale-75', 'opacity-0');
      if (mobBtn.matches(':focus-visible') || mobBrand?.matches(':focus-visible')) {
        menuGrid.querySelector('a')?.focus({ preventScroll: true });
      }
    } else {
      if (returnFocus) mobBtn.focus({ preventScroll: true });
      capsule.style.width = '78%';
      capsule.style.maxWidth = '420px';
      capsule.style.borderRadius = '22px';
      menuGrid.classList.replace('grid-rows-[1fr]', 'grid-rows-[0fr]');
      menuGrid.classList.replace('opacity-100', 'opacity-0');
      scrim.classList.add('pointer-events-none', 'opacity-0');
      scrim.classList.remove('pointer-events-auto', 'opacity-100');
      iconBars?.classList.remove('scale-75', 'opacity-0');
      iconClose?.classList.add('scale-75', 'opacity-0');
    }
  }

  const toggleMobile = () => {
    const isOpen = capsule?.dataset.open === 'true';
    setMobileOpen(!isOpen);
  };

  mobBtn?.addEventListener('click', toggleMobile, { signal });
  mobBrand?.addEventListener('click', toggleMobile, { signal });
  scrim?.addEventListener('click', () => setMobileOpen(false), { signal });
  return setMobileOpen;
}
