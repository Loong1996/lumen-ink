import { inlineMarker } from '../placements';
import { confirmAction, toast } from './api';

type MarkdownFields = {
  title: HTMLTextAreaElement;
  slug: HTMLInputElement;
  content: HTMLTextAreaElement;
  summary: HTMLTextAreaElement;
  ai_summary: HTMLTextAreaElement;
};

export function bindMarkdownTools(fields: MarkdownFields, protectedPost: () => boolean, changed: () => void) {
  const panel = document.getElementById('tab-post')!;
  const settings = document.querySelector<HTMLDetailsElement>('#post-settings')!;
  const previewButton = document.querySelector<HTMLButtonElement>('#toggle-split-preview-btn')!;
  const preview = document.getElementById('post-preview-pane')!;
  const digestButton = document.querySelector<HTMLButtonElement>('#ai-digest-btn')!;
  let previewTimer: number | undefined;
  let previewRequest: AbortController | undefined;
  let digestRequest: AbortController | undefined;

  function schedulePreview(delay = 0) {
    clearTimeout(previewTimer);
    previewRequest?.abort();
    if (preview.hidden) return;
    const content = fields.content.value;
    if (!content.trim()) {
      preview.textContent = '输入 Markdown 正文后即可预览。';
      return;
    }
    previewTimer = window.setTimeout(async () => {
      const request = new AbortController();
      previewRequest = request;
      preview.setAttribute('aria-busy', 'true');
      try {
        const response = await fetch('/api/studio', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'preview_markdown', content }),
          signal: request.signal,
        });
        const result = await response.json();
        if (!response.ok || typeof result.html !== 'string') throw new Error(result.error);
        // The server returns sanitized HTML from the same renderer as the reader.
        if (!request.signal.aborted) preview.innerHTML = result.html;
      } catch {
        if (!request.signal.aborted)
          preview.textContent = '预览加载失败，请检查登录状态或网络后重新打开预览。';
      } finally {
        if (previewRequest === request) preview.removeAttribute('aria-busy');
      }
    }, delay);
  }

  function setPreview(enabled: boolean) {
    preview.hidden = !enabled;
    panel.toggleAttribute('data-preview', enabled);
    previewButton.setAttribute('aria-pressed', String(enabled));
    previewButton.querySelector('span')!.textContent = enabled ? '关闭预览' : '预览';
    preview.replaceChildren();
    schedulePreview();
  }
  document.getElementById('insert-slot-btn')!.addEventListener('click', () => {
    const area = fields.content;
    if (area.readOnly) return;
    focusBody();
    const existing = area.value.indexOf(inlineMarker);
    if (existing >= 0) {
      area.setSelectionRange(existing, existing + inlineMarker.length);
      toast('已选中现有标记。每篇只使用第一处独立标记，可剪切移动。', 'info');
      return;
    }
    const at = area.selectionEnd;
    area.setRangeText('\n\n' + inlineMarker + '\n\n', at, at, 'end');
    area.dispatchEvent(new Event('input', { bubbles: true }));
    toast('请在广告管理或代码注入中选择「文中标记处」。', 'info');
  });
  previewButton.addEventListener('click', () => setPreview(preview.hidden));
  fields.content.addEventListener('input', () => schedulePreview(260));
  fields.content.addEventListener('invalid', () => {
    if (!preview.hidden) setPreview(false);
  });

  function resetDigest() {
    digestRequest?.abort();
    digestRequest = undefined;
    digestButton.disabled = false;
    digestButton.querySelector('span')!.textContent = 'AI 提炼';
  }

  digestButton.addEventListener('click', async () => {
    const before = {
      title: fields.title.value,
      content: fields.content.value,
      summary: fields.summary.value,
      ai_summary: fields.ai_summary.value,
    };
    if (!before.title.trim() && !before.content.trim()) {
      toast('请先输入文稿标题或正文。', 'info');
      return;
    }
    if (
      protectedPost() &&
      !(await confirmAction({
        title: '提炼暗语文稿',
        message: '如果配置了外部模型，标题和正文片段将发送到模型服务。是否继续？',
        confirmLabel: '继续提炼',
      }))
    )
      return;
    const request = new AbortController();
    digestRequest = request;
    digestButton.disabled = true;
    digestButton.querySelector('span')!.textContent = '提炼中…';
    try {
      const response = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'summarize_post',
          title: before.title,
          content: before.content.slice(0, 8000),
        }),
        signal: request.signal,
      });
      const data = await response.json();
      if (request.signal.aborted) return;
      if (!response.ok || !data.ok) throw new Error(data.error || '提炼失败，请稍后重试。');
      if (fields.title.value !== before.title || fields.content.value !== before.content) {
        toast('正文或标题已变化，请重新提炼。', 'info');
        return;
      }
      if (!fields.slug.value.trim() && data.slug) fields.slug.value = data.slug;
      for (const key of ['summary', 'ai_summary'] as const) {
        if (fields[key].value === before[key] && data[key]) fields[key].value = data[key];
      }
      settings.open = true;
      changed();
      toast(data.provider === 'llm' ? '已生成摘要和导读' : '已用本地摘录生成摘要和导读');
    } catch (err) {
      if (!request.signal.aborted)
        toast(err instanceof Error ? err.message : '提炼失败，请稍后重试。', 'error');
    } finally {
      if (digestRequest === request) resetDigest();
    }
  });

  function reset(keepPreview: boolean) {
    resetDigest();
    setPreview(keepPreview && !preview.hidden);
  }

  function focusBody() {
    if (!preview.hidden && !fields.content.offsetWidth) setPreview(false);
    fields.content.focus();
  }

  return { reset, resetDigest, focusBody };
}
