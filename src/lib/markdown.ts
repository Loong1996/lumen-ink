import { marked } from 'marked';
import { inlineMarker } from './placements';
import hljs from 'highlight.js';
import sanitizeHtml from 'sanitize-html';

export interface TocHeading {
  id: string;
  text: string;
  level: number;
}

const markdownRenderer = new marked.Renderer();
markdownRenderer.code = ({ text, lang }: { text: string; lang?: string }) => {
  const cleanLang = (lang || '')
    .trim()
    .split(/\s+/)[0]
    .toLowerCase()
    .replace(/[^a-z0-9+#-]/g, '');
  let highlighted = '';
  try {
    if (cleanLang && hljs.getLanguage(cleanLang)) {
      highlighted = hljs.highlight(text, { language: cleanLang, ignoreIllegals: true }).value;
    } else {
      highlighted = hljs.highlightAuto(text).value;
    }
  } catch {
    highlighted = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  const langAttr = cleanLang || 'code';
  const cls = cleanLang ? `hljs language-${cleanLang}` : 'hljs';
  return `<pre data-lang="${langAttr}"><code class="${cls}">${highlighted}</code></pre>`;
};

function escapeHtmlAttr(raw: string): string {
  return raw.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

markdownRenderer.image = ({ href, title, text }: { href: string; title?: string | null; text: string }) => {
  const safeHref = escapeHtmlAttr(href || '');
  const safeAlt = escapeHtmlAttr(text || '');
  const captionText = (
    title ||
    (text && !['插图', '图片', 'image', 'screenshot'].includes(text.trim().toLowerCase()) ? text.trim() : '')
  ).trim();
  const captionHtml = captionText
    ? `<figcaption class="lumen-figcaption">${escapeHtmlAttr(captionText)}</figcaption>`
    : '';
  return `<figure class="lumen-figure"><img src="${safeHref}" alt="${safeAlt}" loading="lazy" />${captionHtml}</figure>`;
};

const SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'p',
    'blockquote',
    'ul',
    'ol',
    'li',
    'pre',
    'code',
    'strong',
    'em',
    'del',
    'hr',
    'br',
    'a',
    'img',
    'figure',
    'figcaption',
    'table',
    'thead',
    'tbody',
    'tr',
    'th',
    'td',
    'span',
  ],
  allowedAttributes: {
    a: ['href', 'title', 'target', 'rel'],
    img: ['src', 'alt', 'title', 'width', 'height', 'loading'],
    figure: ['class'],
    figcaption: ['class'],
    pre: ['data-lang'],
    code: ['class'],
    span: ['class'],
    h2: ['id'],
    h3: ['id'],
    th: ['align'],
    td: ['align'],
  },
  allowedClasses: {
    figure: ['lumen-figure'],
    figcaption: ['lumen-figcaption'],
    code: ['hljs', /^language-[a-z0-9+#-]+$/],
    span: [/^hljs(-[a-z0-9_-]+)*$/],
  },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowedSchemesByTag: {
    img: ['http', 'https'],
  },
  allowProtocolRelative: false,
  transformTags: {
    a: (tagName, attribs) => {
      const href = attribs.href || '';
      if (href.startsWith('http://') || href.startsWith('https://')) {
        return {
          tagName,
          attribs: {
            ...attribs,
            target: '_blank',
            rel: 'noopener noreferrer',
          },
        };
      }
      return { tagName, attribs };
    },
  },
};

export function renderMarkdown(md: string): string {
  const raw = marked.parse(md || '', { async: false, renderer: markdownRenderer }) as string;
  return sanitizeHtml(raw, SANITIZE_OPTIONS);
}

// Match only a standalone top-level HTML comment, never a fenced example,
// inline code span, nested list, or quoted instruction. Both sides are sanitized.
export function renderMarkdownWithToc(md: string): { html: string; afterSlot?: string; toc: TocHeading[] } {
  const toc: TocHeading[] = [];
  let idx = 0;
  const withIds = (rawHtml: string) =>
    rawHtml.replace(/<h([23])(?:\s+[^>]*)?>([\s\S]*?)<\/h\1>/gi, (_match, lvlStr, inner) => {
      const level = Number(lvlStr);
      const plainText = inner.replace(/<[^>]+>/g, '').trim();
      const id = `sec-${idx++}`;
      if (plainText) {
        toc.push({ id, text: plainText, level });
      }
      return `<h${level} id="${id}">${inner}</h${level}>`;
    });
  if (md.includes(inlineMarker)) {
    const tokens = marked.lexer(md);
    const index = tokens.findIndex((t) => t.type === 'html' && t.raw.trim() === inlineMarker);
    if (index >= 0) {
      const render = (items: (typeof tokens)[number][]) =>
        withIds(sanitizeHtml(marked.parser(items, { renderer: markdownRenderer }), SANITIZE_OPTIONS));
      return { html: render(tokens.slice(0, index)), afterSlot: render(tokens.slice(index + 1)), toc };
    }
  }
  return { html: withIds(renderMarkdown(md)), toc };
}
