import type { APIRoute } from 'astro';
import { extractClientIp, isValidAdminSession, SESSION_COOKIE } from '../../lib/database';
import { logEvent } from '../../lib/database/operations';
import { getThemeState, mutateTheme, packageContents, makePreview } from '../../lib/themes/store';
import { ThemeError } from '../../lib/themes/error';
import { isRecord } from '../../lib/themes/options';
import { PayloadTooLargeError, readBoundedJson, readBoundedBytes } from '../../lib/http';
import {
  ThemePackageError,
  MAX_THEME_BYTES,
  readThemeZip,
  writeThemeZip,
} from '../../../scripts/theme-package.mjs';

const reject = (error: string, status = 400) => Response.json({ ok: false, error }, { status });
const unauth = () => reject('请登录创作台后再管理主题。', 401);

function failure(error: unknown) {
  if (error instanceof ThemeError) return reject(error.message, error.status);
  if (
    error instanceof ThemePackageError ||
    error instanceof SyntaxError ||
    error instanceof PayloadTooLargeError
  )
    return reject(
      error instanceof SyntaxError ? '配置格式不正确。' : error.message,
      error instanceof PayloadTooLargeError ? 413 : 400
    );
  return reject('处理外观时出错，原配置未更改。请检查数据库及主题包。', 500);
}

export const GET: APIRoute = async ({ url, cookies, clientAddress, request }) => {
  const token = cookies.get(SESSION_COOKIE)?.value;
  if (!isValidAdminSession(token)) return unauth();
  try {
    const state = getThemeState();
    const download = url.searchParams.get('download');
    if (!download) return Response.json({ ok: true, state });
    const id = url.searchParams.get('id');
    const item = state.themes.find((t) => t.id === id && t.available);
    if (!item) return reject('找不到可用主题。', 404);
    const headers = (type: string, filename: string) => ({
      'Content-Type': type,
      'Content-Disposition': 'attachment; filename="' + filename + '"',
      'Cache-Control': 'private, no-store',
    });
    const ip = extractClientIp(request, clientAddress);
    if (download === 'settings') {
      logEvent('theme_export_options', ip, 200, item.id);
      return new Response(JSON.stringify({ themeApi: 1, id, options: item.options }, null, 2) + '\n', {
        headers: headers('application/json; charset=utf-8', item.id + '-settings.json'),
      });
    }
    if (download === 'zip') {
      const { manifest, assets } = packageContents(item);
      const zip = await writeThemeZip(manifest, assets);
      if (!isValidAdminSession(token)) return unauth();
      logEvent('theme_export', ip, 200, item.id);
      return new Response(new Uint8Array(zip), {
        headers: headers('application/zip', item.id + '-' + item.version + '.zip'),
      });
    }
    return reject('未知导出格式。');
  } catch (err) {
    return failure(err);
  }
};

export const POST: APIRoute = async ({ request, cookies, clientAddress }) => {
  const token = cookies.get(SESSION_COOKIE)?.value;
  if (!token || !isValidAdminSession(token)) return unauth();
  const ip = extractClientIp(request, clientAddress);
  try {
    const contentType = request.headers.get('content-type') || '';
    if (/^multipart\/form-data\s*;/i.test(contentType)) {
      const bytes = await readBoundedBytes(request, MAX_THEME_BYTES + 65536);
      const form = await new Response(bytes, { headers: { 'Content-Type': contentType } })
        .formData()
        .catch(() => null);
      const file = form?.get('file');
      const action = form?.get('action');
      const revision = Number(form?.get('revision'));
      if (
        !form ||
        !['install', 'update'].includes(String(action)) ||
        !(file instanceof File) ||
        form.getAll('file').length !== 1 ||
        !file.size ||
        !file.name.toLowerCase().endsWith('.zip')
      )
        return reject('请上传单个 ZIP 主题包。');
      if (file.size > MAX_THEME_BYTES) return reject('主题包不能超过 8 MiB。', 413);
      const bundle = await readThemeZip(new Uint8Array(await file.arrayBuffer()));
      if (!isValidAdminSession(token)) return unauth();
      return Response.json(mutateTheme({ action, id: form.get('id'), revision }, ip, bundle));
    }
    if (!/^application\/json(?:\s*;|$)/i.test(contentType)) return reject('请使用 JSON 提交设置。', 415);
    const body = await readBoundedJson(request, 96 * 1024);
    if (!isRecord(body) || typeof body.action !== 'string') return reject('请求无效。');
    if (!isValidAdminSession(token)) return unauth();
    if (body.action === 'preview') return Response.json(makePreview(body, token));
    return Response.json(mutateTheme(body, ip));
  } catch (err) {
    return failure(err);
  }
};
