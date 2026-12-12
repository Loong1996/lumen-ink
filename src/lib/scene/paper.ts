import { lcg } from './random';
import { createJourneyReader } from './journey';
import type { SceneCallbacks, SceneHandle } from './context';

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
  washiCtx.fillStyle = isDark ? '#1c1c1e' : '#f7f3ef';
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

// Paper mode has no dependency on Three.js or the GLB and WebP assets.
export function mountPaper(
  canvas: HTMLCanvasElement,
  isHome: boolean,
  callbacks: SceneCallbacks
): SceneHandle {
  const controller = new AbortController();
  const read = isHome ? createJourneyReader() : () => 0;
  const scroll = () => callbacks.onJourney?.(read());
  function refresh() {
    drawPaper(canvas);
    canvas.style.opacity = '1';
    scroll();
  }
  window.addEventListener('scroll', scroll, { passive: true, signal: controller.signal });
  window.addEventListener('resize', refresh, { signal: controller.signal });
  refresh();
  return { syncThemeAndMode: refresh, dispose: () => controller.abort() };
}
