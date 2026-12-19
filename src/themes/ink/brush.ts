// One high-resolution sheet is shared by the 3D desk and the downloaded PNG.
// Keep a bounded vector undo list, flattening the oldest strokes as needed.
export type Tool = 'ink' | 'red' | 'stamp';
type Point = [number, number, number];
type Stroke = { mode: Tool; points: Point[] };
const W = 1500,
  H = 1000;
function surface() {
  const paper = document.createElement('canvas');
  paper.width = W;
  paper.height = H;
  return paper.getContext('2d')!;
}

export function createWriting() {
  const ctx = surface(),
    stock = surface(),
    base = surface();
  const history: Stroke[] = [];
  const redo: Stroke[] = [];
  let current: Stroke | undefined;
  let last = 0;
  const grain = stock.createImageData(W, H);
  for (let j = 0; j < grain.data.length; j += 4) {
    const v = Math.random() * 9 - 5;
    grain.data[j] = 251 + v;
    grain.data[j + 1] = 247 + v;
    grain.data[j + 2] = 231 + v;
    grain.data[j + 3] = 255;
  }
  stock.putImageData(grain, 0, 0);
  stock.strokeStyle = 'rgba(156,122,65,.073)';
  for (let i = 0; i < 2200; i++) {
    const x = Math.random() * W,
      y = Math.random() * H;
    stock.beginPath();
    stock.moveTo(x, y);
    stock.lineTo(x + (Math.random() - 0.47) * 58, y + (Math.random() - 0.5) * 25);
    stock.stroke();
  }
  base.drawImage(stock.canvas, 0, 0);
  ctx.drawImage(base.canvas, 0, 0);
  function stamp(g: CanvasRenderingContext2D, x: number, y: number) {
    g.save();
    g.translate(x, y);
    g.rotate(-0.07);
    g.fillStyle = '#a22b1a';
    g.fillRect(-60, -64, 120, 128);
    g.strokeStyle = '#fdf0d9';
    g.lineWidth = 4;
    g.strokeRect(-52, -56, 104, 112);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.lineWidth = 7.8;
    g.beginPath();
    g.moveTo(-31, -35);
    g.lineTo(-31, -11);
    g.lineTo(30, -12);
    g.lineTo(31, -35);
    g.moveTo(0, -43);
    g.lineTo(0, -13);
    g.moveTo(-31, 6);
    g.lineTo(-16, 6);
    g.quadraticCurveTo(-17, 23, -34, 38);
    g.moveTo(0, -1);
    g.lineTo(0, 41);
    g.lineTo(-10, 40);
    g.moveTo(12, 4);
    g.quadraticCurveTo(15, 27, 33, 38);
    g.moveTo(31, 5);
    g.lineTo(16, 15);
    g.stroke();
    g.fillStyle = '#fbf7e795';
    for (let i = 0; i < 310; i++)
      g.fillRect(Math.sin(i * 141.08) * 60, Math.sin(i * 22.687) * 64, 1 + Math.cos(11.73 * i), 2.4);
    g.restore();
  }
  function paint(g: CanvasRenderingContext2D, s: Stroke, i: number) {
    const [x, y, r] = s.points[i];
    if (s.mode === 'stamp') {
      stamp(g, x, y);
      return;
    }
    const [a, b, p] = s.points[Math.max(0, i - 1)];
    const distance = Math.hypot(x - a, y - b);
    const count = Math.max(1, Math.ceil(distance / Math.max(1.2, r * 0.38)));
    g.fillStyle = s.mode === 'ink' ? 'rgba(17,24,23,.77)' : 'rgba(170,43,23,.76)';
    for (let j = 1; j <= count; j++) {
      const u = j / count,
        w = p + (r - p) * u;
      const dx = a + (x - a) * u,
        dy = b + (y - b) * u;
      g.beginPath();
      g.ellipse(dx, dy, w * 0.88, w * 1.22, -0.42, 0, Math.PI * 2);
      g.fill();
      // A few irregular, less saturated bristles at either edge of the nib.
      g.globalAlpha = 0.31;
      for (let k = 0; k < 5; k++)
        g.fillRect(dx + Math.cos(k * 9.8 + u + i) * w, dy + Math.sin(k * 13.36 + i) * w * 1.2, 1.3, 2.6);
      g.globalAlpha = 1;
    }
  }
  function apply(g: CanvasRenderingContext2D, s: Stroke) {
    for (let i = 0; i < s.points.length; i++) paint(g, s, i);
  }
  function render() {
    ctx.drawImage(base.canvas, 0, 0);
    for (const s of history) apply(ctx, s);
  }
  function end() {
    if (!current) return;
    history.push(current);
    current = undefined;
    if (history.length > 68) apply(base, history.shift()!);
  }
  function start(mode: Tool, u: number, v: number, pressure: number, now: number) {
    end();
    redo.length = 0;
    current = { mode, points: [[W * u, H * v, 6 + pressure * 14]] };
    paint(ctx, current, 0);
    if (mode === 'stamp') end();
    last = now;
  }
  function move(u: number, v: number, pressure: number, now: number) {
    if (!current || current.points.length >= 3200) return;
    const prev = current.points.at(-1)!;
    const distance = Math.hypot(W * u - prev[0], H * v - prev[1]);
    if (distance < 0.9) return;
    const speed = distance / Math.max(now - last, 1);
    const size = pressure > 0 ? 1.6 + pressure * 25 : 3 + 13 / (1 + speed * 0.88);
    current.points.push([u * W, v * H, prev[2] * 0.45 + size * 0.55]);
    paint(ctx, current, current.points.length - 1);
    last = now;
  }
  function undo() {
    end();
    const s = history.pop();
    if (s) {
      redo.push(s);
      render();
    }
  }
  function redoStroke() {
    end();
    const s = redo.pop();
    if (s) {
      history.push(s);
      apply(ctx, s);
    }
  }
  function clear() {
    current = undefined;
    history.length = redo.length = 0;
    base.drawImage(stock.canvas, 0, 0);
    render();
  }
  function download() {
    const link = document.createElement('a');
    link.href = ctx.canvas.toDataURL('image/png');
    link.download = '烟岚渡-笔墨.png';
    link.click();
  }
  return {
    canvas: ctx.canvas,
    start,
    move,
    end,
    clear,
    undo,
    redo: redoStroke,
    download,
    get canUndo() {
      return !!history.length;
    },
    get canRedo() {
      return !!redo.length;
    },
  };
}
