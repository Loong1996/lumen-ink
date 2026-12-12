export function bindNavigation(signal: AbortSignal) {
  const siteHeader = document.getElementById('site-header');
  const capsule = document.getElementById('mobile-capsule');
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
  };

  const toggleTheme = () => {
    const isDark = document.documentElement.classList.contains('dark');
    const next = isDark ? 'light' : 'dark';
    localStorage.setItem('lumen-theme', next);
    document.documentElement.dataset.theme = next;
    document.documentElement.classList.toggle('dark', next === 'dark');
    syncDockTone();
  };

  document.getElementById('theme-toggle-btn')?.addEventListener('click', toggleTheme, { signal });
  document.getElementById('mob-theme-btn')?.addEventListener('click', toggleTheme, { signal });

  // Scene Vibe Switcher (Sky <-> Handmade Washi)
  const sceneLabel = document.getElementById('scene-toggle-label');
  const syncSceneLabel = () => {
    const cur = document.documentElement.dataset.scene === 'washi' ? 'washi' : 'sky';
    if (sceneLabel) sceneLabel.textContent = cur === 'sky' ? '晴空' : '宣纸';
    syncDockTone();
  };
  syncSceneLabel();
  window.addEventListener('scroll', syncDockTone, { passive: true, signal });
  window.addEventListener('resize', syncDockTone, { passive: true, signal });

  const toggleScene = () => {
    const cur = document.documentElement.dataset.scene === 'washi' ? 'washi' : 'sky';
    const next = cur === 'sky' ? 'washi' : 'sky';
    // A paper background has shorter chapters. Keep the same content
    // under the reader when switching either way, including the footer.
    const nodes = document.querySelectorAll<HTMLElement>(
      '[data-camera-stop], #scene-sheet-section, #scene-exit, #scene-finale, #scene-footer'
    );
    const anchors = Array.from(nodes);
    const active = anchors.findLastIndex((node) => {
      const margin = node.id === 'scene-sheet-section' ? 64 : 0;
      return node.getBoundingClientRect().top <= margin;
    });
    const here = anchors[active];
    const after = anchors[active + 1];
    const offset = here ? -here.getBoundingClientRect().top : 0;
    const beforeHeight = after ? after.getBoundingClientRect().top + offset : 0;
    localStorage.setItem('lumen-scene', next);
    document.documentElement.dataset.scene = next;
    if (here && !after) {
      window.scrollBy({ top: here.getBoundingClientRect().top + offset, behavior: 'instant' });
    } else if (here && after && beforeHeight > 0) {
      const top = here.getBoundingClientRect().top;
      const span = after.getBoundingClientRect().top - top;
      window.scrollBy({ top: top + (offset * span) / beforeHeight, behavior: 'instant' });
    }
    syncSceneLabel();
  };
  document.getElementById('scene-toggle-btn')?.addEventListener('click', toggleScene, { signal });
  document.getElementById('mob-scene-btn')?.addEventListener('click', toggleScene, { signal });
  document.getElementById('footer-scene-btn')?.addEventListener('click', toggleScene, { signal });
  // Mobile upward-expanding morphing capsule logic
  const menuGrid = document.getElementById('mobile-menu-grid');
  const scrim = document.getElementById('mobile-scrim');
  const mobBtn = document.getElementById('mobile-menu-btn');
  const mobBrand = document.getElementById('mobile-brand-trigger');
  const iconBars = document.getElementById('mob-icon-bars');
  const iconClose = document.getElementById('mob-icon-close');

  function setMobileOpen(open: boolean) {
    if (!capsule || !menuGrid || !scrim || !mobBtn) return;
    capsule.dataset.open = open ? 'true' : 'false';
    menuGrid.inert = !open;
    mobBtn.setAttribute('aria-expanded', String(open));
    mobBtn.setAttribute('aria-label', open ? '收起导航菜单' : '展开导航菜单');
    mobBrand?.setAttribute('aria-expanded', String(open));

    if (open) {
      capsule.style.width = '100%';
      capsule.style.maxWidth = '100%';
      capsule.style.borderRadius = '20px';
      menuGrid.classList.replace('grid-rows-[0fr]', 'grid-rows-[1fr]');
      menuGrid.classList.replace('opacity-0', 'opacity-100');
      scrim.classList.remove('pointer-events-none', 'opacity-0');
      scrim.classList.add('pointer-events-auto', 'opacity-100');
      iconBars?.classList.add('scale-75', 'opacity-0');
      iconClose?.classList.remove('scale-75', 'opacity-0');
    } else {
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
