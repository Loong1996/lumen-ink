import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

// npm's texture hook runs before Astro loads .env. Keep both decisions in
// sync without importing other deployment credentials into the build.
const flag =
  process.env.LUMEN_PAPER_ONLY ??
  (existsSync('.env') ? parseEnv(readFileSync('.env', 'utf8')).LUMEN_PAPER_ONLY : '');
const mode = flag?.trim().toLowerCase();
if (mode && mode !== 'true' && mode !== 'false') {
  throw new Error('LUMEN_PAPER_ONLY 只接受 true 或 false。');
}
export const paperOnly = mode === 'true';
