import type { ResolvedTheme } from './types';
import { scopedCss } from './custom-css';

const fonts = {
  serif: '"Noto Serif SC", "Songti SC", Georgia, serif',
  sans: '-apple-system, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif',
  mono: '"SFMono-Regular", Consolas, "PingFang SC", monospace',
};

export function appearance(theme: ResolvedTheme) {
  const o = theme.options;
  const classic = theme.engine === 'lumen' || theme.engine === 'washi';
  const style = [
    '--custom-accent-light:' + o.accent,
    '--custom-accent-dark:' + o.darkAccent,
    '--theme-day:' + o.background,
    '--theme-night:' + o.darkBackground,
    '--theme-width:' + o.width + 'px',
    '--theme-radius:' + o.radius + 'px',
    '--theme-font:' + fonts[o.font],
    ...(classic && o.font !== 'serif'
      ? ['--font-lumen-serif:var(--theme-font)', '--font-serif:var(--theme-font)']
      : []),
    ...(theme.engine === 'lumen' ? ["--sheet-paper:url('/lettra/textures/sheet-paper.webp')"] : []),
  ].join(';');
  return { classic, style, custom: o.css ? scopedCss(o.css) : '' };
}
