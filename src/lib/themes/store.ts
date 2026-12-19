import { randomUUID, createHash } from 'node:crypto';
import semver from 'semver';
import { db } from '../database/connection';
import { getSettings, type SiteSettings } from '../database/settings';
import { SESSION_COOKIE, isValidAdminSession } from '../database/auth';
import { logEvent } from '../database/operations';
import { PAPER_ONLY } from '../edition';
import { assetUrl, builtinThemes, defaultTheme, isSafeTheme, toItem } from './catalog';
import { developerThemes } from './developer';
import { validateOptions, applyOverrides, overridesFor } from './options';
import { ThemeError, invalid } from './error';
import { validateManifest } from '../../../scripts/theme-manifest.mjs';
import type { ThemeState, ThemeItem, ThemeManifest, ResolvedTheme } from './types';
import type { AstroCookies } from 'astro';

type Installed = {
  id: string;
  manifest: string;
  files: string;
  prior_manifest: string | null;
  prior_files: string | null;
  prior_options: string | null;
};
type Bundle = { manifest: ThemeManifest; assets: Map<string, Uint8Array> };
type StateRow = { active: string; previous: string; revision: number };
const readState = () =>
  db.prepare('SELECT active,previous,revision FROM theme_state WHERE singleton=1').get() as StateRow;
function installed(row: Installed, settings: SiteSettings): ThemeItem {
  const m = validateManifest(JSON.parse(row.manifest));
  const files: string[] = JSON.parse(row.files);
  if (m.id !== row.id || !Array.isArray(files) || files.some((f) => typeof f !== 'string'))
    throw new ThemeError('主题包数据异常。');
  return toItem(m, settings, files, !!row.prior_manifest, 'package');
}

function findAvailable(id: string, settings: SiteSettings) {
  let result = [...builtinThemes(settings), ...developerThemes(settings)].find(
    (t) => t.id === id && t.available
  );
  if (!result) {
    const row = db.prepare('SELECT * FROM theme_packages WHERE id=?').get(id) as Installed | undefined;
    if (row)
      try {
        result = installed(row, settings);
      } catch {
        return undefined;
      }
  }
  if (!result) return;
  const options = db.prepare('SELECT overrides FROM theme_options WHERE id=?').get(id);
  return applyOverrides(result, options ? String(options.overrides) : undefined);
}
function storedThemes(settings: SiteSettings) {
  const all = [...builtinThemes(settings), ...developerThemes(settings)];
  for (const row of db.prepare('SELECT * FROM theme_packages ORDER BY id').all() as Installed[]) {
    try {
      all.push(installed(row, settings));
    } catch {
      // Keep recovery reachable even if a restored package is no longer supported.
      const base = all.find((t) => t.id === 'minimal')!;
      all.push({
        ...base,
        id: row.id,
        name: row.id,
        description: '主题包损坏或与当前版本不兼容，请卸载后重新安装。',
        version: '—',
        author: '',
        source: 'package',
        preview: '',
        available: false,
      });
    }
  }
  const overrides = new Map(
    db
      .prepare('SELECT id,overrides FROM theme_options')
      .all()
      .map((row) => [String(row.id), String(row.overrides)])
  );
  return all.map((t) => applyOverrides(t, overrides.get(t.id)));
}

export function getThemeState(): ThemeState {
  const state = readState();
  const themes = storedThemes(getSettings());
  const available = (id: string) => themes.some((t) => t.id === id && t.available);
  const active = available(state.active) ? state.active : defaultTheme;
  return {
    active,
    defaultId: defaultTheme,
    previous: state.previous !== active && available(state.previous) ? state.previous : null,
    revision: state.revision,
    paperOnly: PAPER_ONLY,
    forcedDefault: isSafeTheme(),
    themes,
  };
}
const previews = new Map<
  string,
  { owner: string; expires: number; theme: ResolvedTheme; revision: number }
>();
const ownerKey = (token: string) => createHash('sha256').update(token).digest('hex');

