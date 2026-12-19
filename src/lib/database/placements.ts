import sanitizeHtml from 'sanitize-html';
import { db } from './connection';
import { getSettings } from './settings';
import {
  accepts,
  adFormats,
  locations,
  newPlacement,
  purposes,
  scopes,
  snippetFormats,
  trustedCode,
  validPosition,
  type Placement,
  type PlacementKind,
} from '../placements';

export const extensionsPaused = () => /^(true|1)$/i.test(process.env.LUMEN_DISABLE_EXTENSIONS || '');
export class PlacementError extends Error {}
const reject = (message: string): never => {
  throw new PlacementError(message);
};

export function adSellers(client: string, extra: string) {
  const lines = new Set<string>();
  if (/^ca-pub-\d{16}$/.test(client))
    lines.add('google.com, ' + client.slice(3) + ', DIRECT, f08c47fec0942fa0');
  for (const value of extra.split(/\r?\n/)) {
    const line = value.trim();
    if (!line) continue;
    if (
      line.length > 500 ||
      /[\x00-\x1f<>]/.test(line) ||
      !/^(?:#|(?:CONTACT|OWNERDOMAIN|MANAGERDOMAIN|INVENTORYPARTNERDOMAIN|SUBDOMAIN)\s*=|[a-z0-9.-]+\.[a-z]+\s*,\s*[a-z0-9._:/-]+\s*,\s*(?:DIRECT|RESELLER)(?:\s*,\s*[a-z0-9-]+)?\s*(?:#.*)?$)/i.test(
        line
      )
    )
      reject('请检查 ads.txt 格式，每行填写一条平台授权记录。');
    lines.add(line);
  }
  return [...lines].join('\n');
}

function cleanMarkup(value: string, head: boolean) {
  const result = sanitizeHtml(
    value,
    head
      ? {
          allowedTags: ['meta'],
          allowedAttributes: { meta: ['name', 'content'] },
          exclusiveFilter: ({ attribs }) =>
            !/^(?:google-site-verification|baidu-site-verification|msvalidate\.01|[a-z0-9_-]+-site-verification|keywords|theme-color)$/i.test(
              attribs.name || ''
            ),
        }
      : {
          allowedTags: [
            'div',
            'p',
            'span',
            'aside',
            'section',
            'b',
            'strong',
            'a',
            'img',
            'em',
            'i',
            'u',
            'br',
            'hr',
            'ul',
            'ol',
            'li',
            'small',
            'h2',
            'h3',
            'h4',
            'code',
            'pre',
            'blockquote',
            'time',
          ],
          allowedAttributes: {
            a: ['href', 'title', 'rel', 'target', 'data-lumen-track'],
            img: ['src', 'alt', 'width', 'height', 'loading'],
          },
          allowedSchemes: ['https', 'mailto'],
          allowProtocolRelative: false,
          transformTags: {
            a: sanitizeHtml.simpleTransform('a', { rel: 'noopener noreferrer nofollow' }),
            img: sanitizeHtml.simpleTransform('img', { loading: 'lazy' }),
          },
          exclusiveFilter: (frame) => frame.tag === 'img' && !isLocalImage(frame.attribs.src || ''),
        }
  );
  if (!result.trim() || (head && !/^\s*(?:<meta\b[^>]*>\s*)+$/i.test(result)))
    reject(
      head
        ? '安全 HTML 在网页头部只支持站点验证、关键词和主题色 meta 标签。'
        : '过滤后没有可显示的 HTML。请检查内容，图片仅支持本站路径。'
    );
  return result.trim();
}

