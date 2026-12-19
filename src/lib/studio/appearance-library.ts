import type { ThemeItem, ThemeState } from '../themes/types';

export type ThemeAction =
  | 'activate'
  | 'restore'
  | 'reset'
  | 'rollback'
  | 'uninstall'
  | 'preview'
  | 'save'
  | 'import'
  | 'install'
  | 'update';
export type UiAction = ThemeAction | 'previous' | 'edit' | 'reload';
const sources = { builtin: '内置主题', package: '主题包', developer: '开发者主题' };
const engines = { lumen: '晴空', washi: '宣纸', ink: '烟岚渡', folio: '山间集', minimal: '简素' };

export function bindAppearanceLibrary(panel: HTMLElement, run: (action: UiAction, id?: string) => void) {
  const template = panel.querySelector<HTMLTemplateElement>('#appearance-card')!;
  const active = panel.querySelector<HTMLElement>('#appearance-current')!;
  const list = panel.querySelector<HTMLElement>('#appearance-themes')!;
  const search = panel.querySelector<HTMLInputElement>('#appearance-search')!;
  const filter = panel.querySelector<HTMLSelectElement>('#appearance-source')!;
  const previous = panel.querySelector<HTMLButtonElement>('[data-theme-action=previous]')!;
  const restore = panel.querySelector<HTMLButtonElement>('[data-theme-action=restore]')!;
  const cards = new Map<string, HTMLElement>();

  function filterList() {
    const query = search.value.trim().toLowerCase();
    let matches = 0;
    for (const row of list.querySelectorAll<HTMLElement>('[data-theme-id]')) {
      row.hidden = !!(
        (filter.value && row.dataset.source !== filter.value) ||
        (query && !row.dataset.search?.includes(query))
      );
      if (!row.hidden) matches++;
    }
    panel.querySelector('#appearance-count')!.textContent = String(matches);
    panel.querySelector<HTMLElement>('#appearance-empty')!.hidden = matches > 0;
  }
  search.addEventListener('input', filterList);
  filter.addEventListener('change', filterList);
  panel.addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button[data-theme-action]');
    if (button)
      run(
        button.dataset.themeAction as UiAction,
        button.closest<HTMLElement>('[data-theme-id]')?.dataset.themeId
      );
  });

  function render(state: ThemeState, drafts: Map<string, unknown>, reveal?: string) {
    cards.clear();
    active.replaceChildren();
    list.replaceChildren();
    for (const item of state.themes) {
      const current = item.id === state.active;
      const el = template.content.firstElementChild!.cloneNode(true) as HTMLElement;
      const get = (selector: string) => el.querySelector<HTMLElement>(selector)!;
      const action = (name: UiAction) =>
        el.querySelector<HTMLButtonElement>('[data-theme-action="' + name + '"]')!;
      const title = get('[data-title]');
      title.textContent = item.name;
      title.id = 'appearance-card-' + item.id;
      el.setAttribute('aria-labelledby', title.id);
      for (const control of el.querySelectorAll('button,a,summary'))
        control.setAttribute('aria-describedby', title.id);
      el.dataset.themeId = item.id;
      el.dataset.source = item.source;
      el.dataset.search = [item.name, item.id, item.author, item.description].join(' ').toLowerCase();
      get('[data-current]').hidden = !current;
      if (current && state.forcedDefault) get('[data-current]').textContent = '已选主题';
      get('[data-unsaved]').hidden = !drafts.has(item.id);
      get('[data-source]').textContent = sources[item.source];
      get('[data-version]').textContent = item.version;
      get('[data-author]').textContent = item.author;
      get('[data-description]').textContent = item.description || engines[item.engine] + '模板';
      if (item.description.length > 45) {
        get('[data-full-description]').textContent = item.description;
        get('[data-full-description]').hidden = false;
      }
      get('[data-id]').textContent = item.id + ' · ' + engines[item.engine] + '模板';
      get('.appearance-unavailable').hidden = item.available;
      get('[data-package]').hidden = item.source !== 'package';
      get('[data-local-help]').hidden = item.source !== 'developer';
      get('[data-current-help]').hidden = !current;
      get('[data-settings-export]').setAttribute(
        'href',
        '/api/themes?download=settings&id=' + encodeURIComponent(item.id)
      );
      get('[data-zip-export]').setAttribute(
        'href',
        '/api/themes?download=zip&id=' + encodeURIComponent(item.id)
      );
      action('activate').hidden = current || !item.available;
      action('edit').classList.toggle('primary', current);
      if (current) action('edit').textContent = '自定义外观';
      action('preview').disabled = state.forcedDefault;
      action('rollback').hidden = !item.canRollback;
      action('uninstall').hidden = current;
      if (!item.available) {
        for (const btn of el.querySelectorAll<HTMLElement>('button, a')) {
          if (btn.dataset.themeAction !== 'uninstall') btn.hidden = true;
        }
        get('.appearance-manage').hidden = item.source !== 'package';
        get('[data-export-help]').hidden = true;
      }
      const fallback = get('.appearance-fallback');
      fallback.querySelector('strong')!.textContent = item.options.heroTitle || item.name;
      fallback.querySelector('span')!.textContent =
        item.options.heroSubtitle || item.description || item.author;
      fallback.style.setProperty('--paper', item.options.background);
      fallback.style.setProperty('--accent', item.options.accent);
      fallback.dataset.font = item.options.font;
      const image = el.querySelector('img')!;
      if (item.preview && /^\/(?:themes|theme-assets)\//.test(item.preview)) {
        if (current || item.source === 'builtin') image.loading = 'eager';
        image.addEventListener('load', () => {
          fallback.hidden = true;
        });
        image.addEventListener('error', () => {
          image.hidden = true;
        });
        image.hidden = false;
        image.src = item.preview;
      }
      cards.set(item.id, el);
      (current ? active : list).append(el);
    }
    const earlier = state.themes.find((t) => t.id === state.previous && t.available);
    previous.hidden = !earlier;
    if (earlier) previous.querySelector('span')!.textContent = '切回「' + earlier.name + '」';
    restore.hidden = state.active === state.defaultId;
    if (reveal) {
      search.value = '';
      filter.value = '';
    }
    filterList();
    const target = reveal && cards.get(reveal);
    if (target && !panel.hidden && panel.dataset.section === 'library') {
      target.dataset.recent = 'true';
      requestAnimationFrame(() => {
        if (!target.isConnected || !target.offsetWidth) return;
        target.scrollIntoView({ block: 'nearest', behavior: 'instant' });
        const heading = target.querySelector('h3')!;
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      });
      window.setTimeout(() => {
        delete target.dataset.recent;
      }, 3000);
    }
  }

  function mark(id: string, dirty: boolean) {
    const badge = cards.get(id)?.querySelector<HTMLElement>('[data-unsaved]');
    if (badge) badge.hidden = !dirty;
  }

  return { render, mark };
}

