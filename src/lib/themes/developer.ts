import type { AstroInstance } from 'astro';
import type { SiteSettings } from '../database/settings';
import type { ThemeManifest, ThemeItem } from './types';
import { toItem } from './catalog';
import { validateSourceManifest } from '../../../scripts/theme-manifest.mjs';

// Source themes are trusted server code reviewed before a build. Runtime ZIPs
// never supply a path to these imports or enter Vite's module graph.
const manifests = import.meta.glob<unknown>('../../themes/developer/*/theme.json', {
  eager: true,
  import: 'default',
});
const parts = import.meta.glob<AstroInstance>('../../themes/developer/*/*.astro');
const prefix = '../../themes/developer/';
const valid: ThemeManifest[] = [];
for (const [path, raw] of Object.entries(manifests)) {
  const id = path.split('/').at(-2)!;
  try {
    const manifest = validateSourceManifest(raw, id);
    const preview = manifest.preview ? '/themes/' + id + '/' + manifest.preview : '';
    valid.push({ ...manifest, id, preview });
  } catch (error) {
    console.warn('[Lumen Ink] 忽略不兼容的源码主题 ' + id, error instanceof Error ? error.message : '');
  }
}

export function developerThemes(settings: SiteSettings) {
  return valid.map((m) => toItem(m, settings, [], false, 'developer'));
}

export type ThemePart = 'Home' | 'Archive' | 'Header' | 'Footer' | 'ArticleHeader' | 'Article' | 'Page';
export async function getOverride(theme: Pick<ThemeItem, 'id' | 'source'>, name: ThemePart) {
  if (theme.source !== 'developer') return null;
  try {
    const loader = parts[prefix + theme.id + '/' + name + '.astro'];
    return loader ? (await loader()).default : null;
  } catch {
    console.warn('[Lumen Ink] 主题组件无法加载，沿用内置模板。', theme.id, name);
    return null;
  }
}
