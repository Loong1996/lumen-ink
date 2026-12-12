import * as THREE from 'three';
import { projectPanel } from './monitor-preview';

const codes: Record<string, string> = {
  Space: ' ',
  Enter: '\n',
  Comma: ',',
  Period: '.',
  Backslash: '\\',
  Slash: '/',
  Quote: "'",
  Semicolon: ';',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
};

// A native input preserves platform IME composition, selection and mobile keyboards.
// Only this surface receives text. No keystrokes are recorded outside it.
export function createTerminal(root: THREE.Group, camera: THREE.PerspectiveCamera) {
  const input = document.querySelector<HTMLTextAreaElement>('#desk-input')!;
  const abort = new AbortController();
  const { signal } = abort;
  const brand = document.body.dataset.brand || document.title;
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 680;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  const caps = new Map<string, THREE.Mesh>();
  const pressed = new Map<THREE.Mesh, number>();
  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let shifted = false;
  let blink = true;
  let changed = true;
  let lastBlink = 0;

  root.traverse((node) => {
    const code = node.name.match(/^keyboard_right_key_([A-Za-z0-9]+?)\d{3}$/)?.[1];
    if (node instanceof THREE.Mesh && code) caps.set(code, node);
  });

  function paint() {
    const focused = document.activeElement === input;
    const background = ctx.createLinearGradient(0, 0, 0, 680);
    background.addColorStop(0, '#18262d');
    background.addColorStop(1, '#0b191f');
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, 768, 680);
    ctx.fillStyle = '#fff6df';
    ctx.font = 'italic 68px Georgia,serif';
    ctx.fillText(brand, 74, 126, 616);
    ctx.font = '34px monospace';
    ctx.fillStyle = '#99cebf';
    ctx.fillText('>', 72, 196);
    const value = input.value;
    const rows: { glyph: string; x: number; row: number; offset: number }[] = [];
    let row = 0,
      x = 112,
      offset = 0;
    for (const glyph of value) {
      const width = ctx.measureText(glyph).width;
      if (x + width > 696 && glyph !== '\n') {
        row++;
        x = 72;
      }
      rows.push({ glyph, x, row, offset });
      if (glyph === '\n') {
        row++;
        x = 72;
      } else x += width;
      offset += glyph.length;
    }
    rows.push({ glyph: '', x, row, offset });
    const caret = input.selectionEnd;
    const caretRow = rows.find((r) => r.offset >= caret)?.row ?? row;
    const first = Math.max(0, caretRow - 8);
    if (!focused && !value) {
      ctx.fillStyle = '#f4edd9';
      ctx.font = '36px Georgia,serif';
      ctx.fillText('点击屏幕，试着打几个字', 112, 196, 580);
    }
    for (const item of rows) {
      if (item.row < first || item.row >= first + 9) continue;
      const y = 196 + (item.row - first) * 48;
      if (focused && item.offset >= input.selectionStart && item.offset < caret) {
        ctx.fillStyle = '#286358';
        ctx.fillRect(item.x, y - 34, ctx.measureText(item.glyph).width, 45);
      }
      ctx.fillStyle = '#f8f3e5';
      if (item.glyph !== '\n') ctx.fillText(item.glyph, item.x, y);
      if (focused && blink && item.offset === caret) ctx.fillRect(item.x, y - 30, 4, 37);
    }
    ctx.fillStyle = '#8db4ae';
    ctx.font = '23px monospace';
    const exitHint = innerWidth < 768 ? '轻触屏幕外退出' : 'ESC  /  退出输入';
    ctx.fillText(focused ? exitHint : '✳  本页预览 · 输入不会发送', 74, 607, 616);
    texture.needsUpdate = true;
    changed = false;
  }

  function press(code: string) {
    const cap = caps.get(code);
    if (cap) pressed.set(cap, performance.now());
  }

  input.addEventListener(
    'keydown',
    (event) => {
      if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
      press(event.code);
      if (event.key === 'Escape') {
        input.blur();
        event.preventDefault();
      }
    },
    { signal }
  );
  for (const event of ['input', 'selectionchange', 'focus', 'blur', 'keyup', 'click']) {
    input.addEventListener(
      event,
      () => {
        changed = true;
        blink = true;
        lastBlink = performance.now();
      },
      { signal }
    );
  }

  // Allow the animated keycaps themselves to be clicked.
  window.addEventListener(
    'pointerdown',
    (event) => {
      if (
        input.hidden ||
        (event.target as Element)?.closest('a, button, input, textarea, dialog, #site-header')
      )
        return;
      pointer.set((2 * event.clientX) / innerWidth - 1, 1 - (2 * event.clientY) / innerHeight);
      ray.setFromCamera(pointer, camera);
      const hit = ray.intersectObjects(Array.from(caps.values()), false)[0];
      if (!hit) return;
      const code = Array.from(caps).find(([, key]) => key === hit.object)?.[0];
      if (!code) return;
      event.preventDefault();
      press(code);
      input.focus({ preventScroll: true });
      if (code === 'Escape') {
        input.blur();
        return;
      }
      if (code.startsWith('Shift') || code === 'CapsLock') {
        shifted = !shifted;
        return;
      }
      let text = codes[code];
      if (code.startsWith('Key')) text = shifted ? code.slice(3) : code.slice(3).toLowerCase();
      if (code.startsWith('Digit')) text = code.slice(5);
      const end = input.selectionEnd;
      let start = input.selectionStart;
      if (code === 'Backspace') {
        if (end === start) start -= Array.from(input.value.slice(0, end)).pop()?.length ?? 0;
        text = '';
      }
      if (text === undefined || input.value.length - (end - start) + text.length > input.maxLength) return;
      input.setRangeText(text, start, end, 'end');
      input.dispatchEvent(new Event('input'));
      shifted = false;
    },
    { signal, passive: false }
  );

  function hide() {
    if (!input.hidden) {
      input.blur();
      input.hidden = true;
    }
    for (const cap of pressed.keys()) cap.position.y = 0;
    pressed.clear();
  }

  function update() {
    const now = performance.now();
    if (document.activeElement === input && now - lastBlink > 520) {
      lastBlink = now;
      blink = !blink;
      changed = true;
    }
    if (changed) paint();
    for (const [cap, start] of pressed) {
      const t = Math.min(1, (now - start) / 190);
      cap.position.y = -0.012 * Math.sin(Math.PI * t);
      if (t === 1) {
        cap.position.y = 0;
        pressed.delete(cap);
      }
    }
  }

  paint();
  return {
    texture,
    get focused() {
      return document.activeElement === input;
    },
    hide,
    update,
    position(mesh: THREE.Mesh) {
      projectPanel(mesh, camera, input);
    },
    dispose() {
      hide();
      abort.abort();
      texture.dispose();
    },
  };
}
