export function bindPagination() {
  // Reusable Client-Side Instant Search + Filter + Pagination for Large Content Lists
  function bindFilterablePager(opts: {
    boxId: string;
    searchId: string;
    selectId?: string;
    pagerId: string;
    pageSize: number;
  }) {
    const box = document.getElementById(opts.boxId);
    const searchInp = document.getElementById(opts.searchId) as HTMLInputElement | null;
    const selectInp = opts.selectId
      ? (document.getElementById(opts.selectId) as HTMLSelectElement | null)
      : null;
    const pager = document.getElementById(opts.pagerId);
    if (!box || !pager) return;

    const allRows = Array.from(box.querySelectorAll<HTMLElement>('.filter-row'));
    let currentPage = 1;

    function renderPage() {
      const q = (searchInp?.value || '').trim().toLowerCase();
      const sel = selectInp?.value || '';

      const matched = allRows.filter((row) => {
        if (q && !(row.dataset.search || '').includes(q)) return false;
        if (sel.startsWith('status:')) {
          if (row.dataset.status !== sel.slice(7)) return false;
        } else if (sel.startsWith('cat:')) {
          if (row.dataset.cat !== sel.slice(4)) return false;
        }
        return true;
      });

      const totalPages = Math.max(1, Math.ceil(matched.length / opts.pageSize));
      if (currentPage > totalPages) currentPage = totalPages;
      const start = (currentPage - 1) * opts.pageSize;
      const end = start + opts.pageSize;
      const visibleSet = new Set(matched.slice(start, end));

      allRows.forEach((row) => {
        row.classList.toggle('hidden', !visibleSet.has(row));
      });

      if (!pager) return;
      const info = document.createElement('span');
      info.textContent = `共 ${matched.length} 条 · 第 ${currentPage}/${totalPages} 页`;

      const btnGroup = document.createElement('div');
      btnGroup.className = 'flex items-center gap-2';

      const prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.textContent = '← 上一页';
      prevBtn.disabled = currentPage <= 1;
      prevBtn.className = 'rounded px-2 py-0.5 ring-1 ring-border hover:bg-paper disabled:opacity-35';
      prevBtn.addEventListener('click', () => {
        if (currentPage > 1) {
          currentPage--;
          renderPage();
        }
      });

      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.textContent = '下一页 →';
      nextBtn.disabled = currentPage >= totalPages;
      nextBtn.className = 'rounded px-2 py-0.5 ring-1 ring-border hover:bg-paper disabled:opacity-35';
      nextBtn.addEventListener('click', () => {
        if (currentPage < totalPages) {
          currentPage++;
          renderPage();
        }
      });

      btnGroup.append(prevBtn, nextBtn);
      pager.replaceChildren(info, btnGroup);
    }

    searchInp?.addEventListener('input', () => {
      currentPage = 1;
      renderPage();
    });
    selectInp?.addEventListener('change', () => {
      currentPage = 1;
      renderPage();
    });
    renderPage();
  }

  bindFilterablePager({
    boxId: 'post-list-box',
    searchId: 'post-filter-q',
    selectId: 'post-filter-status',
    pagerId: 'post-pager',
    pageSize: 8,
  });
  bindFilterablePager({
    boxId: 'note-list-box',
    searchId: 'note-filter-q',
    pagerId: 'note-pager',
    pageSize: 8,
  });
  bindFilterablePager({
    boxId: 'comment-list-box',
    searchId: 'comment-filter-q',
    pagerId: 'comment-pager',
    pageSize: 10,
  });
}
