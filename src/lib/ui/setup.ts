import { isPublicEmail } from '../validation';

// The installer uses a standalone document, outside the site's client router.
const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const root = byId('setup');
const errorBox = byId('error');
const reload = byId('reload');

function showError(message = '', restart = false) {
  errorBox.hidden = !message;
  errorBox.textContent = message;
  reload.hidden = !restart;
  if (message) errorBox.scrollIntoView({ block: 'nearest' });
}

class RequestError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

async function send(data: FormData | Record<string, string>) {
  const response = await (data instanceof FormData
    ? fetch('/api/upload', { method: 'POST', body: data })
    : fetch('/api/studio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      }));
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.ok) {
    throw new RequestError(result?.error || '保存失败，请检查连接后重试。', response.status);
  }
  return result;
}

async function submit(form: HTMLFormElement, work: () => Promise<void>) {
  if (form.hasAttribute('aria-busy')) return;
  showError();
  form.setAttribute('aria-busy', 'true');
  const controls = [
    ...form.querySelectorAll<HTMLInputElement | HTMLButtonElement | HTMLTextAreaElement>(
      'input, button, textarea'
    ),
  ].filter((el) => !el.disabled);
  const submitButton = form.querySelector('button[type=submit]')!;
  const label = Array.from(submitButton.childNodes);
  submitButton.textContent = form.id === 'setup-login' ? '正在验证…' : '正在保存…';
  controls.forEach((el) => {
    el.disabled = true;
  });
  try {
    await work();
  } catch (error) {
    if (error instanceof RequestError) {
      showError(error.message, error.status === 409 || (error.status === 401 && form.id !== 'setup-login'));
    } else showError('无法连接到站点，请检查网络后重试。');
  } finally {
    controls.forEach((el) => {
      el.disabled = false;
    });
    submitButton.replaceChildren(...label);
    form.removeAttribute('aria-busy');
  }
}

function login(form: HTMLFormElement) {
  const password = byId<HTMLInputElement>('password');
  const reveal = form.querySelector<HTMLButtonElement>('.reveal')!;
  reveal.onclick = () => {
    const shown = password.type === 'text';
    password.type = shown ? 'password' : 'text';
    reveal.textContent = shown ? '显示' : '隐藏';
    reveal.setAttribute('aria-pressed', String(!shown));
  };
  const copy = byId<HTMLButtonElement>('copy-command');
  if (copy)
    copy.onclick = async () => {
      const command = byId('command');
      try {
        await navigator.clipboard.writeText(command.textContent || '');
        copy.textContent = '已复制';
      } catch {
        window.getSelection()?.selectAllChildren(command);
        copy.textContent = '请手动复制';
      }
      setTimeout(() => {
        copy.textContent = '复制';
      }, 2200);
    };
  if (new URLSearchParams(location.search).has('verified')) {
    showError('浏览器未保留登录状态，请检查 Cookie 设置。开启安全 Cookie 时请使用 HTTPS。');
  }
  form.onsubmit = (event) => {
    event.preventDefault();
    void submit(form, async () => {
      await send({ action: 'login', password: password.value });
      password.value = '';
      location.replace('/setup?verified=1');
    });
  };
}

function configure(form: HTMLFormElement) {
  history.replaceState(null, '', '/setup');
  const profile = byId('profile');
  const preferences = byId('preferences');
  const owner = byId<HTMLInputElement>('owner');
  const brand = byId<HTMLInputElement>('brand');
  const email = byId<HTMLInputElement>('email');
  const intro = byId<HTMLTextAreaElement>('intro');
  const address = byId<HTMLInputElement>('address');
  const newPassword = byId<HTMLInputElement>('new-password');
  const confirm = byId<HTMLInputElement>('confirm');
  const upload = byId<HTMLInputElement>('avatar-input');
  const avatar = byId<HTMLImageElement>('avatar');
  const original = avatar.src;
  const reset = byId('reset-avatar');
  let file: File | undefined;
  let uploaded = '';
  let customTitle = false;

  const theme = () => form.querySelector<HTMLInputElement>('input[name=theme_id]:checked')!.value;
  function preview() {
    byId('preview').dataset.scene = theme();
    const name = owner.value.trim();
    const author = byId('preview-author');
    if (author) author.textContent = name || '站长';
    byId('preview-hi').textContent = name ? 'Hi, I’m' : 'Hello,';
    byId('preview-name').textContent = (name || 'world') + '.';
    byId('preview-brand').textContent = brand.value.trim() || name || '我的小站';
    byId('preview-intro').textContent = intro.value.trim() || '欢迎来到我的小站。';
  }
  function go(step: 2 | 3 | 4) {
    showError();
    root.dataset.step = String(step);
    profile.hidden = step !== 2;
    preferences.hidden = step !== 3;
    form.hidden = step === 4;
    byId('success').hidden = step !== 4;
    root.querySelectorAll('ol li').forEach((node, i) => {
      node.classList.toggle('done', i + 1 < step);
      if (step === i + 1) node.setAttribute('aria-current', 'step');
      else node.removeAttribute('aria-current');
    });
    preview();
    window.scrollTo(0, 0);
    root.querySelector<HTMLElement>('section:not([hidden]) h1')?.focus({ preventScroll: true });
  }
  function useImage(src: string, next?: File) {
    if (avatar.src.startsWith('blob:')) URL.revokeObjectURL(avatar.src);
    avatar.src = byId<HTMLImageElement>('preview-avatar').src = src;
    file = next;
    uploaded = '';
    reset.hidden = !file;
  }
  byId('pick-avatar').onclick = () => upload.click();
  reset.onclick = () => {
    useImage(original);
    showError();
  };
  upload.onchange = async () => {
    const choice = upload.files?.[0];
    upload.value = '';
    if (!choice) return;
    if (
      !['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(choice.type) ||
      choice.size > 10 * 1024 * 1024
    ) {
      showError('请选择 10 MB 以内的 JPG、PNG、WebP 或 GIF 图片。');
      return;
    }
    const src = URL.createObjectURL(choice);
    const test = new Image();
    test.src = src;
    const next = byId<HTMLButtonElement>('continue');
    next.disabled = true;
    try {
      await test.decode();
      useImage(src, choice);
      showError();
    } catch {
      URL.revokeObjectURL(src);
      showError('这张图片无法打开，请重新选择。');
    } finally {
      next.disabled = false;
    }
  };
  form.oninput = () => {
    if (!customTitle) brand.value = owner.value.trim();
    for (const input of [owner, brand, email, confirm, address]) input?.setCustomValidity('');
    preview();
  };
  brand.oninput = () => {
    customTitle = true;
  };
  byId('logout').onclick = async () => {
    try {
      await send({ action: 'logout' });
      location.replace('/setup');
    } catch {
      showError('退出失败，请刷新后重试。', true);
    }
  };
  const nextStep = () => {
    owner.setCustomValidity(owner.value.trim() ? '' : '请填写昵称。');
    email.setCustomValidity(
      email.value && !isPublicEmail(email.value) ? '请填写有效的公开邮箱，或将它留空。' : ''
    );
    if (!owner.reportValidity() || !email.reportValidity()) return;
    if (!customTitle) brand.value = owner.value.trim();
    go(3);
  };
  byId('continue').onclick = nextStep;
  byId('back').onclick = () => go(2);
  form.noValidate = true;
  form.onsubmit = (event) => {
    event.preventDefault();
    if (!profile.hidden) {
      nextStep();
      return;
    }
    brand.setCustomValidity(brand.value.trim() ? '' : '请填写站点名称。');
    if (confirm)
      confirm.setCustomValidity(confirm.value === newPassword.value ? '' : '两次输入的口令不一致。');
    if (!form.reportValidity()) return;
    void submit(form, async () => {
      if (file && !uploaded) {
        const data = new FormData();
        data.set('file', file);
        uploaded = (await send(data)).url;
      }
      await send({
        action: 'complete_setup',
        owner_name: owner.value,
        brand_title: brand.value,
        email: email.value,
        intro: intro.value,
        avatar_url: uploaded,
        theme_id: theme(),
        site_url: address.value,
        new_password: newPassword?.value || '',
      });
      if (newPassword) newPassword.value = confirm.value = '';
      try {
        localStorage.removeItem('lumen-scene');
      } catch {
        /* Storage may be disabled. */
      }
      go(4);
    });
  };
  preview();
}

const loginForm = byId<HTMLFormElement>('setup-login');
if (loginForm) login(loginForm);
else configure(byId<HTMLFormElement>('setup-form'));
