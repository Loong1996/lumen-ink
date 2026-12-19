import { readFile, readdir, stat } from 'node:fs/promises';
import { dirname, relative, resolve, sep } from 'node:path';
import { marked } from 'marked';
import sharp from 'sharp';

const root = process.cwd();
const pages = [
  'README.md',
  'README.en.md',
  'CHANGELOG.md',
  ...(await readdir('docs')).filter((name) => name.endsWith('.md')).map((name) => 'docs/' + name),
];
const anchors = new Map();
const links = [];
const errors = [];
const screenshots = new Set();

for (const page of pages) {
  const md = await readFile(page, 'utf8');
  const ids = new Set();
  anchors.set(page, ids);
  const ref = (value) => {
    if (!/^(https?:|mailto:)/.test(value)) links.push({ page, value });
  };
  marked.walkTokens(marked.lexer(md), (token) => {
    if (token.type === 'link' || token.type === 'image') ref(token.href);
    if (token.type !== 'html') return;
    for (const [, value] of token.raw.matchAll(/(?:href|src)=["']([^"']+)["']/gi)) ref(value);
    for (const [, id] of token.raw.matchAll(/\bid=["']([^"']+)["']/gi)) {
      if (ids.has(id)) errors.push(page + ': duplicate anchor #' + id);
      ids.add(id);
    }
  });
}

for (const { page, value } of links) {
  try {
    const [path, anchor] = value.split('#');
    const file = path ? resolve(dirname(page), decodeURIComponent(path)) : resolve(page);
    const local = relative(root, file).split(sep).join('/');
    if (local.startsWith('../')) throw new Error('outside project');
    await stat(file);
    if (anchor && !anchors.get(local)?.has(decodeURIComponent(anchor))) {
      throw new Error('missing explicit anchor');
    }
    if (local.startsWith('docs/screenshots/')) screenshots.add(local);
  } catch (err) {
    errors.push(page + ' → ' + value + ' (' + err.message + ')');
  }
}
for (const name of await readdir('docs/screenshots')) {
  if (name.startsWith('.')) continue;
  const file = 'docs/screenshots/' + name;
  if (!screenshots.has(file)) errors.push('Unreferenced screenshot: ' + file);
  const image = await sharp(file).metadata();
  if (!image.width || !image.height) errors.push('Empty image: ' + file);
}
if (errors.length) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
} else {
  console.log(
    'Verified %d local links across %d pages, including %d screenshots.',
    links.length,
    pages.length,
    screenshots.size
  );
}
