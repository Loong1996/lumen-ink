export function bindPrivacy(signal: AbortSignal) {
  if (document.documentElement.hasAttribute('data-theme-preview')) return;
  // Remove legacy profiles (including addresses saved by an older composer).
  try {
    const previous = localStorage.getItem('lumen-commenter');
    if (previous) {
      const record = JSON.parse(previous);
      if (record?.remember !== true || record.email !== undefined) localStorage.removeItem('lumen-commenter');
    }
  } catch {
    /* storage can be disabled */
  }
  const prefs = document.querySelector<HTMLFormElement>('#privacy-choices');
  prefs?.addEventListener(
    'submit',
    async (event) => {
      event.preventDefault();
      if (prefs.inert) return;
      const status = prefs.querySelector<HTMLElement>('[role=status]')!;
      const allow = (event as SubmitEvent).submitter?.getAttribute('value') === 'save';
      const values = new FormData(prefs);
      prefs.inert = true;
      status.textContent = '正在保存…';
      try {
        const response = await fetch('/api/preferences', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            version: prefs.dataset.policy,
            analytics: allow && values.has('analytics'),
            ads: allow && values.has('ads'),
          }),
        });
        if (!response.ok) throw new Error((await response.json()).error);
        if (prefs.classList.contains('privacy-prompt')) {
          location.reload();
        } else {
          if (!allow) prefs.querySelectorAll<HTMLInputElement>('input').forEach((el) => (el.checked = false));
          status.textContent = '已保存。下次打开页面时生效，已打开的其他页面请刷新。';
        }
      } catch (err) {
        status.textContent = err instanceof Error ? err.message : '保存失败，请稍后重试。';
      } finally {
        prefs.inert = false;
      }
    },
    { signal }
  );
  const form = document.querySelector<HTMLFormElement>('#feedback-form');
  form?.addEventListener(
    'submit',
    async (event) => {
      event.preventDefault();
      if (form.inert) return;
      const status = form.querySelector<HTMLElement>('[role=status]')!;
      const data = Object.fromEntries(new FormData(form));
      form.inert = true;
      status.textContent = '正在发送…';
      try {
        const response = await fetch('/api/requests', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        });
        const reply = await response.json();
        if (!response.ok) throw new Error(reply.error);
        form.reset();
        status.textContent = '已收到。请保留请求编号 #' + reply.id + '，方便后续联系站长。';
      } catch (err) {
        status.textContent = err instanceof Error ? err.message : '提交失败，请稍后再试。';
      } finally {
        form.inert = false;
      }
    },
    { signal }
  );
  const clear = document.querySelector<HTMLButtonElement>('#forget-personal');
  clear?.addEventListener(
    'click',
    () => {
      try {
        for (const key of [
          'lumen-commenter',
          'lumen-reading-v1',
          'lumen-theme',
          'lumen-scene',
          'lumen-audio',
        ])
          localStorage.removeItem(key);
        clear.textContent = '已清除本机阅读与留言偏好';
      } catch {
        clear.textContent = '请在浏览器设置中清除此站点的数据';
      }
    },
    { signal }
  );
}
