let toastTimer: number | undefined;
export function toast(msg: string, kind: 'success' | 'error' | 'info' = 'success') {
  const el = document.getElementById('studio-toast');
  if (!el) return;
  clearTimeout(toastTimer);
  el.dataset.kind = kind;
  el.textContent = msg;
  toastTimer = window.setTimeout(() => (el.textContent = ''), kind === 'error' ? 7500 : 3200);
}

export async function requestStudio(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await fetch('/api/studio', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error('无法连接到站点，请检查网络并重试。');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.ok) {
    throw new Error(data?.error || '操作未完成，请重试。');
  }
  return data;
}

export async function postStudio(payload: Record<string, unknown>, message = '已保存'): Promise<boolean> {
  try {
    await requestStudio(payload);
    toast(message);
    return true;
  } catch (err) {
    toast(err instanceof Error ? err.message : '操作未完成', 'error');
    return false;
  }
}

interface Confirmation {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
}

export function confirmAction({ title, message, confirmLabel, danger }: Confirmation): Promise<boolean> {
  const dialog = document.querySelector<HTMLDialogElement>('#studio-confirm')!;
  if (dialog.open) return Promise.resolve(false);
  dialog.querySelector('#confirm-title')!.textContent = title;
  dialog.querySelector('#confirm-message')!.textContent = message;
  const button = dialog.querySelector<HTMLButtonElement>('#confirm-action')!;
  button.textContent = confirmLabel;
  button.className = danger ? 'primary destructive' : 'primary';
  const form = dialog.querySelector('form')!;
  return new Promise((resolve) => {
    // Native close events can arrive after the next dialog has opened. Resolve
    // the current operation from its own submit or Escape event instead.
    const listeners = new AbortController();
    const finish = (accepted: boolean) => {
      listeners.abort();
      dialog.close();
      resolve(accepted);
    };
    form.addEventListener(
      'submit',
      (event) => {
        event.preventDefault();
        finish(event.submitter === button);
      },
      { signal: listeners.signal }
    );
    dialog.addEventListener(
      'cancel',
      (event) => {
        event.preventDefault();
        finish(false);
      },
      { signal: listeners.signal }
    );
    dialog.showModal();
  });
}
