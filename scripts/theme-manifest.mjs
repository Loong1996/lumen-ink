// Shared by the development tools and the server. Only a closed, declarative
// vocabulary can reach the theme renderer.
import { styleMapCss } from './theme-styles.mjs';
import validVersion from 'semver/functions/valid.js';

export const MAX_THEME_BYTES = 8 * 1024 * 1024;
export const MAX_ENTRIES = 64;
export const MAX_IMAGES = 32;
export const MAX_EXPANDED = 12 * 1024 * 1024;
export const MAX_MANIFEST = 64 * 1024;
export const MAX_IMAGE = 4 * 1024 * 1024;

export class ThemePackageError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ThemePackageError';
  }
}

export function ensure(condition, message) {
  if (!condition) throw new ThemePackageError(message);
}

const reserved = new Set([
  'lumen',
  'washi',
  'ink',
  'folio',
  'minimal',
  'default',
  'admin',
  'studio',
  'api',
  'assets',
  'setup',
  'privacy',
  'themes',
  'constructor',
  'prototype',
]);
const sections = ['intro', 'posts', 'projects', 'notes', 'curations', 'letter', 'heatmap'];
const properties = [
  'themeApi',
  'id',
  'name',
  'version',
  'author',
  'description',
  'engine',
  'preview',
  'defaults',
  'styles',
];
const colors = ['accent', 'darkAccent', 'background', 'darkBackground'];
const options = [
  ...colors,
  'font',
  'width',
  'radius',
  'archive',
  'home',
  'heroTitle',
  'heroSubtitle',
  'cover',
  'postLimit',
  'showSummary',
  'showToc',
];

const previewPattern = /^preview\.(?:webp|png|jpe?g)$/;
const imagePattern =
  /^assets\/(?:[a-z0-9][a-z0-9_-]{0,63}\/){0,3}[a-z0-9][a-z0-9_-]{0,63}\.(?:webp|png|jpe?g)$/;
const folderPattern = /^assets\/(?:[a-z0-9][a-z0-9_-]{0,63}\/){0,3}$/;
const forbiddenText = /[<>\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u;

export function checkFile(name, size) {
  ensure(typeof name === 'string' && name.length <= 160, '文件路径不能超过 160 个字符。');
  if (name === 'theme.json') {
    ensure(size > 0 && size <= MAX_MANIFEST, 'theme.json 不能为空或超过 64 KiB。');
    return;
  }
  if (name.endsWith('/')) {
    ensure(folderPattern.test(name) && !size, '只允许 assets/ 及其下最多三级子目录。');
    return;
  }
  const shown = /^[\p{L}\p{N} ./_-]+$/u.test(name) ? '「' + name + '」' : '该文件';
  ensure(
    previewPattern.test(name) || imagePattern.test(name),
    shown + ' 不符合主题目录规范。请使用小写的 preview 文件名或 assets/ 下的 PNG、JPEG、WebP 图片。'
  );
  ensure(size > 0 && size <= MAX_IMAGE, '每张图片必须有内容且不能超过 4 MiB。');
}

function fields(input, allowed, label) {
  ensure(
    input && typeof input === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(input)),
    label + ' 必须是 JSON 对象。'
  );
  for (const field of Object.keys(input)) {
    const shown = /^[a-zA-Z0-9_-]{1,48}$/.test(field) ? '「' + field + '」' : '';
    ensure(allowed.includes(field), label + ' 含有不支持的字段' + shown + '。');
  }
}

function text(value, label, limit, required = false) {
  ensure(
    typeof value === 'string' &&
      (!required || value.trim()) &&
      value.length <= limit &&
      !forbiddenText.test(value),
    label + ' 应为' + (required ? '非空' : '') + '单行纯文本，最多 ' + limit + ' 个字符。'
  );
  return value.trim();
}

