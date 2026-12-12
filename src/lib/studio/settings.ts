import { toast, postStudio } from './api';

export function bindSettings() {
  // Instant Global Feature Switches
  document.querySelectorAll<HTMLButtonElement>('.feature-switch-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const key = btn.getAttribute('data-switch-key') || '';
      if (!key) return;
      const currentlyChecked = btn.getAttribute('aria-checked') === 'true';
      const nextVal = currentlyChecked ? '0' : '1';
      const knob = btn.querySelector('.switch-knob');
      btn.disabled = true;
      try {
        const res = await fetch('/api/studio', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'save_settings', settings: { [key]: nextVal } }),
        });
        if (!res.ok) throw new Error('Save failed');
        const enabled = nextVal === '1';
        btn.setAttribute('aria-checked', String(enabled));
        btn.classList.toggle('bg-accent', enabled);
        btn.classList.toggle('bg-neutral-4/60', !enabled);
        knob?.classList.toggle('translate-x-5.5', enabled);
        knob?.classList.toggle('translate-x-0.5', !enabled);
        toast(enabled ? '模块已开启 ✓' : '模块已关闭 ✓');
      } catch {
        toast('开关设置未保存，请检查网络或登录状态后重试。');
      } finally {
        btn.disabled = false;
      }
    });
  });

  // Settings form
  const settingsForm = document.getElementById('settings-editor-form') as HTMLFormElement | null;
  settingsForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(settingsForm);
    const settingsPayload = Object.fromEntries(fd.entries()) as Record<string, string>;
    const aiKeyUi = document.getElementById('ai-api-key-ui') as HTMLInputElement | null;
    if (aiKeyUi) {
      const typed = aiKeyUi.value.trim();
      if (typed) {
        settingsPayload.ai_api_key = typed;
      } else if (aiKeyUi.dataset.hasKey === '1') {
        settingsPayload.ai_api_key = '__KEEP__';
      }
    }
    postStudio({
      action: 'save_settings',
      settings: settingsPayload,
    });
  });

  // Password change form
  const pwForm = document.getElementById('password-change-form') as HTMLFormElement | null;
  pwForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(pwForm);
    postStudio({
      action: 'change_password',
      current_password: fd.get('current_password'),
      new_password: fd.get('new_password'),
    });
  });

  // Accent swatches
  document.querySelectorAll('.accent-swatch').forEach((sw) => {
    sw.addEventListener('click', () => {
      const hex = sw.getAttribute('data-hex') || '#af5744';
      const input = document.getElementById('accent-input') as HTMLInputElement | null;
      if (input) input.value = hex;
      document.documentElement.style.setProperty('--custom-accent-light', hex);
      document.documentElement.style.setProperty('--lumen-accent', hex);
    });
  });
}
