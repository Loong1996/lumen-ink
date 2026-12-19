import type { PostRow } from '../database/studio';

export type Post = Omit<PostRow, 'access_password'> & { has_password: number };
type Action = 'edit' | 'toggle' | 'delete';

// Keep the saved server record separate from whatever is currently in the form.
// Updating list rows in place preserves other open forms and the current filter.
export function bindPostList() {
  const list = document.getElementById('post-list-box')!;
  const template = document.querySelector<HTMLTemplateElement>('#post-row-template')!;
  const records = new Map<number, Post>();
  const rows = new Map<number, HTMLElement>();

  function notifyComments(oldSlug: string, newSlug = '') {
    list.dispatchEvent(
      new CustomEvent('studio:post-change', {
        detail: { oldSlug, newSlug, removed: !newSlug },
      })
    );
  }

  function refresh() {
    const categories = document.getElementById('post-categories')!;
    const filter = document.querySelector<HTMLSelectElement>('#post-filter-status')!;
    const selected = filter.value;
    categories.replaceChildren();
    categories.append(new Option('技术思考', '技术思考'));
    filter.querySelectorAll('option[value^="cat:"]').forEach((option) => option.remove());
    for (const cat of new Set(Array.from(records.values(), (post) => post.category))) {
      if (!cat) continue;
      if (cat !== '技术思考') categories.append(new Option(cat, cat));
      filter.add(new Option('分类 · ' + cat, 'cat:' + cat));
    }
    filter.value = selected;
    if (filter.selectedIndex === -1) filter.selectedIndex = 0;
    list.dispatchEvent(new Event('studio:refresh'));
  }

  function render(post: Post, initial = false) {
    let row = rows.get(post.id);
    if (!row) {
      row = template.content.firstElementChild!.cloneNode(true) as HTMLElement;
      row.dataset.recordId = String(post.id);
      const label = 'post-row-' + post.id;
      row.querySelector('a')!.id = label;
      row.setAttribute('aria-labelledby', label);
      row.querySelectorAll('button').forEach((item) => item.setAttribute('aria-describedby', label));
      rows.set(post.id, row);
      if (initial) list.append(row);
      else list.prepend(row);
    }
    const oldSlug = records.get(post.id)?.slug;
    records.set(post.id, post);
    row.dataset.search = [post.title, post.slug, post.tags, post.category].join(' ').toLowerCase();
    row.dataset.status = post.draft ? 'draft' : 'pub';
    row.dataset.cat = post.category;
    const title = row.querySelector<HTMLAnchorElement>('.post-row-title')!;
    title.href = '/posts/' + encodeURIComponent(post.slug);
    title.textContent = post.title;
    row.querySelector<HTMLElement>('.post-draft-label')!.hidden = !post.draft;
    row.querySelector<HTMLElement>('.post-pin-label')!.hidden = !post.pinned;
    row.querySelector<HTMLElement>('.post-lock-label')!.hidden = !post.has_password;
    row.querySelector('.post-details')!.textContent = [
      post.category,
      post.views + ' 阅读',
      post.likes + ' 赞',
    ].join(' · ');
    const toggle = row.querySelector<HTMLButtonElement>('.toggle-draft-btn')!;
    toggle.dataset.postId = String(post.id);
    toggle.dataset.nextDraft = post.draft ? '0' : '1';
    toggle.textContent = post.draft ? '发布' : '转草稿';
    row.querySelector<HTMLElement>('[data-del-action]')!.dataset.delId = String(post.id);
    if (!initial) refresh();
    if (oldSlug && oldSlug !== post.slug) notifyComments(oldSlug, post.slug);
  }

  function remove(post: Post) {
    rows.get(post.id)?.remove();
    rows.delete(post.id);
    records.delete(post.id);
    refresh();
    notifyComments(post.slug);
  }

  function markEditing(post: Post | null) {
    list.querySelector('[data-editing]')?.removeAttribute('data-editing');
    if (post) rows.get(post.id)?.setAttribute('data-editing', '');
  }

  function onAction(handle: (entry: Post, action: Action) => void) {
    list.addEventListener('click', (event) => {
      const target = (event.target as Element).closest('button');
      const row = target?.closest<HTMLElement>('[data-record-id]');
      if (!target || !row) return;
      const entry = records.get(Number(row.dataset.recordId));
      if (!entry) return;
      if (target.matches('.edit-post-btn')) handle(entry, 'edit');
      else if (target.matches('.toggle-draft-btn')) handle(entry, 'toggle');
      else if (target.dataset.delAction === 'delete_post') handle(entry, 'delete');
    });
  }

  for (const post of JSON.parse(list.dataset.records!) as Post[]) render(post, true);
  delete list.dataset.records;
  refresh();
  return { get: (id: number) => records.get(id) ?? null, render, remove, markEditing, onAction };
}
