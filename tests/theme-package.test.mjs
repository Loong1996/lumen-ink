import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Zip, ZipDeflate, zipSync } from 'fflate';
import sharp from 'sharp';
import {
  MAX_THEME_BYTES,
  ThemePackageError,
  readThemeZip,
  writeThemeZip,
  validateManifest,
} from '../scripts/theme-package.mjs';

const root = fileURLToPath(new URL('../examples/themes/', import.meta.url));
const cli = fileURLToPath(new URL('../scripts/theme-cli.mjs', import.meta.url));
const manifest = {
  themeApi: 1,
  id: 'rock-pool',
  name: '潮池',
  author: '测试',
  engine: 'minimal',
  version: '1.0.0',
};
const json = (value = manifest) => Buffer.from(JSON.stringify(value));
const makeZip = (entries = {}, meta = manifest) =>
  Buffer.from(zipSync({ 'theme.json': json(meta), ...entries }));
const image = (format, width = 16) =>
  sharp({
    create: { width, height: 12, channels: 3, background: '#386c85' },
  })
    .toFormat(format)
    .toBuffer();
const reject = (bytes, pattern = /[\u4e00-\u9fa5]/) =>
  assert.rejects(readThemeZip(bytes), {
    name: 'ThemePackageError',
    message: pattern,
  });

test('theme API v1 validates metadata, namespaced IDs, closed settings and semantic versions', () => {
  const valid = {
    ...manifest,
    version: '1.2.3-beta.2+build.3',
    defaults: {
      width: 620,
      radius: 0,
      postLimit: 12,
      showSummary: false,
      showToc: true,
      heroTitle: '',
      cover: '',
      archive: 'grid',
      font: 'mono',
      home: ['projects', 'posts'],
    },
  };
  assert.deepEqual(validateManifest(valid), valid);
  for (const id of [
    'x',
    'Bad_ID',
    'x'.repeat(41),
    '-bad',
    'dev-local',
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
  ]) {
    assert.throws(() => validateManifest({ ...manifest, id }), ThemePackageError);
  }
  for (const invalid of [
    null,
    [],
    {},
    { ...manifest, themeApi: '1' },
    { ...manifest, themeApi: 2 },
    { ...manifest, engine: 'lumen' },
    { ...manifest, version: 'v1.0' },
    { ...manifest, version: '1.03.2' },
    { ...manifest, name: ' ' },
    { ...manifest, author: '<b>作者</b>' },
    { ...manifest, description: '月'.repeat(301) },
    { ...manifest, preview: 'https://invalid.test/a.png' },
    { ...manifest, extra: {} },
    { ...manifest, ...JSON.parse('{"__proto__":{"id":"reserved"}}') },
  ])
    assert.throws(() => validateManifest(invalid), ThemePackageError);
  for (const defaults of [
    null,
    [],
    { width: '960' },
    { width: 1281 },
    { radius: -1 },
    { postLimit: 2.5 },
    { accent: 'var(--brand)' },
    { darkBackground: 'url(image)' },
    { font: 'outside' },
    { heroTitle: '长'.repeat(81) },
    { heroSubtitle: '<iframe>' },
    { archive: 'ticker' },
    { showToc: 1 },
    { home: [] },
    { home: ['intro', 'intro'] },
    { home: ['unknown'] },
    { cover: 'http://invalid.test/lake.webp' },
    { cover: '../lake.png' },
    { css: 'body{}' },
    { menu: [] },
  ])
    assert.throws(() => validateManifest({ ...manifest, defaults }), ThemePackageError);
});

test('a single wrapper folder is removed, and supported bitmaps round-trip exactly', async () => {
  const pkg = {
    ...manifest,
    engine: 'folio',
    preview: 'preview.webp',
    defaults: { cover: 'assets/waves/sea.jpg' },
  };
  const files = {
    'preview.webp': await image('webp'),
    'assets/waves/sea.jpg': await image('jpeg'),
    'assets/sky.png': await image('png'),
  };
  const wrapper = '潮池 v1/';
  const zip = zipSync({
    [wrapper]: new Uint8Array(),
    [wrapper + 'assets/']: new Uint8Array(),
    [wrapper + 'theme.json']: json(pkg),
    ...Object.fromEntries(Object.entries(files).map(([key, data]) => [wrapper + key, data])),
  });
  const parsed = await readThemeZip(zip);
  assert.deepEqual(parsed.manifest, pkg);
  assert.deepEqual(Object.fromEntries(parsed.assets), files);
  const exported = await writeThemeZip(parsed.manifest, parsed.assets);
  const roundTrip = await readThemeZip(exported);
  assert.deepEqual(roundTrip, parsed);
  assert.deepEqual(await writeThemeZip(roundTrip.manifest, roundTrip.assets), exported);
});

