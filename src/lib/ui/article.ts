import { bindReading } from './reading';
let essayAbort: AbortController | null = null;

function bindEssayEnhancements() {
  essayAbort?.abort();
  essayAbort = new AbortController();
  const { signal } = essayAbort;

  // 0. Passcode unlock form (when article is locked)
  const unlockForm = document.getElementById('post-unlock-form') as HTMLFormElement | null;
  unlockForm?.addEventListener(
    'submit',
    async (e) => {
      e.preventDefault();
      const postId = Number(unlockForm.dataset.postId);
      const fd = new FormData(unlockForm);
      const errEl = document.getElementById('post-unlock-err');
      const res = await fetch('/api/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ post_id: postId, password: fd.get('password') }),
      });
      if (res.ok) {
        window.location.reload();
      } else {
        const d = await res.json();
        if (errEl) {
          errEl.textContent = d.error || '暗语验证未通过';
          errEl.classList.remove('hidden');
        }
      }
    },
    { signal }
  );

  const article = document.getElementById('essay-prose');
  if (!article) return;

  bindReading(article, signal);

  // 2. Scroll to top button
  document.getElementById('scroll-top-btn')?.addEventListener(
    'click',
    () => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    { signal }
  );

  // 3. Language Header Bar + One-click Code Block Copy button
  document.querySelectorAll('#essay-prose pre').forEach((pre) => {
    if (pre.parentElement?.classList.contains('code-block-wrap')) return;
    const lang = (pre.getAttribute('data-lang') || 'code').toUpperCase();
    const wrapper = document.createElement('div');
    wrapper.className =
      'code-block-wrap my-5 overflow-hidden rounded-[10px] border border-border bg-neutral-2/65';
    pre.parentNode?.insertBefore(wrapper, pre);

    const headerBar = document.createElement('div');
    headerBar.className =
      'flex items-center justify-between border-b border-border bg-paper/65 px-3.5 py-1.5 font-mono text-[11px] text-neutral-6';

    const langBadge = document.createElement('span');
    langBadge.className = 'tracking-wider uppercase text-neutral-6';
    langBadge.textContent = lang;

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.textContent = '复制代码';
    copyBtn.className =
      'rounded px-2 py-0.5 text-[11px] text-neutral-7 transition-colors hover:bg-neutral-2 hover:text-accent';
    copyBtn.addEventListener('click', async () => {
      const code = pre.querySelector('code')?.textContent || pre.textContent || '';
      try {
        await navigator.clipboard.writeText(code);
        copyBtn.textContent = '已复制 ✓';
        copyBtn.classList.add('text-accent');
        setTimeout(() => {
          copyBtn.textContent = '复制代码';
          copyBtn.classList.remove('text-accent');
        }, 1500);
      } catch {
        copyBtn.textContent = '失败';
      }
    });

    headerBar.append(langBadge, copyBtn);
    (pre as HTMLElement).style.margin = '0';
    (pre as HTMLElement).style.border = 'none';
    (pre as HTMLElement).style.borderRadius = '0';
    (pre as HTMLElement).style.background = 'transparent';
    wrapper.append(headerBar, pre);
  });

  // 3.5 Sponsor QR Drawer Toggle
  const sponsorBtn = document.getElementById('toggle-sponsor-btn');
  const sponsorPanel = document.getElementById('sponsor-qr-panel');
  sponsorBtn?.addEventListener(
    'click',
    () => {
      if (!sponsorPanel) return;
      const isHidden = sponsorPanel.classList.contains('hidden');
      sponsorPanel.classList.toggle('hidden', !isHidden);
      sponsorPanel.classList.toggle('flex', isHidden);
      sponsorBtn.setAttribute('aria-expanded', isHidden ? 'true' : 'false');
    },
    { signal }
  );

  // 4. TOC ScrollSpy
  const tocLinks = document.querySelectorAll('.toc-item');
  if (tocLinks.length > 0) {
    const headings = Array.from(document.querySelectorAll('#essay-prose h2[id], #essay-prose h3[id]'));
    const onScrollSpy = () => {
      let activeId = headings[0]?.id || '';
      for (const h of headings) {
        if (h.getBoundingClientRect().top <= 130) {
          activeId = h.id;
        }
      }
      tocLinks.forEach((link) => {
        const isMatch = link.getAttribute('data-toc-link') === activeId;
        link.classList.toggle('text-accent', isMatch);
        link.classList.toggle('font-medium', isMatch);
        link.classList.toggle('text-neutral-6', !isMatch);
      });
    };
    window.addEventListener('scroll', onScrollSpy, { passive: true, signal });
    onScrollSpy();
  }

  // 5. 4-Mood Toggleable Reactions
  document.querySelectorAll('.post-reaction-btn').forEach((btn) => {
    if ((btn as unknown as { __bound?: boolean }).__bound) return;
    (btn as unknown as { __bound?: boolean }).__bound = true;

    btn.addEventListener('click', async () => {
      const id = Number(btn.getAttribute('data-post-id'));
      const targetKey = btn.getAttribute('data-target-key') || '';
      const reaction = btn.getAttribute('data-reaction') || 'like';
      const countEl = btn.querySelector('.r-count');

      const res = await fetch('/api/like', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: reaction === 'like' ? 'post' : 'reaction',
          id,
          target_key: targetKey,
          reaction,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const val = reaction === 'like' ? data.likes : data.reactionCount;
        if (countEl) countEl.textContent = String(val);
        if (data.active) {
          btn.classList.add('bg-accent/14', 'font-medium', 'text-accent', 'ring-accent');
          btn.classList.remove('bg-paper/90', 'text-neutral-8', 'ring-border');
        } else {
          btn.classList.remove('bg-accent/14', 'font-medium', 'text-accent', 'ring-accent');
          btn.classList.add('bg-paper/90', 'text-neutral-8', 'ring-border');
        }
      }
    });
  });
  // 6. Washi Quote Share Card Generator (Selection Pill + Canvas Renderer)
  const quotePill = document.getElementById('selection-quote-pill');
  const quoteModal = document.getElementById('quote-card-modal');
  const quoteEditor = document.getElementById('quote-card-editor') as HTMLTextAreaElement | null;
  const quoteCanvas = document.getElementById('quote-card-canvas') as HTMLCanvasElement | null;
  const openQuoteBtn = document.getElementById('open-quote-card-btn');
  const closeQuoteBtn = document.getElementById('close-quote-modal-btn');
  const downloadPngBtn = document.getElementById('download-quote-png-btn');
  const copyQuoteBtn = document.getElementById('copy-quote-text-btn');

  let selectedSnippet = '';
  let cachedQrImg: HTMLImageElement | null = null;
  const generated = article.dataset.aiGenerated === 'yes';
  const postTitle = article.getAttribute('data-post-title') || '';
  const postAuthor = article.getAttribute('data-post-author') || document.body.dataset.owner || '';
  const postBrand = article.getAttribute('data-post-brand') || document.body.dataset.brand || '';
  const postDate = article.getAttribute('data-post-date') || '';
  const postSummary = article.getAttribute('data-post-summary') || '';
  const postPath = article.getAttribute('data-post-path') || '/';

  function loadQrImage(): Promise<HTMLImageElement | null> {
    if (cachedQrImg) return Promise.resolve(cachedQrImg);
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        cachedQrImg = img;
        resolve(img);
      };
      img.onerror = () => resolve(null);
      img.src = `/api/qrcode?path=${encodeURIComponent(postPath)}`;
    });
  }

  function wrapCanvasLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
    const paragraphs = text.split('\n');
    const lines: string[] = [];
    for (const para of paragraphs) {
      let line = '';
      for (const ch of Array.from(para)) {
        const test = line + ch;
        if (ctx.measureText(test).width > maxWidth && line) {
          lines.push(line);
          line = ch;
        } else {
          line = test;
        }
      }
      if (line) lines.push(line);
    }
    return lines.slice(0, 9);
  }

  async function drawQuoteCard(quoteText: string) {
    if (!quoteCanvas) return;
    const ctx = quoteCanvas.getContext('2d');
    if (!ctx) return;

    const W = 960;
    ctx.font = '400 36px "Noto Serif SC", "Songti SC", Georgia, serif';
    const bodyLines = wrapCanvasLines(ctx, quoteText.trim() || postSummary || postTitle, W - 180);
    ctx.font = '500 26px "Noto Serif SC", "Songti SC", Georgia, serif';
    const titleLines = wrapCanvasLines(ctx, `《${postTitle}》`, W - 320).slice(0, 2);

    const H = Math.max(760, 380 + bodyLines.length * 62 + titleLines.length * 40);
    quoteCanvas.width = W;
    quoteCanvas.height = H;

    // 1. Handmade Ivory Washi Paper Background
    ctx.fillStyle = '#fefdfa';
    ctx.fillRect(0, 0, W, H);

    // Subtle warm glow & gold dust flecks
    const grad = ctx.createRadialGradient(W * 0.5, H * 0.35, 40, W * 0.5, H * 0.5, W * 0.8);
    grad.addColorStop(0, 'rgba(255, 240, 220, 0.32)');
    grad.addColorStop(1, 'rgba(235, 226, 210, 0.22)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    let seed = 20261206;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 65; i++) {
      ctx.beginPath();
      ctx.arc(rnd() * W, rnd() * H, 0.8 + rnd() * 1.8, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(196, 158, 92, ${0.12 + rnd() * 0.2})`;
      ctx.fill();
    }

    // 2. Traditional Double Hairline Inner Frame
    ctx.strokeStyle = 'rgba(38, 37, 33, 0.12)';
    ctx.lineWidth = 2;
    ctx.strokeRect(42, 42, W - 84, H - 84);
    ctx.strokeStyle = 'rgba(175, 87, 68, 0.22)';
    ctx.lineWidth = 1;
    ctx.strokeRect(50, 50, W - 100, H - 100);

    // 3. Vermilion Opening Quote Mark
    ctx.fillStyle = '#af5744';
    ctx.font = '600 68px "Noto Serif SC", Georgia, serif';
    ctx.fillText('「', 78, 146);

    // 4. Quote Body Text
    ctx.fillStyle = '#262521';
    ctx.font = '400 36px "Noto Serif SC", "Songti SC", Georgia, serif';
    let y = 212;
    for (const l of bodyLines) {
      ctx.fillText(l, 90, y);
      y += 62;
    }

    // 5. Divider Hairline + Essay Attribution + QR Code
    const footerTop = H - 208;
    ctx.strokeStyle = 'rgba(38, 37, 33, 0.1)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(90, footerTop);
    ctx.lineTo(W - 90, footerTop);
    ctx.stroke();

    ctx.fillStyle = '#262521';
    ctx.font = '500 25px "Noto Serif SC", "Songti SC", Georgia, serif';
    let ty = footerTop + 56;
    for (const tl of titleLines) {
      ctx.fillText(tl, 90, ty);
      ty += 38;
    }

    ctx.fillStyle = '#85827a';
    ctx.font = '400 21px "Outfit", -apple-system, sans-serif';
    ctx.fillText(`${postAuthor} · ${postBrand}   |   ${postDate}`, 94, ty + 18);

    if (generated) ctx.fillText('含 AI 生成内容', 690, 112);
    const qrImg = await loadQrImage();
    if (qrImg) {
      ctx.drawImage(qrImg, W - 216, footerTop + 22, 126, 126);
    }
  }

  async function openQuoteModalWith(text: string) {
    quotePill?.classList.add('hidden');
    quotePill?.classList.remove('inline-flex');
    const initial = (text || postSummary || article?.textContent?.slice(0, 96) || '').trim().slice(0, 220);
    if (quoteEditor) quoteEditor.value = initial;
    quoteModal?.classList.remove('hidden');
    quoteModal?.classList.add('flex');
    await drawQuoteCard(initial);
  }

  openQuoteBtn?.addEventListener('click', () => openQuoteModalWith(selectedSnippet), { signal });
  closeQuoteBtn?.addEventListener(
    'click',
    () => {
      quoteModal?.classList.add('hidden');
      quoteModal?.classList.remove('flex');
    },
    { signal }
  );
  quoteModal?.addEventListener(
    'click',
    (e) => {
      if (e.target === quoteModal) {
        quoteModal.classList.add('hidden');
        quoteModal.classList.remove('flex');
      }
    },
    { signal }
  );
  quoteEditor?.addEventListener('input', () => drawQuoteCard(quoteEditor.value), { signal });

  copyQuoteBtn?.addEventListener(
    'click',
    async () => {
      const txt = `${generated ? '【含 AI 生成内容】' : ''}${quoteEditor?.value || ''}\n—— ${postAuthor}《${postTitle}》 ${window.location.href}`;
      try {
        await navigator.clipboard.writeText(txt);
        copyQuoteBtn.textContent = '已复制 ✓';
        setTimeout(() => {
          copyQuoteBtn.textContent = '复制文字';
        }, 1400);
      } catch {
        // ignore
      }
    },
    { signal }
  );

  downloadPngBtn?.addEventListener(
    'click',
    () => {
      if (!quoteCanvas) return;
      const a = document.createElement('a');
      a.href = quoteCanvas.toDataURL('image/png');
      a.download = `lumen-quote-${Date.now()}.png`;
      a.click();
    },
    { signal }
  );

  document.addEventListener(
    'selectionchange',
    () => {
      if (!quotePill || !article) return;
      const sel = window.getSelection();
      const txt = sel?.toString().trim() || '';
      if (
        txt.length >= 6 &&
        txt.length <= 220 &&
        sel &&
        sel.rangeCount > 0 &&
        article.contains(sel.anchorNode)
      ) {
        selectedSnippet = txt;
        const rect = sel.getRangeAt(0).getBoundingClientRect();
        quotePill.style.left = `${Math.min(window.innerWidth - 90, Math.max(90, rect.left + rect.width / 2))}px`;
        quotePill.style.top = `${Math.max(16, rect.top - 44)}px`;
        quotePill.classList.remove('hidden');
        quotePill.classList.add('inline-flex');
      } else {
        quotePill.classList.add('hidden');
        quotePill.classList.remove('inline-flex');
      }
    },
    { signal }
  );

  quotePill?.addEventListener(
    'mousedown',
    (e) => {
      e.preventDefault();
      openQuoteModalWith(selectedSnippet);
    },
    { signal }
  );
}

document.addEventListener('astro:before-swap', () => {
  essayAbort?.abort();
  essayAbort = null;
});
document.addEventListener('astro:page-load', bindEssayEnhancements);
