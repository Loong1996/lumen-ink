import { bindTextSelection } from './text-selection';
import * as THREE from 'three';

// The editable DOM supplies line breaking, caret and rich selection. Its
// measured glyphs become the texture that travels back into the landscape.
export function createFolio(ink: THREE.CanvasTexture, titles: string[], brand: string, signal: AbortSignal) {
  const dialog = document.querySelector<HTMLDialogElement>('#folio-dialog')!;
  const writing = document.getElementById('folio-writing')!;
  const page = document.getElementById('folio-page')!;
  const status = document.getElementById('folio-status')!;
  const leading = document.querySelector<HTMLInputElement>('#folio-leading')!;
  const tracking = document.querySelector<HTMLInputElement>('#folio-tracking')!;
  const toolbar = dialog.querySelectorAll<HTMLButtonElement>('[data-format]');
  const canvas = ink.image as HTMLCanvasElement;
  const pen = canvas.getContext('2d')!;
  const original = pen.getImageData(0, 0, canvas.width, canvas.height);
  const visible = { value: 1 };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let progress = 0;
  let dirty = false;
  let frame = 0;

  function reset() {
    writing.replaceChildren();
    const lines = [
      brand,
      '近期笔墨  /  RECENT WRITING',
      '',
      ...titles.flatMap((title, i) => [String(i + 1).padStart(2, '0') + '    ' + title, '']),
    ];
    for (const [i, line] of lines.entries()) {
      const row = document.createElement('div');
      if (i === 0) row.className = 'folio-title';
      if (line) row.textContent = line;
      else row.append(document.createElement('br'));
      writing.append(row);
    }
    leading.value = '1.45';
    tracking.value = '0';
    writing.style.lineHeight = leading.value;
    writing.style.letterSpacing = '0em';
    pen.putImageData(original, 0, 0);
    ink.needsUpdate = true;
    dirty = false;
    status.textContent = '仅本页预览，不会发布';
  }
  reset();

  function print() {
    if (!dirty || !dialog.open) return;
    const paper = page.getBoundingClientRect();
    const box = writing.getBoundingClientRect();
    if (!paper.width) return;
    const sx = canvas.width / paper.width;
    const sy = canvas.height / paper.height;
    pen.save();
    pen.clearRect(0, 0, canvas.width, canvas.height);
    pen.scale(sx, sy);
    pen.textBaseline = 'middle';
    pen.fillStyle = '#412a19';
    const walker = document.createTreeWalker(writing, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const style = getComputedStyle(node.parentElement!);
      pen.font = [style.fontStyle, style.fontWeight, style.fontSize, style.fontFamily].join(' ');
      let offset = 0;
      for (const char of node.textContent || '') {
        range.setStart(node, offset);
        offset += char.length;
        range.setEnd(node, offset);
        const rect = range.getBoundingClientRect();
        const y = rect.top + writing.scrollTop + rect.height / 2;
        if (y > box.bottom) break;
        if (char.trim() && rect.width) pen.fillText(char, rect.left - paper.left, y - paper.top);
      }
    }
    pen.restore();
    ink.needsUpdate = true;
    status.textContent =
      writing.scrollHeight > writing.clientHeight + 1 ? '超出纸面，仅预览第一页' : '仅本页预览，不会发布';
  }

  function change() {
    dirty = true;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(print);
  }

  const trigger = document.getElementById('edit-folio')!;
  trigger.addEventListener(
    'click',
    () => {
      dialog.showModal();
      writing.focus({ preventScroll: true });
    },
    { signal }
  );
  const done = () => {
    print();
    dialog.close();
    delete dialog.dataset.ready;
    visible.value = 1;
  };
  dialog.addEventListener(
    'cancel',
    (e) => {
      e.preventDefault();
      done();
    },
    { signal }
  );
  document.getElementById('folio-done')!.addEventListener('click', done, { signal });
  document.getElementById('folio-reset')!.addEventListener(
    'click',
    () => {
      reset();
      writing.focus({ preventScroll: true });
    },
    { signal }
  );

  bindTextSelection(writing, toolbar, change, signal);
  writing.addEventListener('drop', (e) => e.preventDefault(), { signal });
  writing.addEventListener(
    'beforeinput',
    (e) => {
      if (
        e.inputType.startsWith('insert') &&
        writing.innerText.length >= 800 &&
        !getSelection()?.toString()
      ) {
        e.preventDefault();
        status.textContent = '信笺最多 800 字';
      }
    },
    { signal }
  );
  writing.addEventListener(
    'input',
    () => {
      // Native Enter duplicates the parent element's class in some browsers.
      writing
        .querySelectorAll('.folio-title:not(:first-child)')
        .forEach((node) => node.classList.remove('folio-title'));
      change();
    },
    { signal }
  );
  leading.addEventListener(
    'input',
    () => {
      writing.style.lineHeight = leading.value;
      change();
    },
    { signal }
  );
  tracking.addEventListener(
    'input',
    () => {
      writing.style.letterSpacing = tracking.value + 'em';
      change();
    },
    { signal }
  );
  signal.addEventListener(
    'abort',
    () => {
      cancelAnimationFrame(frame);
      if (dialog.open) dialog.close();
    },
    { once: true }
  );

  function update(dt: number) {
    const open = dialog.open;
    if (!open && progress === 0) return 0;
    const duration = reduced.matches ? 0 : 0.46;
    progress = duration ? THREE.MathUtils.clamp(progress + (open ? dt : -dt) / duration, 0, 1) : Number(open);
    if (open && progress === 1 && !dialog.hasAttribute('data-ready')) {
      dialog.dataset.ready = '';
      visible.value = 0;
    }
    return progress * progress * (3 - 2 * progress);
  }

  return { update, visible };
}
