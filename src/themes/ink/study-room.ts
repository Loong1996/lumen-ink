import * as THREE from 'three';
import { randomStream } from './pigment';
import { Paint, canvasMap, tau, shadow, wood, amber, brass, black, type Point } from './study-model';

import { windowY, windowZ, windowRadius as radius } from './coordinates';

// Wavering lines flow around knots. The grain is shared by the tabletop,
// the lintels, and the upright timbers with their UVs turned a quarter-turn.
export function grain(compact: boolean) {
  const w = compact ? 1024 : 1536,
    h = w / 2;
  return canvasMap(w, h, (g) => {
    const rnd = randomStream(682);
    const base = g.createLinearGradient(0, 0, w * 0.21, h);
    base.addColorStop(0, '#52301c');
    base.addColorStop(0.38, '#946035');
    base.addColorStop(0.67, '#714124');
    base.addColorStop(1, '#39231c');
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    const knots = Array.from({ length: 5 }, () => [w * rnd(), h * rnd(), (0.11 + 0.19 * rnd()) * w]);
    for (let i = 0; i < 1250; i++) {
      const v = (rnd() * 1.1 - 0.05) * h;
      const start = rnd() < 0.42 ? -10 : rnd() * w;
      const end = start + (rnd() ** 2 * 1.2 + 0.06) * w;
      const osc = 2 + rnd() * 4;
      g.beginPath();
      for (let x = start; x < end; x += w / 85) {
        let y = v + h * 0.004 * Math.sin((15 * x) / w + v * 0.03) + osc * Math.sin(x * 0.004 + v * 0.013);
        for (const [cx, cy, r] of knots) {
          const dy = (y - cy) / (0.19 * r);
          y += 18 * dy * Math.exp(-(((x - cx) / r) ** 2 + dy ** 2) * 1.7);
        }
        g.lineTo(x, y + rnd() * 0.95);
      }
      g.lineWidth = rnd() < 0.05 ? rnd() * 6 + 0.6 : rnd() * 1.5 + 0.25;
      g.globalAlpha = 0.033 + 0.22 * rnd() ** 2;
      g.strokeStyle = rnd() > 0.63 ? '#ffcc79' : '#1c100c';
      g.stroke();
    }
    g.globalAlpha = 1;
    for (let i = 1; i < 6; i++) {
      const y = (h * i) / 6;
      g.fillStyle = 'rgba(28,17,11,.65)';
      g.fillRect(0, y, w, 1.25);
      g.fillStyle = 'rgba(245,188,111,.24)';
      g.fillRect(0, y + 1.25, w, 0.75);
    }
  });
}

function screenSilk(compact: boolean) {
  const w = compact ? 224 : 384,
    h = w * 3;
  return canvasMap(w, h, (g) => {
    g.scale(w / 384, h / 1152);
    const random = randomStream(6534);
    const base = g.createRadialGradient(251, 507, 30, 176, 567, 663);
    base.addColorStop(0, '#e8d6af');
    base.addColorStop(0.57, '#bda984');
    base.addColorStop(1, '#574232');
    g.fillStyle = base;
    g.fillRect(0, 0, 384, 1152);
    for (let i = 0; i < 1450; i++) {
      const x = random() * 384,
        y = random() * 1152;
      g.fillStyle = random() < 0.45 ? 'rgba(248,226,168,.055)' : 'rgba(59,41,24,.062)';
      g.fillRect(x, y, 0.4 + random(), 1 + random() ** 3 * 93);
    }
    // Painted shadows behind the oiled silk. Long brush leaves carry a
    // translucent wash from root to tip over darker, jointed stems.
    g.fillStyle = g.strokeStyle = '#273622';
    for (let k = 0; k < 3; k++) {
      g.globalAlpha = 0.23 + 0.067 * k;
      let x = 28 + 154 * k,
        y = 1184;
      const slope = [0.29, -0.233, -0.143][k];
      for (let j = 0; j < 8; j++) {
        const nextX = x + slope * (134 + random() * 77),
          nextY = y - 154 - random() * 48;
        g.lineWidth = 17 - j;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(nextX, nextY);
        g.stroke();
        g.fillRect(nextX - 11 + j * 0.55, nextY, 20 - j, 5);
        const dir = (j + k) % 2 === 0 ? -1 : 1;
        const bx = nextX + dir * (73 + random() * 64),
          by = nextY - (52 + random() * 54);
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(nextX, nextY);
        g.quadraticCurveTo(nextX + dir * 52, by, bx, by);
        g.stroke();
        for (let i = 0; i < 7; i++) {
          const a = (i - 3) * 0.29 + 0.22,
            len = 52 + random() * 105;
          const tx = bx + (random() - 0.86) * dir * 63,
            ty = by + 16 * random();
          g.save();
          g.translate(tx, ty);
          g.scale(dir, 1);
          g.rotate(a);
          g.beginPath();
          g.moveTo(0, 0);
          g.quadraticCurveTo(len * 0.48, -19, len, 16);
          g.quadraticCurveTo(len * 0.4, 7, 0, 0);
          g.fill();
          g.restore();
        }
        x = nextX;
        y = nextY;
      }
    }
    g.globalAlpha = 1;
    for (const x of [0, 384]) {
      const edge = g.createLinearGradient(x, 0, x === 0 ? 92 : 292, 0);
      edge.addColorStop(0, 'rgba(24,19,12,.82)');
      edge.addColorStop(1, 'rgba(41,29,13,0)');
      g.fillStyle = edge;
      g.fillRect(0, 0, 384, 1152);
    }
  });
}

