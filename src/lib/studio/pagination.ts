const emptyLabels: Record<string, string> = {
  post: '还没有文稿，写好第一篇后会显示在这里。',
  note: '还没有手记。',
  project: '还没有项目。',
  curation: '还没有收藏。',
  timeline: '还没有纪事。',
  friend: '还没有友链或申请。',
  comment: '还没有收到留言。',
};

function pager(box: HTMLElement) {
  const kind = box.id.replace(/-list-box$/, '');
  const search = document.querySelector<HTMLInputElement>('#' + kind + '-filter-q');
  const filter = document.querySelector<HTMLSelectElement>('#' + kind + '-filter-status');
  const controls = document.getElementById(kind + '-pager')!;
  const empty = document.createElement('p');
  empty.className = 'list-empty';
  empty.setAttribute('role', 'status');
  box.after(empty);
  const pageSize = kind === 'comment' ? 10 : 8;
  let page = 1;
  function render() {
    const rows = Array.from(box.querySelectorAll<HTMLElement>('.filter-row'));
    const query = search?.value.toLowerCase().trim();
    const selection = filter?.value || '';
    const matches = rows.filter((row) => {
      if (query && !row.dataset.search?.includes(query)) return false;
      if (selection.startsWith('review:')) return row.dataset.review === selection.slice(7);
      if (selection.startsWith('status:')) return row.dataset.status === selection.slice(7);
      if (selection.startsWith('cat:')) return row.dataset.cat === selection.slice(4);
      return true;
    });
    const pages = Math.max(1, Math.ceil(matches.length / pageSize));
    page = Math.min(page, pages);
    const visible = new Set(matches.slice((page - 1) * pageSize, page * pageSize));
    for (const row of rows) row.hidden = !visible.has(row);
    for (const count of document.querySelectorAll('[data-count-for="' + kind + '"]'))
      count.textContent = String(rows.length);
    if (kind === 'comment') {
      const total = rows.filter((row) => row.dataset.review === 'pending').length;
      const badge = document.getElementById('comment-pending')!;
      badge.textContent = total + ' 待审';
      badge.hidden = total === 0;
      document.querySelector<HTMLElement>('.nav-count[data-count-for="comment"]')!.hidden = total > 0;
    }
    if (kind === 'friend') {
      const pending = rows.filter((row) => row.dataset.status === 'pending').length;
      const badge = document.getElementById('pending-count')!;
      badge.textContent = pending + ' 待审';
      badge.hidden = !pending;
      document.querySelector<HTMLElement>('.nav-count[data-count-for="friend"]')!.hidden = !!pending;
    }
    empty.hidden = matches.length > 0;
    empty.textContent = rows.length ? '没有匹配结果，请换个关键词或筛选条件。' : emptyLabels[kind];
    controls.replaceChildren();
    if (pages === 1) return;
    const info = document.createElement('span');
    info.setAttribute('role', 'status');
    info.textContent = '第 ' + page + ' / ' + pages + ' 页';
    const group = document.createElement('div');
    group.className = 'pager-controls';
    for (const step of [-1, 1]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = step < 0 ? '上一页' : '下一页';
      btn.disabled = page + step < 1 || page + step > pages;
      btn.addEventListener('click', () => {
        page += step;
        render();
        box.closest('.studio-list')?.scrollIntoView({ block: 'start', behavior: 'instant' });
        box
          .querySelector<HTMLElement>('.filter-row:not([hidden]) :is(a,button)')
          ?.focus({ preventScroll: true });
      });
      group.append(btn);
    }
    controls.append(info, group);
  }
  const reset = () => {
    page = 1;
    render();
  };
  search?.addEventListener('input', reset);
  filter?.addEventListener('change', reset);
  box.addEventListener('studio:refresh', render);
  render();
}
export function bindPagination() {
  document.querySelectorAll<HTMLElement>('[id$="-list-box"]').forEach(pager);
}
