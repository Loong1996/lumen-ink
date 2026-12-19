import { invalid } from './error';
import { scopedCss } from './custom-css';
import { defaultBlocks } from './catalog';
import type { ThemeOptions, ThemeItem, ThemeBlock, MenuLink } from './types';

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

function text(value: unknown, limit: number) {
  if (typeof value !== 'string' || value.length > limit || /[\x00-\x1f\x7f]/.test(value))
    return invalid('文字包含无效字符或过长。');
  return value.trim();
}
function number(value: unknown, min: number, max: number) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max)
    return invalid('请填写 ' + min + ' 至 ' + max + ' 的整数。');
  return value;
}

function orderedLinks(raw: unknown): MenuLink[] {
  if (!Array.isArray(raw) || !raw.length || raw.length > 12) return invalid('导航需要 1 至 12 个链接。');
  const seen = new Set<string>();
  return raw.map((item) => {
    if (!isRecord(item)) return invalid('导航格式无效。');
    const label = text(item.label, 20);
    const href = text(item.href, 500);
    if (!label || /[\\\s]/.test(href) || !/^(?:\/(?!\/)|https:\/\/)/.test(href))
      return invalid('导航需要文字和站内路径，外站仅支持完整 HTTPS 链接。');
    let url: URL;
    try {
      url = new URL(href, 'https://lumen.invalid');
    } catch {
      return invalid('导航地址无效。');
    }
    if (url.username || url.password || url.protocol !== 'https:' || seen.has(url.href))
      return invalid('导航地址重复或含账号密码。');
    seen.add(url.href);
    return { label, href };
  });
}

export function validateOptions(
  theme: Pick<ThemeItem, 'defaults' | 'covers'>,
  overrides: unknown
): ThemeOptions {
  if (!isRecord(overrides)) return invalid('设置格式无效。');
  for (const key of Object.keys(overrides))
    if (!Object.hasOwn(theme.defaults, key)) return invalid('主题包含未知设置。');
  const opts = { ...theme.defaults, ...overrides };
  for (const color of ['accent', 'darkAccent', 'background', 'darkBackground'] as const) {
    if (typeof opts[color] !== 'string' || !/^#[a-f0-9]{6}$/i.test(opts[color]))
      return invalid('颜色应为 # 加六位十六进制数字。');
  }
  if (
    !['sans', 'serif', 'mono'].includes(opts.font) ||
    !['list', 'grid'].includes(opts.archive) ||
    typeof opts.showSummary !== 'boolean' ||
    typeof opts.showToc !== 'boolean'
  )
    return invalid('字体、目录或开关选项无效。');
  if (
    !Array.isArray(opts.home) ||
    !opts.home.length ||
    !opts.home.every((id: ThemeBlock) => defaultBlocks.includes(id)) ||
    new Set(opts.home).size !== opts.home.length
  )
    return invalid('请保留至少一个首页版块，版块不能重复。');
  if (typeof opts.cover !== 'string' || (opts.cover && !theme.covers.includes(opts.cover)))
    return invalid('封面不存在，请从主题提供的图片中选择。');
  if (typeof opts.css !== 'string' || opts.css.length > 12000)
    return invalid('自定义 CSS 上限为 12000 个字符。');
  scopedCss(opts.css);
  return {
    ...opts,
    width: number(opts.width, 620, 1280),
    radius: number(opts.radius, 0, 32),
    postLimit: number(opts.postLimit, 1, 12),
    menu: orderedLinks(opts.menu),
    heroTitle: text(opts.heroTitle, 80),
    heroSubtitle: text(opts.heroSubtitle, 240),
  };
}

// Store only the owner's changes. Updated package defaults can evolve independently.
export function overridesFor(item: Pick<ThemeItem, 'defaults'>, options: ThemeOptions) {
  return Object.fromEntries(
    Object.entries(options).filter(
      ([key, val]) => JSON.stringify(val) !== JSON.stringify(item.defaults[key as keyof ThemeOptions])
    )
  );
}
export function applyOverrides(theme: ThemeItem, stored: string | undefined) {
  if (!stored) return theme;
  try {
    const raw = JSON.parse(stored);
    if (!isRecord(raw)) return theme;
    if (raw.cover && !theme.covers.includes(String(raw.cover))) delete raw.cover;
    return { ...theme, options: validateOptions(theme, raw) };
  } catch {
    return theme;
  }
}
