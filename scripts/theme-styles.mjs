import postcss from 'postcss';
export class ThemeStyleError extends Error {}
function invalid(message) {
  throw new ThemeStyleError(message);
}

const tags = new Set(
  'article section aside div span p a h1 h2 h3 h4 h5 h6 time header nav ul ol li img strong b small em blockquote pre code figcaption figure hr table th td'.split(
    ' '
  )
);
const properties = new Set([
  'color',
  'background-color',
  'font-family',
  'font-weight',
  'font-style',
  'font-size',
  'line-height',
  'letter-spacing',
  'word-spacing',
  'text-align',
  'text-indent',
  'text-decoration',
  'text-decoration-color',
  'text-decoration-thickness',
  'text-underline-offset',
  'text-transform',
  'text-wrap',
  'overflow-wrap',
  'gap',
  'column-gap',
  'row-gap',
  'max-width',
  'border-radius',
  'list-style-type',
  ...['', '-left', '-right', '-top', '-bottom', '-inline', '-block'].flatMap((side) => [
    'padding' + side,
    'margin' + side,
    'border' + side,
    'border' + side + '-color',
    'border' + side + '-width',
    'border' + side + '-style',
  ]),
]);
const exempt = ['.lumen-insert', '#comments-section', '#post-unlock-form', '[data-theme-protected]', 'form'];
const boundary = ':not(' + exempt.flatMap((selector) => [selector, selector + ' *']).join(',') + ')';

function selector(raw) {
  const terms = raw.trim().replace(/>/g, ' > ').split(/\s+/);
  if (!terms.length || terms.length > 12) invalid('CSS 选择器过长。');
  for (const [i, term] of terms.entries()) {
    if (term === '>' && i > 0 && i < terms.length - 1 && terms[i - 1] !== '>') continue;
    if (
      !/^(?:[a-z][a-z0-9]*)?(?:\.[a-zA-Z_][\w-]*)*$/.test(term) ||
      !term ||
      (term[0] !== '.' && !tags.has(term.split('.')[0]))
    )
      invalid('CSS 仅支持正文区的标签、类名、后代和子选择器。');
  }
  return '#theme-content ' + terms.join(' ') + boundary;
}

// Rebuild rules from validated declaration values. Never splice raw CSS into HTML.
export function scopedCss(text) {
  if (!text.trim()) return '';
  if (text.length > 12000 || /[\\<@\u0000-\u0008]/.test(text)) invalid('CSS 不支持外部导入、转义或 HTML。');
  let tree;
  try {
    tree = postcss.parse(text, { from: undefined });
  } catch {
    return invalid('CSS 语法不完整，请检查括号与分号。');
  }
  const out = [];
  let selectors = 0;
  for (const rule of tree.nodes) {
    if (rule.type === 'comment') continue;
    if (rule.type !== 'rule') return invalid('只能填写普通 CSS 规则。');
    const scoped = rule.selectors.map(selector);
    selectors += scoped.length;
    if (!scoped.length || selectors > 100) invalid('最多使用 100 个选择器。');
    const values = [];
    for (const decl of rule.nodes) {
      if (decl.type === 'comment') continue;
      if (decl.type !== 'decl') return invalid('不支持嵌套样式规则。');
      const prop = decl.prop.toLowerCase();
      const value = decl.value.trim();
      if (!properties.has(prop)) invalid('不支持此样式属性：' + prop.slice(0, 60));
      if (
        decl.important ||
        !value ||
        value.length > 250 ||
        !/^[a-zA-Z0-9\u4e00-\u9fff #.%,\-"'()/]+$/.test(value) ||
        /(?:^|[ (])-(?:\.|\d)|\b(?:fixed|hidden|collapse|transparent)\b/i.test(value) ||
        /[()]/.test(
          value.replace(
            /(?:rgb|hsl)a?\([0-9.% ,/]+\)|var\(--(?:lumen-accent|n-[0-9]{1,2}|theme-font|theme-width|theme-radius|surface-paper)\)/gi,
            ''
          )
        )
      )
        invalid('样式值只支持普通文字、颜色、尺寸和主题变量，不接受 URL、外部资源或 !important。');
      values.push(prop + ':' + value);
    }
    if (values.length) out.push(scoped.join(',') + '{' + values.join(';') + '}');
  }
  return out.join('\n');
}

// ZIP authors provide a JSON map. No stylesheet files or arbitrary HTML are loaded.
export function styleMapCss(styles) {
  if (styles === undefined) return '';
  const object = (v) =>
    v && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
  if (!object(styles)) invalid('styles 需要选择器和样式属性组成的对象。');
  const rules = [];
  for (const [name, values] of Object.entries(styles)) {
    if (!object(values) || !Object.keys(values).length || !/^[a-zA-Z0-9_. >-]+$/.test(name))
      invalid('每个样式规则都需要一个选择器和至少一项属性。');
    const entries = [];
    for (const [property, value] of Object.entries(values)) {
      if (
        !properties.has(property) ||
        typeof value !== 'string' ||
        !value.trim() ||
        /[;{}<>\\]/.test(value) ||
        value.includes('/*')
      )
        invalid('styles 的属性或取值无效。');
      entries.push(property + ': ' + value);
    }
    rules.push(name.trim() + ' { ' + entries.join('; ') + '; }');
  }
  const css = rules.join('\n');
  scopedCss(css);
  return css;
}
