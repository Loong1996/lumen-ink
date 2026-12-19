import { assetUrl } from './links';
export { assetUrl } from './links';
import { styleMapCss } from '../../../scripts/theme-styles.mjs';
import { PAPER_ONLY } from '../edition';
import type { Engine, ThemeOptions, ThemeItem, ThemeManifest } from './types';
import type { SiteSettings } from '../database/settings';

export const defaultTheme = PAPER_ONLY ? 'washi' : 'lumen';
export const isSafeTheme = () => /^(true|1)$/i.test(process.env.LUMEN_SAFE_THEME || '');

export const defaultMenu = [
  { label: '首页', href: '/' },
  { label: '文稿', href: '/posts' },
  { label: '手记', href: '/notes' },
  { label: '拾遗', href: '/curations' },
  { label: '项目', href: '/projects' },
  { label: '邻里', href: '/friends' },
  { label: '时光', href: '/timeline' },
  { label: '关于', href: '/about' },
];
export const defaultBlocks: ThemeOptions['home'] = [
  'intro',
  'posts',
  'notes',
  'projects',
  'curations',
  'letter',
  'heatmap',
];

const catalog: Record<Engine, [string, string]> = {
  lumen: ['晴空', '五幕秋景与宣纸阅读，可由读者切换。'],
  ink: [
    '烟岚渡',
    PAPER_ONLY
      ? '水墨山河与行书题款，纯宣纸版使用静态画卷。'
      : '七幕三维水墨长卷。撑篙观鱼、听雨撞钟，在书斋写画钤印。',
  ],
  washi: ['宣纸', '固定使用轻量阅读，无需加载三维场景。'],
  folio: ['山间集', '山月与刊头，双栏编排的个人杂志。'],
  minimal: ['简素', '窄幅、单列，按时间整理文章和手记。'],
};

const readingStyles = {
  ink: {
    accent: '#a03724',
    darkAccent: '#efac88',
    background: '#f8f6ee',
    darkBackground: '#15232c',
    width: 1080,
    radius: 3,
  },
  folio: {
    accent: '#235b4d',
    darkAccent: '#9bcdbf',
    background: '#f9faf5',
    darkBackground: '#12221f',
    width: 1160,
    radius: 5,
  },
  minimal: {
    accent: '#335bd1',
    darkAccent: '#9fb9ff',
    background: '#ffffff',
    darkBackground: '#15181f',
    width: 760,
    radius: 10,
  },
};

export function themeDefaults(engine: Engine, settings: SiteSettings): ThemeOptions {
  const classic = engine === 'lumen' || engine === 'washi';
  const folio = engine === 'folio';

  const accent = /^#[a-f0-9]{6}$/i.test(settings.accent_color) ? settings.accent_color : '#af5744';
  // Resolve the old color-mix value to an editable swatch in both Studio and SSR.
  const legacyDark =
    accent.toLowerCase() === '#af5744'
      ? '#e39382'
      : '#' +
        [1, 3, 5]
          .map((i) =>
            Math.round(parseInt(accent.slice(i, i + 2), 16) * 0.74 + 255 * 0.26)
              .toString(16)
              .padStart(2, '0')
          )
          .join('');
  const style = classic
    ? {
        accent,
        darkAccent: legacyDark,
        background: '#fefdfa',
        darkBackground: '#1c1c1e',
        width: 736,
        radius: 28,
      }
    : readingStyles[engine];
  return {
    ...style,
    font: engine === 'minimal' ? 'sans' : 'serif',
    archive: folio || engine === 'ink' ? 'grid' : 'list',
    home: [...defaultBlocks],
    heroTitle: '',
    heroSubtitle: '',
    cover: '',
    postLimit: classic ? 5 : engine === 'minimal' ? 8 : 6,
    showSummary: true,
    showToc: true,
    menu: defaultMenu.map((item) => ({ ...item })),
    css: '',
  };
}

export function builtinThemes(settings: SiteSettings): ThemeItem[] {
  return (Object.keys(catalog) as Engine[]).map((id) => {
    const [name, description] = catalog[id];
    const defaults = themeDefaults(id, settings);
    const available = id !== 'lumen' || !PAPER_ONLY;
    return {
      id,
      name,
      description,
      engine: id,
      source: 'builtin',
      version: '1.0.0',
      author: 'Lumen Ink',
      preview: available ? '/themes/' + id + '.webp' : '',
      covers: [],
      options: defaults,
      defaults,
      available,
      canRollback: false,
    };
  });
}

export function toItem(
  manifest: ThemeManifest,
  settings: SiteSettings,
  files: string[],
  rollback: boolean,
  source: 'package' | 'developer'
): ThemeItem {
  const { id, name, author, version, engine, description = '', preview = '' } = manifest;
  const defaults = {
    ...themeDefaults(engine, settings),
    ...manifest.defaults,
    css: styleMapCss(manifest.styles),
  };
  return {
    id,
    name,
    author,
    version,
    engine,
    description,
    source,
    preview: preview ? (source === 'developer' ? preview : assetUrl(id, preview, version)) : '',
    covers: files.filter((name) => name.startsWith('assets/')),
    defaults,
    options: defaults,
    canRollback: rollback,
    available: true,
  };
}
