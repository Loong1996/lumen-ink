import * as THREE from 'three';

// Read the same two lines that paper mode and screen readers get.
export function sceneHeading(stage: 'sky' | 'pond') {
  return Array.from(
    document.querySelectorAll(`#stage-act-${stage} .scene-heading span`),
    (line) => line.textContent?.trim() || ''
  );
}

// Render crisp glyph masks once. The vertex and fragment shaders then move
// the ink in the same coordinate system as the underlying leaf or water.
export function createLettering(lines: string[], width: number, height: number, weight = 600) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  let disposed = false;

  function paint() {
    if (disposed) return;
    ctx.clearRect(0, 0, width, height);
    const family = '"Roboto Serif", Georgia, "Times New Roman", serif';
    const lineHeight = height / lines.length;
    ctx.font = weight + ' 100px ' + family;
    const metrics = lines.map((line) => ctx.measureText(line));
    const widest = Math.max(...metrics.map((m) => m.width));
    const ascent = Math.max(...metrics.map((m) => m.actualBoundingBoxAscent));
    const descent = Math.max(...metrics.map((m) => m.actualBoundingBoxDescent));
    // Leave transparent edges even with fallback fonts and deep descenders.
    // A clipped glyph would be repeated down the water by clamp-to-edge sampling.
    const size = Math.min((lineHeight * 94) / (ascent + descent), (width * 94) / widest);
    const baseline = (size * (ascent - descent)) / 200;
    ctx.font = weight + ' ' + size + 'px ' + family;
    ctx.fillStyle = 'white';
    ctx.textAlign = 'center';
    lines.forEach((line, i) => {
      ctx.fillText(line, width * 0.5, (i + 0.5) * lineHeight + baseline);
    });
    texture.needsUpdate = true;
  }

  texture.addEventListener('dispose', () => {
    disposed = true;
  });
  paint();
  document.fonts
    .load(weight + ' 40px "Roboto Serif"')
    .then(paint)
    .catch(() => {});
  return texture;
}
