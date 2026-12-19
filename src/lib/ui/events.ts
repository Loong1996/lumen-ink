// Optional, first-party DOM signals only. No cookies, network requests or text
// extracted from the page. The owner decides how to consume them after opt-in.
export function emitMetric(
  event: 'page_view' | 'click' | 'read_progress',
  fields: { target?: string; percent?: number } = {}
) {
  if (document.body.dataset.metrics !== 'on') return;
  document.dispatchEvent(
    new CustomEvent('lumen:event', {
      detail: Object.freeze({ event, path: location.pathname, ...fields }),
    })
  );
}

export function bindMetrics(signal: AbortSignal) {
  if (document.body.dataset.metrics !== 'on') return;
  const controls = [
    ['#hero-main-link', 'home_action'],
    ['#hero-scroll-btn', 'start_reading'],
    ['#open-search-btn,#mob-search-btn', 'open_search'],
    ['#toggle-sponsor-btn', 'open_sponsor'],
    ['#reading-continue', 'resume_reading'],
    ['#related-posts a', 'related_article'],
    ['#scene-toggle-btn,#footer-scene-btn', 'switch_scene'],
  ];
  emitMetric('page_view');
  document.addEventListener(
    'click',
    (event) => {
      const el = event.target;
      if (!(el instanceof Element) || !event.isTrusted || el.closest('form,[data-ad],input,textarea')) return;
      const tag = el.closest<HTMLElement>('[data-lumen-track]')?.dataset.lumenTrack;
      const target =
        tag && /^[a-z][a-z_0-9-]{0,47}$/i.test(tag)
          ? tag
          : controls.find(([selector]) => el.closest(selector))?.[1];
      if (target) emitMetric('click', { target });
    },
    { capture: true, signal }
  );
}
