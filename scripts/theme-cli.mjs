import { lstat, mkdir, opendir, readFile, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import {
  MAX_ENTRIES,
  MAX_IMAGES,
  MAX_THEME_BYTES,
  MAX_EXPANDED,
  ensure,
  checkFile,
  parseManifest,
  validateManifest,
  validateSourceManifest,
  readManifestJson,
  ThemePackageError,
} from './theme-manifest.mjs';
import { readThemeZip, writeThemeZip } from './theme-package.mjs';

const commands = {
  create: 'npm run theme:create -- <主题 ID> [目标目录]',
  check: 'npm run theme:check -- <主题目录或 ZIP 文件>\nnpm run theme:check -- --source <源码主题目录>',
  pack: 'npm run theme:pack -- <主题目录> [输出文件.zip] [--force]',
};

const shown = (file) => relative(process.cwd(), file) || '.';
function outside(root, file) {
  const path = relative(root, file);
  return path === '..' || path.startsWith('..' + sep) || isAbsolute(path);
}
const info = (file) =>
  lstat(file).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });

async function create(id, dir) {
  const manifest = validateManifest({
    themeApi: 1,
    id,
    name: id.replaceAll('-', ' '),
    version: '1.0.0',
    author: '主题作者',
    engine: 'folio',
    defaults: {
      accent: '#215d50',
      darkAccent: '#90d4bd',
      background: '#f8faf7',
      darkBackground: '#16251f',
      font: 'serif',
      width: 1040,
      radius: 12,
      archive: 'list',
      home: ['intro', 'posts', 'projects', 'notes'],
      postLimit: 6,
      showSummary: true,
      showToc: true,
    },
  });
  const target = resolve(dir || join('themes', id));
  const existing = await info(target);
  ensure(!existing || existing.isDirectory(), '新主题需要独立目录，不能使用文件或符号链接。');
  if (existing) {
    for await (const _ of await opendir(target)) throw new ThemePackageError('目标目录非空，请选择新目录。');
  } else {
    await mkdir(target, { recursive: true });
  }
  await writeFile(join(target, 'theme.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
  await mkdir(join(target, 'assets'));
  console.log('已新建主题 ' + shown(target) + '。发布前请在 theme.json 中填写名称和作者。');
}

async function loadDirectory(root) {
  const assets = new Map();
  let manifest;
  let count = 0;
  let size = 0;
  async function scan(folder, prefix = '') {
    for await (const item of await opendir(folder)) {
      if (item.name === '.DS_Store' && item.isFile()) continue;
      ensure(++count <= MAX_ENTRIES, '主题目录最多允许 64 个条目，包含目录。');
      const file = join(folder, item.name);
      const entry = await lstat(file);
      const name = prefix + item.name;
      if (entry.isDirectory()) {
        checkFile(name + '/', 0);
        await scan(file, name + '/');
        continue;
      }
      ensure(
        entry.isFile() && (process.platform === 'win32' || !(entry.mode & 0o111)),
        '主题目录不允许符号链接、特殊文件或可执行文件。'
      );
      checkFile(name, entry.size);
      size += entry.size;
      ensure(size <= MAX_EXPANDED, '主题文件合计不能超过 12 MiB。');
      if (name === 'theme.json') manifest = parseManifest(await readFile(file));
      else {
        ensure(assets.size < MAX_IMAGES, '主题包最多包含 32 张图片，含预览图。');
        assets.set(name, await readFile(file));
      }
    }
  }
  await scan(root);
  ensure(manifest, '请提供含有 theme.json 的主题根目录。');
  const bytes = await writeThemeZip(manifest, assets);
  return { manifest, assets, bytes };
}

async function outputZip(root, dest, bytes, force) {
  const output = resolve(dest);
  ensure(/\.zip$/i.test(output), '输出文件名应以 .zip 结尾。');
  ensure(outside(root, output), '请把 ZIP 输出到主题目录以外，避免下次打包时把它包含在内。');
  await mkdir(dirname(output), { recursive: true });
  ensure(outside(await realpath(root), await realpath(dirname(output))), '输出目录不能指向主题内部。');
  const previous = await info(output);
  ensure(!previous || previous.isFile(), '输出路径不能是目录、符号链接或特殊文件。');
  if (previous && !force) {
    if (previous.size === bytes.length && (await readFile(output)).equals(bytes)) return;
    throw new ThemePackageError('同名 ZIP 已存在，请更新版本号、更换输出路径或使用 --force 确认覆盖。');
  }
  if (!previous) return writeFile(output, bytes, { flag: 'wx' });
  const temporary = output + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temporary, bytes, { flag: 'wx' });
    await rename(temporary, output);
  } finally {
    await rm(temporary, { force: true });
  }
}

