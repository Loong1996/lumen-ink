import { confirmAction, requestStudio, toast } from './api';
import { sanitizeSiteUrlOrPath } from '../validation';

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const input = (id: string) => byId<HTMLInputElement>(id);
const errorText = (err: unknown) => (err instanceof Error ? err.message : '保存失败，请重试。');

function bindSwitches() {
  document.querySelectorAll<HTMLButtonElement>('[data-switch-key]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const enable = btn.getAttribute('aria-checked') !== 'true';
      btn.disabled = true;
      try {
        await requestStudio({
          action: 'save_settings',
          settings: { [btn.dataset.switchKey!]: enable ? '1' : '0' },
        });
        btn.setAttribute('aria-checked', String(enable));
        toast(btn.getAttribute('aria-label') + (enable ? '已开启' : '已关闭'));
      } catch (err) {
        toast(errorText(err), 'error');
      } finally {
        btn.disabled = false;
      }
    });
  });
}

function bindPassword() {
  const form = byId<HTMLFormElement>('password-change-form');
  if (!form) return;
  const error = form.querySelector<HTMLElement>('[role=alert]')!;
  const confirm = form.elements.namedItem('confirm_password') as HTMLInputElement;
  form.addEventListener('input', () => confirm.setCustomValidity(''));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (form.inert) return;
    const data = new FormData(form);
    if (data.get('new_password') !== data.get('confirm_password')) {
      confirm.setCustomValidity('两次输入的口令不一致。');
      confirm.reportValidity();
      return;
    }
    form.inert = true;
    error.hidden = true;
    try {
      await requestStudio({
        action: 'change_password',
        current_password: data.get('current_password'),
        new_password: data.get('new_password'),
      });
      form.reset();
      toast('管理口令已更新，其他设备已退出登录。');
    } catch (err) {
      error.hidden = false;
      error.textContent = errorText(err);
    } finally {
      form.inert = false;
    }
  });
}

