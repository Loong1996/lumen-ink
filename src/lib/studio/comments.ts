import type { CommentRow } from '../database/studio';
import { confirmAction, requestStudio, toast } from './api';

export function bindComments() {
  const list = document.getElementById('comment-list-box')!;
  const panel = document.getElementById('tab-comment')!;
  const template = panel.querySelector('template')!;
  const rows: CommentRow[] = JSON.parse(list.dataset.records!);
  delete list.dataset.records;
  const dialog = document.querySelector<HTMLDialogElement>('#reply-dialog')!;
  const form = document.querySelector<HTMLFormElement>('#reply-form')!;
  const content = form.querySelector('textarea')!;
  const error = form.querySelector<HTMLElement>('[role=alert]')!;
  let selected: CommentRow | undefined;
  let busy = false;
  function render() {
    const fragment = document.createDocumentFragment();
    for (const row of rows) {
      const item = template.content.firstElementChild!.cloneNode(true) as HTMLElement;
      const target =
        row.target_key === 'guestbook'
          ? '关于页留言'
          : row.target_key === 'friends'
            ? '邻里留言'
            : '文章 · ' + row.target_key.slice(5);
      item.dataset.recordId = String(row.id);
      item.dataset.review = row.status;
      item.dataset.status = row.target_key.split(':')[0];
      item.dataset.search = [
        '#' + row.id,
        row.author,
        row.content,
        target,
        row.target_key,
        row.ip,
        row.email,
        row.verified_id,
      ]
        .join(' ')
        .toLowerCase();
      const labelId = 'comment-row-' + row.id;
      item.querySelector('.comment-author')!.textContent = row.author;
      item.querySelector('.comment-author')!.id = labelId;
      item.setAttribute('aria-labelledby', labelId);
      item.querySelectorAll('button').forEach((btn) => btn.setAttribute('aria-describedby', labelId));
      item.querySelector('.status-label')!.textContent =
        row.status === 'published' && !row.visible
          ? '随上级隐藏'
          : row.is_owner
            ? '作者'
            : ({ pending: '待审核', published: '已公开', rejected: '已拒绝' } as const)[row.status];
      for (const btn of item.querySelectorAll<HTMLButtonElement>('[data-moderate]')) {
        btn.hidden =
          !!row.is_owner ||
          (btn.dataset.moderate === 'approve_comment'
            ? row.status === 'published'
            : btn.dataset.moderate === 'withdraw_comment'
              ? row.status !== 'published'
              : row.status !== 'pending');
      }
      item.querySelector('.comment-date')!.textContent = row.created_at;
      item.querySelector('.comment-content')!.textContent = row.content;
      item.querySelector('.comment-meta')!.textContent = [
        '#' + row.id,
        target,
        row.parent_id && '回复 #' + row.parent_id,
        row.ai_generated && '含 AI 生成内容',
        row.website,
        row.email,
        row.verified_id && '已验证 ' + row.verified_id,
        row.ip,
        row.likes + ' 赞',
      ]
        .filter(Boolean)
        .join(' · ');
      item.querySelector<HTMLElement>('.admin-reply-btn')!.hidden = Boolean(row.is_owner) || !row.visible;
      fragment.append(item);
    }
    list.replaceChildren(fragment);
    list.dispatchEvent(new Event('studio:refresh'));
  }

  document.getElementById('post-list-box')!.addEventListener('studio:post-change', (event) => {
    const { oldSlug, newSlug, removed } = (event as CustomEvent).detail;
    if (!oldSlug || (oldSlug === newSlug && !removed)) return;
    for (let i = rows.length - 1; i >= 0; i--) {
      if (rows[i].target_key !== 'post:' + oldSlug) continue;
      if (removed) rows.splice(i, 1);
      else rows[i].target_key = 'post:' + newSlug;
    }
    render();
  });
  list.addEventListener('click', async (e) => {
    const button = (e.target as HTMLElement).closest('button');
    if (!button || busy) return;
    const row = rows.find(
      (entry) => entry.id === Number(button.closest<HTMLElement>('[data-record-id]')?.dataset.recordId)
    );
    if (!row) return;
    if (button.dataset.moderate) {
      list.inert = busy = true;
      try {
        const result = await requestStudio({
          action: button.dataset.moderate,
          id: row.id,
          status: row.status,
        });
        row.status = result.status as CommentRow['status'];
        for (const change of result.affected as { id: number; visible: number }[]) {
          const target = rows.find((r) => r.id === change.id);
          if (target) target.visible = change.visible;
        }
        render();
        toast(
          row.status === 'published'
            ? '评论已公开'
            : row.status === 'pending'
              ? '已撤回，回复也将隐藏'
              : '已拒绝此评论'
        );
      } catch (err) {
        toast(err instanceof Error ? err.message : '审核失败', 'error');
      } finally {
        list.inert = busy = false;
      }
      return;
    }
    if (button.classList.contains('admin-reply-btn')) {
      selected = row;
      dialog.querySelector('h2')!.textContent = '回复 ' + row.author;
      dialog.querySelector('blockquote')!.textContent = row.content;
      error.hidden = true;
      form.reset();
      dialog.showModal();
      return;
    }
    if (
      !(await confirmAction({
        title: '删除 ' + row.author + ' 的评论？',
        message: '与此评论关联的回复和点赞也将删除，无法撤销。',
        confirmLabel: '删除评论',
        danger: true,
      }))
    )
      return;
    list.inert = busy = true;
    try {
      const result = await requestStudio({ action: 'delete_comment', id: row.id });
      const ids = new Set(result.removed as number[]);
      for (let i = rows.length - 1; i >= 0; i--) if (ids.has(rows[i].id)) rows.splice(i, 1);
      render();
      toast('评论已删除');
    } catch (err) {
      toast(err instanceof Error ? err.message : '删除失败。', 'error');
    } finally {
      list.inert = busy = false;
    }
  });

  dialog.addEventListener('cancel', (event) => {
    if (busy) event.preventDefault();
  });
  document.getElementById('cancel-reply')!.addEventListener('click', () => dialog.close());
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy || !selected) return;
    busy = form.inert = true;
    try {
      const result = await requestStudio({
        action: 'reply_comment',
        parent_id: selected.id,
        target_key: selected.target_key,
        content: content.value,
      });
      rows.unshift(result.reply as CommentRow);
      if (rows.length > 200) rows.length = 200;
      render();
      dialog.close();
      toast('回复已发布');
    } catch (err) {
      error.textContent = err instanceof Error ? err.message : '回复失败。';
      error.hidden = false;
    } finally {
      busy = form.inert = false;
    }
  });
  render();
}
