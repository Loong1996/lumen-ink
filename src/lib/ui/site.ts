import { PAPER_ONLY } from '../edition';
import { bindMetrics } from './events';
import { bindPrivacy } from './privacy';
import { bindAudio } from './audio';
import { bindNavigation } from './navigation';
import { bindDialogs } from './dialogs';

let uiAbort: AbortController | null = null;

function bindGlobalUI() {
  uiAbort?.abort();
  uiAbort = new AbortController();
  const { signal } = uiAbort;

  const setMobileOpen = bindNavigation(signal);
  if (!PAPER_ONLY) bindAudio(signal);
  bindDialogs(signal, setMobileOpen);
  bindPrivacy(signal);
  bindMetrics(signal);

  function findTarget() {
    const target = document.getElementById(location.hash.slice(1));
    if (!target?.hasAttribute('data-search-target')) return;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ behavior: 'instant', block: 'center' });
  }
  findTarget();
  window.addEventListener('hashchange', findTarget, { signal });

  // Interactive 3D Tilt Physics for Floating Paper Sheets (.lumen-tilt-sheet)
  document.querySelectorAll<HTMLElement>('.lumen-tilt-sheet').forEach((card) => {
    card.addEventListener(
      'pointermove',
      (e) => {
        const rect = card.getBoundingClientRect();
        const nx = (e.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
        const ny = (e.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
        card.style.setProperty('--rx', `${(-ny * 2.4).toFixed(2)}deg`);
        card.style.setProperty('--ry', `${(nx * 2.4).toFixed(2)}deg`);
        card.style.setProperty('--ty', '-2px');
      },
      { passive: true, signal }
    );
    card.addEventListener(
      'pointerleave',
      () => {
        card.style.setProperty('--rx', '0deg');
        card.style.setProperty('--ry', '0deg');
        card.style.setProperty('--ty', '0px');
      },
      { passive: true, signal }
    );
  });
}

document.addEventListener('astro:before-swap', () => {
  uiAbort?.abort();
  uiAbort = null;
});

document.addEventListener('astro:page-load', () => {
  bindGlobalUI();
  if (document.body.dataset.heartbeat !== 'on') return;
  // Live visitor heartbeat update with current pathname
  fetch('/api/stats', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: window.location.pathname }),
  })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (!d) return;
      const pv = document.getElementById('ft-pv');
      const uv = document.getElementById('ft-uv');
      const td = document.getElementById('ft-today');
      const ol = document.getElementById('ft-online');
      if (pv) pv.textContent = String(d.totalViews);
      if (uv) uv.textContent = String(d.uniqueVisitors);
      if (td) td.textContent = String(d.todayVisitors);
      if (ol) ol.textContent = String(d.onlineNow);
    })
    .catch(() => {});
});
