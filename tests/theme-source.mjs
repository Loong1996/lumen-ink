// Exercise a compiled theme without touching the working tree, the author's site
// or the normal production build. Run with npm run test:theme-source.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { constants } from 'node:fs';
import { cp, mkdir, mkdtemp, writeFile, rm, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';

test('trusted source overrides compile, preserve core output and fall back independently', async (t) => {
  const project = fileURLToPath(new URL('../', import.meta.url));
  const cwd = await mkdtemp(join(tmpdir(), 'lumen-compiled-test-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  for (const file of [
    'package.json',
    'astro.config.mjs',
    'tsconfig.json',
    'scripts',
    'src',
    'examples/developer',
    'tests/fixture.mjs',
  ]) {
    await cp(join(project, file), join(cwd, file), {
      recursive: true,
      filter: (path) => !path.startsWith(join(project, 'src/themes/developer/')),
    });
  }
  await mkdir(join(cwd, 'public'));
  // Vite resolves symlinks outside the isolated root, which can break Astro's virtual stylesheet paths.
  await cp(join(project, 'node_modules'), join(cwd, 'node_modules'), {
    recursive: true,
    mode: constants.COPYFILE_FICLONE,
    verbatimSymlinks: true,
  });
  const run = (...args) =>
    execFileSync(process.execPath, args, {
      cwd,
      env: {
        PATH: process.env.PATH,
        SystemRoot: process.env.SystemRoot,
        HOME: cwd,
        ASTRO_TELEMETRY_DISABLED: '1',
        LUMEN_PAPER_ONLY: 'true',
      },
      stdio: 'pipe',
    });
  const make = (id) => run('scripts/theme-source.mjs', id);
  make('dev-almanac');
  assert.throws(() => make('dev-almanac'));
  assert.throws(() => make('../not-a-theme'));
  make('dev-fallback');
  const folder = join(cwd, 'src/themes/developer/dev-fallback');
  // Imported successfully but failed at render time.
  await writeFile(
    join(folder, 'Archive.astro'),
    "---\nthrow new Error('demo-render-error');\n---\n<p>unreachable</p>"
  );
  await writeFile(join(folder, 'Article.astro'), '<div>missing-host-content data-lumen-frame-outlet</div>');
  await writeFile(join(folder, 'Page.astro'), '<aside>duplicated-host-content<slot/><slot/></aside>');
  await writeFile(join(folder, 'Home.astro'), '<h1>Home override active</h1>');
  await writeFile(join(folder, 'Header.astro'), '<header>Header override active</header>');
  await writeFile(join(folder, 'Footer.astro'), '<footer>Footer override active</footer>');
  const invalid = join(cwd, 'src/themes/developer/dev-future');
  await mkdir(invalid);
  const manifest = JSON.parse(await readFile(join(folder, 'theme.json'), 'utf8'));
  await writeFile(
    join(invalid, 'theme.json'),
    JSON.stringify({ ...manifest, id: 'dev-future', themeApi: 200 })
  );
  run(join(cwd, 'node_modules/astro/astro.js'), 'build');
  const { startSite } = await import(pathToFileURL(join(cwd, 'tests/fixture.mjs')).href);
  const site = await startSite({ profile: true });
  try {
    const post = (url, data, cookie = '') =>
      fetch(site.origin + url, {
        method: 'POST',
        headers: { origin: site.origin, cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
    const token = (await post('/api/studio', { action: 'login', password: site.password })).headers
      .get('set-cookie')
      .split(';')[0];
    const page = async (path) => {
      const response = await fetch(site.origin + path);
      assert.equal(response.status, 200);
      return response.text();
    };
    const activate = async (id, revision) => {
      const result = await post('/api/themes', { action: 'activate', id, revision }, token);
      const body = await result.json();
      assert.equal(result.status, 200, body.error);
      assert.equal(body.state.active, id);
      return body.state;
    };
    const state = await activate('dev-almanac', 1);
    assert.ok(!state.themes.some((t) => t.id === 'dev-future'));
    assert.match(await page('/posts'), /文稿年表/);
    const postUrl = '/posts/timewheel-remainder';
    const first = await page(postUrl);
    assert.match(first, /almanac-essay/);
    assert.match(first, /almanac-heading/);
    assert.equal(first.split('id="essay-prose"').length, 2);
    assert.match(await page('/'), /reader-home/);
    await activate('dev-fallback', state.revision);
    const home = await page('/');
    for (const name of ['Home', 'Header', 'Footer']) assert.ok(home.includes(name + ' override active'));
    const archive = await page('/posts');
    assert.match(archive, /reader-archive/);
    assert.doesNotMatch(archive, /unreachable|demo-render-error/);
    const article = await page(postUrl);
    assert.doesNotMatch(article, /missing-host-content/);
    assert.equal(article.split('id="essay-prose"').length, 2);
    const about = await page('/about');
    assert.doesNotMatch(about, /duplicated-host-content/);
    assert.equal(about.split('id="guestbook"').length, 2);
  } finally {
    await site.close();
  }
});
