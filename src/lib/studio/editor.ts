import { confirmAction, requestStudio, toast } from './api';
import {
  isDraftKey,
  listDrafts,
  readDraft,
  removeDraft,
  saveDraft,
  type DraftFields,
  type LocalDraft,
} from './drafts';
import { bindMarkdownTools } from './markdown-tools';
import { showEditor } from './navigation';
import { bindPostList, type Post } from './post-list';

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const input = (id: string) => byId<HTMLInputElement>(id);
const button = (id: string) => byId<HTMLButtonElement>(id);
const message = (error: unknown) => (error instanceof Error ? error.message : '操作未完成，请重试。');

// Temporarily making the editor inert during save blurs the active field.
// Restore its caret only if the author hasn't moved to another panel.
function rememberFocus(panel: HTMLElement) {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || !panel.contains(active)) return;
  const field = active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement ? active : null;
  const start = field?.selectionStart;
  const end = field?.selectionEnd;
  const top = active.scrollTop;
  return () => {
    if (document.activeElement !== document.body || !active.offsetWidth) return;
    active.focus({ preventScroll: true });
    if (field && start != null && end != null) field.setSelectionRange(start, end);
    active.scrollTop = top;
  };
}

export function bindEditor() {
  const form = byId<HTMLFormElement>('post-editor-form');
  if (!form || form.dataset.editorSession) return;
  const studioId = form.dataset.studioId!;
  const sameSite = (draft: LocalDraft) => !!studioId && draft.studioId === studioId;
  const panel = byId('tab-post');
  const posts = bindPostList();
  const fields = {
    title: byId<HTMLTextAreaElement>('post-title'),
    slug: input('post-slug'),
    category: input('post-category'),
    tags: input('post-tags'),
    summary: byId<HTMLTextAreaElement>('post-summary'),
    ai_summary: byId<HTMLTextAreaElement>('post-ai-summary'),
    content: byId<HTMLTextAreaElement>('post-content'),
  };
  const names = Object.keys(fields) as (keyof typeof fields)[];
  const pinned = input('post-pinned');
  const aiGenerated = input('post-ai-generated');
  const password = input('post-access-password');
  const clear = input('post-clear-pw');
  const reveal = button('post-reveal-btn');
  const settings = byId<HTMLDetailsElement>('post-settings');
  const error = byId('post-editor-error');
  const status = byId('autosave-status');
  const selection = byId<HTMLSelectElement>('autosave-select');
  const reset = button('reset-post-btn');
  const draftButton = button('post-draft');
  const publishButton = button('publish-post-btn');

  let post: Post | null = null;
  let local: LocalDraft | undefined;
  let baseline = '';
  let dirty = false;
  let pending = false;
  let busy = false;
  let session = 0;
  let saveTimer: number | undefined;

  function snapshot(): DraftFields {
    return {
      title: fields.title.value,
      content: fields.content.value,
      slug: fields.slug.value,
      category: fields.category.value,
      tags: fields.tags.value,
      summary: fields.summary.value,
      ai_summary: fields.ai_summary.value,
      pinned: pinned.checked,
      ai_generated: aiGenerated.checked,
    };
  }

  const protectedPost = () => !!post?.has_password || !!password.value;
  const markdown = bindMarkdownTools(fields, protectedPost, changed);
  const paused = '暗语文稿请手动保存，不在浏览器存稿';
  const uploading = () => form.dataset.uploading === 'true';
  const ready = () => {
    if (busy) return false;
    if (uploading()) toast('请等待图片上传完成。', 'info');
    return !uploading();
  };

  function describe() {
    byId('post-word-count').textContent =
      fields.content.value.replace(/\s/g, '').length.toLocaleString('zh-CN') + ' 字';
    byId('post-settings-summary').textContent = [
      fields.category.value.trim() || '技术思考',
      pinned.checked && '置顶',
      aiGenerated.checked && '含 AI 内容',
      clear.checked ? '将移除暗语' : protectedPost() && '暗语保护',
    ]
      .filter(Boolean)
      .join(' · ');
    reset.hidden = !post && !dirty;
  }

  // The selector offers independent drafts, including old v1 drafts from before
  // the upgrade. Prefer revisions of the record the author just opened.
  function refreshDrafts() {
    const drafts = listDrafts().filter((d) => {
      if (sameSite(d) && d.postId && posts.get(d.postId)?.has_password) {
        removeDraft(d);
        return false;
      }
      return d.key !== local?.key;
    });
    const banner = byId('autosave-banner');
    banner.hidden = !drafts.length;
    selection.replaceChildren();
    if (!drafts.length) return;
    const label = (d: LocalDraft) =>
      (d.postId ? '修订稿' : '新稿') + '《' + (d.fields.title.trim() || '未命名') + '》 · ' + d.time;
    for (const draft of drafts) selection.add(new Option(label(draft), draft.key));
    const match = drafts.find((draft) => sameSite(draft) && draft.postId === post?.id);
    if (match) selection.value = match.key;
    selection.hidden = drafts.length === 1;
    byId('autosave-banner-text').textContent =
      drafts.length === 1 ? '本地' + label(drafts[0]) : '有 ' + drafts.length + ' 份本地存稿';
  }

  function clearLocal() {
    if (local && !removeDraft(local)) {
      toast('无法清除本地存稿，请检查浏览器存储权限。', 'error');
    }
    local = undefined;
  }

  function flush(): boolean {
    clearTimeout(saveTimer);
    if (!pending) {
      if (!dirty) return true;
      if (!local) return false;
      // A restored snapshot may have been replaced in another tab. Preserve
      // both revisions instead of assuming this tab's copy is still on disk.
      if (readDraft(local.key)?.raw === local.raw) return true;
      pending = true;
    }
    const data = snapshot();
    dirty = !!password.value || clear.checked || JSON.stringify(data) !== baseline;
    reset.hidden = !post && !dirty;
    if (!dirty || protectedPost()) {
      clearLocal();
      status.textContent = protectedPost() ? paused : '没有未保存的修改';
      pending = false;
      return !dirty;
    }
    try {
      local = saveDraft(studioId, local, post, data);
      status.textContent = '已存到本机 · ' + local.time.split(' ').at(-1);
      pending = false;
      return true;
    } catch {
      status.textContent = '本机存稿失败，请保存到站点后再离开';
      return false;
    }
  }

  function changed() {
    dirty = pending = true;
    error.hidden = true;
    describe();
    clearTimeout(saveTimer);
    if (protectedPost()) flush();
    else {
      if (status.textContent !== '正在本机存稿…') status.textContent = '正在本机存稿…';
      saveTimer = window.setTimeout(flush, 600);
    }
  }

  form.addEventListener('input', (event) => {
    if (event.target === selection) return;
    if (event.target === fields.title && /[\r\n]/.test(fields.title.value)) {
      fields.title.value = fields.title.value.replace(/[\r\n]+/g, ' ');
    }
    if (event.target === clear) {
      password.disabled = reveal.disabled = clear.checked;
      if (clear.checked) password.value = '';
    }
    changed();
  });
  window.addEventListener('storage', (event) => {
    if (isDraftKey(event.key) || event.key === null) refreshDrafts();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flush();
  });
  window.addEventListener('pagehide', flush);
  window.addEventListener('beforeunload', (event) => {
    if ((!flush() || uploading() || busy) && !document.body.dataset.signedOut) {
      event.preventDefault();
    }
  });

  function load(next: Post | null, options: { draft?: LocalDraft; keepLayout?: boolean } = {}) {
    const { draft, keepLayout = false } = options;
    clearTimeout(saveTimer);
    form.dataset.editorSession = String(++session);
    form.reset();
    post = next;
    posts.markEditing(post);
    local = draft;
    pending = false;
    dirty = !!draft;
    error.hidden = true;

    input('post-id').value = post ? String(post.id) : '';
    if (post) {
      for (const key of names) fields[key].value = post[key];
      pinned.checked = !!post.pinned;
      aiGenerated.checked = !!post.ai_generated;
    }
    baseline = JSON.stringify(snapshot());
    if (draft) {
      for (const key of names) fields[key].value = draft.fields[key];
      pinned.checked = draft.fields.pinned;
      aiGenerated.checked = draft.fields.ai_generated;
    }
    password.value = '';
    password.type = 'password';
    password.disabled = reveal.disabled = clear.checked = false;
    reveal.textContent = '显示';
    reveal.setAttribute('aria-pressed', 'false');
    password.placeholder = post?.has_password ? '留空保留原暗语' : '留空则无需暗语';
    byId('post-clear-pw-wrap').hidden = !post?.has_password;
    if (!keepLayout) settings.open = !!post?.has_password;
    byId('post-form-heading').textContent = !post ? '撰写新文稿' : post.draft ? '编辑草稿' : '编辑已发布文稿';
    draftButton.hidden = draftButton.disabled = post?.draft === 0;
    draftButton.textContent = '保存草稿';
    publishButton.textContent = post?.draft === 0 ? '更新文章' : '发布文章';
    for (const control of [draftButton, publishButton]) {
      const shortcut = control === (post?.draft === 0 ? publishButton : draftButton);
      control.title = control.textContent + (shortcut ? ' (⌘S / Ctrl+S)' : '');
      if (shortcut) control.setAttribute('aria-keyshortcuts', 'Meta+S Control+S');
      else control.removeAttribute('aria-keyshortcuts');
    }
    status.textContent = protectedPost() ? paused : draft ? '已恢复本地存稿' : '输入后自动存到本机';
    describe();
    refreshDrafts();
    markdown.reset(keepLayout);
  }

  async function switchTo(next: Post | null, draft?: LocalDraft) {
    if (!ready()) return;
    if (
      !flush() &&
      !(await confirmAction({
        title: '放弃尚未保存的修改？',
        message: '这篇文稿的当前修改没有保存在本机。继续切换将丢失这些修改。',
        confirmLabel: '放弃并切换',
        danger: true,
      }))
    )
      return;
    load(next, { draft });
    showEditor();
    fields.title.focus({ preventScroll: true });
  }

  reset.addEventListener('click', () => switchTo(null));
  button('restore-autosave-btn').addEventListener('click', async () => {
    const draft = readDraft(selection.value);
    if (!draft) {
      refreshDrafts();
      toast('这份存稿已不存在，请检查其他标签页。', 'info');
      return;
    }
    const target = sameSite(draft) && draft.postId ? posts.get(draft.postId) : null;
    if (draft.postId && (!target || target.revision !== draft.revision || target.has_password)) {
      // A stale edit must not overwrite a newer version or recreate a deleted
      // article at its old address. Restore the text as an independent new draft.
      draft.fields.slug = '';
      draft.fields.pinned = false;
      await switchTo(null, draft);
      if (local === draft) toast('无法匹配原文版本，内容已恢复为独立新稿。', 'info');
      return;
    }
    await switchTo(target, draft);
  });
  button('discard-autosave-btn').addEventListener('click', async () => {
    const draft = readDraft(selection.value);
    if (
      draft &&
      (await confirmAction({
        title: '删除本地存稿？',
        message: '仅删除本机的《' + (draft.fields.title || '未命名') + '》存稿，站点上的文稿保持不变。',
        confirmLabel: '删除存稿',
        danger: true,
      }))
    ) {
      if (!removeDraft(draft)) toast('删除存稿失败，请检查浏览器权限。', 'error');
    }
    refreshDrafts();
  });

  async function mutate(action: () => Promise<void>) {
    if (!ready()) return;
    const restoreFocus = rememberFocus(panel);
    busy = panel.inert = true;
    panel.setAttribute('aria-busy', 'true');
    try {
      await action();
    } catch (err) {
      toast(message(err), 'error');
    } finally {
      panel.removeAttribute('aria-busy');
      busy = panel.inert = false;
      restoreFocus?.();
    }
  }

  form.addEventListener('keydown', async (event) => {
    if (event.isComposing || !form.offsetWidth) return;
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      if (event.repeat || !ready()) return;
      if (
        post?.draft === 0 &&
        !clear.checked &&
        !(await confirmAction({
          title: '更新已发布的文章？',
          message: '更新后，能阅读这篇文章的访客将立即看到新内容。',
          confirmLabel: '更新文章',
        }))
      )
        return;
      form.requestSubmit(post?.draft === 0 ? publishButton : draftButton);
    } else if (event.key === 'Enter' && event.target === fields.title) {
      event.preventDefault();
      if (event.repeat) return;
      if (!draftButton.disabled && fields.content.value.trim()) form.requestSubmit(draftButton);
      else markdown.focusBody();
    }
  });

  // An implicit submit saves a draft. Only a record selected in this
  // editor supplies its ID, never a hidden input or local snapshot.
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!ready()) return;
    const draft = event.submitter !== publishButton;
    if (draft && post?.draft === 0) return;
    if (!fields.title.value.trim() || !fields.content.value.trim()) {
      toast('文稿标题与正文不能为空。', 'error');
      if (!fields.title.value.trim()) fields.title.focus();
      else markdown.focusBody();
      return;
    }
    if (password.value && !password.value.trim()) {
      settings.open = true;
      password.focus();
      toast('阅读暗语不能全为空格，请重新输入或留空。', 'error');
      return;
    }
    if (password.value && post && listDrafts().some((d) => sameSite(d) && d.postId === post?.id)) {
      const confirmed = await confirmAction({
        title: '清理这篇文章的其他本地存稿？',
        message: '保存阅读暗语后，会删除这篇文章未合并的本地修订稿。需要保留时，请先取消并另存。',
        confirmLabel: '清理并保存',
        danger: true,
      });
      if (!confirmed) return;
    }
    if (
      clear.checked &&
      !(await confirmAction({
        title: '移除阅读暗语？',
        message: '移除后，任何访客都能在文章发布后阅读全文。',
        confirmLabel: '移除并保存',
        danger: true,
      }))
    )
      return;
    flush();
    markdown.resetDigest();
    error.hidden = true;
    const text = draft ? '草稿已保存' : post?.draft === 0 ? '文章已更新' : '文章已发布';
    await mutate(async () => {
      const control = draft ? draftButton : publishButton;
      const action = control.textContent;
      control.textContent = '保存中…';
      try {
        const result = await requestStudio({
          action: 'save_post',
          id: post?.id,
          revision: post?.revision,
          ...snapshot(),
          access_password: password.value,
          clear_password: clear.checked,
          draft,
        });
        const saved = result.post as Post;
        posts.render(saved);
        clearLocal();
        load(saved, { keepLayout: true });
        if (!protectedPost()) status.textContent = text;
        toast(text);
      } catch (err) {
        control.textContent = action;
        error.textContent = message(err);
        error.hidden = false;
        throw err;
      }
    });
  });

  posts.onAction(async (entry, action) => {
    if (!ready()) return;
    if (action === 'edit') {
      if (entry.id === post?.id) showEditor();
      else await switchTo(entry);
      return;
    }
    const deleting = action === 'delete';
    const current = post?.id === entry.id;
    if (!deleting && current && dirty) {
      toast('请先保存正在编辑的内容，再切换发布状态。', 'info');
      return;
    }
    const operation = deleting ? '删除' : entry.draft ? '发布' : '转为草稿';
    const confirmed = await confirmAction({
      title: operation + '《' + entry.title + '》？',
      message: deleting
        ? '这将永久删除文稿、关联评论、互动记录和这篇文稿的本地存稿。'
        : entry.draft
          ? '将发布最近一次保存到站点的版本，本机未提交的修改会保留在本地。'
          : '转为草稿后，访客将无法继续访问这篇文章。',
      confirmLabel: operation,
      danger: deleting,
    });
    if (!confirmed) return;
    await mutate(async () => {
      const result = await requestStudio({
        action: deleting ? 'delete_post' : 'toggle_post_draft',
        id: entry.id,
        revision: entry.revision,
        draft: !entry.draft,
      });
      if (deleting) {
        posts.remove(entry);
        for (const d of listDrafts()) if (sameSite(d) && d.postId === entry.id) removeDraft(d);
        if (current) load(null);
        else refreshDrafts();
        toast('文稿已删除');
      } else {
        const updated = result.post as Post;
        posts.render(updated);
        if (current) load(updated);
        toast(updated.draft ? '文章已转为草稿' : '文章已发布');
      }
    });
  });

  load(null);
}