function resolve(item: ThemeItem, previewId?: string): ResolvedTheme {
  return {
    id: item.id,
    name: item.name,
    engine: item.engine,
    source: item.source,
    options: item.options,
    coverUrl: item.options.cover ? assetUrl(item.id, item.options.cover, item.version) : '',
    preview: !!previewId,
    previewId,
  };
}
export function resolveRequestTheme(url: URL, cookies: AstroCookies, settings: SiteSettings): ResolvedTheme {
  const base = builtinThemes(settings).find((t) => t.id === defaultTheme)!;
  if (isSafeTheme()) return resolve(base);
  const current = readState();
  const id = url.searchParams.get('themePreview');
  if (id) {
    const entry = previews.get(id);
    const token = cookies.get(SESSION_COOKIE)?.value;
    if (
      entry &&
      entry.expires > Date.now() &&
      entry.revision === current.revision &&
      token &&
      entry.owner === ownerKey(token) &&
      isValidAdminSession(token)
    )
      return entry.theme;
  }
  const stored = findAvailable(current.active || defaultTheme, settings);
  return resolve(stored || findAvailable(defaultTheme, settings) || base);
}

export function makePreview(body: Record<string, unknown>, token: string) {
  const state = getThemeState();
  checkRevision(body, state);
  if (state.forcedDefault) throw new ThemeError('当前处于安全模式，关闭 LUMEN_SAFE_THEME 后才能预览。', 409);
  const item = select(state, body.id);
  const id = randomUUID();
  const options = body.options === undefined ? item.options : validateOptions(item, body.options);
  const now = Date.now();
  for (const [key, entry] of previews) if (entry.expires <= now) previews.delete(key);
  if (previews.size >= 64) previews.delete(previews.keys().next().value!);
  previews.set(id, {
    owner: ownerKey(token),
    theme: resolve({ ...item, options }, id),
    expires: now + 15 * 60_000,
    revision: state.revision,
  });
  return { ok: true, state, previewUrl: '/?themePreview=' + id };
}

function checkRevision(body: Record<string, unknown>, state: ThemeState) {
  if (body.revision !== state.revision) throw new ThemeError('外观已在其他窗口更新，请刷新后再试。', 409);
}
function select(state: ThemeState, id: unknown, requireAvailable = true) {
  const item = state.themes.find((t) => t.id === id);
  if (!item) throw new ThemeError('主题不存在。', 404);
  if (requireAvailable && !item.available) throw new ThemeError('当前版本无法使用此主题。', 409);
  return item;
}
function storeOptions(id: string, overrides: string) {
  db.prepare(
    'INSERT INTO theme_options(id,overrides) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET overrides=excluded.overrides'
  ).run(id, overrides);
}
function changeVersion(action: string, item: ThemeItem) {
  if (item.source !== 'package') invalid('只有安装的主题包支持此操作。');
  const row = db.prepare('SELECT * FROM theme_packages WHERE id=?').get(item.id) as Installed;
  if (action === 'uninstall') {
    db.prepare('DELETE FROM theme_packages WHERE id=?').run(item.id);
    db.prepare('DELETE FROM theme_assets WHERE id=?').run(item.id);
    db.prepare('DELETE FROM theme_options WHERE id=?').run(item.id);
    db.prepare("UPDATE theme_state SET previous='' WHERE previous=?").run(item.id);
    db.prepare("UPDATE theme_state SET active='' WHERE active=?").run(item.id);
    return;
  }
  if (!row.prior_manifest || !row.prior_files) throw new ThemeError('没有可回退的上一版本。', 409);
  const m = validateManifest(JSON.parse(row.prior_manifest));
  if (m.id !== item.id) invalid('历史版本不匹配。');
  db.prepare('DELETE FROM theme_assets WHERE id=? AND version<>?').run(item.id, m.version);
  db.prepare(
    `UPDATE theme_packages SET manifest=prior_manifest,files=prior_files,prior_manifest=NULL,
      prior_options=NULL,prior_files=NULL WHERE id=?`
  ).run(item.id);
  storeOptions(item.id, row.prior_options || '{}');
}