export type FileAction = 'install' | 'update' | 'import';

export function bindAppearanceFiles(
  panel: HTMLElement,
  submit: (action: FileAction, item: ThemeItem | undefined, file: File) => Promise<void>
) {
  const dialog = panel.querySelector<HTMLDialogElement>('#appearance-file-dialog')!;
  const form = panel.querySelector<HTMLFormElement>('#appearance-file-form')!;
  const picker = form.querySelector<HTMLInputElement>('input[type=file]')!;
  const zone = form.querySelector<HTMLElement>('.appearance-file-box')!;
  const warning = form.querySelector<HTMLElement>('#appearance-file-warning')!;
  const submitButton = form.querySelector<HTMLButtonElement>('[type=submit]')!;
  const problem = form.querySelector<HTMLElement>('[role=alert]')!;
  let operation: FileAction = 'install';
  let target: ThemeItem | undefined;

  function open(action: FileAction, theme: ThemeItem | undefined, active: boolean, dirty: boolean) {
    operation = action;
    target = theme;
    const json = action === 'import';
    form.reset();
    problem.hidden = true;
    picker.accept = json ? '.json,application/json' : '.zip,application/zip';
    form.querySelector('#appearance-file-title')!.textContent = json
      ? '导入「' + theme!.name + '」的设置'
      : action === 'update'
        ? '更新「' + theme!.name + '」'
        : '安装主题';
    form.querySelector('#appearance-file-description')!.textContent = json
      ? '请选择从同一主题导出的 JSON 文件。导入会替换已保存的设置。'
      : action === 'update'
        ? '当前版本 ' + theme!.version + '。请上传同一主题 ID 的更高版本。可回退至更新前的版本和设置。'
        : '安装后可先预览再启用，当前主题会继续使用。';
    form.querySelector('#appearance-file-label')!.textContent = json ? '选择设置文件' : '选择 ZIP 主题包';
    form.querySelector('#appearance-file-help')!.textContent = json
      ? '主题 ID 为 ' + theme!.id + '，文件不超过 96 KiB。'
      : '可拖入单个 ZIP 文件，最大 8 MiB。只安装来源可信的主题包。';
    submitButton.textContent = json ? '导入并替换' : action === 'update' ? '确认更新' : '确认安装';
    warning.hidden = !active && !dirty;
    warning.textContent = [
      active && '此主题已启用，更改将立即影响前台。',
      dirty && '此主题未保存的修改将被替换。',
    ]
      .filter(Boolean)
      .join('');
    dialog.showModal();
  }
  function fail(message: string) {
    problem.hidden = false;
    problem.textContent = message;
  }
  picker.addEventListener('change', () => {
    problem.hidden = true;
  });
  zone.addEventListener('dragover', (event) => {
    event.preventDefault();
    zone.dataset.hover = 'true';
  });
  zone.addEventListener('dragleave', () => {
    delete zone.dataset.hover;
  });
  zone.addEventListener('drop', (event) => {
    event.preventDefault();
    delete zone.dataset.hover;
    if (form.inert) return;
    const files = event.dataTransfer?.files;
    if (files?.length !== 1) {
      picker.value = '';
      fail('请每次选择一个文件。');
      return;
    }
    picker.files = files;
    problem.hidden = true;
  });
  form.querySelector('#appearance-cancel')!.addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', (event) => {
    if (form.inert) event.preventDefault();
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (form.inert) return;
    const file = picker.files?.[0];
    if (!file) return fail('请选择文件。');
    const json = operation === 'import';
    if (!file.name.toLowerCase().endsWith(json ? '.json' : '.zip'))
      return fail(json ? '请选择 JSON 设置文件。' : '请选择 ZIP 主题包。');
    if (!file.size || file.size > (json ? 96 * 1024 : 8 * 1024 * 1024))
      return fail(json ? '设置文件不能为空或超过 96 KiB。' : '主题包不能为空或超过 8 MiB。');
    form.inert = true;
    problem.hidden = true;
    const label = submitButton.textContent;
    submitButton.textContent = '正在检查…';
    try {
      await submit(operation, target, file);
      dialog.close();
    } catch (err) {
      fail(err instanceof Error ? err.message : '上传失败，请重试。');
    } finally {
      submitButton.textContent = label;
      form.inert = false;
    }
  });
  return open;
}
