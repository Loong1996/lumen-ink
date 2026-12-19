function renderSearchMessage(container: HTMLElement, text: string, serif = false) {
  const p = document.createElement('p');
  p.className = serif
    ? 'px-3 py-6 text-center font-serif text-label-12 text-neutral-6'
    : 'px-3 py-6 text-center text-label-12 text-neutral-6';
  p.textContent = text;
  container.replaceChildren(p);
}

export function bindDialogs(signal: AbortSignal, setMobileOpen: (open: boolean) => void) {
  const modal = document.getElementById('search-modal');
  const openBtn = document.getElementById('open-search-btn');
  const mobSearchBtn = document.getElementById('mob-search-btn');
  const closeBtn = document.getElementById('close-search-btn');
  const askAiBtn = document.getElementById('ask-ai-btn');
  const aiBox = document.getElementById('ai-answer-box');
  const input = document.getElementById('search-input') as HTMLInputElement | null;
  const resultsBox = document.getElementById('search-results');

  // Global Prose Image Lightbox
  const lightbox = document.getElementById('lumen-lightbox');
  const lightboxImg = document.getElementById('lumen-lightbox-img') as HTMLImageElement | null;
  const lightboxCap = document.getElementById('lumen-lightbox-caption');

  const closeLightbox = () => {
    if (!lightbox) return;
    lightbox.classList.add('hidden');
    lightbox.classList.remove('flex');
  };

  document.querySelectorAll<HTMLImageElement>('.lumen-prose img').forEach((img) => {
    img.addEventListener(
      'click',
      () => {
        if (!lightbox || !lightboxImg) return;
        lightboxImg.src = img.currentSrc || img.src;
        lightboxImg.alt = img.alt || '';
        const figCap = img.closest('figure')?.querySelector('figcaption')?.textContent?.trim();
        if (lightboxCap) lightboxCap.textContent = figCap || img.alt || '';
        lightbox.classList.remove('hidden');
        lightbox.classList.add('flex');
      },
      { signal }
    );
  });
  lightbox?.addEventListener('click', closeLightbox, { signal });

  const openModal = () => {
    setMobileOpen(false);
    modal?.classList.remove('hidden');
    modal?.classList.add('flex');
    setTimeout(() => input?.focus(), 30);
  };
  const closeModal = () => {
    modal?.classList.add('hidden');
    modal?.classList.remove('flex');
  };

  openBtn?.addEventListener('click', openModal, { signal });
  mobSearchBtn?.addEventListener('click', openModal, { signal });
  closeBtn?.addEventListener('click', closeModal, { signal });
  modal?.addEventListener(
    'click',
    (e) => {
      if (e.target === modal) closeModal();
    },
    { signal }
  );

  async function runAiSiteQuestion() {
    const q = input?.value.trim() || '';
    if (!q || !aiBox) {
      input?.focus();
      return;
    }
    aiBox.classList.remove('hidden');
    const loadingP = document.createElement('p');
    loadingP.className = 'font-serif text-label-12 text-accent';
    loadingP.textContent = '✦ 正在查找项目和开发笔记…';
    aiBox.replaceChildren(loadingP);

    const agree = document.querySelector<HTMLInputElement>('#ai-agree');
    if (agree && !agree.checked) {
      loadingP.textContent = '请先确认外部问答说明，或直接使用下方本站搜索。';
      agree.focus();
      return;
    }
    const consent = agree?.checked ? agree.value : '';
    if (agree) agree.checked = false;
    try {
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'ask_site', question: q, consent }),
      });
      const data = await res.json();
      if (!res.ok) {
        loadingP.textContent = data.error || '暂时无法回答该问题';
        return;
      }

      const wrap = document.createElement('div');
      wrap.className = 'space-y-2';

      const badge = document.createElement('div');
      badge.className = 'font-mono text-[10px] tracking-wider text-accent';
      badge.textContent = data.provider === 'llm' ? 'AI 生成回答 · 请核对原文' : '站内检索 · 本地摘录';

      const ans = document.createElement('p');
      ans.className = 'whitespace-pre-line font-serif text-copy-13 leading-relaxed text-neutral-9';
      ans.textContent = String(data.answer || '');

      wrap.append(badge, ans);

      if (Array.isArray(data.sources) && data.sources.length > 0) {
        const srcRow = document.createElement('div');
        srcRow.className = 'flex flex-wrap items-center gap-1.5 pt-1';
        const lbl = document.createElement('span');
        lbl.className = 'font-mono text-[10px] text-neutral-5';
        lbl.textContent = '参考出处：';
        srcRow.appendChild(lbl);
        for (const s of data.sources as { title: string; url: string }[]) {
          if (!s.url || !s.url.startsWith('/') || s.url.startsWith('//')) continue;
          const a = document.createElement('a');
          a.href = s.url;
          a.className =
            'rounded-full bg-paper px-2.5 py-0.5 font-serif text-[11px] text-neutral-8 ring-1 ring-border hover:text-accent';
          a.textContent = `《${s.title}》`;
          srcRow.appendChild(a);
        }
        wrap.appendChild(srcRow);
      }

      aiBox.replaceChildren(wrap);
    } catch {
      loadingP.textContent = '网络请求异常，请稍后再试';
    }
  }

  askAiBtn?.addEventListener('click', runAiSiteQuestion, { signal });
  input?.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Enter' && modal?.dataset.aiEnabled === '1') {
        e.preventDefault();
        runAiSiteQuestion();
      }
    },
    { signal }
  );

  resultsBox?.addEventListener(
    'click',
    (event) => {
      if ((event.target as Element).closest('a')) closeModal();
    },
    { signal }
  );
  function highlight(el: HTMLElement, text: string, query: string) {
    const start = text.toLowerCase().indexOf(query.toLowerCase());
    if (start < 0) {
      el.textContent = text;
      return;
    }
    const mark = document.createElement('mark');
    mark.className = 'bg-accent/15 text-accent';
    mark.textContent = text.slice(start, start + query.length);
    el.append(text.slice(0, start), mark, text.slice(start + query.length));
  }
  let timer: ReturnType<typeof setTimeout>;
  signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
  input?.addEventListener(
    'input',
    () => {
      clearTimeout(timer);
      const q = input.value.trim();
      if (!q) {
        aiBox?.classList.add('hidden');
        if (resultsBox) {
          renderSearchMessage(
            resultsBox,
            '输入字词寻访旧墨，或点击右上角「✦ 问知识库」基于全站内容作答',
            true
          );
        }
        return;
      }
      timer = setTimeout(async () => {
        try {
          const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal });
          const data = await res.json();
          if (!resultsBox || input.value.trim() !== q) return;
          if (!data.items?.length) {
            renderSearchMessage(
              resultsBox,
              '未找到标题字词直接匹配的内容，可点击右上角「✦ 问知识库」语义检索'
            );
            return;
          }

          const frag = document.createDocumentFragment();
          for (const it of data.items as { type: string; title: string; snippet: string; url: string }[]) {
            const link = document.createElement('a');
            const safeUrl =
              typeof it.url === 'string' && it.url.startsWith('/') && !it.url.startsWith('//') ? it.url : '/';
            link.href = safeUrl;
            link.className = 'block rounded-lg px-3 py-2.5 transition-colors hover:bg-neutral-2/80';

            const topRow = document.createElement('div');
            topRow.className = 'flex items-center justify-between gap-2';

            const titleEl = document.createElement('span');
            titleEl.className = 'font-serif font-medium text-neutral-10';
            highlight(titleEl, it.title, q);

            const badgeEl = document.createElement('span');
            badgeEl.className = 'rounded bg-neutral-2 px-1.5 py-0.5 font-mono text-caption-10 text-neutral-7';
            badgeEl.textContent = String(it.type || '');

            topRow.append(titleEl, badgeEl);

            const snippetEl = document.createElement('p');
            snippetEl.className = 'mt-0.5 line-clamp-1 text-label-12 text-neutral-7';
            highlight(snippetEl, it.snippet, q);

            link.append(topRow, snippetEl);
            frag.appendChild(link);
          }
          resultsBox.replaceChildren(frag);
        } catch {
          // ignore
        }
      }, 150);
    },
    { signal }
  );

  window.addEventListener(
    'keydown',
    (e) => {
      if (document.querySelector('#folio-dialog[open]')) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (modal?.classList.contains('hidden')) {
          openModal();
        } else {
          closeModal();
        }
      } else if (e.key === 'Escape') {
        closeLightbox();
        setMobileOpen(false);
        if (modal && !modal.classList.contains('hidden')) {
          closeModal();
        }
      }
    },
    { signal }
  );
}