function isLocalImage(value: string) {
  return /^\/(?!\/)[^?#\s\\]+\.(?:png|jpe?g|webp|gif|avif)$/i.test(value);
}
function secureAddress(value: string, hostOnly = false): string {
  try {
    const url = new URL(value);
    if (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !/[\s*\\]/.test(value) &&
      (!hostOnly || (url.pathname === '/' && !url.search && !url.hash))
    )
      return hostOnly ? url.origin : url.href;
  } catch {
    /* error below */
  }
  return reject(
    hostOnly
      ? '外部来源每行填写一个完整 HTTPS 来源，不能有路径或通配符。'
      : '请填写完整的 HTTPS 落地页地址，不可带账号密码。'
  );
}

function validate(body: Record<string, unknown>, kind: PlacementKind, enabled: boolean) {
  function text(key: string, limit = 150) {
    const value = body[key];
    if (value === undefined) return '';
    if (typeof value !== 'string' || value.includes('\0') || value.length > limit)
      return reject('字段内容无效或过长，请检查后重试。');
    return value.trim();
  }
  const row = newPlacement(kind);
  row.name = text('name', 60);
  if (!row.name) reject('请为这条配置命名。');
  if (
    !Object.hasOwn(kind === 'ad' ? adFormats : snippetFormats, text('format')) ||
    !Object.hasOwn(locations, text('position')) ||
    !Object.hasOwn(scopes, text('scope'))
  )
    reject('请选择有效的类型、页面和插入位置。');
  row.format = text('format') as Placement['format'];
  row.position = text('position') as Placement['position'];
  row.scope = text('scope') as Placement['scope'];
  if (!validPosition(kind, row.position) || !accepts(row.position, row.scope))
    reject('插入位置和页面范围不匹配。');
  row.path = text('path', 300).replace(/\/+$/, '') || (text('path', 300) ? '/' : '');
  if (row.path && !/^\/(?!\/)[^\s\\?#]*$/.test(row.path)) reject('路径应以 / 开头，不含域名、问号或片段。');
  row.priority = Number(body.priority ?? 10);
  if (!Number.isInteger(row.priority) || row.priority < 0 || row.priority > 999)
    reject('排序应为 0 至 999 的整数。');
  row.starts = Number(body.starts || 0);
  row.ends = Number(body.ends || 0);
  if (
    ![row.starts, row.ends].every((t) => Number.isSafeInteger(t) && t >= 0 && t < 8640000000000000) ||
    (row.ends && row.starts >= row.ends)
  )
    reject('请核对起止时间，结束时间应晚于开始时间。');
  row.notice = text('notice', 400);
  if (kind === 'ad') {
    row.advertiser = text('advertiser', 100);
    row.evidence = text('evidence', 1000);
    if (enabled && (!row.advertiser || !row.evidence)) reject('启用前请填写广告主或平台、资质与审核记录。');
    if (row.format === 'direct') {
      row.title = text('title', 100);
      row.summary = text('summary', 240);
      row.image = text('image', 240);
      if (row.image && !isLocalImage(row.image)) reject('请上传本站图片，或填写站内图片路径。');
      row.url = secureAddress(text('url', 1500));
      if (!row.title) reject('请填写广告标题。');
    } else {
      row.purpose = 'ads';
      row.unit = text('unit', 40);
      if (row.format === 'adsense') {
        if (enabled && !/^ca-pub-\d{16}$/.test(getSettings().adsense_client))
          reject('请先在「平台设置」填写 AdSense 发布商 ID。');
        if (!/^\d{1,20}$/.test(row.unit)) reject('AdSense 广告单元 ID 只包含数字。');
      } else if (!/^u\d{1,20}$/.test(row.unit)) reject('百度联盟广告位 ID 应为 u 加数字。');
    }
  } else {
    if (!Object.hasOwn(purposes, text('purpose'))) reject('请选择代码的用途。');
    row.purpose = text('purpose') as Placement['purpose'];
    row.code = text('code', 32000);
    if (!row.code) reject('请输入要插入的代码。');
    if (row.format === 'html') row.code = cleanMarkup(row.code, row.position === 'head');
    if (row.format === 'js' && /<\/?script\b/i.test(row.code))
      reject('纯 JavaScript 请去掉 script 标签，或者选择「原始 HTML + JS」。');
    if (trustedCode(row.format)) {
      if (!row.notice && enabled) reject('请填写公开说明，写明此代码用途和涉及的第三方。');
      const hosts = [
        ...new Set(
          text('hosts', 2000)
            .split(/\s+/)
            .filter(Boolean)
            .map((h) => secureAddress(h, true))
        ),
      ];
      if (hosts.length > 12) reject('每条代码最多允许 12 个外部来源。');
      row.hosts = hosts.join('\n');
    }
  }
  return row;
}

type Stored = { id: number; kind: PlacementKind; config: string; enabled: number; revision: number };
function decode(row: Stored): Placement {
  return {
    ...JSON.parse(row.config),
    id: row.id,
    revision: row.revision,
    kind: row.kind,
    enabled: !!row.enabled,
  };
}

export function listPlacements(activeOnly = false): Placement[] {
  if (activeOnly && extensionsPaused()) return [];
  const rows = db
    .prepare('SELECT * FROM placements' + (activeOnly ? ' WHERE enabled=1' : '') + ' ORDER BY id DESC')
    .all() as Stored[];
  return rows.map(decode);
}

export function mutatePlacement(action: string, body: Record<string, unknown>) {
  const error = (message: string, status = 400) => Response.json({ error: message }, { status });
  const id = Number(body.id || 0);
  const kind = body.kind;
  if (kind !== 'ad' && kind !== 'snippet') return error('类型无效。');
  if (!Number.isSafeInteger(id) || id < 0 || (!id && action !== 'save_placement'))
    return error('请选择一条记录。');
  const perform = () => {
    const old = id
      ? (db.prepare('SELECT * FROM placements WHERE kind=? AND id=?').get(kind, id) as Stored | undefined)
      : undefined;
    if (id && (!old || old.revision !== Number(body.revision)))
      return error('这条记录已在别处修改或删除。请先保留编辑内容，刷新后核对。', 409);
    if (!id && Number(db.prepare('SELECT count(*) AS n FROM placements WHERE kind=?').get(kind)!.n) >= 60)
      return error('每个分类最多保存 60 条记录，请先清理不再使用的配置。');
    const now = Date.now();
    const archive = (event: string, row: Placement) => {
      if (kind === 'ad')
        db.prepare('INSERT INTO ad_history(placement_id, event, snapshot, created_at) VALUES (?,?,?,?)').run(
          row.id,
          event,
          JSON.stringify({ ...row, client: row.format === 'adsense' ? getSettings().adsense_client : '' }),
          now
        );
    };
    if (action === 'delete_placement' && old) {
      archive('delete', decode(old));
      db.prepare('DELETE FROM placements WHERE id=?').run(id);
      return Response.json({ ok: true, id });
    }
    if (action !== 'pause_placement' && typeof body.enabled !== 'boolean') return error('请选择启用状态。');
    const enabled = action === 'pause_placement' ? false : body.enabled === true;
    const row = action === 'pause_placement' && old ? decode(old) : validate(body, kind, enabled);
    if (kind === 'snippet' && enabled && row.hosts) {
      const origins = new Set(row.hosts.split('\n'));
      for (const other of db
        .prepare(
          "SELECT json_extract(config,'$.hosts') AS hosts FROM placements WHERE kind='snippet' AND enabled=1 AND id!=?"
        )
        .all(id)) {
        String(other.hosts || '')
          .split('\n')
          .filter(Boolean)
          .forEach((host) => origins.add(host));
      }
      // Origins are repeated in several CSP directives. Bound the header as well as individual rows.
      if ([...origins].join(' ').length > 1000)
        return error('启用中的外部来源总长度超过 1000 字符，请合并或停用不必要的外部服务。');
    }
    const { id: _id, revision: _rev, enabled: _enabled, kind: _kind, ...fields } = row;
    const config = JSON.stringify(fields);
    const saved = (
      id
        ? db
            .prepare(
              'UPDATE placements SET enabled=?,config=?,revision=revision+1,updated_at=? WHERE id=? RETURNING *'
            )
            .get(Number(enabled), config, now, id)
        : db
            .prepare('INSERT INTO placements(kind,enabled,config,updated_at) VALUES(?,?,?,?) RETURNING *')
            .get(kind, Number(enabled), config, now)
    ) as Stored;
    const result = decode(saved);
    archive(enabled ? 'publish' : 'pause', result);
    return Response.json({ ok: true, entry: result });
  };
  db.exec('BEGIN IMMEDIATE');
  try {
    const response = perform();
    db.exec(response.ok ? 'COMMIT' : 'ROLLBACK');
    return response;
  } catch (err) {
    db.exec('ROLLBACK');
    if (err instanceof PlacementError) return error(err.message);
    throw err;
  }
}