function install(body: Record<string, unknown>, state: ThemeState, bundle: Bundle) {
  const { manifest: m, assets } = bundle;
  const item = state.themes.find((t) => t.id === m.id);
  const fileList = JSON.stringify([...assets.keys()]);
  const json = JSON.stringify(m);
  if (body.action === 'install') {
    if (item) throw new ThemeError('主题 ID 已存在。请使用主题列表中的更新操作。', 409);
    if (state.themes.filter((t) => t.source === 'package').length >= 24)
      invalid('最多安装 24 个主题包，请先卸载不用的主题。');
    db.prepare('INSERT INTO theme_packages(id,manifest,files) VALUES(?,?,?)').run(m.id, json, fileList);
  } else {
    if (!item || m.id !== body.id || item.source !== 'package')
      return invalid('所选主题和上传包的 ID 不一致。');
    if (!item.available || !semver.gt(m.version, item.version))
      throw new ThemeError('请上传相同 ID 且版本号更高的主题包。', 409);
    // Keep the live release plus one complete previous release, including
    // any overrides which point at assets removed by this update.
    db.prepare('DELETE FROM theme_assets WHERE id=? AND version<>?').run(m.id, item.version);
    db.prepare(
      `UPDATE theme_packages SET prior_manifest=manifest,prior_files=files,
      prior_options=(SELECT overrides FROM theme_options WHERE id=?),manifest=?,files=? WHERE id=?`
    ).run(m.id, json, fileList, m.id);
    const next = toItem(m, getSettings(), [...assets.keys()], true, 'package');
    const custom = overridesFor(item, item.options);
    if (custom.cover && !next.covers.includes(String(custom.cover))) delete custom.cover;
    const options = validateOptions(next, custom);
    storeOptions(m.id, JSON.stringify(overridesFor(next, options)));
  }
  const insert = db.prepare('INSERT INTO theme_assets(id,version,path,bytes) VALUES(?,?,?,?)');
  for (const [path, bytes] of assets) insert.run(m.id, m.version, path, bytes);
  return m.id;
}

export function mutateTheme(body: Record<string, unknown>, ip: string, bundle?: Bundle) {
  const action = String(body.action);
  db.exec('BEGIN IMMEDIATE');
  try {
    const state = getThemeState();
    checkRevision(body, state);
    let id: string;
    if (action === 'install' || action === 'update') {
      if (!bundle) return invalid('请上传 ZIP 主题包。');
      id = install(body, state, bundle);
    } else {
      const item = select(state, action === 'restore' ? defaultTheme : body.id, action !== 'uninstall');
      id = item.id;
      switch (action) {
        case 'activate':
        case 'restore': {
          if (state.active !== id || readState().active !== id)
            db.prepare('UPDATE theme_state SET active=?,previous=? WHERE singleton=1').run(id, state.active);
          break;
        }
        case 'reset':
          db.prepare('DELETE FROM theme_options WHERE id=?').run(id);
          break;
        case 'save':
        case 'import': {
          const options = validateOptions(item, body.options);
          storeOptions(id, JSON.stringify(overridesFor(item, options)));
          break;
        }
        case 'uninstall':
          if (state.active === id) throw new ThemeError('请切换到其他主题后再卸载。', 409);
          changeVersion(action, item);
          break;
        case 'rollback':
          changeVersion(action, item);
          break;
        default:
          return invalid('未知的外观操作。');
      }
    }
    db.exec('UPDATE theme_state SET revision=revision+1 WHERE singleton=1');
    logEvent('theme_' + action, ip, 200, id);
    const next = getThemeState();
    db.exec('COMMIT');
    return { ok: true, state: next, installed: bundle ? id : undefined };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function packageContents(item: ThemeItem): Bundle {
  const row = db.prepare('SELECT manifest FROM theme_packages WHERE id=?').get(item.id);
  if (!row || item.source !== 'package') return invalid('仅安装包主题可以导出 ZIP。');
  const manifest = validateManifest(JSON.parse(String(row.manifest)));
  const assets = new Map<string, Uint8Array>();
  for (const r of db
    .prepare('SELECT path,bytes FROM theme_assets WHERE id=? AND version=? ORDER BY path')
    .all(item.id, manifest.version))
    assets.set(String(r.path), r.bytes as Uint8Array);
  return { manifest, assets };
}
