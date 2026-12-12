type Mark = 'bold' | 'italic';

function selectedText(root: HTMLElement, range: Range) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const runs: { text: Text; start: number; end: number }[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!range.intersectsNode(node)) continue;
    const text = node as Text;
    const start = node === range.startContainer ? range.startOffset : 0;
    const end = node === range.endContainer ? range.endOffset : text.length;
    if (start < end) runs.push({ text, start, end });
  }
  return runs;
}

function marked(text: Text, mark: Mark) {
  const style = getComputedStyle(text.parentElement!);
  return mark === 'bold' ? Number(style.fontWeight) >= 600 : style.fontStyle === 'italic';
}

function styleRun(text: Text, mark: Mark, active: boolean) {
  const span = document.createElement('span');
  if (mark === 'bold') span.style.fontWeight = active ? '700' : '400';
  else span.style.fontStyle = active ? 'italic' : 'normal';
  text.replaceWith(span);
  span.append(text);
}

export function bindTextSelection(
  root: HTMLElement,
  controls: NodeListOf<HTMLButtonElement>,
  change: () => void,
  signal: AbortSignal
) {
  function getRange() {
    const selection = getSelection();
    if (!selection?.rangeCount) return;
    const range = selection.getRangeAt(0);
    return root.contains(range.commonAncestorContainer) ? range : undefined;
  }

  function setRange(range: Range) {
    const selection = getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }

  function toggle(mark: Mark) {
    const range = getRange();
    if (!range) return;
    const runs = selectedText(root, range);
    if (!runs.length) {
      const placeholder = document.createTextNode('\u200b');
      range.insertNode(placeholder);
      styleRun(placeholder, mark, !marked(placeholder, mark));
      range.setStartAfter(placeholder);
      range.collapse(true);
    } else {
      const active = !runs.every((run) => marked(run.text, mark));
      // Style each run separately to preserve line boundaries and other marks.
      const styled = runs.map(({ text, start, end }) => {
        if (end < text.length) text.splitText(end);
        const run = start ? text.splitText(start) : text;
        styleRun(run, mark, active);
        return run;
      });
      range.setStart(styled[0], 0);
      range.setEnd(styled[styled.length - 1], styled[styled.length - 1].length);
    }
    setRange(range);
    change();
  }

  controls.forEach((button) => {
    button.addEventListener('mousedown', (event) => event.preventDefault(), { signal });
    button.addEventListener(
      'click',
      () => {
        root.focus({ preventScroll: true });
        toggle(button.dataset.format as Mark);
      },
      { signal }
    );
  });
  document.addEventListener(
    'selectionchange',
    () => {
      const range = getRange();
      if (!range) return;
      const runs = selectedText(root, range);
      controls.forEach((button) => {
        const mark = button.dataset.format as Mark;
        const active = runs.length
          ? runs.every((run) => marked(run.text, mark))
          : range.startContainer instanceof Text && marked(range.startContainer, mark);
        button.setAttribute('aria-pressed', String(active));
      });
    },
    { signal }
  );
  root.addEventListener(
    'paste',
    (event) => {
      event.preventDefault();
      const range = getRange();
      if (!range) return;
      const available = Math.max(0, 800 - root.innerText.length + range.toString().length);
      const plain = event.clipboardData?.getData('text/plain').slice(0, available);
      if (!plain) return;
      range.deleteContents();
      const pasted = document.createTextNode(plain);
      range.insertNode(pasted);
      range.setStartAfter(pasted);
      range.collapse(true);
      setRange(range);
      change();
    },
    { signal }
  );
}
