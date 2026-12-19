import { emitMetric } from './events';
// Retain fractions, never titles or article text. A new revision starts at the top.
const storageKey = 'lumen-reading-v1';
function read(): Record<string, number> {
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey) || '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
  } catch {
    /* Private browsing or corrupt storage. */
  }
  return {};
}
function save(key: string, fraction?: number) {
  const entries = read();
  delete entries[key];
  if (fraction !== undefined) entries[key] = fraction;
  try {
    localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(Object.entries(entries).slice(-40))));
  } catch {
    /* Reading never depends on storage availability. */
  }
}

export function bindReading(article: HTMLElement, signal: AbortSignal) {
  const key = article.dataset.readingKey;
  const bar = document.getElementById('reading-progress-bar');
  const resume = document.getElementById('reading-resume');
  const old = key ? read()[key] : 0;
  const offset = () => Math.max(80, innerHeight * 0.2);
  const range = () => Math.max(1, article.offsetHeight - innerHeight * 0.55);
  let timer: ReturnType<typeof setTimeout>;
  let pending: number | null = null;
  let nextMark = 25;
  function flush() {
    clearTimeout(timer);
    if (key && pending !== null) save(key, pending >= 0.98 ? undefined : pending);
    pending = null;
  }
  function update(record: boolean) {
    const ratio = Math.max(0, Math.min(1, (offset() - article.getBoundingClientRect().top) / range()));
    if (bar) bar.style.width = Math.round(ratio * 100) + '%';
    if (!key || !record || ratio < 0.04 || article.offsetHeight < innerHeight) return;
    while (nextMark <= 100 && ratio * 100 >= nextMark) {
      emitMetric('read_progress', { percent: nextMark });
      nextMark += 25;
    }
    pending = ratio;
    clearTimeout(timer);
    timer = setTimeout(flush, 300);
  }

  if (resume && key && Number.isFinite(old) && old >= 0.04 && old < 0.98 && !location.hash) {
    resume.hidden = false;
    resume.querySelector('span')!.textContent = '上次读到 ' + Math.round(old * 100) + '%';
    document.getElementById('reading-continue')!.addEventListener(
      'click',
      () => {
        resume.hidden = true;
        const top = scrollY + article.getBoundingClientRect().top + range() * old - offset();
        window.scrollTo({ top, behavior: 'instant' });
        article.focus({ preventScroll: true });
      },
      { signal }
    );
    document.getElementById('reading-clear')!.addEventListener(
      'click',
      () => {
        resume.hidden = true;
        pending = null;
        save(key);
      },
      { signal }
    );
  }
  update(false);
  window.addEventListener('scroll', () => update(true), { signal, passive: true });
  window.addEventListener('resize', () => update(false), { signal });
  window.addEventListener('pagehide', flush, { signal });
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) flush();
    },
    { signal }
  );
  signal.addEventListener('abort', flush, { once: true });
}
