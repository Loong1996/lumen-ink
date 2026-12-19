// Produce smaller copies without changing atlas proportions or the originals.
import { mkdir, stat } from 'node:fs/promises';
import sharp from 'sharp';
import { paperOnly } from './edition.mjs';

if (!paperOnly) {
  const root = 'public/lettra';
  await mkdir(root + '/compact', { recursive: true });
  for (const [name, width] of [
    ['leaf-clumps', 1280],
    ['hero-clouds-v2', 1280],
    ['falling-leaf', 512],
    ['message-leaf-stem', 660],
  ]) {
    const source = root + '/textures/' + name + '.webp';
    const dest = root + '/compact/' + name + '.webp';
    const existing = await stat(dest).catch(() => null);
    if (
      existing &&
      existing.mtimeMs > Math.max((await stat(source)).mtimeMs, (await stat(import.meta.filename)).mtimeMs)
    )
      continue;
    await sharp(source).resize({ width }).webp({ quality: 83, alphaQuality: 90 }).toFile(dest);
  }
}