export function makeRoom(scene: THREE.Group, boards: Paint, compact: boolean) {
  const ink = new Paint();
  const silk = new Paint(screenSilk(compact));
  const z = windowZ,
    y = windowY,
    edge = 2.47;
  const sides = compact ? 88 : 144;
  const polar = (i: number, r: number, depth: number): Point => [
    Math.cos((i * tau) / sides) * r,
    y + Math.sin((i * tau) / sides) * r,
    z + depth,
  ];
  const profile = [
    [radius + 0.046, -0.27, wood],
    [radius, -0.226, amber],
    [radius, 0.084, shadow],
    [radius + 0.018, 0.123, brass],
    [radius + 0.058, 0.125, wood],
    [radius + 0.091, 0.18, amber],
    [radius + 0.141, 0.18, wood],
    [radius + 0.16, 0.141, black],
    [radius + 0.188, 0.14, brass],
    [radius + 0.214, 0.089, shadow],
    [radius + 0.277, 0.069, wood],
    [radius + 0.291, 0, amber],
  ];
  // The circular embrasure is open. No sky or landscape is drawn in this pass.
  for (let i = 0; i < sides; i++) {
    const a = (tau * (i + 0.5)) / sides;
    const light = 0.74 - 0.25 * Math.cos(a) + 0.16 * Math.sin(a) + 0.041 * Math.sin(a * 62);
    const border = (k: number) =>
      edge / Math.max(Math.abs(Math.cos((k * tau) / sides)), Math.abs(Math.sin((k * tau) / sides)));
    const outer = radius + 0.277;
    boards.quad(
      polar(i, outer, 0),
      polar(i + 1, outer, 0),
      polar(i + 1, border(i + 1), 0),
      polar(i, border(i), 0),
      0xf0d0a1,
      light * 0.56,
      light * 0.92,
      i / sides,
      0,
      (i + 1) / sides,
      Math.max(0.037, (border(i) - outer) / 2)
    );
    for (let k = 1; k < profile.length; k++) {
      const [r0, d0] = profile[k - 1],
        [r1, d1, color] = profile[k];
      ink.quad(
        polar(i, r0, d0),
        polar(i + 1, r0, d0),
        polar(i + 1, r1, d1),
        polar(i, r1, d1),
        color,
        k === 2 ? 1.7 : light,
        k === 2 ? 0.39 : light * 0.78
      );
    }
  }
  const beam = (x: number, cy: number, w: number, h: number, depth: number, tint = 0xffffff) => {
    ink.box(x, cy - h / 2, z, w, h, depth, shadow);
    const front = z + depth * 0.5 + 0.003;
    const a: Point = [x - w * 0.5, cy - h * 0.5, front],
      b: Point = [x + w * 0.5, cy - h * 0.5, front],
      c: Point = [x + w * 0.5, cy + h * 0.5, front],
      d: Point = [x - w * 0.5, cy + h * 0.5, front];
    if (w > h) boards.quad(a, b, c, d, tint, 0.42, 0.85, 0, 0.345, 1, 0.52);
    else boards.quad(d, a, b, c, tint, 0.93, 0.27, 0, 0.19, 1, 0.45);
  };
  for (const sign of [-1, 1]) {
    const wall = 2.49;
    for (const v of [-1, 1]) {
      // Corner spandrels with a stepped cloud shoulder and gilded edge.
      const carve = (x: number, h: number, w: number, t: number) => {
        ink.box(sign * x, y + v * h - t * 0.5, z + 0.052, w, t, 0.08, shadow);
        ink.box(sign * x, y + v * h - t * 0.5 + 0.009, z + 0.094, w, 0.009, 0.008, amber);
      };
      carve(1.936, 2.27, 1.04, 0.069);
      carve(2.276, 1.937, 0.064, 1.04);
      carve(1.45, 2.34, 0.056, 0.18);
      carve(2.34, 1.45, 0.18, 0.056);
      carve(1.8, 2.123, 0.059, 0.31);
      carve(2.123, 1.8, 0.31, 0.059);
      carve(2.044, 1.977, 0.54, 0.065);
      carve(1.978, 2.047, 0.065, 0.54);
      carve(2.124, 2.107, 0.114, 0.114);
    }
    for (let n = 0; n < 3; n++) {
      const left = wall + 1.56 * n,
        center = left + 0.78,
        x = sign * center;
      const shade = [0.74, 0.54, 0.42][n] * (sign < 0 ? 1 : 0.69);
      const a = sign * left,
        b = sign * (left + 1.56);
      silk.quad(
        [a, y - edge, z - 0.09],
        [b, y - edge, z - 0.09],
        [b, y + edge, z - 0.09],
        [a, y + edge, z - 0.09],
        0xffffff,
        shade * 0.96,
        shade,
        n % 2,
        0,
        1 - (n % 2),
        1
      );
      beam(a, y, 0.2, 4.96, 0.34);
      ink.box(a - sign * 0.067, y - edge, z + 0.169, 0.017, 4.94, 0.021, amber);
      ink.box(a + sign * 0.053, y - edge, z + 0.167, 0.011, 4.94, 0.02, wood);
      ink.box(a + sign * 0.13, y - edge, z + 0.025, 0.045, 4.94, 0.08, shadow);
      const strip = (off: number, dy: number, w: number, h: number) => {
        ink.box(x + sign * off, y + dy - h / 2, z - 0.006, w, h, 0.085, 0x422519);
      };
      for (const k of [-1, 1]) {
        strip(k * 0.625, 0, 0.037, 4.92);
        strip(k * 0.497, 0, 0.038, 4.92);
        strip(k * 0.169, 0, 0.032, 2.94);
        strip(0, k * 2.13, 1.26, 0.042);
        strip(0, k * 1.505, 1.26, 0.048);
        strip(0, k * 1.37, 1.26, 0.032);
        strip(0, k * 1.78, 0.995, 0.039);
        for (const r of [-1, 1]) {
          strip(0.31 * r, 1.82 * k, 0.032, 0.633);
          strip(0.151 * r, 1.93 * k, 0.028, 0.284);
          strip(0.4 * r, 1.656 * k, 0.198, 0.04);
        }
        if (n === 0) {
          const p = (dx: number, h: number): Point => [x + dx, y + k * 0.99 + h, z + 0.034];
          for (let j = 0; j < 4; j++) {
            const a = (j * Math.PI) / 2,
              b = a + Math.PI / 2;
            ink.rod(
              p(0.31 * Math.cos(a), 0.36 * Math.sin(a)),
              p(0.31 * Math.cos(b), 0.36 * Math.sin(b)),
              0.025,
              wood,
              0.025,
              5
            );
          }
        }
      }
    }
    beam(sign * 7.15, y, 0.26, 5, 0.37);
  }
  // The lintel, panels below the sill and the floor remain solid at every
  // viewing angle, including the steep portrait close-up of the paper.
  for (const s of [-1, 1]) {
    beam(0, y + 2.51 * s, 16, 0.225, 0.38);
    ink.box(0, y + 2.405 * s - 0.018, z + 0.179, 16, 0.043, 0.055, amber);
    ink.box(0, y + 2.42 * s - 0.012, z + 0.21, 16, 0.017, 0.034, wood);
    ink.box(0, y + 2.65 * s, z + 0.01, 16, 0.08, 0.24, wood);
    ink.box(0, y + 5.22 * s - 2.65, z - 0.13, 25, 5.3, 0.2, 0x32251c);
  }
  for (let j = -9; j <= 9; j++) {
    const x = j * 0.79;
    ink.box(x, 4.89, z + 0.019, 0.089, 1.94, 0.23, wood);
    ink.box(x, 5.015, z + 0.052, 0.162, 0.15, 0.31, amber);
    ink.box(x, 5.155, z + 0.052, 0.336, 0.092, 0.32, shadow);
    ink.box(x, 5.27, z + 0.052, 0.535, 0.089, 0.34, wood);
  }
  beam(0, 5.55, 16, 0.35, 0.52);
  for (let j = -5; j <= 6; j++) {
    boards.quad(
      [-11, -1.87, j - 0.49],
      [11, -1.87, j - 0.49],
      [11, -1.87, j + 0.49],
      [-11, -1.87, j + 0.49],
      0x694f42,
      0.42,
      0.68
    );
  }
  ink.box(0, -2.01, 1.982, 26, 0.1, 16, black);
  for (const x of [-12, 12]) ink.box(x, -4, z, 10, 16, 0.3, shadow);
  silk.build(scene, '书斋 · 窗纱');
  ink.build(scene, '书斋 · 月洞隔扇');
}
