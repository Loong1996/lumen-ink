import { scopedCss as compile } from '../../../scripts/theme-styles.mjs';
import { invalid } from './error';

export function scopedCss(css: string) {
  try {
    return compile(css);
  } catch (error) {
    return invalid(error instanceof Error ? error.message : '请检查自定义 CSS。');
  }
}