test('streaming ZIP descriptors and an implicit preview are supported', async () => {
  const chunks = [];
  const out = new Zip((error, data) => {
    assert.ifError(error);
    chunks.push(Buffer.from(data));
  });
  for (const [path, data] of [
    ['theme.json', json()],
    ['preview.png', await image('png')],
  ]) {
    const file = new ZipDeflate(path);
    out.add(file);
    file.push(data, true);
  }
  out.end();
  const { manifest: parsed } = await readThemeZip(Buffer.concat(chunks));
  assert.equal(parsed.preview, 'preview.png');
  await reject(
    makeZip({ 'preview.png': await image('png'), 'preview.jpg': await image('jpeg') }),
    /一张预览图/
  );
  await reject(makeZip({ '__MACOSX/._theme.json': Buffer.from('metadata') }), /系统文件/);
});

test('rejects unsafe paths, duplicates, links, executable files, extra folders and mixed roots', async () => {
  const png = await image('png');
  for (const name of [
    '../a.png',
    '/a.png',
    'C:/a.png',
    'assets/../a.png',
    'assets\\a.png',
    'assets/%2e%2e/a.png',
    'assets/./a.png',
    'assets//a.png',
    'assets/a.png\0.txt',
    'assets/a.svg',
    'assets/a.html',
    'assets/a.css',
    'assets/a.js',
    'arbitrary.txt',
    'other/theme.json',
  ]) {
    await reject(makeZip({ [name]: png }));
  }
  for (const mode of [0o120777, 0o100755, 0o010644]) {
    await reject(makeZip({ 'assets/leaf.png': [png, { os: 3, attrs: mode * 65536 }] }), /链接|可执行/);
  }
  const repeated = makeZip({ 'assets/a.png': png, 'assets/b.png': png });
  let at;
  while ((at = repeated.indexOf('assets/b.png')) >= 0) repeated.write('assets/a.png', at);
  await reject(repeated, /重复/);
  await reject(zipSync({ 'wrapper/inside/theme.json': json() }), /一层/);
  await reject(zipSync({ 'wrapper/theme.json': json(), 'assets/sky.png': png }), /同一目录/);
  const inconsistent = makeZip({ 'assets/a.png': png });
  inconsistent.write('assets/b.png', inconsistent.indexOf('assets/a.png'));
  await reject(inconsistent, /文件头/);
});

test('rejects invalid declarations, missing files, broken images, corrupt ZIP and stale checksums', async () => {
  await reject(Buffer.from('a text file'));
  await reject(zipSync({ 'theme.json': Buffer.from('{"id":') }), /JSON/);
  await reject(zipSync({ 'theme.json': Buffer.from([0xff, 0xfe]) }), /UTF-8/);
  await reject(zipSync({ 'preview.png': await image('png') }), /theme.json/);
  await reject(makeZip({}, { ...manifest, preview: 'preview.webp' }), /缺少/);
  await reject(makeZip({}, { ...manifest, defaults: { cover: 'assets/missing.webp' } }), /缺少/);
  await reject(makeZip({ 'assets/a.png': await image('webp') }), /位图/);
  await reject(makeZip({ 'assets/a.png': Buffer.from('<svg/>') }), /位图/);
  const png = await image('png');
  await reject(makeZip({ 'assets/a.png': Buffer.concat([png.subarray(0, 10), png.subarray(-12)]) }), /解码/);
  await reject(makeZip({ 'assets/a.png': Buffer.concat([png, Buffer.from('extra')]) }), /位图/);
  await reject(makeZip({ 'assets/wide.png': await image('png', 4097) }), /4096/);
  const damaged = Buffer.from(zipSync({ 'theme.json': json() }, { level: 0 }));
  damaged[damaged.indexOf('rock-pool')] ^= 1;
  await reject(damaged, /校验/);
  await reject(damaged.subarray(0, damaged.length - 1));
  await assert.rejects(writeThemeZip(manifest, new Map([['assets/file.js', png]])), ThemePackageError);
  await assert.rejects(writeThemeZip({ ...manifest, preview: 'preview.png' }), ThemePackageError);
});

test('caps archive size, entry count, declared lengths and actual expanded data before decoding', async () => {
  await reject(new Uint8Array(MAX_THEME_BYTES + 1), /8 MiB/);
  await reject(zipSync({ 'theme.json': new Uint8Array(65537) }), /64 KiB/);
  await reject(makeZip({ 'assets/large.jpg': new Uint8Array(4 * 1024 * 1024 + 1) }), /4 MiB/);
  const buffer = new Uint8Array(64);
  const entries = (n) =>
    Object.fromEntries(Array.from({ length: n }, (_, i) => ['assets/' + i + '.webp', buffer]));
  await reject(makeZip(entries(33)), /32 张/);
  await reject(makeZip(entries(65)), /64 个/);
  const large = new Uint8Array(4 * 1024 * 1024);
  await reject(makeZip({ 'assets/1.png': large, 'assets/2.png': large, 'assets/3.png': large }), /12 MiB/);
  // A small archive can report a shorter length than its actual contents.
  const short = makeZip();
  short.writeUInt32LE(4, 22);
  short.writeUInt32LE(4, short.indexOf(Buffer.from('504b0102', 'hex')) + 24);
  await reject(short);
});

