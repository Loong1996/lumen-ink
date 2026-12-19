// These files are reviewed code and are compiled with the site. Nothing here
// is reachable from the web-based ZIP installer.
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isSourceId } from './theme-manifest.mjs';

const id = process.argv[2];
if (!isSourceId(id) || process.argv.length !== 3) {
  console.error(
    '用法：npm run theme:source -- dev-almanac。ID 以 dev- 开头，总长度为 6 至 40 位，使用小写字母、数字和短横线。'
  );
  process.exitCode = 1;
} else {
  const source = fileURLToPath(new URL('../examples/developer/dev-almanac/', import.meta.url));
  const base = join(process.cwd(), 'src', 'themes', 'developer');
  const target = join(base, id);
  await mkdir(base, { recursive: true });
  try {
    await mkdir(target);
    const manifest = JSON.parse(await readFile(join(source, 'theme.json'), 'utf8'));
    manifest.id = id;
    await writeFile(join(target, 'theme.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
    for (const file of ['Archive.astro', 'ArticleHeader.astro', 'Article.astro']) {
      await writeFile(join(target, file), await readFile(join(source, file)), { flag: 'wx' });
    }
    console.log(
      '已创建可信源码主题 ' + relative(process.cwd(), target) + '。审核组件，重新构建后在创作台中预览。'
    );
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    console.error('目标已存在，未覆盖。请使用其他主题 ID。');
    process.exitCode = 1;
  }
}
