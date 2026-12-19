import type { ThemeItem, ThemeOptions, ThemeState } from '../themes/types';
import { confirmAction, toast } from './api';
import { bindAppearanceEditor } from './appearance-editor';
import {
  bindAppearanceFiles,
  bindAppearanceLibrary,
  type UiAction,
  type ThemeAction,
} from './appearance-library';

type Reply = { ok: true; state: ThemeState; previewUrl?: string; installed?: string };
type Request = { action: ThemeAction; id?: string; revision: number; options?: ThemeOptions };
const reason = (error: unknown) => (error instanceof Error ? error.message : '操作失败，请重试。');
class ThemeRequestError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

async function request(body?: Request | FormData): Promise<Reply> {
  const data = body instanceof FormData;
  let response: Response;
  try {
    response = await fetch('/api/themes', {
      method: body ? 'POST' : 'GET',
      headers: !body || data ? {} : { 'Content-Type': 'application/json' },
      body: body ? (data ? body : JSON.stringify(body)) : undefined,
      cache: 'no-store',
    });
  } catch {
    throw new Error('连接失败。请检查网络后重试。');
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.ok || !result.state)
    throw new ThemeRequestError(result?.error || '系统没有返回主题信息，请重新读取。', response.status);
  return result;
}

async function readOptions(file: File, id: string): Promise<ThemeOptions> {
  const json = await file.text();
  let data;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error('文件不是有效的 JSON。请重新导出设置。');
  }
  if (
    data?.themeApi !== 1 ||
    !data.options ||
    typeof data.options !== 'object' ||
    Array.isArray(data.options)
  ) {
    throw new Error('请选择从外观管理导出的设置文件。');
  }
  if (data.id !== id) throw new Error('主题 ID 不匹配，请选择 ' + id + ' 的设置文件。');
  return data.options;
}

