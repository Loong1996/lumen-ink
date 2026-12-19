import { confirmAction, requestStudio, toast } from './api';
import { contentTypes, type EntryKind } from './content';
import { showEditor } from './navigation';

type Row = Record<string, string | number> & { id: number };
const errorText = (err: unknown) => (err instanceof Error ? err.message : '请稍后重试。');

function bindPanel(panel: HTMLElement) {
  const kind = panel.dataset.entryKind as EntryKind;
  const type = contentTypes[kind];
  const form = panel.querySelector<HTMLFormElement>('form')!;
  const list = document.getElementById(kind + '-list-box')!;
  const template = panel.querySelector('template')!;
  const records: Row[] = JSON.parse(list.dataset.records || '[]');
  delete list.dataset.records;
  const submit = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
  const heading = form.querySelector<HTMLElement>('[data-form-heading]')!;
  const add = form.querySelector<HTMLButtonElement>('[data-new-entry]')!;
  const hint = form.querySelector<HTMLElement>('[data-review-note]');
  const error = form.querySelector<HTMLElement>('[role=alert]')!;
  const control = (name: string) =>
    form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
  let active: Row | undefined;
  let busy = false;

  function showRows() {
    const fragment = document.createDocumentFragment();
    for (const data of records) {
      const row = template.content.firstElementChild!.cloneNode(true) as HTMLElement;
      const title = String(data.name || data.title || data.content || '');
      const excerpt = String(
        data.tagline || data.description || data.comment || (data.title ? data.content || '' : '')
      );
      const filter = String(
        kind === 'note'
          ? data.is_private
            ? 'private'
            : 'public'
          : kind === 'friend'
            ? data.approved
              ? 'approved'
              : 'pending'
            : kind === 'project'
              ? data.status
              : data.kind || ''
      );
      const option = type.fields.find((f) => f.name === (kind === 'project' ? 'status' : 'kind'))?.options;
      const label =
        kind === 'friend'
          ? data.approved
            ? '已公开'
            : '待审核'
          : kind === 'note'
            ? data.is_private
              ? '仅自己可见'
              : '公开'
            : kind === 'timeline'
              ? data.date_label
              : option?.find(([key]) => key === filter)?.[1] || filter;
      const meta =
        kind === 'curation'
          ? [data.creator, data.status, data.rating ? data.rating + ' 星' : '未评分']
          : kind === 'timeline'
            ? [data.tag]
            : kind === 'project'
              ? [data.tech_stack, '排序 ' + data.sort_order]
              : kind === 'note'
                ? [data.created_at, data.mood, data.likes + ' 赞']
                : [];
      row.dataset.recordId = String(data.id);
      row.dataset.search = [...Object.values(data), label].join(' ').toLowerCase();
      row.dataset.status = filter;
      row.classList.toggle('is-editing', active?.id === data.id);
      row.querySelector('.status-label')!.textContent = String(label);
      const labelId = kind + '-row-' + data.id;
      row.querySelector('.entry-name')!.id = labelId;
      row.setAttribute('aria-labelledby', labelId);
      row.querySelectorAll('button').forEach((btn) => btn.setAttribute('aria-describedby', labelId));
      row.querySelector('.entry-name')!.textContent = title.length > 65 ? title.slice(0, 65) + '…' : title;
      const subline = row.querySelector<HTMLElement>('.entry-excerpt')!;
      subline.textContent = excerpt;
      subline.hidden = !excerpt;
      const details = row.querySelector<HTMLElement>('.entry-meta')!;
      details.textContent = meta.filter(Boolean).join(' · ');
      details.hidden = !details.textContent;
      row.querySelector<HTMLElement>('[data-del-action]')!.dataset.delId = String(data.id);
      if (kind === 'friend') {
        const link = row.querySelector<HTMLAnchorElement>('.entry-url')!;
        if (/^https?:\/\//i.test(String(data.url))) link.href = String(data.url);
        link.textContent = String(data.url);
        const moderate = row.querySelector<HTMLButtonElement>('[data-moderate]')!;
        moderate.textContent = data.approved ? '撤回' : '通过';
        moderate.dataset.approveId = String(data.id);
        row.querySelector('.del-btn span')!.textContent = data.approved ? '删除' : '拒绝';
      }
      fragment.append(row);
    }
    list.replaceChildren(fragment);
    list.dispatchEvent(new Event('studio:refresh'));
  }

  function syncLabel() {
    const privateNote = kind === 'note' && (control('is_private') as HTMLInputElement).checked;
    submit.textContent = active ? '保存修改' : privateNote ? '保存私密手记' : type.action;
  }
  function reset(data?: Row) {
    active = data;
    form.dataset.editorSession = String(Number(form.dataset.editorSession || 0) + 1);
    delete form.dataset.dirty;
    error.hidden = true;
    control('id').value = data ? String(data.id) : '';
    for (const field of type.fields) {
      const el = control(field.name);
      if (el instanceof HTMLInputElement && el.type === 'checkbox') el.checked = Boolean(data?.[field.name]);
      else el.value = String(data?.[field.name] ?? field.initial ?? field.options?.[0][0] ?? '');
    }
    add.hidden = !data;
    if (hint) hint.hidden = !data || !!data.approved;
    heading.textContent = (data ? '编辑' : '新建') + type.title;
    syncLabel();
    for (const row of list.querySelectorAll('.entry-row')) {
      row.classList.toggle('is-editing', !!data && (row as HTMLElement).dataset.recordId === String(data.id));
    }
  }
  function discard() {
    return (
      !form.dataset.dirty ||
      confirmAction({
        title: '放弃未保存的修改？',
        message: '当前' + type.title + '的改动将不会保存。',
        confirmLabel: '放弃修改',
        danger: true,
      })
    );
  }
  function blocked() {
    if (form.dataset.uploading) toast('图片仍在上传，请稍候。', 'info');
    return busy || Boolean(form.dataset.uploading);
  }
  function lock(value: boolean) {
    busy = value;
    form.inert = value;
    list.inert = value;
    form.setAttribute('aria-busy', String(value));
  }
  function arrange() {
    records.sort((a, b) => {
      if (kind === 'project' && a.sort_order !== b.sort_order)
        return Number(a.sort_order) - Number(b.sort_order);
      if (kind === 'friend' && a.approved !== b.approved) return Number(a.approved) - Number(b.approved);
      if (kind === 'timeline' && a.created_at !== b.created_at)
        return String(b.created_at).localeCompare(String(a.created_at));
      return b.id - a.id;
    });
    showRows();
  }
  function focusInput() {
    if (panel.hidden) return;
    showEditor();
    if (!matchMedia('(pointer: coarse)').matches) {
      form
        .querySelector<HTMLElement>('input:not([type=hidden]),textarea,select')
        ?.focus({ preventScroll: true });
    }
  }

  form.addEventListener('input', () => {
    form.dataset.dirty = 'true';
    syncLabel();
  });
  form.addEventListener('reset', async (e) => {
    e.preventDefault();
    if (!blocked() && (await discard())) reset(active);
  });
  add.addEventListener('click', async () => {
    if (blocked() || !(await discard())) return;
    reset();
    focusInput();
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (blocked()) return;
    const values = Object.fromEntries(new FormData(form));
    if (kind === 'note') values.is_private = (control('is_private') as HTMLInputElement).checked ? '1' : '0';
    if (
      active?.is_private &&
      values.is_private === '0' &&
      !(await confirmAction({
        title: '公开这则手记？',
        message: '保存后所有访客都能看到手记内容。',
        confirmLabel: '确认公开',
      }))
    )
      return;
    lock(true);
    error.hidden = true;
    try {
      const { entry } = (await requestStudio({ action: 'save_' + kind, ...values })) as { entry: Row };
      if (active) records[records.indexOf(active)] = entry;
      else records.push(entry);
      toast(active ? '修改已保存' : type.title + '已添加');
      reset();
      arrange();
    } catch (err) {
      error.hidden = false;
      error.textContent = errorText(err);
      toast(errorText(err), 'error');
    } finally {
      lock(false);
    }
  });

  list.addEventListener('click', async (event) => {
    const button = (event.target as Element).closest('button');
    if (!button || blocked()) return;
    const id = Number(button.closest<HTMLElement>('[data-record-id]')?.dataset.recordId);
    const record = records.find((r) => r.id === id);
    if (!record) return;
    if (button.hasAttribute('data-edit-entry')) {
      if (active !== record) {
        if (!(await discard())) return;
        reset(record);
      }
      focusInput();
      return;
    }
    const moderation = button.hasAttribute('data-moderate');
    const label = String(record.name || record.title || record.content).slice(0, 55);
    if (active === record && form.dataset.dirty && moderation) {
      toast('请先保存修改或重置表单，再审核这条友链。', 'info');
      return;
    }
    const verb = moderation
      ? record.approved
        ? '撤回'
        : '通过'
      : kind === 'friend' && !record.approved
        ? '拒绝'
        : '删除';
    if (
      !(await confirmAction({
        title: verb + '「' + label + '」？',
        message: moderation
          ? record.approved
            ? '将从前台隐藏，重新回到待审核列表。'
            : '通过后所有访客都能看到这条友链。'
          : verb === '拒绝'
            ? '拒绝后会移除此申请，无法撤销。'
            : '将永久删除这条' + type.title + '及关联的互动记录。',
        confirmLabel: verb,
        danger: !moderation,
      }))
    )
      return;
    lock(true);
    try {
      if (moderation) {
        const action = record.approved ? 'unapprove_friend' : 'approve_friend';
        const { entry } = (await requestStudio({ action, id })) as { entry: Row };
        records[records.indexOf(record)] = entry;
        if (active === record) reset(entry);
      } else {
        await requestStudio({ action: 'delete_' + kind, id });
        records.splice(records.indexOf(record), 1);
        if (active === record) reset();
      }
      arrange();
      toast('已' + verb);
    } catch (err) {
      toast(errorText(err), 'error');
    } finally {
      lock(false);
    }
  });
  showRows();
}

export function bindEntries() {
  document.querySelectorAll<HTMLElement>('[data-entry-kind]').forEach(bindPanel);
}
