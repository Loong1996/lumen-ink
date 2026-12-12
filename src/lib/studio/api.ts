export const toast = (msg: string) => {
  const el = document.getElementById('studio-toast');
  if (el) el.textContent = msg;
};

export async function postStudio(payload: Record<string, unknown>) {
  const res = await fetch('/api/studio', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (res.ok) {
    toast('已保存 ✓');
    setTimeout(() => window.location.reload(), 320);
  } else {
    const data = await res.json();
    alert(data.error || '操作失败');
  }
}
