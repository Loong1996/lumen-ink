import { bindOperations } from './operations';
import { bindPlacements } from './placements';
import { bindUploads } from './uploads';
import { bindPagination } from './pagination';
import { bindEditor } from './editor';
import { bindSettings } from './settings';
import { bindEntries } from './entries';
import { bindComments } from './comments';
import { bindNavigation, rememberAddress } from './navigation';
import { requestStudio, confirmAction, postStudio, toast } from './api';

function bindLogin(login: HTMLFormElement) {
  const submit = login.querySelector<HTMLButtonElement>('[type=submit]')!;
  const error = document.getElementById('login-error')!;
  login.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    submit.disabled = true;
    error.hidden = true;
    submit.textContent = '正在验证…';
    try {
      await requestStudio({ action: 'login', password: new FormData(login).get('password') });
      location.reload();
    } catch (err) {
      error.textContent = err instanceof Error ? err.message : '登录失败，请重试。';
      error.hidden = false;
      submit.disabled = false;
      submit.textContent = '进入创作台';
      login.querySelector('input')?.focus();
    }
  });
}

export function bindStudio() {
  document.querySelectorAll<HTMLButtonElement>('[data-reveal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const input = document.getElementById(btn.dataset.reveal!) as HTMLInputElement;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.textContent = show ? '隐藏' : '显示';
      btn.setAttribute('aria-pressed', String(show));
    });
  });
  const login = document.querySelector<HTMLFormElement>('#studio-login-form');
  if (login) return bindLogin(login);

  const theme = document.getElementById('studio-theme')!;
  theme.addEventListener('click', () => {
    const html = document.documentElement;
    const next = html.dataset.theme === 'dark' ? 'light' : 'dark';
    html.dataset.theme = next;
    try {
      localStorage.setItem('lumen-studio-theme', next);
    } catch {
      /* storage is optional */
    }
  });

  const logout = document.querySelector<HTMLButtonElement>('#studio-logout-btn')!;
  logout.addEventListener('click', async () => {
    if (document.querySelector('form[data-uploading], form[inert], [aria-busy="true"]')) {
      document.querySelector<HTMLDialogElement>('#studio-menu')?.close();
      toast('请等待当前操作完成再退出。', 'info');
      return;
    }
    if (
      !(await confirmAction({
        title: '退出创作台？',
        message: '未提交的表单和未保存的暗语文稿修改会丢失。已自动存稿的内容仍保留在当前浏览器。',
        confirmLabel: '退出登录',
      }))
    )
      return;
    logout.disabled = true;
    if (await postStudio({ action: 'logout' }, '已退出登录')) {
      document.body.dataset.signedOut = 'true';
      rememberAddress('/studio', true);
      window.location.reload();
    } else logout.disabled = false;
  });

  // Load the appearance tools only when the owner opens this workspace.
  const appearance = document.getElementById('tab-appearance')!;
  appearance.addEventListener('studio:appearance', async function load() {
    appearance.removeEventListener('studio:appearance', load);
    try {
      const { bindAppearance } = await import('./appearance');
      bindAppearance(appearance);
    } catch {
      appearance.querySelector('[data-appearance-loading]')!.textContent =
        '外观管理加载失败，请检查网络后重新打开这个分区。';
      appearance.addEventListener('studio:appearance', load);
    }
  });
  bindNavigation();
  bindUploads();
  bindEntries();
  bindComments();
  bindPagination();
  bindEditor();
  bindSettings();
  bindOperations();
  bindPlacements();

  const clear = document.querySelector<HTMLButtonElement>('#clear-visit-logs-btn');
  clear?.addEventListener('click', async () => {
    if (
      !(await confirmAction({
        title: '清空访问明细？',
        message: '此操作会删除全部访问明细，保留独立访客档案与汇总数字。',
        confirmLabel: '清空明细',
        danger: true,
      }))
    )
      return;
    clear.disabled = true;
    if (await postStudio({ action: 'clear_visit_logs' }, '访问明细已清空')) {
      document.getElementById('visit-log-table')!.hidden = true;
      document.getElementById('no-visit-logs')!.hidden = false;
      clear.hidden = true;
    } else clear.disabled = false;
  });

  window.addEventListener('beforeunload', (event) => {
    if (!document.body.dataset.signedOut && document.querySelector('form[data-dirty],form[data-uploading]')) {
      event.preventDefault();
    }
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) location.reload();
  });
}
