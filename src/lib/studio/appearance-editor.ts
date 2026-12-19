import { assetUrl } from '../themes/links';
import type { MenuLink, ThemeBlock, ThemeItem, ThemeOptions } from '../themes/types';
import { toast } from './api';

type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
const hex = /^#[0-9a-f]{6}$/i;
const palette = ['accent', 'darkAccent', 'background', 'darkBackground'] as const;
const sizes = ['width', 'radius', 'postLimit'] as const;
const rows = (list: HTMLElement) => Array.from(list.querySelectorAll<HTMLLIElement>(':scope > li'));
const checkbox = (row: HTMLElement) => row.querySelector<HTMLInputElement>('[type=checkbox]')!;
const linkLabel = (row: HTMLElement) => row.querySelector<HTMLInputElement>('[data-label]')!;
const linkHref = (row: HTMLElement) => row.querySelector<HTMLInputElement>('[data-href]')!;

function checkLink(value: string, seen: Set<string>) {
  if (!/^(?:\/(?!\/)|https:\/\/)/.test(value) || /[\\\s]/.test(value))
    return '请输入站内路径或完整的 HTTPS 地址。';
  try {
    const url = new URL(value, 'https://lumen.invalid');
    if (url.username || url.password) return '链接中不能含账号或密码。';
    if (seen.has(url.href)) return '此地址已添加，请换一个地址。';
    seen.add(url.href);
    return '';
  } catch {
    return '链接地址无效。';
  }
}

// This is deliberately a typesetting sample. No package HTML, scripts or
// user-supplied CSS are ever injected into Studio. Full previews use a new tab.
function bindSample(form: HTMLFormElement) {
  const paper = form.querySelector<HTMLElement>('#appearance-paper')!;
  const item = (key: string) => paper.querySelector<HTMLElement>('[data-sample="' + key + '"]')!;
  const body = item('body');
  const image = item('intro').querySelector('img')!;
  const modes = form.querySelectorAll<HTMLButtonElement>('[data-live-mode]');
  let dark = document.documentElement.dataset.theme === 'dark';
  let selected: ThemeItem;
  let sample: ThemeOptions;

  function draw() {
    if (!selected) return;
    for (const button of modes)
      button.setAttribute('aria-pressed', String(button.dataset.liveMode === (dark ? 'dark' : 'light')));
    const accent = dark ? sample.darkAccent : sample.accent;
    const paperColor = dark ? sample.darkBackground : sample.background;
    if (hex.test(accent)) paper.style.setProperty('--sample-accent', accent);
    if (hex.test(paperColor)) {
      const color = Number.parseInt(paperColor.slice(1), 16);
      const lightness = (color >> 16) * 0.299 + ((color >> 8) & 255) * 0.587 + (color & 255) * 0.114;
      paper.style.setProperty('--sample-bg', paperColor);
      paper.style.setProperty('--sample-ink', lightness > 152 ? '#202724' : '#f9fbf9');
    }
    paper.dataset.font = sample.font;
    paper.dataset.archive = sample.archive;
    const ratio = Math.min(1280, Math.max(620, sample.width || 620));
    paper.style.setProperty('--sample-size', 76 + ((ratio - 620) / 660) * 24 + '%');
    paper.style.setProperty('--sample-radius', Math.max(0, Math.min(32, sample.radius || 0)) * 0.5 + 'px');
    item('title').textContent = sample.heroTitle || paper.dataset.owner!;
    item('subtitle').textContent = sample.heroSubtitle || paper.dataset.intro!;
    item('menu').textContent = sample.menu
      .map((entry) => entry.label)
      .filter(Boolean)
      .join('　');
    const entries = item('posts').querySelectorAll('div');
    entries.forEach((entry, index) => {
      entry.hidden = index >= sample.postLimit;
      entry.querySelector('p')!.hidden = !sample.showSummary;
    });
    item('posts').toggleAttribute('data-single', entries.length < 2 || sample.postLimit === 1);
    const useCover = !!sample.cover && selected.covers.includes(sample.cover);
    image.hidden = !useCover;
    if (useCover) {
      const src = assetUrl(selected.id, sample.cover, selected.version);
      if (image.getAttribute('src') !== src) image.src = src;
    } else image.removeAttribute('src');
    for (const element of body.querySelectorAll<HTMLElement>('[data-sample]')) {
      if (element.parentElement !== body) continue;
      const order = sample.home.indexOf(element.dataset.sample as ThemeBlock);
      element.hidden = order < 0;
      element.style.order = String(order);
    }
  }
  for (const mode of modes)
    mode.addEventListener('click', () => {
      dark = mode.dataset.liveMode === 'dark';
      draw();
    });
  return (theme: ThemeItem, options: ThemeOptions) => {
    selected = theme;
    sample = options;
    draw();
  };
}

