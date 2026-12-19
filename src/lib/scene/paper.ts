import { lcg } from './random';
import type { SceneHandle } from './context';

export function drawPaper(washiCanvas: HTMLCanvasElement) {
  const width = innerWidth;
  const height = innerHeight;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const washiCtx = washiCanvas.getContext('2d');
  if (!washiCtx) return;
  washiCanvas.width = Math.floor(width * dpr);
  washiCanvas.height = Math.floor(height * dpr);
  washiCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const isDark = document.documentElement.classList.contains('dark');
  const rand = lcg(20261207);
  const ink = getComputedStyle(document.documentElement)
    .getPropertyValue(isDark ? '--theme-night' : '--theme-day')
    .trim();
  washiCtx.fillStyle =
    ink && (isDark || ink.toLowerCase() !== '#fefdfa') ? ink : isDark ? '#1c1c1e' : '#f7f3ef';
  washiCtx.fillRect(0, 0, width, height);

  const fiberCount = Math.floor((width * height) / 7600);
  for (let i = 0; i < fiberCount; i++) {
    const x0 = rand() * width;
    const y0 = rand() * height;
    const len = 34 + rand() * 96;
    const ang = rand() * Math.PI * 2;
    const bend = (rand() - 0.5) * 34;
    const x2 = x0 + Math.cos(ang) * len;
    const y2 = y0 + Math.sin(ang) * len;
    washiCtx.beginPath();
    washiCtx.moveTo(x0, y0);
    washiCtx.quadraticCurveTo(
      (x0 + x2) * 0.5 + Math.cos(ang + 1.57) * bend,
      (y0 + y2) * 0.5 + Math.sin(ang + 1.57) * bend,
      x2,
      y2
    );
    washiCtx.strokeStyle = isDark
      ? `rgba(255, 250, 240, ${0.02 + rand() * 0.03})`
      : `rgba(182, 169, 150, ${0.08 + rand() * 0.1})`;
    washiCtx.lineWidth = 0.65 + rand() * 0.6;
    washiCtx.stroke();
  }
}

// Inner pages share a static sky or paper background. Neither starts a render loop.
export function mountBackdrop(canvas: HTMLCanvasElement): SceneHandle {
  const controller = new AbortController();
  function refresh() {
    const paper = document.documentElement.dataset.scene === 'washi';
    if (paper) drawPaper(canvas);
    canvas.style.opacity = paper ? '1' : '0';
  }
  window.addEventListener('resize', refresh, { signal: controller.signal });
  refresh();
  return { syncThemeAndMode: refresh, dispose: () => controller.abort() };
}
