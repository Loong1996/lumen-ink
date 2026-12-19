// Original vector art for the independent paper edition. No source images,
// fonts, canvas implementation or network access are needed to render it.
import { existsSync, rmSync } from 'node:fs';
import { cp, lstat, mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';
import sharp from 'sharp';

const leaf = 'M19 31 17 25 6 22l4-3-2-7 7 3 1-4 3 3 3-9 3 10 7-3-2 7 4 1-10 6-1 5-3-4z';
const avatar = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" width="80" height="80" fill="none">
  <rect x="1" y="1" width="38" height="38" rx="11" fill="#f8f2df"/>
  <path fill="#bc502d" d="${leaf}"/>
  <path d="m16 34 5-11 1-9m-1 9-7-5m7 5 7-5" stroke="#fff8e8" stroke-width="1.8" stroke-linecap="round"/>
</svg>`;

// The dim upper edge and foreground leave room for the installer text.
const landscape = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="sky" x2="0" y2="1">
      <stop stop-color="#183e3b"/>
      <stop offset=".23" stop-color="#49675e"/>
      <stop offset=".72" stop-color="#e1d8b6"/>
      <stop offset="1" stop-color="#fff1cc"/>
    </linearGradient>
    <linearGradient id="water" x2="0" y2="1">
      <stop stop-color="#f8e5bb"/>
      <stop offset=".45" stop-color="#a8b399"/>
      <stop offset="1" stop-color="#315d54"/>
    </linearGradient>
    <linearGradient id="disc" x2="0" y2="1">
      <stop stop-color="#f38a4d"/>
      <stop offset="1" stop-color="#ffd49a"/>
    </linearGradient>
    <linearGradient id="mist" x2="0" y2="1">
      <stop stop-color="#64847c"/>
      <stop offset="1" stop-color="#c4c6a6"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="360" fill="url(#sky)"/>
  <circle cx="690" cy="205" r="95" fill="url(#disc)"/>
  <g fill="#f8e8c6" opacity=".55">
    <path d="M430 208q81-8 105-5 45 3 107 4zM762 165l138-4 91 5z"/>
    <path d="M592 239l154-5 24 2 111 2zM814 229l97-4 46 3z"/>
  </g>
  <path fill="url(#mist)" d="M0 173Q119 89 265 211L337 192 396 217Q518 150 633 269L686 252Q744 284 808 224L900 169 967 188 1033 158Q1095 175 1200 121V386H0Z"/>
  <path fill="#65867a" d="M0 260L128 181 209 212 273 196Q349 199 467 288L528 271Q620 275 674 318L761 303 864 344H0Z"/>
  <path fill="#436a60" d="M1200 168Q1100 190 1040 247L983 227Q943 207 877 265L825 278Q764 335 628 343H1200Z"/>
  <rect y="340" width="1200" height="290" fill="url(#water)"/>
  <path fill="#315951" d="M0 116Q145 147 215 232L268 223Q345 242 427 301L583 339 609 348 398 345 376 349 0 359Z"/>
  <path fill="#204940" d="M1200 236Q1075 218 1000 293L931 289Q850 326 753 343L707 356 806 358 779 364 898 367 1200 410Z"/>
  <g fill="#fff0ca">
    <path d="M629 344h126l-94 4zM611 354h103l-45 3zM642 364l76-3 23 4zM618 375l98-3-50 5z"/>
    <path d="M673 384l83-2-40 4zM605 397l86-4 25 4zM545 415l114-5 31 4zM710 409l38-2-6 4z"/>
    <path d="M460 377l49-5 81 1zM808 373h120l-40 4zM729 432l210-7-41 7zM492 445l153-5-84 7z"/>
  </g>
  <path fill="#24483e" d="M0 232Q101 209 166 271L215 278Q304 359 454 357L493 370 342 384 391 389Q556 392 605 431L560 435 602 449 293 490 0 506Z"/>
  <path fill="#163d36" d="M1200 283Q1120 291 1059 368L944 392Q973 406 823 411L970 433Q914 458 768 450L691 467 622 485 669 499 525 518 479 630H1200Z"/>
  <g fill="none" stroke="#f3dbad" stroke-width="2" opacity=".7">
    <path d="M515 491q59-9 92-8M549 501l78-7M596 469l60-4M798 446l41 2M441 401l60-4"/>
  </g>
  <path fill="#0c2d2a" d="M0 321Q132 373 167 411L328 429Q409 470 539 503L635 528 822 551Q1023 576 1200 523V630H0Z"/>
  <path fill="none" stroke="#102f2c" stroke-width="3.5" stroke-linecap="round" d="M470 128q11-3 23 7 8-11 18-13M511 153q8-1 14 4 5-8 12-9M445 155q6-1 10 4 3-5 8-6"/>
</svg>`;

const reserved = new Set(['lettra', 'share.png', 'profile/autumn.png', 'paper-leaf.svg', 'themes/lumen.webp', 'themes/ink/cun.webp']);
const scenePreview =
  /^(?:docs\/)?screenshots\/(?:hero-(?:light|dark)|(?:desk|pond|portal|shore|sky)-light|setup)\.(?:png|webp|avif|jpe?g)$/;

export async function preparePaperAssets() {
  // Astro copies publicDir verbatim. Build a fresh, isolated tree even when
  // the original project also contains a complete set of 3D assets.
  const source = resolve('public');
  const output = await mkdtemp(join(tmpdir(), 'lumen-paper-assets-'));
  process.once('exit', () => rmSync(output, { recursive: true, force: true }));
  if (existsSync(source)) {
    await cp(source, output, {
      recursive: true,
      async filter(path) {
        const name = relative(source, path).split(sep).join('/').toLowerCase();
        if (reserved.has(name) || scenePreview.test(name)) return false;
        return !(await lstat(path)).isSymbolicLink();
      },
    });
  }
  const cover = await sharp(Buffer.from(landscape)).png({ compressionLevel: 9 }).toBuffer();
  await mkdir(join(output, 'profile'), { recursive: true });
  await Promise.all([
    writeFile(join(output, 'paper-leaf.svg'), avatar, { flag: 'wx' }),
    writeFile(join(output, 'share.png'), cover, { flag: 'wx' }),
    writeFile(join(output, 'profile', 'autumn.png'), cover, { flag: 'wx' }),
  ]);
  return output;
}