test('CLI creates, validates, packs, checks ZIPs and refuses to overwrite work', async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'lumen-theme-tools-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const run = (...args) =>
    execFileSync(process.execPath, [cli, ...args], { cwd, stdio: 'pipe', encoding: 'utf8' });
  run('create', 'waterline');
  assert.throws(() => run('create', 'waterline'), /非空/);
  run('create', 'waterline-blue', 'themes/waterline blue');
  assert.throws(() => run('create', 'admin'), /保留/);
  run('check', 'themes/waterline');
  run('pack', 'themes/waterline');
  run('check', 'theme-dist/waterline-1.0.0.zip');
  const contents = await readThemeZip(await readFile(join(cwd, 'theme-dist/waterline-1.0.0.zip')));
  assert.equal(contents.manifest.id, 'waterline');
  assert.equal(contents.assets.size, 0);
  assert.throws(() => run('pack', 'themes/waterline', 'themes/waterline/archive.zip'), /目录以外/);
  await writeFile(join(cwd, 'existing.zip'), 'keep');
  assert.throws(() => run('pack', 'themes/waterline', 'existing.zip'), /已存在/);
  assert.equal(await readFile(join(cwd, 'existing.zip'), 'utf8'), 'keep');
  run('pack', 'themes/waterline', 'existing.zip', '--force');
  run('check', 'existing.zip');
  if (process.platform !== 'win32') {
    await symlink(join(cwd, 'existing.zip'), join(cwd, 'themes/waterline/assets/alias.jpg'));
    assert.throws(() => run('check', 'themes/waterline'), /符号链接/);
  }
});

test('source checks report known overrides without loading code and keep the ZIP namespace separate', async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'lumen-source-check-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const id = 'dev-rock-pool';
  const dir = join(cwd, id);
  await mkdir(dir);
  const write = (fields = {}) => writeFile(join(dir, 'theme.json'), json({ ...manifest, id, ...fields }));
  const check = (...args) =>
    execFileSync(process.execPath, [cli, 'check', ...args, dir], {
      cwd,
      encoding: 'utf8',
      stdio: 'pipe',
    });
  await write();
  assert.match(check('--source'), /沿用基础模板/);
  assert.throws(() => check(), /保留/);
  await writeFile(join(dir, 'Article.astro'), '---\nthrow new Error("never execute source");\n---');
  assert.match(check('--source'), /Article\.astro/);
  await write({ id: 'dev-elsewhere' });
  assert.throws(() => check('--source'), /目录名称/);
  await write({ themeApi: 2 });
  assert.throws(() => check('--source'), /themeApi/);
  await write({ defaults: { cover: 'assets/cover.webp' } });
  assert.throws(() => check('--source'), /defaults\.cover/);
  await write({ preview: 'preview.png' });
  assert.throws(() => check('--source'), /预览图/);
  await mkdir(join(cwd, 'public', 'themes', id), { recursive: true });
  await writeFile(join(cwd, 'public', 'themes', id, 'preview.png'), await image('png'));
  assert.match(check('--source'), /校验通过/);
  await writeFile(join(dir, 'footer.astro'), '<footer />');
  assert.throws(() => check('--source'), /Footer\.astro/);
  await reject(makeZip({}, { ...manifest, id }), /保留/);
});

test('published Tidal Notes example matches its editable manifest and images byte for byte', async (t) => {
  const folder = join(root, 'tidal-notes');
  const source = JSON.parse(await readFile(join(folder, 'theme.json'), 'utf8'));
  const zip = await readFile(join(root, 'tidal-notes-' + source.version + '.zip'));
  const { manifest: meta, assets } = await readThemeZip(zip);
  assert.deepEqual(meta, source);
  assert.equal(assets.size, 2);
  for (const path of [source.preview, source.defaults.cover]) {
    assert.ok((await readFile(join(folder, path))).equals(assets.get(path)));
  }
  assert.ok(zip.equals(await writeThemeZip(meta, assets)));
  const cwd = await mkdtemp(join(tmpdir(), 'lumen-sample-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  execFileSync(process.execPath, [cli, 'pack', folder, 'fresh.zip'], { cwd, stdio: 'pipe' });
  assert.ok(zip.equals(await readFile(join(cwd, 'fresh.zip'))));
});

test('declarative styles use the same restricted selectors and values as the Studio editor', async () => {
  const styles = {
    '.reader-intro h1': { 'letter-spacing': '.04em' },
    '.lumen-prose p': { 'line-height': '1.95' },
  };
  const bytes = await writeThemeZip({ ...manifest, styles });
  assert.deepEqual((await readThemeZip(bytes)).manifest.styles, styles);
  for (const invalid of [
    { body: { color: 'blue' } },
    { p: { position: 'fixed' } },
    { '.reader-note': { color: 'url(https://external.example)' } },
    { 'a[href]': { color: 'red' } },
    { p: { color: 'red;display:none' } },
    { h2: { color: 'red!important' } },
    { h2: { color: 'red</style>' } },
    { h2: { color: 1 } },
    { '.reader-title': {} },
    null,
  ])
    assert.throws(() => validateManifest({ ...manifest, styles: invalid }), ThemePackageError);
});