function downloadDraft(id: string, options: ThemeOptions) {
  const blob = new Blob([JSON.stringify({ themeApi: 1, id, options }, null, 2) + '\n'], {
    type: 'application/json',
  });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = id + '-draft.json';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

export function bindAppearance(panel: HTMLElement) {
  const byId = <T extends HTMLElement = HTMLElement>(id: string) => panel.querySelector<T>('#' + id)!;
  const loading = panel.querySelector<HTMLElement>('[data-appearance-loading]')!;
  const install = byId<HTMLButtonElement>('appearance-install');
  const failure = byId('appearance-error');
  const safety = byId('appearance-safety');
  const form = byId<HTMLFormElement>('appearance-editor');
  const selected = byId<HTMLSelectElement>('appearance-target');
  const stateLabel = form.querySelector<HTMLElement>('[role=status]')!;
  const save = byId<HTMLButtonElement>('appearance-save');
  const revert = byId<HTMLButtonElement>('appearance-revert');
  const activate = byId<HTMLButtonElement>('appearance-activate');
  const localExport = byId<HTMLButtonElement>('appearance-local-export');
  const preview = byId('appearance-preview-link');
  const saveError = byId('appearance-save-error');
  const drafts = new Map<string, ThemeOptions>();
  let state: ThemeState;
  let current: ThemeItem;
  let busy = false;
  let defaultsChanged = false;

  const find = (id: string) => state.themes.find((item) => item.id === id);
  const navigate = (section: string) =>
    panel.dispatchEvent(new CustomEvent('studio:appearance-section', { detail: section }));
  const library = bindAppearanceLibrary(panel, run);
  const editor = bindAppearanceEditor(
    form,
    (options) => {
      if (JSON.stringify(options) === JSON.stringify(current.options)) drafts.delete(current.id);
      else drafts.set(current.id, options);
      saveError.hidden = true;
      preview.hidden = true;
      library.mark(current.id, drafts.has(current.id));
      updateStatus();
    },
    navigate
  );

  function showSection() {
    const chapter = panel.dataset.section;
    const editing = ['design', 'layout', 'menu', 'css'].includes(chapter || '');
    form.hidden = !state || !editing;
    for (const part of panel.querySelectorAll<HTMLElement>('[data-appearance-page]')) {
      part.hidden = part.dataset.appearancePage !== chapter || (!state && chapter !== 'developer');
    }
  }

  function updateStatus(saved = false) {
    const dirty = drafts.has(current.id);
    if (drafts.size) form.dataset.dirty = 'true';
    else delete form.dataset.dirty;
    save.disabled = revert.disabled = !dirty;
    activate.hidden = dirty || state.active === current.id;
    revert.hidden = !activate.hidden;
    localExport.hidden = !dirty;
    for (const option of selected.options) {
      const theme = find(option.value)!;
      const active = theme.id === state.active;
      option.textContent =
        theme.name + (active ? '（当前）' : '') + (drafts.has(theme.id) ? ' · 未保存' : '');
    }
    const live = state.active === current.id && !state.forcedDefault;
    if (dirty) stateLabel.textContent = live ? '保存后立即更新前台' : '有未保存的修改';
    else if (saved) stateLabel.textContent = '设置已保存';
    else stateLabel.textContent = live ? '当前主题' : '单独保存，不会切换主题';
  }

  function select(item: ThemeItem) {
    current = item;
    selected.value = item.id;
    byId<HTMLAnchorElement>('appearance-settings-export').href =
      '/api/themes?download=settings&id=' + encodeURIComponent(item.id);
    editor.load(item, drafts.get(item.id) || item.options);
    saveError.hidden = true;
    updateStatus();
  }

  function render(next: ThemeState, target: string, reveal?: string) {
    state = next;
    install.disabled = false;
    failure.hidden = preview.hidden = true;
    loading.hidden = true;
    safety.hidden = !(state.forcedDefault || state.paperOnly);
    safety.textContent = state.forcedDefault
      ? '服务器已开启安全模式。前台固定使用默认主题，暂不支持预览。已选主题和自定义设置会在关闭 LUMEN_SAFE_THEME 后恢复。'
      : '当前是纯宣纸构建，可以安装主题包，但无法启用需要三维场景的主题。';
    form.querySelector<HTMLButtonElement>('[data-theme-action=preview]')!.disabled = state.forcedDefault;
    const available = state.themes.filter((item) => item.available);
    const choice = available.find((item) => item.id === target) || find(state.active)!;
    selected.replaceChildren(...available.map((item) => new Option(item.name, item.id)));
    select(choice);
    showSection();
    library.render(state, drafts, reveal);
  }

  async function locked(task: () => Promise<void>) {
    if (busy) return;
    busy = true;
    const active = document.activeElement;
    panel.inert = true;
    panel.setAttribute('aria-busy', 'true');
    try {
      await task();
    } finally {
      panel.removeAttribute('aria-busy');
      panel.inert = busy = false;
      if (document.activeElement === document.body && active instanceof HTMLElement && active.offsetWidth) {
        active.focus({ preventScroll: true });
      }
      if (defaultsChanged && !panel.hidden) void syncDefaults();
    }
  }

  function displayError(error: unknown) {
    const message = reason(error);
    const inputError = !form.hidden && error instanceof ThemeRequestError && error.status === 400;
    failure.hidden = inputError;
    saveError.hidden = !inputError;
    if (inputError) {
      saveError.textContent = message;
      if (/CSS|样式|选择器/.test(message) && panel.dataset.section !== 'css') navigate('css');
    } else failure.querySelector('span')!.textContent = message;
    toast(message, 'error');
  }

  async function reload() {
    if (busy) return;
    if (
      drafts.size &&
      !(await confirmAction({
        title: '重新读取主题库？',
        message:
          '这会放弃 ' +
          drafts.size +
          ' 个主题未保存的修改。需要保留时，先在对应主题的「导入、导出和重置」中导出修改。',
        confirmLabel: '放弃并读取',
        danger: true,
      }))
    )
      return;
    await locked(async () => {
      loading.hidden = false;
      try {
        const result = await request();
        drafts.clear();
        render(result.state, current?.id || result.state.active);
      } catch (error) {
        displayError(error);
      } finally {
        loading.hidden = true;
      }
    });
  }

  // The legacy Home settings page can change the default accent independently.
  // Rebase only inherited colors. Never silently merge another tab's edits or
  // a different package version into this tab's unsaved theme configuration.
  async function syncDefaults() {
    if (!defaultsChanged || busy || panel.hidden) return;
    defaultsChanged = false;
    await locked(async () => {
      try {
        const { state: next } = await request();
        const pending = new Map<string, ThemeOptions>();
        for (const [id, options] of drafts) {
          const before = find(id)!;
          const fresh = next.themes.find((theme) => theme.id === id && theme.available);
          if (
            !fresh ||
            before.version !== fresh.version ||
            JSON.stringify({
              ...before.options,
              accent: fresh.options.accent,
              darkAccent: fresh.options.darkAccent,
            }) !== JSON.stringify(fresh.options) ||
            (['accent', 'darkAccent'] as const).some(
              (key) =>
                before.options[key] !== fresh.options[key] &&
                (before.options[key] !== before.defaults[key] || fresh.options[key] !== fresh.defaults[key])
            )
          ) {
            throw new Error('站点主题色已变化，其他窗口也修改了外观。请先导出本页修改，再重新读取主题库。');
          }
          const value = { ...options };
          for (const key of ['accent', 'darkAccent'] as const) {
            if (options[key] === before.options[key]) value[key] = fresh.options[key];
          }
          if (JSON.stringify(value) !== JSON.stringify(fresh.options)) pending.set(id, value);
        }
        drafts.clear();
        for (const [id, options] of pending) drafts.set(id, options);
        render(next, current?.id || next.active);
        if (drafts.size) toast('已同步站点主题色，并保留未保存的主题修改。', 'info');
      } catch (error) {
        displayError(error);
      }
    });
  }

  const openUpload = bindAppearanceFiles(panel, async (action, item, file) => {
    await locked(async () => {
      let body: Request | FormData;
      if (action === 'import') {
        body = { action, id: item!.id, revision: state.revision, options: await readOptions(file, item!.id) };
      } else {
        body = new FormData();
        body.set('action', action);
        body.set('revision', String(state.revision));
        body.set('file', file);
        if (item) body.set('id', item.id);
      }
      const result = await request(body);
      const id = result.installed || item?.id || result.state.active;
      drafts.delete(id);
      if (action === 'install') navigate('library');
      render(result.state, id, id);
      toast(
        action === 'install'
          ? '主题已安装，当前主题保持不变。'
          : action === 'update'
            ? '主题已更新。'
            : '设置已导入。'
      );
    });
  });

  async function actualPreview(item: ThemeItem) {
    // Open synchronously, then detach the new page from Studio before navigating.
    // Browsers blocking popups can use the short-lived fallback link.
    const popup = window.open('about:blank', '_blank');
    if (popup) {
      popup.opener = null;
      popup.document.title = '正在准备主题预览';
      popup.document.body.textContent = '正在准备主题预览…';
    }
    try {
      const result = await request({
        action: 'preview',
        id: item.id,
        revision: state.revision,
        options: editor.read(),
      });
      const url = new URL(result.previewUrl || '', location.origin);
      if (url.origin !== location.origin || url.pathname !== '/' || !url.searchParams.get('themePreview'))
        throw new Error('未能生成预览链接。');
      preview.querySelector('a')!.href = url.href;
      preview.hidden = false;
      failure.hidden = saveError.hidden = true;
      if (popup && !popup.closed) popup.location.replace(url.href);
      else preview.scrollIntoView({ block: 'nearest' });
    } catch (error) {
      popup?.close();
      throw error;
    }
  }

  async function run(action: UiAction, id?: string) {
    if (!state || busy) return;
    if (action === 'reload') return reload();
    const target =
      action === 'previous' ? state.previous : action === 'restore' ? state.defaultId : id || current.id;
    const item = target && find(target);
    if (!item) return;
    if (action === 'edit') {
      select(item);
      navigate('design');
      return;
    }
    if (action === 'update' || action === 'import') {
      openUpload(action, item, state.active === item.id && !state.forcedDefault, drafts.has(item.id));
      return;
    }
    if (action === 'preview') {
      if (state.forcedDefault || !item.available) return;
      if (item.id !== current.id) select(item);
      if (!editor.validate()) return;
      try {
        await locked(() => actualPreview(item));
      } catch (error) {
        displayError(error);
      }
      return;
    }
    if (action === 'install' || action === 'save') return;
    const task = action === 'previous' ? 'activate' : action;
    const prompts = {
      activate: [
        '启用「' + item.name + '」？',
        '将切换前台主题。每个主题的设置分别保留。',
        '启用主题',
        '已切换到「' + item.name + '」',
      ],
      restore: [
        '恢复默认主题？',
        '将切换到「' + item.name + '」。已安装的主题包和各主题设置都会保留。',
        '恢复默认主题',
        '已恢复默认主题',
      ],
      reset: [
        '重置「' + item.name + '」的设置？',
        '配色、布局、菜单和 CSS 将还原为此主题的默认值。',
        '重置设置',
        '已重置主题设置',
      ],
      rollback: [
        '回退「' + item.name + '」？',
        '将恢复更新前的主题包和当时保存的设置。当前版本及更新后的设置会被替换。',
        '回退版本',
        '已回退到上一版本',
      ],
      uninstall: [
        '卸载「' + item.name + '」？',
        '主题包、历史版本和主题设置都会删除。站点内容保持不变。需要留档时，请先导出。',
        '卸载主题',
        '主题已卸载',
      ],
    };
    const [title, text, confirmLabel, done] = prompts[task];
    const destructive = ['reset', 'uninstall', 'rollback'].includes(task);
    const draftNotice = drafts.has(item.id)
      ? destructive
        ? '此主题未保存的修改也会清除。'
        : '未提交的修改仍保留在编辑区。'
      : '';
    if (!(await confirmAction({ title, message: text + draftNotice, confirmLabel, danger: destructive })))
      return;
    try {
      await locked(async () => {
        const result = await request({ action: task, id: item.id, revision: state.revision });
        if (destructive) drafts.delete(item.id);
        const focus = task === 'uninstall' ? result.state.active : item.id;
        render(result.state, focus, task === 'uninstall' ? undefined : focus);
        toast(done);
      });
    } catch (error) {
      displayError(error);
    }
  }

  selected.addEventListener('change', () => select(find(selected.value)!));
  form.addEventListener('reset', (event) => {
    event.preventDefault();
    if (!current || busy) return;
    drafts.delete(current.id);
    library.mark(current.id, false);
    select(current);
    preview.hidden = failure.hidden = true;
    toast('已撤销当前主题未保存的修改。');
  });
  form.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      if (!save.disabled && !event.repeat) form.requestSubmit(save);
    } else if (event.key === 'Enter' && event.target instanceof HTMLInputElement) event.preventDefault();
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy || !current || save.disabled || !editor.validate()) return;
    try {
      await locked(async () => {
        save.textContent = '保存中…';
        const result = await request({
          action: 'save',
          id: current.id,
          revision: state.revision,
          options: editor.read(),
        });
        drafts.delete(current.id);
        render(result.state, current.id);
        updateStatus(true);
        toast('「' + current.name + '」的外观设置已保存。');
      });
    } catch (error) {
      displayError(error);
    } finally {
      save.textContent = '保存设置';
    }
  });
  localExport.addEventListener('click', () => {
    if (editor.validate()) downloadDraft(current.id, editor.read());
  });
  install.addEventListener('click', () => openUpload('install', undefined, false, false));
  byId('appearance-reload').addEventListener('click', reload);
  for (const button of panel.querySelectorAll<HTMLButtonElement>('[data-copy-example]'))
    button.addEventListener('click', async () => {
      const code = byId(button.dataset.copyExample!);
      try {
        await navigator.clipboard.writeText(code.textContent || '');
        toast('命令已复制。');
      } catch {
        const range = document.createRange();
        range.selectNodeContents(code);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
        toast('命令已选中，请用系统复制快捷键。', 'info');
      }
    });
  document.addEventListener('studio:theme-defaults', () => {
    defaultsChanged = true;
    void syncDefaults();
  });
  panel.addEventListener('studio:appearance', () => {
    showSection();
    void syncDefaults();
  });
  showSection();
  void reload();
}
