import { bindUploads } from './uploads';
import { bindPagination } from './pagination';
import { bindEditor } from './editor';
import { bindSettings } from './settings';
import { postStudio } from './api';

export function bindStudio() {
  if (!document.getElementById('studio-login-form') && !document.getElementById('post-editor-form')) return;
  const loginForm = document.getElementById('studio-login-form') as HTMLFormElement | null;
  loginForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(loginForm);
    const errEl = document.getElementById('login-error');
    const res = await fetch('/api/studio', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'login', password: fd.get('password') }),
    });
    if (res.ok) {
      window.location.reload();
    } else {
      const data = await res.json();
      if (errEl) {
        errEl.textContent = data.error || '登录失败';
        errEl.classList.remove('hidden');
      }
    }
  });

  document.getElementById('studio-logout-btn')?.addEventListener('click', async () => {
    await fetch('/api/studio', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'logout' }),
    });
    window.location.reload();
  });

  // Sidebar Tabs switching + session persistence
  const tabBtns = document.querySelectorAll('.studio-tab-btn');
  const panels = document.querySelectorAll('.studio-panel');

  function activateTab(targetId: string) {
    if (!targetId || !document.getElementById(targetId)) return;
    try {
      sessionStorage.setItem('lumen-studio-tab', targetId);
    } catch {
      // ignore
    }

    tabBtns.forEach((b) => {
      const isMatch = b.getAttribute('data-tab-target') === targetId;
      const badge = b.querySelector('.studio-tab-badge');
      if (isMatch) {
        b.classList.add('bg-accent', 'font-medium', 'text-white', 'shadow-xs');
        b.classList.remove('text-neutral-8', 'hover:bg-paper/80', 'hover:text-neutral-10');
        badge?.classList.add('bg-white/20', 'text-white');
        badge?.classList.remove(
          'bg-paper',
          'text-neutral-6',
          'ring-1',
          'ring-border',
          'bg-accent/15',
          'text-accent'
        );
      } else {
        b.classList.remove('bg-accent', 'font-medium', 'text-white', 'shadow-xs');
        b.classList.add('text-neutral-8', 'hover:bg-paper/80', 'hover:text-neutral-10');
        badge?.classList.remove('bg-white/20', 'text-white');
        badge?.classList.add('bg-paper', 'text-neutral-6', 'ring-1', 'ring-border');
      }
    });

    panels.forEach((p) => {
      if (p.id === targetId) {
        p.classList.remove('hidden');
        if (p.id !== 'tab-profile' && p.id !== 'tab-visitors') p.classList.add('grid');
      } else {
        p.classList.add('hidden');
        p.classList.remove('grid');
      }
    });
  }

  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-tab-target') || '';
      activateTab(targetId);
    });
  });

  try {
    const savedTab = sessionStorage.getItem('lumen-studio-tab');
    if (savedTab && document.getElementById(savedTab)) {
      activateTab(savedTab);
    }
  } catch {
    // ignore
  }

  const jumpToAvatarCard = () => {
    activateTab('tab-profile');
    document.getElementById('avatar-studio-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  document.getElementById('sidebar-avatar-shortcut')?.addEventListener('click', jumpToAvatarCard);
  document.getElementById('sidebar-avatar-text-btn')?.addEventListener('click', jumpToAvatarCard);

  bindUploads();
  bindPagination();
  bindEditor();
  bindSettings();

  // Note, Curation, Friend, Project, Timeline forms
  const bindSimpleForm = (formId: string, actionName: string) => {
    const f = document.getElementById(formId) as HTMLFormElement | null;
    f?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(f);
      postStudio({ action: actionName, ...Object.fromEntries(fd.entries()) });
    });
  };

  bindSimpleForm('note-editor-form', 'save_note');
  bindSimpleForm('curation-editor-form', 'save_curation');
  bindSimpleForm('friend-editor-form', 'save_friend');
  bindSimpleForm('project-editor-form', 'save_project');
  bindSimpleForm('timeline-editor-form', 'save_timeline');

  // Approve friend button
  document.querySelectorAll('.approve-friend-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.getAttribute('data-approve-id'));
      postStudio({ action: 'approve_friend', id });
    });
  });

  // Direct admin reply to comment
  document.querySelectorAll('.admin-reply-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const parentId = Number(btn.getAttribute('data-cm-id'));
      const targetKey = btn.getAttribute('data-cm-key') || '';
      const author = btn.getAttribute('data-cm-author') || '';
      const replyText = prompt(`以「作者」身份回复 @${author}：`);
      if (!replyText || !replyText.trim()) return;
      postStudio({
        action: 'reply_comment',
        parent_id: parentId,
        target_key: targetKey,
        content: replyText.trim(),
      });
    });
  });

  document.getElementById('clear-visit-logs-btn')?.addEventListener('click', () => {
    if (!confirm('确认清空访问流水明细吗？（独立访客 UV 汇总将保留）')) return;
    postStudio({ action: 'clear_visit_logs' });
  });

  // Delete buttons
  document.querySelectorAll('.del-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!confirm('确认删除此条目吗？')) return;
      const action = btn.getAttribute('data-del-action');
      const id = Number(btn.getAttribute('data-del-id'));
      postStudio({ action, id });
    });
  });
}
