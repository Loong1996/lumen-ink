import {
  accepts,
  formats,
  locations,
  newPlacement,
  placementState,
  scopes,
  trustedCode,
  type Format,
  type Placement,
  type PlacementKind,
  type Position,
  type Scope,
} from '../placements';
import { confirmAction, requestStudio, toast } from './api';
import { showEditor } from './navigation';

type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
const dateInput = (t: number) =>
  t ? new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
const message = (err: unknown) => (err instanceof Error ? err.message : '保存失败，请重试。');
const markers: Record<Position, number> = {
  head: 0,
  body_start: 6,
  page_top: 14,
  home_middle: 49,
  home_bottom: 76,
  post_list: 70,
  article_top: 29,
  article_inline: 46,
  article_bottom: 63,
  discussion: 76,
  page_bottom: 83,
  footer: 91,
  body_end: 100,
};

export function bindPlacements() {
  for (const panel of document.querySelectorAll<HTMLElement>('[data-placement-kind]')) bindPanel(panel);
  const platform = document.querySelector<HTMLFormElement>('#platform-settings')!;
  const error = platform.querySelector<HTMLElement>('[role=alert]')!;
  platform.addEventListener('input', () => (platform.dataset.dirty = 'true'));
  platform.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (platform.inert) return;
    const settings = Object.fromEntries(new FormData(platform));
    platform.inert = true;
    error.hidden = true;
    try {
      await requestStudio({ action: 'save_settings', settings });
      delete platform.dataset.dirty;
      toast('平台设置已保存');
    } catch (err) {
      error.hidden = false;
      error.textContent = message(err);
    } finally {
      platform.inert = false;
    }
  });
}

