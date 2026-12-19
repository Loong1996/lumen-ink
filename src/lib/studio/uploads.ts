import { toast } from './api';

type Target = HTMLInputElement | HTMLTextAreaElement;

async function upload(file: File, target: Target) {
  const form = target.form;
  if (!form || form.inert || form.dataset.uploading) {
    toast('请等待当前操作完成。', 'info');
    return;
  }
  if (
    file.size > 10 * 1024 * 1024 ||
    !['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)
  ) {
    toast('请选择不超过 10 MB 的 JPG、PNG、WebP 或 GIF 图片。', 'error');
    return;
  }
  const data = new FormData();
  data.append('file', file);
  const session = form.dataset.editorSession;
  const before = target.value;
  const start = target.selectionStart ?? before.length;
  const end = target.selectionEnd ?? start;
  const wasReadOnly = target.readOnly;
  // Preserve the insertion point and selected text on upload failure. No
  // transient placeholder can enter a draft or be submitted with the form.
  target.readOnly = true;
  form.dataset.uploading = 'true';
  toast('正在上传图片…', 'info');
  try {
    const response = await fetch('/api/upload', { method: 'POST', body: data });
    const result = await response.json().catch(() => null);
    if (!response.ok || typeof result?.url !== 'string')
      throw new Error(result?.error || '上传失败，请重试。');
    if (form.dataset.editorSession !== session || target.value !== before) {
      toast('编辑内容已改变，请重新选择图片。', 'info');
      return;
    }
    if (target instanceof HTMLTextAreaElement) {
      target.setRangeText('![插图](' + result.url + ')', start, end, 'end');
    } else {
      target.value = result.url;
    }
    target.dispatchEvent(new Event('input', { bubbles: true }));
    if (target instanceof HTMLTextAreaElement && target.offsetWidth) target.focus({ preventScroll: true });
    toast('图片已插入，保存后生效。');
  } catch (err) {
    toast(err instanceof Error ? err.message : '无法连接到站点，上传失败。', 'error');
  } finally {
    target.readOnly = wasReadOnly;
    delete form.dataset.uploading;
  }
}

export function bindUploads() {
  const picker = document.querySelector<HTMLInputElement>('#hidden-img-picker')!;
  let destination: Target | null = null;
  picker.addEventListener('change', () => {
    const file = picker.files?.[0];
    const target = destination;
    picker.value = '';
    destination = null;
    if (file && target) void upload(file, target);
  });
  picker.addEventListener('cancel', () => {
    destination = null;
  });
  document.querySelectorAll<HTMLButtonElement>('[data-upload-into],#insert-img-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      destination = document.getElementById(btn.dataset.uploadInto || 'post-content') as Target;
      picker.click();
    });
  });
  for (const area of document.querySelectorAll<HTMLTextAreaElement>('#post-content,#about-md-editor')) {
    area.addEventListener('paste', (event) => {
      const file = Array.from(event.clipboardData?.files || []).find((f) => f.type.startsWith('image/'));
      if (!file) return;
      event.preventDefault();
      void upload(file, area);
    });
  }
}