function validateDefaults(input) {
  fields(input, options, 'defaults');
  const defaults = {};
  for (const [key, value] of Object.entries(input)) {
    if (colors.includes(key)) {
      ensure(typeof value === 'string' && /^#[a-fA-F\d]{6}$/.test(value), key + ' 请使用 #rrggbb 格式。');
    } else if (key === 'font') {
      ensure(['serif', 'sans', 'mono'].includes(value), 'font 应为 serif、sans 或 mono。');
    } else if (key === 'archive') {
      ensure(['list', 'grid'].includes(value), 'archive 应为 list 或 grid。');
    } else if (key === 'width' || key === 'radius' || key === 'postLimit') {
      const [min, max] = { width: [620, 1280], radius: [0, 32], postLimit: [1, 12] }[key];
      ensure(
        Number.isInteger(value) && value >= min && value <= max,
        key + ' 应为 ' + min + ' 到 ' + max + ' 的整数。'
      );
    } else if (key === 'home') {
      ensure(
        Array.isArray(value) &&
          value.length &&
          value.length <= sections.length &&
          new Set(value).size === value.length &&
          [...value].every((item) => sections.includes(item)),
        'home 需包含至少一个有效栏目，且不能重复。'
      );
    } else if (key === 'heroTitle' || key === 'heroSubtitle') {
      defaults[key] = text(value, key, key === 'heroTitle' ? 80 : 240);
      continue;
    } else if (key === 'cover') {
      ensure(
        value === '' || (typeof value === 'string' && value.length <= 160 && imagePattern.test(value)),
        'cover 请填写 assets/ 下的图片路径，或留空。'
      );
    } else {
      ensure(typeof value === 'boolean', key + ' 必须是 true 或 false。');
    }
    defaults[key] = Array.isArray(value) ? [...value] : value;
  }
  return defaults;
}

export function isSourceId(id) {
  return (
    typeof id === 'string' && id.length >= 6 && id.length <= 40 && /^dev-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)
  );
}

// Keep the trusted namespace out of the ZIP parser, including when callers
// pass extra arguments (e.g. Array.map). Both paths use identical field checks.
export function validateManifest(input) {
  return readManifest(input, null);
}

export function validateSourceManifest(input, directory) {
  ensure(
    isSourceId(directory),
    '源码主题目录名须以 dev- 开头，共 6 至 40 位小写英文字母、数字或单个短横线。'
  );
  const manifest = readManifest(input, directory);
  ensure(!manifest.defaults?.cover, '源码主题请通过 public/themes/<id>/ 引用资源，不能使用 defaults.cover。');
  return manifest;
}

function readManifest(input, directory) {
  fields(input, properties, 'theme.json');
  const { id, version, engine } = input;
  ensure(input.themeApi === 1, '当前仅支持 themeApi 为数字 1 的主题包。');
  ensure(
    typeof id === 'string' && id.length >= 2 && id.length <= 40 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id),
    '主题 ID 需为 2 到 40 位小写英文字母或数字，可用单个短横线分隔。'
  );
  if (directory === null) {
    ensure(!reserved.has(id) && !id.startsWith('dev-'), '这个主题 ID 已被系统保留，请换一个名称。');
  } else {
    ensure(id === directory, '源码主题的 id 必须与所在目录名称「' + directory + '」一致。');
  }
  ensure(
    typeof version === 'string' &&
      version.length <= 64 &&
      /^\d/.test(version) &&
      version.trim() === version &&
      validVersion(version),
    'version 需为语义版本号，例如 1.0.0。'
  );
  ensure(engine === 'folio' || engine === 'minimal', 'engine 仅支持 folio 和 minimal。');
  const manifest = {
    themeApi: 1,
    id,
    name: text(input.name, '主题名称', 60, true),
    version,
    author: text(input.author, '作者', 60, true),
    engine,
  };
  if (Object.hasOwn(input, 'description')) manifest.description = text(input.description, '主题简介', 300);
  if (Object.hasOwn(input, 'preview')) {
    ensure(
      typeof input.preview === 'string' && previewPattern.test(input.preview),
      'preview 请填写根目录的 preview.webp、preview.png、preview.jpg 或 preview.jpeg。'
    );
    manifest.preview = input.preview;
  }
  if (Object.hasOwn(input, 'defaults')) manifest.defaults = validateDefaults(input.defaults);
  if (Object.hasOwn(input, 'styles')) {
    try {
      styleMapCss(input.styles);
      manifest.styles = input.styles;
    } catch (err) {
      throw new ThemePackageError(err.message);
    }
  }
  return manifest;
}

export function readManifestJson(bytes) {
  checkFile('theme.json', bytes.byteLength);
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new ThemePackageError('theme.json 必须是有效的 UTF-8 JSON 文件，不能有注释或尾随逗号。');
  }
}

export function parseManifest(bytes) {
  return validateManifest(readManifestJson(bytes));
}
