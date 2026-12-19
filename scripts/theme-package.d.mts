import type { ThemeManifest } from '../src/lib/themes/types';

export { MAX_THEME_BYTES, ThemePackageError, validateManifest } from './theme-manifest.mjs';
export function readThemeZip(bytes: Uint8Array): Promise<{
  manifest: ThemeManifest;
  assets: Map<string, Uint8Array>;
}>;
export function writeThemeZip(
  manifest: ThemeManifest,
  assets?: ReadonlyMap<string, Uint8Array>
): Promise<Uint8Array>;
