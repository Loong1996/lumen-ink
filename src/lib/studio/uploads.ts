import { toast } from './api';

export function bindUploads() {
  // --- Image Upload Engine (Paste Screenshot + Button Picker) ---
  async function uploadImageFile(file: File): Promise<string | null> {
    toast('正在上传图片...');
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await fetch('/api/upload', { method: 'POST', body: fd });
      const data = await res.json();
      if (res.ok && data.url) {
        toast('图片上传成功 ✓');
        return data.url as string;
      }
      alert(data.error || '图片上传失败');
      return null;
    } catch {
      alert('网络异常，上传失败');
      return null;
    }
  }

  function attachMarkdownPasteUpload(textarea: HTMLTextAreaElement | null) {
    if (!textarea) return;
    textarea.addEventListener('paste', async (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (!file) continue;
          e.preventDefault();
          const placeholder = `![正在上传图片...]()`;
          const start = textarea.selectionStart ?? textarea.value.length;
          const end = textarea.selectionEnd ?? textarea.value.length;
          textarea.value = textarea.value.slice(0, start) + placeholder + textarea.value.slice(end);
          const url = await uploadImageFile(file);
          if (url) {
            textarea.value = textarea.value.replace(placeholder, `![插图](${url})`);
          } else {
            textarea.value = textarea.value.replace(placeholder, '');
          }
          break;
        }
      }
    });
  }

  const postContentArea = document.getElementById('post-content') as HTMLTextAreaElement | null;
  const aboutContentArea = document.getElementById('about-md-editor') as HTMLTextAreaElement | null;
  attachMarkdownPasteUpload(postContentArea);
  attachMarkdownPasteUpload(aboutContentArea);

  const hiddenPicker = document.getElementById('hidden-img-picker') as HTMLInputElement | null;
  let pickerCallback: ((url: string) => void) | null = null;

  hiddenPicker?.addEventListener('change', async () => {
    const file = hiddenPicker.files?.[0];
    hiddenPicker.value = '';
    if (!file || !pickerCallback) return;
    const url = await uploadImageFile(file);
    if (url && pickerCallback) pickerCallback(url);
  });

  document.getElementById('insert-img-btn')?.addEventListener('click', () => {
    pickerCallback = (url) => {
      if (!postContentArea) return;
      const pos = postContentArea.selectionStart ?? postContentArea.value.length;
      const mdImg = `\n![插图](${url})\n`;
      postContentArea.value = postContentArea.value.slice(0, pos) + mdImg + postContentArea.value.slice(pos);
      postContentArea.focus();
    };
    hiddenPicker?.click();
  });

  document.querySelectorAll('.upload-field-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-upload-into') || '';
      const input = document.getElementById(targetId) as HTMLInputElement | null;
      pickerCallback = (url) => {
        if (input) input.value = url;
      };
      hiddenPicker?.click();
    });
  });

  // Dedicated Avatar Preview + One-Click Upload & Auto-Save
  const avatarInput = document.getElementById('avatar-url-input') as HTMLInputElement | null;
  const avatarHidden = document.getElementById('avatar-url-hidden') as HTMLInputElement | null;
  const resetAvatarBtn = document.getElementById('reset-default-avatar-btn');
  const defaultAvatarDataUrl = resetAvatarBtn?.getAttribute('data-default-avatar') || '';

  const syncAvatarPreviews = (url: string) => {
    if (!url) return;
    for (const id of ['avatar-preview-circle', 'avatar-preview-squircle', 'sidebar-avatar-img']) {
      const img = document.getElementById(id) as HTMLImageElement | null;
      if (img) img.src = url;
    }
    const navHeaderImg = document.querySelector('#site-header img') as HTMLImageElement | null;
    if (navHeaderImg) navHeaderImg.src = url;
  };

  avatarInput?.addEventListener('input', () => {
    const v = avatarInput.value.trim();
    if (!v && defaultAvatarDataUrl) {
      if (avatarHidden) avatarHidden.value = defaultAvatarDataUrl;
      syncAvatarPreviews(defaultAvatarDataUrl);
      return;
    }
    if (v.startsWith('/') || v.startsWith('http://') || v.startsWith('https://')) {
      if (avatarHidden) avatarHidden.value = v;
      syncAvatarPreviews(v);
    }
  });

  async function saveAvatarImmediately(newAvatarUrl: string) {
    if (avatarHidden) avatarHidden.value = newAvatarUrl;
    if (avatarInput) {
      avatarInput.value = newAvatarUrl.startsWith('data:image/svg+xml') ? '' : newAvatarUrl;
    }
    syncAvatarPreviews(newAvatarUrl);
    const res = await fetch('/api/studio', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'save_settings', settings: { avatar_url: newAvatarUrl } }),
    });
    if (res.ok) {
      toast('新头像已更新并全站生效 ✓');
    } else {
      const d = await res.json();
      alert(d.error || '头像保存失败');
    }
  }

  document.getElementById('upload-avatar-main-btn')?.addEventListener('click', () => {
    pickerCallback = (url) => {
      saveAvatarImmediately(url);
    };
    hiddenPicker?.click();
  });

  resetAvatarBtn?.addEventListener('click', () => {
    if (defaultAvatarDataUrl) saveAvatarImmediately(defaultAvatarDataUrl);
  });

  // Sponsor QR One-Click Upload & Auto-Save
  document.querySelectorAll('.upload-qr-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const fieldId = btn.getAttribute('data-qr-field') || '';
      const imgId = btn.getAttribute('data-qr-img') || '';
      const settingKey = btn.getAttribute('data-qr-key') || '';
      pickerCallback = async (url) => {
        const inp = document.getElementById(fieldId) as HTMLInputElement | null;
        const img = document.getElementById(imgId) as HTMLImageElement | null;
        const emptyHint = document.getElementById(imgId.replace('-preview', '-empty'));
        if (inp) inp.value = url;
        if (img) {
          img.src = url;
          img.classList.remove('hidden');
        }
        emptyHint?.classList.add('hidden');
        if (settingKey) {
          const res = await fetch('/api/studio', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'save_settings', settings: { [settingKey]: url } }),
          });
          if (res.ok) toast('赞赏二维码已上传并保存 ✓');
        }
      };
      hiddenPicker?.click();
    });
  });
}