// Read names and metadata only. Checking a third-party source tree never
// evaluates its Astro files. Compilation happens only after the author reviews it.
async function checkSource(input) {
  const root = resolve(input);
  ensure((await info(root))?.isDirectory(), '请提供真实的源码主题目录。');
  const files = await readdir(root, { withFileTypes: true });
  const file = join(root, 'theme.json');
  ensure(
    files.some((entry) => entry.name === 'theme.json' && entry.isFile()),
    '源码主题目录中缺少 theme.json。'
  );
  checkFile('theme.json', (await lstat(file)).size);
  const manifest = validateSourceManifest(readManifestJson(await readFile(file)), basename(root));
  const parts = ['Home', 'Archive', 'Header', 'Footer', 'ArticleHeader', 'Article', 'Page'];
  const found = [];
  for (const item of files) {
    const expected = parts
      .map((part) => part + '.astro')
      .find((name) => name.toLowerCase() === item.name.toLowerCase());
    if (!expected) continue;
    ensure(item.name === expected, '组件文件名区分大小写，请改为 ' + expected + '。');
    ensure(item.isFile(), expected + ' 应为普通文件。');
    found.push(expected);
  }
  if (manifest.preview) {
    const preview = join('public', 'themes', manifest.id, manifest.preview);
    ensure((await info(preview))?.isFile(), '找不到源码主题预览图，请检查 ' + preview + '。');
  }
  console.log('源码主题清单校验通过 · ' + manifest.id + ' ' + manifest.version);
  console.log(
    found.length ? '识别到组件 ' + found.sort().join('、') : '没有识别到页面组件，所有页面均沿用基础模板。'
  );
  console.log('此检查不会运行主题代码。审核源码后再运行 npm run check 和 npm run build。');
}

async function main() {
  const [action, ...args] = process.argv.slice(2);
  const usage = Object.hasOwn(commands, action) ? commands[action] : '';
  if (args.includes('--help') || args.includes('-h'))
    return console.log(usage || Object.values(commands).join('\n'));
  if (action === 'check' && args[0] === '--source') {
    ensure(args.length === 2 && !args[1].startsWith('--'), usage);
    return checkSource(args[1]);
  }
  const force = action === 'pack' && args.includes('--force');
  if (force) args.splice(args.indexOf('--force'), 1);
  const [input, output] = args;
  ensure(
    usage &&
      input &&
      args.length <= (action === 'check' ? 1 : 2) &&
      !args.some((arg) => arg.startsWith('--')),
    usage || Object.values(commands).join('\n')
  );
  if (action === 'create') return create(input, output);
  const root = resolve(input);
  const file = await info(root);
  ensure(file, '找不到要处理的主题，请检查路径。');
  if (action === 'check' && file.isFile()) {
    ensure(file.size <= MAX_THEME_BYTES, '主题 ZIP 不能超过 8 MiB。');
    const { manifest, assets } = await readThemeZip(await readFile(root));
    return console.log(
      '校验通过 · ' + manifest.id + ' ' + manifest.version + ' · ' + assets.size + ' 张图片'
    );
  }
  ensure(file.isDirectory(), '请提供真实的主题目录，不能使用符号链接。');
  const { manifest, assets, bytes } = await loadDirectory(root);
  if (action === 'check') {
    return console.log(
      '校验通过 · ' + manifest.id + ' ' + manifest.version + ' · ' + assets.size + ' 张图片'
    );
  }
  const destination = output || join('theme-dist', manifest.id + '-' + manifest.version + '.zip');
  await outputZip(root, destination, bytes, force);
  console.log('已打包 ' + shown(destination) + ' · ' + bytes.length + ' 字节');
}

main().catch((error) => {
  const message =
    error instanceof ThemePackageError ? error.message : '读写失败，请检查路径、权限和可用空间。';
  console.error('主题工具：' + message);
  process.exitCode = 1;
});
