import { confirmAction, requestStudio, toast } from './api';

export function bindOperations() {
  const protect = document.getElementById('limit-public') as HTMLButtonElement;
  protect.addEventListener('click', async () => {
    if (
      !(await confirmAction({
        title: '关闭非必要互动与统计？',
        message:
          '将关闭访客留言、点赞、友链申请、访问统计、公开访客数字、公开问答与赞赏。不会删除已有内容，也不会修改广告和自定义代码。',
        confirmLabel: '确认关闭',
      }))
    )
      return;
    const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-switch-key]')).filter(
      (el) => el.dataset.switchKey !== 'enable_ambient_sound'
    );
    if (buttons.some((el) => el.disabled)) return toast('请等开关保存完成。', 'info');
    protect.disabled = true;
    buttons.forEach((btn) => (btn.disabled = true));
    try {
      await requestStudio({
        action: 'save_settings',
        settings: Object.fromEntries(buttons.map((btn) => [btn.dataset.switchKey, '0'])),
      });
      buttons.forEach((btn) => btn.setAttribute('aria-checked', 'false'));
      toast('已关闭，可在「功能开关」逐项恢复。');
    } catch (err) {
      toast(err instanceof Error ? err.message : '设置未保存', 'error');
    } finally {
      buttons.forEach((btn) => (btn.disabled = false));
      protect.disabled = false;
    }
  });

  const clear = document.querySelector<HTMLButtonElement>('#clear-visitors');
  clear?.addEventListener('click', async () => {
    if (
      !(await confirmAction({
        title: '永久清空访客数据？',
        message: '将删除访问明细和所有独立访客档案。保留文章和网站总浏览量、安全事件及备份。',
        confirmLabel: '清空访客数据',
        danger: true,
      }))
    )
      return;
    clear.disabled = true;
    try {
      await requestStudio({ action: 'clear_visitors' });
      const box = document.getElementById('tab-visitors')!;
      for (const id of ['visitor-table', 'visit-log-table', 'clear-visit-logs-btn', 'clear-visitors'])
        box.querySelector('#' + id)?.remove();
      box.querySelectorAll('dd').forEach((el, i) => {
        if (i !== 1) el.textContent = '0';
      });
      document.getElementById('no-visit-logs')!.hidden = false;
      toast('访客档案与明细已清空');
    } catch (err) {
      clear.disabled = false;
      toast(err instanceof Error ? err.message : '清空失败', 'error');
    }
  });

  for (const form of document.querySelectorAll<HTMLFormElement>('form[data-request-id]')) {
    form.addEventListener('input', () => (form.dataset.dirty = 'true'));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (form.inert) return;
      const resolution = String(new FormData(form).get('resolution') || '').trim();
      form.inert = true;
      try {
        await requestStudio({ action: 'close_request', id: form.dataset.requestId, resolution });
        const done = document.createElement('p');
        done.className = 'field-note';
        done.textContent = '已处理 · ' + resolution;
        form.replaceWith(done);
        const label = document.getElementById('open-requests')!;
        const num = String(Math.max(0, Number(label.dataset.open) - 1));
        label.dataset.open = num;
        label.textContent = num + ' 项待处理';
        document.querySelector('[data-count-for=requests]')!.textContent = num;
        toast('处理记录已保存。');
      } catch (err) {
        toast(err instanceof Error ? err.message : '提交失败', 'error');
      } finally {
        form.inert = false;
      }
    });
  }
}
