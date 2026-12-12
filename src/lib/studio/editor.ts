import { toast, postStudio } from './api';

export function bindEditor() {
  // Post editor: Split Live Preview + Local Auto-Save + AI Digest + Save
  const postContentArea = document.getElementById('post-content') as HTMLTextAreaElement | null;
  const postForm = document.getElementById('post-editor-form') as HTMLFormElement | null;
  const postIdInp = document.getElementById('post-id') as HTMLInputElement | null;
  const postTitleInp = document.getElementById('post-title') as HTMLInputElement | null;
  const postSlugInp = document.getElementById('post-slug') as HTMLInputElement | null;
  const postCatInp = document.getElementById('post-category') as HTMLInputElement | null;
  const postTagsInp = document.getElementById('post-tags') as HTMLInputElement | null;
  const postSummaryInp = document.getElementById('post-summary') as HTMLInputElement | null;
  const postAiSummaryInp = document.getElementById('post-ai-summary') as HTMLTextAreaElement | null;
  const postPassInp = document.getElementById('post-access-password') as HTMLInputElement | null;
  const postClearPwWrap = document.getElementById('post-clear-pw-wrap');
  const postClearPw = document.getElementById('post-clear-pw') as HTMLInputElement | null;
  const splitBtn = document.getElementById('toggle-split-preview-btn');
  const mdWorkspace = document.getElementById('post-md-workspace');
  const previewPane = document.getElementById('post-preview-pane');
  const autosaveStatus = document.getElementById('autosave-status');
  const autosaveBanner = document.getElementById('autosave-banner');
  const autosaveBannerText = document.getElementById('autosave-banner-text');
  const AUTOSAVE_KEY = 'lumen-studio-post-autosave-v1';

  let splitActive = false;
  let previewTimer: ReturnType<typeof setTimeout>;

  async function refreshLivePreview() {
    if (!splitActive || !previewPane || !postContentArea) return;
    const md = postContentArea.value;
    if (!md.trim()) {
      previewPane.textContent = '在左侧输入 Markdown 正文，此处将实时渲染排版与代码高亮...';
      return;
    }
    try {
      const res = await fetch('/api/studio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'preview_markdown', content: md }),
      });
      const data = await res.json();
      if (res.ok && typeof data.html === 'string') {
        previewPane.innerHTML = data.html;
      }
    } catch {
      // ignore preview network error
    }
  }

  splitBtn?.addEventListener('click', () => {
    splitActive = !splitActive;
    mdWorkspace?.classList.toggle('xl:grid-cols-2', splitActive);
    previewPane?.classList.toggle('hidden', !splitActive);
    splitBtn.classList.toggle('bg-accent', splitActive);
    splitBtn.classList.toggle('text-white', splitActive);
    splitBtn.classList.toggle('bg-paper', !splitActive);
    if (splitActive) refreshLivePreview();
  });

  // Local Auto-Save (only when composing a new unsaved post, id === '')
  let saveDraftTimer: ReturnType<typeof setTimeout>;
  const triggerAutoSave = () => {
    if (splitActive) {
      clearTimeout(previewTimer);
      previewTimer = setTimeout(refreshLivePreview, 260);
    }
    if (postIdInp?.value) return;
    clearTimeout(saveDraftTimer);
    saveDraftTimer = setTimeout(() => {
      const title = postTitleInp?.value || '';
      const content = postContentArea?.value || '';
      if (!title.trim() && !content.trim()) return;
      try {
        const now = new Date();
        const pad = (n: number) => String(n).padStart(2, '0');
        const timeStr = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
        localStorage.setItem(
          AUTOSAVE_KEY,
          JSON.stringify({
            title,
            slug: postSlugInp?.value || '',
            category: postCatInp?.value || '技术思考',
            tags: postTagsInp?.value || '',
            summary: postSummaryInp?.value || '',
            ai_summary: postAiSummaryInp?.value || '',
            content,
            savedAt: timeStr,
          })
        );
        if (autosaveStatus) autosaveStatus.textContent = `已本地自动存稿 ${timeStr}`;
      } catch {
        // ignore quota errors
      }
    }, 900);
  };

  for (const el of [
    postTitleInp,
    postSlugInp,
    postCatInp,
    postTagsInp,
    postSummaryInp,
    postAiSummaryInp,
    postContentArea,
  ]) {
    el?.addEventListener('input', triggerAutoSave);
  }

  try {
    const rawDraft = localStorage.getItem(AUTOSAVE_KEY);
    if (rawDraft) {
      const parsed = JSON.parse(rawDraft);
      if (parsed && (parsed.title || parsed.content)) {
        if (autosaveBannerText) {
          autosaveBannerText.textContent = `检测到未提交的本地草稿${parsed.title ? `《${parsed.title}》` : ''}（保存于 ${parsed.savedAt || '刚才'}）`;
        }
        autosaveBanner?.classList.remove('hidden');
        autosaveBanner?.classList.add('flex');

        document.getElementById('restore-autosave-btn')?.addEventListener('click', () => {
          if (postTitleInp) postTitleInp.value = parsed.title || '';
          if (postSlugInp) postSlugInp.value = parsed.slug || '';
          if (postCatInp) postCatInp.value = parsed.category || '技术思考';
          if (postTagsInp) postTagsInp.value = parsed.tags || '';
          if (postSummaryInp) postSummaryInp.value = parsed.summary || '';
          if (postAiSummaryInp) postAiSummaryInp.value = parsed.ai_summary || '';
          if (postContentArea) postContentArea.value = parsed.content || '';
          autosaveBanner?.classList.add('hidden');
          autosaveBanner?.classList.remove('flex');
          refreshLivePreview();
          toast('已恢复本地存稿 ✓');
        });

        document.getElementById('discard-autosave-btn')?.addEventListener('click', () => {
          localStorage.removeItem(AUTOSAVE_KEY);
          autosaveBanner?.classList.add('hidden');
          autosaveBanner?.classList.remove('flex');
        });
      }
    }
  } catch {
    // ignore
  }

  // One-Click AI Digest & Slug Generator
  const aiDigestBtn = document.getElementById('ai-digest-btn') as HTMLButtonElement | null;
  aiDigestBtn?.addEventListener('click', async () => {
    const title = postTitleInp?.value.trim() || '';
    const content = postContentArea?.value.trim() || '';
    if (!title && !content) {
      alert('请先输入文稿标题或正文内容，再点击 AI 提炼');
      return;
    }
    const origLabel = aiDigestBtn.textContent;
    aiDigestBtn.disabled = true;
    aiDigestBtn.textContent = '✦ 正在提炼...';
    try {
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'summarize_post', title, content }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        if (postSlugInp && !postSlugInp.value.trim() && data.slug) postSlugInp.value = data.slug;
        if (postSummaryInp && data.summary) postSummaryInp.value = data.summary;
        if (postAiSummaryInp && data.ai_summary) postAiSummaryInp.value = data.ai_summary;
        toast(
          data.provider === 'llm'
            ? '✦ AI 已生成导读、摘要与别名 ✓'
            : '✦ 已提炼核心要点（配置 AI Key 后可启用大模型深度总结）'
        );
      } else {
        alert(data.error || 'AI 提炼失败');
      }
    } catch {
      alert('请求失败，请检查网络或 AI 接口配置');
    } finally {
      aiDigestBtn.disabled = false;
      aiDigestBtn.textContent = origLabel;
    }
  });

  postForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(postForm);
    const res = await fetch('/api/studio', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'save_post',
        id: fd.get('id'),
        title: fd.get('title'),
        slug: fd.get('slug'),
        category: fd.get('category'),
        tags: fd.get('tags'),
        summary: fd.get('summary'),
        ai_summary: fd.get('ai_summary'),
        access_password: fd.get('access_password'),
        clear_password: postClearPw?.checked || false,
        content: fd.get('content'),
        pinned: (document.getElementById('post-pinned') as HTMLInputElement)?.checked,
        draft: (document.getElementById('post-draft') as HTMLInputElement)?.checked,
      }),
    });
    if (res.ok) {
      try {
        localStorage.removeItem(AUTOSAVE_KEY);
      } catch {
        // ignore
      }
      toast('文稿已保存 ✓');
      setTimeout(() => window.location.reload(), 300);
    } else {
      const data = await res.json();
      alert(data.error || '保存失败');
    }
  });

  const resetPostBtn = document.getElementById('reset-post-btn');
  document.querySelectorAll('.edit-post-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const raw = btn.getAttribute('data-post');
      if (!raw) return;
      const p = JSON.parse(raw);
      if (postIdInp) postIdInp.value = String(p.id);
      if (postTitleInp) postTitleInp.value = p.title || '';
      if (postSlugInp) postSlugInp.value = p.slug || '';
      if (postCatInp) postCatInp.value = p.category || '';
      if (postTagsInp) postTagsInp.value = p.tags || '';
      if (postSummaryInp) postSummaryInp.value = p.summary || '';
      if (postAiSummaryInp) postAiSummaryInp.value = p.ai_summary || '';
      if (postContentArea) postContentArea.value = p.content || '';
      if (postPassInp) {
        postPassInp.value = '';
        postPassInp.placeholder = p.has_password
          ? '当前已设暗语（留空保持原暗语）'
          : '留空为公开文稿；填写则需暗语解锁';
      }
      if (postClearPw) postClearPw.checked = false;
      postClearPwWrap?.classList.toggle('hidden', !p.has_password);
      postClearPwWrap?.classList.toggle('inline-flex', Boolean(p.has_password));
      (document.getElementById('post-pinned') as HTMLInputElement).checked = p.pinned === 1;
      (document.getElementById('post-draft') as HTMLInputElement).checked = p.draft === 1;
      const hd = document.getElementById('post-form-heading');
      if (hd) hd.textContent = `正在编辑：${p.title}`;
      resetPostBtn?.classList.remove('hidden');
      refreshLivePreview();
      postForm?.scrollIntoView({ behavior: 'smooth' });
    });
  });

  document.querySelectorAll('.toggle-draft-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.getAttribute('data-post-id'));
      const draft = btn.getAttribute('data-next-draft') === '1';
      postStudio({ action: 'toggle_post_draft', id, draft });
    });
  });

  resetPostBtn?.addEventListener('click', () => {
    postForm?.reset();
    if (postIdInp) postIdInp.value = '';
    if (postPassInp) postPassInp.placeholder = '留空为公开文稿；填写则需暗语解锁';
    postClearPwWrap?.classList.add('hidden');
    postClearPwWrap?.classList.remove('inline-flex');
    const hd = document.getElementById('post-form-heading');
    if (hd) hd.textContent = '撰写新文稿';
    resetPostBtn.classList.add('hidden');
    refreshLivePreview();
  });
}
