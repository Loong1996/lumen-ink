import { randomBytes } from 'node:crypto';
import { parse, parseFragment, type DefaultTreeAdapterMap } from 'parse5';
import type { SiteSettings } from './database/settings';
import { extensionsPaused } from './database/placements';
import { readPreferences } from './privacy';
import { accepts, type Scope, type Placement } from './placements';

export type PublicPage = {
  entries: Placement[];
  client: string;
  nonce?: string;
  hosts: string[];
  baidu: boolean;
  google: boolean;
};

export function publicPage(
  request: Request,
  settings: SiteSettings,
  scope: Scope | null,
  inline = false
): PublicPage {
  const policy = readPreferences(request, settings);
  if (!scope || policy.privateSession || extensionsPaused())
    return { entries: [], client: '', hosts: [], baidu: false, google: false };
  let path = new URL(request.url).pathname.replace(/\/+$/, '') || '/';
  try {
    path = decodeURI(path);
  } catch {
    /* malformed escapes cannot select a different page */
  }
  const client = settings.adsense_client;
  const entries = policy.entries
    .filter((row) => {
      if (row.position === 'article_inline' && !inline) return false;
      if (!accepts(row.position, scope) || (row.scope !== 'all' && row.scope !== scope)) return false;
      if (row.path && row.path !== path) return false;
      if (row.format === 'adsense' && !client) return false;
      return row.purpose === 'functional' || policy[row.purpose];
    })
    .sort((a, b) => a.priority - b.priority || a.id - b.id);
  const google = entries.some((r) => r.format === 'adsense');
  const baidu = entries.some((r) => r.format === 'baidu');
  const hosts = [...new Set(entries.flatMap((r) => r.hosts.split('\n')).filter(Boolean))];
  const nonce = google ? randomBytes(18).toString('base64') : undefined;
  return { entries, client, google, baidu, hosts, nonce };
}

export function pageCsp(page?: PublicPage) {
  const extra = page?.hosts || [];
  const baidu = page?.baidu
    ? [
        'https://cpro.baidustatic.com',
        'https://*.baidustatic.com',
        'https://*.baidu.com',
        'https://*.bdstatic.com',
      ]
    : [];
  // AdSense requires strict-dynamic. Only pages which actually run that provider
  // receive a fresh nonce. No custom hosts on the admin console or private pages.
  const sources = [...extra, ...baidu];
  const resources = page?.google ? ['https:'] : sources;
  const script = page?.nonce
    ? ["'nonce-" + page.nonce + "'", "'strict-dynamic'", "'wasm-unsafe-eval'"]
    : ["'self'", "'unsafe-inline'", "'wasm-unsafe-eval'", 'blob:', ...sources];
  return [
    "default-src 'self'",
    'script-src ' + script.join(' '),
    "worker-src 'self' blob:",
    "style-src 'self' 'unsafe-inline' " + resources.join(' '),
    "font-src 'self' data: " + resources.join(' '),
    "img-src 'self' https: http: data: blob:",
    "media-src 'self' blob: data:",
    "connect-src 'self' blob: data: " + resources.join(' '),
    "frame-src 'self' " + resources.join(' '),
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ]
    .map((s) => s.trim())
    .join('; ');
}

// Astro emits type=module tags after templates are compiled. Only add a nonce
// to these built assets, never to arbitrary tags in the rendered document.
type Element = DefaultTreeAdapterMap['element'];
function nonceScripts(
  html: string,
  nonce: string,
  fragment: boolean,
  permit: (src: string, type: string) => boolean
) {
  const tree = fragment
    ? parseFragment(html, { sourceCodeLocationInfo: true })
    : parse(html, { sourceCodeLocationInfo: true });
  const offsets: number[] = [];
  const queue: DefaultTreeAdapterMap['node'][] = [tree];
  while (queue.length) {
    const node = queue.pop()!;
    if ('childNodes' in node) for (const child of node.childNodes) queue.push(child);
    if (node.nodeName !== 'script' || !('attrs' in node)) continue;
    const element = node as Element;
    const attr = (name: string) => element.attrs.find((a) => a.name === name)?.value || '';
    const loc = element.sourceCodeLocation?.startTag;
    if (loc && !attr('nonce') && permit(attr('src'), attr('type'))) offsets.push(loc.startOffset + 7);
  }
  const chunks: string[] = [];
  let pos = 0;
  for (const index of offsets.sort((a, b) => a - b)) {
    chunks.push(html.slice(pos, index), ' nonce="' + nonce + '"');
    pos = index;
  }
  return chunks.join('') + html.slice(pos);
}
export function nonceBuiltModules(html: string, nonce: string) {
  return nonceScripts(
    html,
    nonce,
    false,
    (src, type) => type === 'module' && /^\/_astro\/[a-zA-Z0-9_.-]+\.js$/.test(src)
  );
}
export function trustedMarkup(row: Placement, nonce?: string) {
  if (!nonce || row.format !== 'embed') return row.code;
  return nonceScripts(row.code, nonce, true, (src) => {
    if (!src || /^\/(?![\\/])/.test(src)) return true;
    try {
      return row.hosts.split('\n').includes(new URL(src).origin);
    } catch {
      return false;
    }
  });
}
