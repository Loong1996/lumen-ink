import type { Tool } from './brush';
import type { createLandscape } from './scene';
import { ease, clamp } from './voyage';

export type Position = [number, number];
export function bindWriting(
  root: HTMLElement,
  world: ReturnType<typeof createLandscape>,
  signal: AbortSignal,
  repaint: () => void
) {
  const stage = root.querySelector<HTMLElement>('.ink-scroll')!;
  const toolbar = root.querySelector<HTMLElement>('.ink-writer')!;
  const toolButtons = toolbar.querySelectorAll<HTMLButtonElement>('[data-tool]');
  const undo = toolbar.querySelector<HTMLButtonElement>('[data-sheet=undo]')!;
  const redo = toolbar.querySelector<HTMLButtonElement>('[data-sheet=redo]')!;
  const save = toolbar.querySelector<HTMLButtonElement>('[data-sheet=save]')!;
  let tool: Tool = 'ink',
    open = false;
  let cursor = -1;
  let turn = 0;
  let confirmClear = 0;
  const clear = toolbar.querySelector<HTMLButtonElement>('[data-sheet=clear]')!;
  function clearPrompt() {
    window.clearTimeout(confirmClear);
    confirmClear = 0;
    clear.textContent = '清空';
  }
  function end() {
    if (cursor === -1) return;
    world.sheet?.end();
    if (stage.hasPointerCapture(cursor)) stage.releasePointerCapture(cursor);
    cursor = -1;
    refresh();
  }
  function refresh() {
    undo.disabled = !world.sheet?.canUndo;
    redo.disabled = !world.sheet?.canRedo;
    for (const b of toolButtons) b.setAttribute('aria-pressed', String(b.dataset.tool === tool));
    world.repaint();
    repaint();
  }
  function enter() {
    if (open) return;
    open = true;
    toolbar.hidden = false;
    root.setAttribute('data-writing', '');
    toolButtons[0]?.focus({ preventScroll: true });
    refresh();
  }
  function finish(returnFocus = true) {
    if (!open) return;
    end();
    open = false;
    toolbar.hidden = true;
    root.removeAttribute('data-writing');
    clearPrompt();
    if (returnFocus) root.querySelector<HTMLButtonElement>('.ink-act')?.focus({ preventScroll: true });
    repaint();
  }
  function apply(id: string) {
    const art = world.sheet;
    if (id === 'finish') return finish();
    if (!art) return;
    if (id !== 'clear') clearPrompt();
    if (id === 'undo') art.undo();
    if (id === 'redo') art.redo();
    if (id === 'save') art.download();
    if (id === 'clear') {
      if (confirmClear) {
        clearPrompt();
        art.clear();
      } else {
        clear.textContent = '确认清空';
        confirmClear = window.setTimeout(clearPrompt, 3500);
      }
    }
    refresh();
  }
  toolbar.addEventListener(
    'click',
    (e) => {
      if (!(e.target instanceof Element)) return;
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.tool) {
        tool = b.dataset.tool as Tool;
        clearPrompt();
        refresh();
      } else if (b.dataset.sheet) apply(b.dataset.sheet);
    },
    { signal }
  );
  function point(e: PointerEvent) {
    const area = stage.getBoundingClientRect();
    return world.paperPoint(
      ((e.clientX - area.left) * 2) / area.width - 1,
      1 - ((e.clientY - area.top) * 2) / area.height
    );
  }
  stage.addEventListener(
    'pointerdown',
    (e) => {
      if (
        !open ||
        turn < 0.995 ||
        cursor !== -1 ||
        e.button !== 0 ||
        !world.sheet ||
        (e.target instanceof Element && e.target.closest('button,.ink-tools'))
      )
        return;
      const uv = point(e);
      if (!uv) return;
      e.preventDefault();
      clearPrompt();
      cursor = e.pointerId;
      stage.setPointerCapture(cursor);
      world.sheet.start(tool, uv[0], uv[1], e.pointerType === 'pen' ? e.pressure : 0.42, e.timeStamp);
      world.repaint();
      repaint();
    },
    { signal }
  );
  stage.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerId !== cursor || !world.sheet) return;
      const moves = e.getCoalescedEvents?.();
      for (const step of moves?.length ? moves : [e]) {
        const uv = point(step);
        if (!uv) {
          end();
          return;
        }
        world.sheet.move(uv[0], uv[1], step.pointerType === 'pen' ? step.pressure : 0, step.timeStamp);
      }
      world.repaint();
      repaint();
    },
    { signal }
  );
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    stage.addEventListener(
      name,
      (e) => {
        if (e.pointerId === cursor) end();
      },
      { signal }
    );
  document.addEventListener(
    'keydown',
    (e) => {
      if (!open) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        finish();
        return;
      }
      if (e.ctrlKey || e.metaKey) {
        if (e.key.toLowerCase() === 'z') {
          e.preventDefault();
          apply(e.shiftKey ? 'redo' : 'undo');
        }
        if (e.key.toLowerCase() === 's') {
          e.preventDefault();
          save.click();
        }
      }
    },
    { signal }
  );
  signal.addEventListener(
    'abort',
    () => {
      end();
      clearPrompt();
    },
    { once: true }
  );
  return {
    enter,
    finish,
    get active() {
      return open;
    },
    get focus() {
      return ease(0, 1, turn);
    },
    tick(dt: number, instant: boolean) {
      turn = instant ? Number(open) : clamp(turn + (open ? 1 : -1) * dt * 1.68);
      if (!!world.sheet && open && turn === 1) root.setAttribute('data-nib', '');
      else if (!open) root.removeAttribute('data-nib');
    },
  };
}