function bindPanel(panel: HTMLElement) {
  const kind = panel.dataset.placementKind as PlacementKind;
  const ad = kind === 'ad';
  const noun = ad ? '广告' : '代码';
  const form = panel.querySelector<HTMLFormElement>('.placement-editor')!;
  const list = panel.querySelector<HTMLElement>('[data-placements]')!;
  const template = panel.querySelector('template')!;
  const rows = JSON.parse(list.dataset.placements!) as Placement[];
  delete list.dataset.placements;
  const state = form.querySelector<HTMLElement>('[role=status]')!;
  const error = form.querySelector<HTMLElement>('[role=alert]')!;
  const search = panel.querySelector<HTMLInputElement>('[type=search]')!;
  const advanced = form.querySelector<HTMLDetailsElement>('.placement-advanced')!;
  const control = (key: string) => form.elements.namedItem(key) as Control;
  const enable = control('enabled') as HTMLInputElement;
  const selected = () => control('format').value as Format;
  let current = newPlacement(kind);
  let busy = false;

  function refresh() {
    const format = selected();
    for (const wrapper of form.querySelectorAll<HTMLElement>('[data-format]')) {
      wrapper.hidden = !wrapper.dataset.format!.split(' ').includes(format);
      for (const el of wrapper.querySelectorAll<Control>('input,textarea,select'))
        el.disabled = wrapper.hidden;
    }
    const position = control('position').value as Position;
    form.querySelector<HTMLElement>('[data-inline-help]')!.hidden = position !== 'article_inline';
    const scope = control('scope') as HTMLSelectElement;
    for (const opt of scope.options) opt.disabled = !accepts(position, opt.value as Scope);
    if (scope.selectedOptions[0]?.disabled) scope.value = 'all';
    form.querySelector<HTMLElement>('.map-marker')!.style.top = markers[position] + '%';
    if (ad) {
      control('advertiser').required = control('evidence').required = enable.checked;
      const google = format === 'adsense';
      control('unit').setAttribute('placeholder', google ? '纯数字广告单元 ID' : 'u 开头的广告位 ID');
      form.querySelector('[data-provider-help]')!.textContent = google
        ? '请先保存平台设置中的发布商 ID。使用响应式展示广告。'
        : '使用 PC / WAP 异步投放，填入平台分配的 u 开头广告位编号。';
      const preview = form.querySelector('.ops-ad-preview')!;
      preview.querySelector('strong')!.textContent = control('title').value || '这里显示广告标题';
      preview.querySelector('span small')!.textContent = control('summary').value;
      const img = preview.querySelector('img')!;
      const url = control('image').value.trim();
      img.hidden = !/^\/(?!\/)[^?#\s\\]+\.(?:gif|webp|png|jpe?g|avif)$/i.test(url);
      if (img.hidden) img.removeAttribute('src');
      else if (img.getAttribute('src') !== url) img.src = url;
    } else {
      const raw = trustedCode(format);
      const secret = form.querySelector<HTMLElement>('[data-secret]')!;
      secret.hidden = !(raw && enable.checked);
      const password = control('password');
      password.disabled = secret.hidden;
      password.required = !secret.hidden;
      if (secret.hidden) password.value = '';
      control('notice').required = raw && enable.checked;
      form.querySelector('[data-code-help]')!.textContent =
        format === 'html'
          ? position === 'head'
            ? '只接受站点验证、主题色和关键词的 meta 标签。'
            : '保存时过滤脚本、事件、样式和外部图片。需要完整标签请选原始 HTML + JS。'
          : format === 'js'
            ? '直接输入脚本正文。选择统计分析后可监听 lumen:event，点击「填入示例」查看。'
            : '粘贴可信的完整嵌入代码。外部脚本另填下方来源。';
    }
    form.querySelector('[type=submit]')!.textContent = enable.checked ? '保存并启用' : '保存为停用';
  }

  function render() {
    const fragment = document.createDocumentFragment();
    const query = search.value.trim().toLowerCase();
    for (const row of rows) {
      const label = [formats[row.format], locations[row.position]].join(' · ');
      if (
        !['#' + row.id, row.name, label, scopes[row.scope], row.path].join(' ').toLowerCase().includes(query)
      )
        continue;
      const el = template.content.firstElementChild!.cloneNode(true) as HTMLElement;
      el.dataset.id = String(row.id);
      el.classList.toggle('is-editing', row.id === current.id);
      el.querySelector('h3')!.textContent = row.name;
      el.querySelector('.status-label')!.textContent = placementState(row);
      el.querySelector('p')!.textContent = label;
      const date = (t: number) => new Date(t).toLocaleString('zh-CN', { hour12: false });
      el.querySelector('small')!.textContent = [
        '#' + row.id,
        row.path || scopes[row.scope],
        row.starts ? '开始 ' + date(row.starts) : '',
        row.ends ? '结束 ' + date(row.ends) : '',
      ]
        .filter(Boolean)
        .join(' · ');
      el.querySelector<HTMLElement>('[data-pause]')!.hidden = !row.enabled;
      fragment.append(el);
    }
    const empty = panel.querySelector<HTMLElement>('.list-empty')!;
    empty.hidden = fragment.childElementCount !== 0;
    empty.textContent = rows.length ? '没有匹配结果。' : '还没有' + noun + '，填好后可先保存为停用。';
    panel.querySelector('[data-total]')!.textContent = String(rows.length);
    list.replaceChildren(fragment);
  }

  function fill(row: Placement) {
    current = row;
    form.dataset.editorSession = String(Number(form.dataset.editorSession) + 1);
    for (const [key, value] of Object.entries(row)) {
      const el = control(key);
      if (!el) continue;
      if (key === 'enabled') enable.checked = !!value;
      else if (key === 'starts' || key === 'ends') el.value = dateInput(Number(value));
      else el.value = String(value);
    }
    advanced.open = !!(row.path || row.starts || row.ends || row.priority !== 10);
    delete form.dataset.dirty;
    error.hidden = true;
    state.textContent = '';
    if (!ad) control('password').value = '';
    form.querySelector('[data-editor-title]')!.textContent = (row.id ? '编辑' : '新建') + noun;
    refresh();
    render();
  }
  function editable() {
    if (busy || form.dataset.uploading) {
      toast('请等待当前操作完成。', 'info');
      return false;
    }
    return true;
  }
  async function replace(row: Placement) {
    if (!editable()) return;
    if (
      form.dataset.dirty &&
      !(await confirmAction({
        title: '放弃未保存的修改？',
        message: '当前' + noun + '的编辑内容尚未保存。',
        confirmLabel: '放弃修改',
        danger: true,
      }))
    )
      return;
    if (!editable()) return;
    fill(row);
    showEditor();
    if (!matchMedia('(pointer:coarse)').matches) control('name').focus({ preventScroll: true });
  }
  form.addEventListener('input', (e) => {
    if (e.target === control('format') && !ad && trustedCode(selected()))
      control('purpose').value = 'analytics';
    form.dataset.dirty = 'true';
    error.hidden = true;
    state.textContent = '尚未保存';
    refresh();
  });
  form.addEventListener(
    'invalid',
    (e) => {
      if (advanced.contains(e.target as Node)) advanced.open = true;
    },
    true
  );
  form.querySelector('[data-reset]')!.addEventListener('click', () => {
    if (editable()) fill(current);
  });
  for (const btn of panel.querySelectorAll('[data-new]'))
    btn.addEventListener('click', () => void replace(newPlacement(kind)));
  form.querySelector('[data-example]')?.addEventListener('click', async () => {
    if (
      control('code').value &&
      !(await confirmAction({
        title: '替换当前代码？',
        message: '仅替换编辑区里的代码内容，不会立即发布。',
        confirmLabel: '填入示例',
      }))
    )
      return;
    control('code').value =
      selected() === 'js'
        ? "document.addEventListener('lumen:event', ({ detail }) => {\n  console.info('Lumen', detail);\n});"
        : selected() === 'embed'
          ? '<script>document.documentElement.dataset.example = "ready";</script>'
          : control('position').value === 'head'
            ? '<meta name="baidu-site-verification" content="请替换为验证值">'
            : '<p>欢迎阅读。<a href="/about" data-lumen-track="about_link">了解本站</a></p>';
    control('code').dispatchEvent(new Event('input', { bubbles: true }));
    control('code').focus();
  });
  search.addEventListener('input', render);
  list.addEventListener('click', async (event) => {
    const btn = (event.target as Element).closest<HTMLButtonElement>('button');
    if (!btn || !editable()) return;
    const id = Number(btn.closest<HTMLElement>('[data-id]')?.dataset.id);
    const row = rows.find((r) => r.id === id);
    if (!row) return;
    if (btn.hasAttribute('data-edit')) return replace(row);
    const remove = btn.hasAttribute('data-delete');
    if (
      !(await confirmAction({
        title: (remove ? '删除' : '停用') + '「' + row.name + '」？',
        message:
          (remove ? '将删除这条配置。' : '新打开的页面将不再加载此项。') +
          (ad ? '广告档案将继续保留。' : '') +
          (row.id === current.id && form.dataset.dirty ? '当前未保存的修改也将丢失。' : ''),
        confirmLabel: remove ? '删除' : '停用',
        danger: remove,
      }))
    )
      return;
    if (!editable()) return;
    busy = form.inert = list.inert = true;
    try {
      const result = await requestStudio({
        action: remove ? 'delete_placement' : 'pause_placement',
        id,
        kind,
        revision: row.revision,
      });
      if (remove) rows.splice(rows.indexOf(row), 1);
      else rows[rows.indexOf(row)] = result.entry as Placement;
      if (current.id === id) fill(remove ? newPlacement(kind) : (result.entry as Placement));
      else render();
      toast(remove ? '已删除' : '已停用');
    } catch (err) {
      toast(message(err), 'error');
    } finally {
      busy = form.inert = list.inert = false;
    }
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!editable()) return;
    const data = Object.fromEntries(new FormData(form));
    const payload = {
      ...data,
      action: 'save_placement',
      id: current.id,
      kind,
      revision: current.revision,
      enabled: enable.checked,
      starts: data.starts ? new Date(String(data.starts)).getTime() : 0,
      ends: data.ends ? new Date(String(data.ends)).getTime() : 0,
    };
    error.hidden = true;
    busy = form.inert = list.inert = true;
    state.textContent = '正在保存…';
    try {
      const result = await requestStudio(payload);
      const row = result.entry as Placement;
      if (current.id) rows[rows.findIndex((r) => r.id === current.id)] = row;
      else rows.unshift(row);
      search.value = '';
      fill(row);
      state.textContent = '已保存';
      toast(noun + '已保存 · ' + placementState(row));
    } catch (err) {
      state.textContent = '尚未保存';
      error.hidden = false;
      error.textContent = message(err);
      toast(message(err), 'error');
    } finally {
      if (!ad) control('password').value = '';
      busy = form.inert = list.inert = false;
    }
  });
  fill(current);
}