function bindSection(form: HTMLFormElement) {
  const section = form.dataset.settingsForm!;
  const state = form.querySelector<HTMLElement>('.save-state')!;
  const error = form.querySelector<HTMLElement>('[role=alert]')!;
  const dot = document.querySelector<HTMLElement>('[data-setting-target="' + section + '"] .dirty-dot')!;
  const setDirty = (dirty: boolean) => {
    if (dirty) form.dataset.dirty = 'true';
    else delete form.dataset.dirty;
    dot.hidden = !dirty;
    const option = byId<HTMLSelectElement>('setting-section').querySelector(
      'option[value="' + section + '"]'
    )!;
    option.textContent = option.textContent!.replace(/ · 未保存$/, '') + (dirty ? ' · 未保存' : '');
    state.textContent = dirty ? '尚未保存' : '';
  };
  const image = input('avatar-url-input');
  const avatar = () =>
    sanitizeSiteUrlOrPath(image.value) || byId('reset-default-avatar-btn').dataset.defaultAvatar!;
  const key = input('ai-api-key-ui');
  const clear = input('clear-ai-key');
  const keyInfo = byId('key-status');
  const values = () => Object.fromEntries(new FormData(form)) as Record<string, string>;
  let saved = values();
  // Two tabs editing different fields should not overwrite one another. Keep
  // the original display values (e.g. a public email without 'mailto:') here.
  function changes() {
    return Object.fromEntries(Object.entries(values()).filter(([name, value]) => saved[name] !== value));
  }

  function preview() {
    if (section === 'identity') {
      byId<HTMLImageElement>('avatar-preview-circle').src = avatar();
      byId<HTMLImageElement>('avatar-preview-squircle').src = avatar();
    } else if (section === 'sponsor') {
      for (const field of form.querySelectorAll<HTMLInputElement>('[data-qr-preview]')) {
        const url = sanitizeSiteUrlOrPath(field.value);
        const img = byId<HTMLImageElement>(field.dataset.qrPreview!);
        if (url) img.src = url;
        else img.removeAttribute('src');
        img.hidden = !url;
        (img.nextElementSibling as HTMLElement).hidden = !!url;
      }
    } else if (section === 'home') {
      const data = new FormData(form);
      const copy = form.querySelector('.intro-preview')!;
      ['hero_verb_1', 'hero_italic', 'hero_verb_2'].forEach((name, i) => {
        copy.children[i].textContent = String(data.get(name) || '');
      });
      const accent = input('accent-input').value.toLowerCase();
      for (const swatch of form.querySelectorAll<HTMLButtonElement>('.accent-swatch')) {
        swatch.setAttribute('aria-pressed', String(swatch.dataset.hex === accent));
      }
    } else if (section === 'ai') {
      if (clear.checked) key.value = '';
      key.disabled = keyInfo.dataset.managed === 'true' || clear.checked;
    }
  }

  form.addEventListener('input', () => {
    preview();
    const changedKey = section === 'ai' && (clear.checked || !!key.value);
    setDirty(changedKey || Object.keys(changes()).length > 0);
    error.hidden = true;
  });
  form.addEventListener('reset', (event) => {
    if (form.dataset.uploading) {
      event.preventDefault();
      return;
    }
    setDirty(false);
    error.hidden = true;
    // A native reset event fires before the fields revert. Render the preview
    // after the browser has applied its default action, including on a click.
    requestAnimationFrame(preview);
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (form.inert) return;
    if (form.dataset.uploading) return toast('请等待图片上传完成。', 'info');
    const settings = changes();
    if (section === 'ai') {
      const base = form.elements.namedItem('ai_base_url') as HTMLInputElement;
      if (clear.checked) {
        if (
          !(await confirmAction({
            title: '移除已存密钥？',
            message: '仅移除数据库中的密钥，不影响服务器环境变量。',
            confirmLabel: '移除密钥',
            danger: true,
          }))
        )
          return;
        settings.ai_api_key = '__CLEAR__';
      } else if (key.value.trim()) {
        if (['__KEEP__', '__CLEAR__'].includes(key.value.trim()))
          return toast('请使用有效的服务密钥。', 'error');
        settings.ai_api_key = key.value.trim();
      }
      if (
        base.value !== base.defaultValue &&
        (keyInfo.dataset.managed === 'true' || (!settings.ai_api_key && keyInfo.dataset.kind !== 'empty'))
      ) {
        if (
          !(await confirmAction({
            title: '继续使用现有密钥？',
            message: '请确认新的服务地址可信。之后的请求会将现有密钥发送到此地址。',
            confirmLabel: '确认更换地址',
          }))
        )
          return;
      }
    }
    if (section === 'identity' && 'avatar_url' in settings && !settings.avatar_url.trim()) {
      settings.avatar_url = image.value = avatar();
    }
    if (!Object.keys(settings).length) {
      state.textContent = '没有新的修改';
      return;
    }
    if (
      settings.visit_retention_days &&
      !(await confirmAction({
        title: '更改保留期限？',
        message:
          '现在将清理超过 ' + settings.visit_retention_days + ' 天的访客档案与访问明细。此操作无法撤销。',
        confirmLabel: '保存并清理',
        danger: true,
      }))
    )
      return;
    form.inert = true;
    state.textContent = '正在保存…';
    error.hidden = true;
    try {
      await requestStudio({ action: 'save_settings', settings });
      if (settings.accent_color) document.dispatchEvent(new Event('studio:theme-defaults'));
      // Reset returns to the last successful save, including changes made
      // earlier in this tab, without replacing any other panel's controls.
      if (section === 'ai') {
        key.value = '';
        clear.checked = false;
        if (settings.ai_api_key) {
          const stored = settings.ai_api_key !== '__CLEAR__';
          keyInfo.dataset.kind = stored ? 'encrypted' : 'empty';
          byId('clear-key-label').hidden = byId('key-note').hidden = !stored;
          byId('key-note').textContent = '数据库中有一份加密保存的密钥。';
          if (keyInfo.dataset.managed !== 'true') key.placeholder = stored ? '留空保留已存密钥' : '选填';
        }
      }
      if (settings.avatar_url) byId<HTMLImageElement>('sidebar-avatar-img').src = avatar();
      if (settings.owner_name) {
        document
          .querySelectorAll('[data-owner-name]')
          .forEach((node) => (node.textContent = settings.owner_name.trim()));
      }
      if (settings.brand_title) document.title = '创作台 · ' + settings.brand_title.trim();
      saved = values();
      for (const element of Array.from(form.elements)) {
        if (element instanceof HTMLSelectElement) {
          for (const option of element.options) option.defaultSelected = option.selected;
        } else if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
          if (element.type !== 'password') element.defaultValue = element.value;
        }
      }
      preview();
      setDirty(false);
      state.textContent = '已保存';
      toast('设置已保存');
    } catch (err) {
      setDirty(true);
      error.hidden = false;
      error.textContent = errorText(err);
      toast(errorText(err), 'error');
    } finally {
      form.inert = false;
    }
  });
  preview();
}

export function bindSettings() {
  bindSwitches();
  bindPassword();
  for (const form of document.querySelectorAll<HTMLFormElement>('[data-settings-form]')) bindSection(form);
  byId('reset-default-avatar-btn').addEventListener('click', (event) => {
    const avatar = input('avatar-url-input');
    avatar.value = (event.currentTarget as HTMLElement).dataset.defaultAvatar!;
    avatar.dispatchEvent(new Event('input', { bubbles: true }));
  });
  for (const swatch of document.querySelectorAll<HTMLButtonElement>('.accent-swatch')) {
    swatch.addEventListener('click', () => {
      const accent = input('accent-input');
      accent.value = swatch.dataset.hex!;
      accent.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
}
