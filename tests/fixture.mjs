import { spawn, execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { once } from 'node:events';
import { mkdtemp, rename, rm } from 'node:fs/promises';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

// Each suite owns its server and SQLite file. No writes to the developer's site.
export async function startSite({
  demo = false,
  profile = false,
  theme,
  managed = true,
  ignoreEnvUrl = false,
  ai = {},
  gatewayToken = '',
  pauseExtensions = false,
  safeTheme = false,
  restoreSnapshot = '',
} = {}) {
  const cwd = await mkdtemp(path.join(tmpdir(), 'lumen-site-test-'));
  const password = randomUUID();
  const host = '127.0.0.1';
  const probe = net.createServer().listen(0, host);
  await once(probe, 'listening');
  const port = String(probe.address().port);
  await new Promise((resolve) => probe.close(resolve));
  const origin = 'http://' + host + ':' + port;
  let server;
  async function stop() {
    if (!server || server.exitCode !== null || server.signalCode !== null) return;
    const closed = once(server, 'exit');
    server.kill('SIGTERM');
    await closed;
  }
  async function start() {
    server = spawn(process.execPath, [fileURLToPath(new URL('../dist/server/entry.mjs', import.meta.url))], {
      cwd,
      stdio: ['ignore', 'ignore', 'inherit'],
      env: {
        // The test server never inherits a developer's deployment credentials.
        PATH: process.env.PATH,
        SystemRoot: process.env.SystemRoot,
        TZ: process.env.TZ,
        TMPDIR: cwd,
        TEMP: cwd,
        TMP: cwd,
        HOST: host,
        PORT: port,
        SITE_URL: ignoreEnvUrl ? '' : origin,
        SEED_DEMO: String(demo),
        SEED_PROFILE: String(profile),
        ADMIN_PASSWORD: managed ? password : '',
        COOKIE_SECURE: 'false',
        COMMENT_GATEWAY_TOKEN: gatewayToken,
        LUMEN_DISABLE_EXTENSIONS: String(pauseExtensions),
        LUMEN_SAFE_THEME: String(safeTheme),
        AI_API_KEY: ai.apiKey || '',
        AI_BASE_URL: ai.baseUrl || '',
        AI_MODEL: ai.model || '',
        AI_SECRET_KEY: ai.secretKey || '',
      },
    });
    for (let attempt = 0; attempt < 100; attempt++) {
      if (server.exitCode !== null) throw new Error('SSR server exited before startup');
      const response = await fetch(origin + '/rss.xml').catch(() => null);
      if (response?.ok) {
        await response.text();
        return;
      }
      await wait(100);
    }
    throw new Error('SSR server did not start');
  }
  async function close() {
    await stop();
    await rm(cwd, { recursive: true });
  }
  try {
    if (restoreSnapshot) {
      execFileSync(
        process.execPath,
        [
          fileURLToPath(new URL('../scripts/backup.mjs', import.meta.url)),
          'restore',
          restoreSnapshot,
          'restored',
        ],
        { cwd, env: { PATH: process.env.PATH }, stdio: 'pipe' }
      );
      await rename(path.join(cwd, 'restored'), path.join(cwd, 'data'));
    }
    await start();
    if (theme) {
      // Seed an existing owner's explicit selection for theme-specific tests.
      const db = new DatabaseSync(path.join(cwd, 'data', 'lumen.db'));
      try {
        db.prepare('UPDATE theme_state SET active=? WHERE singleton=1').run(theme);
      } finally {
        db.close();
      }
    }
  } catch (error) {
    await close();
    throw error;
  }
  return {
    cwd,
    password,
    origin,
    close,
    async restart({
      ai: nextAi = ai,
      pauseExtensions: paused = pauseExtensions,
      safeTheme: safe = safeTheme,
    } = {}) {
      await stop();
      ai = nextAi;
      pauseExtensions = paused;
      safeTheme = safe;
      await start();
    },
  };
}
