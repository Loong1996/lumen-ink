import type { APIRoute } from 'astro';
import { isRequestSecure, readBoundedJson } from '../../lib/http';
import { preferenceAge, preferenceCookie, readPreferences } from '../../lib/privacy';

export const POST: APIRoute = async ({ request, cookies, url }) => {
  const data = await readBoundedJson<Record<string, unknown>>(request, 2048).catch(() => null);
  const policy = readPreferences(request);
  if (!data || typeof data.analytics !== 'boolean' || typeof data.ads !== 'boolean')
    return Response.json({ error: '请选择隐私选项。' }, { status: 400 });
  if (data.version !== policy.version && (data.analytics || data.ads))
    return Response.json({ error: '隐私说明已更新，请刷新后重新确认。' }, { status: 409 });
  const value =
    policy.version +
    '.' +
    Number(policy.offerAnalytics && data.analytics) +
    Number(policy.offerAds && data.ads);
  cookies.set(preferenceCookie, value, {
    httpOnly: true,
    secure: isRequestSecure(request, url),
    sameSite: 'lax',
    path: '/',
    maxAge: preferenceAge,
  });
  return Response.json({ ok: true }, { headers: { 'Cache-Control': 'private, no-store' } });
};