export function bindAppearanceEditor(
  form: HTMLFormElement,
  changed: (options: ThemeOptions) => void,
  navigate: (chapter: string) => void
) {
  const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
  const blocks = form.querySelector<HTMLOListElement>('#appearance-blocks')!;
  const links = form.querySelector<HTMLOListElement>('#appearance-links')!;
  const template = form.querySelector<HTMLTemplateElement>('#appearance-menu-row')!;
  const preset = form.querySelector<HTMLSelectElement>('#appearance-preset')!;
  const add = form.querySelector<HTMLButtonElement>('#appearance-add-link')!;
  const cover = form.querySelector<HTMLSelectElement>('#appearance-cover')!;
  const css = form.querySelector<HTMLTextAreaElement>('#appearance-styles')!;
  const counter = form.querySelector<HTMLElement>('#appearance-css-count')!;
  const sample = bindSample(form);
  const colorInput = (key: string) => form.querySelector<HTMLInputElement>('[data-color="' + key + '"]')!;
  const range = (key: string) => form.querySelector<HTMLInputElement>('[data-range="' + key + '"]')!;
  let current: ThemeItem;

  function read(): ThemeOptions {
    const value = { ...current.options };
    for (const name of palette) value[name] = field(name).value;
    for (const name of sizes) value[name] = field(name).valueAsNumber;
    value.font = field('font').value as ThemeOptions['font'];
    value.archive = field('archive').value as ThemeOptions['archive'];
    value.heroTitle = field('heroTitle').value;
    value.heroSubtitle = field('heroSubtitle').value;
    value.showToc = field('showToc').checked;
    value.showSummary = field('showSummary').checked;
    value.cover = cover.value;
    value.home = rows(blocks)
      .filter((row) => checkbox(row).checked)
      .map((row) => row.dataset.block as ThemeBlock);
    value.menu = rows(links).map((row) => ({ label: linkLabel(row).value, href: linkHref(row).value }));
    value.css = css.value;
    return value;
  }

  function update() {
    const value = read();
    counter.textContent = css.value.length.toLocaleString('en-US') + ' / 12,000';
    sample(current, value);
    changed(value);
  }

  function linkRow(item: MenuLink) {
    const row = template.content.firstElementChild!.cloneNode(true) as HTMLLIElement;
    linkLabel(row).value = item.label;
    linkHref(row).value = item.href;
    return row;
  }

  function arrange(list: HTMLOListElement) {
    const all = rows(list);
    const active = list === blocks ? all.filter((row) => checkbox(row).checked) : all;
    all.forEach((row, index) => {
      const number = index + 1;
      const at = active.indexOf(row);
      const up = row.querySelector<HTMLButtonElement>('[data-move="-1"]')!;
      const down = row.querySelector<HTMLButtonElement>('[data-move="1"]')!;
      up.disabled = at <= 0;
      down.disabled = at < 0 || at === active.length - 1;
      if (list === blocks) {
        row.classList.toggle('appearance-inactive', at < 0);
        return;
      }
      const remove = row.querySelector<HTMLButtonElement>('[data-remove]')!;
      remove.disabled = all.length === 1;
      up.setAttribute('aria-label', '上移菜单项 ' + number);
      down.setAttribute('aria-label', '下移菜单项 ' + number);
      remove.setAttribute('aria-label', '删除菜单项 ' + number);
      linkLabel(row).setAttribute('aria-label', '菜单项 ' + number + ' 名称');
      linkHref(row).setAttribute('aria-label', '菜单项 ' + number + ' 地址');
    });
    if (list === links) {
      form.querySelector('#appearance-menu-count')!.textContent = all.length + ' / 12';
      add.disabled = preset.disabled = all.length >= 12;
    }
  }

  function move(list: HTMLOListElement, row: HTMLLIElement, direction: number, focus: HTMLElement) {
    const sibling = direction === -1 ? row.previousElementSibling : row.nextElementSibling;
    if (
      !sibling ||
      (list === blocks && (!checkbox(row).checked || !checkbox(sibling as HTMLElement).checked))
    )
      return;
    if (direction === -1) list.insertBefore(row, sibling);
    else list.insertBefore(sibling, row);
    arrange(list);
    const target = focus.matches(':disabled') ? row.querySelector<HTMLElement>('[data-move]:enabled') : focus;
    target?.focus();
    update();
  }

  for (const list of [blocks, links]) {
    list.addEventListener('click', (event) => {
      const button = (event.target as Element).closest<HTMLButtonElement>('button');
      const row = button?.closest('li');
      if (!button || !row) return;
      if (button.hasAttribute('data-remove')) {
        if (links.childElementCount === 1) return;
        const next = row.nextElementSibling || row.previousElementSibling;
        row.remove();
        arrange(links);
        if (next) linkLabel(next as HTMLElement).focus();
        update();
      } else if (button.dataset.move) move(list, row, Number(button.dataset.move), button);
    });
    list.addEventListener('keydown', (event) => {
      if (!event.altKey || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
      const target = event.target as HTMLElement;
      const row = target.closest('li');
      if (!row) return;
      event.preventDefault();
      move(list, row, event.key === 'ArrowUp' ? -1 : 1, target);
    });
  }
  add.addEventListener('click', () => {
    if (links.childElementCount >= 12) return;
    const row = linkRow({ label: preset.value ? preset.selectedOptions[0].text : '', href: preset.value });
    links.append(row);
    preset.value = '';
    arrange(links);
    update();
    linkLabel(row).focus();
  });
  form.querySelectorAll<HTMLButtonElement>('[data-insert]').forEach((button) => {
    button.addEventListener('click', () => {
      const line = (css.value && !css.value.endsWith('\n') ? '\n' : '') + button.dataset.insert! + '\n';
      if (css.value.length + line.length > css.maxLength) return toast('样式长度已达上限。', 'error');
      css.setRangeText(line, css.value.length, css.value.length, 'end');
      css.focus();
      update();
    });
  });

  form.addEventListener('input', (event) => {
    if (!current) return;
    const input = event.target as HTMLInputElement;
    if (event.target === preset || input.id === 'appearance-target') return;
    input.setCustomValidity('');
    if (input.dataset.color) field(input.dataset.color).value = input.value;
    if (input.dataset.range) field(input.dataset.range).value = input.value;
    if (input.name && input.validity.valid) {
      const picker = colorInput(input.name) || range(input.name);
      if (picker) picker.value = input.value;
    }
    if (blocks.contains(input)) {
      if (!blocks.querySelector('input:checked')) {
        input.checked = true;
        toast('首页至少保留一个栏目。', 'info');
        return;
      }
      const sorted = rows(blocks).sort((a, b) => Number(checkbox(b).checked) - Number(checkbox(a).checked));
      blocks.append(...sorted);
      input.focus({ preventScroll: true });
      arrange(blocks);
    }
    update();
  });

  function load(theme: ThemeItem, value: ThemeOptions) {
    current = theme;
    const flexible = ['folio', 'minimal', 'ink'].includes(theme.engine);
    form.querySelector<HTMLElement>('#appearance-ink-help')!.hidden = theme.engine !== 'ink';
    field('heroTitle').placeholder =
      theme.engine === 'ink' ? '留空使用座右铭，例如「江流天地外，山色有无中」' : '留空使用站点资料';
    for (const group of form.querySelectorAll<HTMLElement>('[data-flexible], [data-fixed]')) {
      group.hidden = group.hasAttribute('data-flexible') ? !flexible : flexible;
    }
    for (const item of form.querySelectorAll<Control>('input,textarea,select')) item.setCustomValidity('');
    for (const name of palette) {
      field(name).value = value[name];
      colorInput(name).value = hex.test(value[name]) ? value[name] : theme.options[name];
    }
    for (const name of sizes) {
      field(name).value = Number.isFinite(value[name]) ? String(value[name]) : '';
      range(name).value = String(value[name]);
    }
    field('font').value = value.font;
    field('archive').value = value.archive;
    field('heroTitle').value = value.heroTitle;
    field('heroSubtitle').value = value.heroSubtitle;
    field('showToc').checked = value.showToc;
    field('showSummary').checked = value.showSummary;
    cover.replaceChildren(new Option('不使用封面', ''));
    for (const path of theme.covers) cover.add(new Option(path.slice('assets/'.length), path));
    cover.value = value.cover;
    form.querySelector<HTMLElement>('#appearance-covers')!.hidden = !flexible || !theme.covers.length;
    const arranged = rows(blocks);
    for (const row of arranged) checkbox(row).checked = value.home.includes(row.dataset.block as ThemeBlock);
    const order = (row: HTMLElement) => {
      const position = value.home.indexOf(row.dataset.block as ThemeBlock);
      return position < 0 ? arranged.length : position;
    };
    blocks.append(...arranged.sort((a, b) => order(a) - order(b)));
    links.replaceChildren(...value.menu.map(linkRow));
    arrange(blocks);
    arrange(links);
    css.value = value.css;
    counter.textContent = value.css.length.toLocaleString('en-US') + ' / 12,000';
    sample(theme, value);
  }

  function validate() {
    const seen = new Set<string>();
    for (const row of rows(links)) {
      const label = linkLabel(row);
      const href = linkHref(row);
      label.setCustomValidity(label.value.trim() ? '' : '请填写菜单名称。');
      href.setCustomValidity(checkLink(href.value.trim(), seen));
    }
    for (const name of palette) {
      field(name).setCustomValidity(hex.test(field(name).value) ? '' : '请使用 # 加六位十六进制数字。');
    }
    const invalid = form.querySelector<Control>('input:invalid,textarea:invalid,select:invalid');
    if (!invalid) return true;
    const chapter = invalid.closest<HTMLElement>('[data-appearance-page]')?.dataset.appearancePage;
    if (chapter) navigate(chapter);
    invalid.focus();
    invalid.reportValidity();
    return false;
  }

  return { load, read, validate };
}
