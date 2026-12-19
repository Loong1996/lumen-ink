import { promisify } from 'node:util';
import { crc32, inflateRaw } from 'node:zlib';
import { zipSync } from 'fflate';
import sharp from 'sharp';
import yauzl from 'yauzl';
import {
  MAX_THEME_BYTES,
  MAX_ENTRIES,
  MAX_IMAGES,
  MAX_EXPANDED,
  ThemePackageError,
  ensure,
  checkFile,
  parseManifest,
  validateManifest,
} from './theme-manifest.mjs';

export { MAX_THEME_BYTES, ThemePackageError, validateManifest };

const inflate = promisify(inflateRaw);
const maxPixels = 16_000_000;
const maxTotalPixels = 48_000_000;
const pngStart = Buffer.from('89504e470d0a1a0a', 'hex');
const pngEnd = Buffer.from('0000000049454e44ae426082', 'hex');

// Check the container before handing any data to an image decoder. Sharp also
// supports vector formats, which must not be accepted through renamed files.
function imageType(data) {
  if (data.subarray(0, 8).equals(pngStart) && data.subarray(-12).equals(pngEnd)) {
    for (let i = 8; i + 12 <= data.length; i += data.readUInt32BE(i) + 12) {
      if (data.toString('ascii', i + 4, i + 8) === 'acTL') return '';
    }
    return 'png';
  }
  if (data.length >= 12 && data.readUInt16BE(0) === 0xffd8 && data.readUInt16BE(data.length - 2) === 0xffd9) {
    return 'jpeg';
  }
  if (
    data.length >= 21 &&
    data.toString('latin1', 0, 4) === 'RIFF' &&
    data.readUInt32LE(4) + 8 === data.length &&
    data.toString('latin1', 8, 12) === 'WEBP'
  ) {
    if (data.toString('latin1', 12, 16) === 'VP8X' && data[20] & 2) return '';
    return 'webp';
  }
  return '';
}

async function verifyImages(manifest, assets) {
  const previews = [...assets.keys()].filter((name) => name.startsWith('preview.'));
  ensure(previews.length <= 1, '根目录只能放一张预览图。');
  if (!manifest.preview && previews.length) manifest.preview = previews[0];
  for (const ref of [manifest.preview, manifest.defaults?.cover]) {
    if (ref) ensure(assets.has(ref), '主题包缺少引用的图片「' + ref + '」。');
  }
  let totalPixels = 0;
  for (const [name, data] of assets) {
    const expected = name.split('.').at(-1).replace(/^jpg$/, 'jpeg');
    ensure(imageType(data) === expected, '「' + name + '」必须是与扩展名相符的静态位图。');
    try {
      const image = sharp(data, { limitInputPixels: maxPixels, failOn: 'warning' });
      const meta = await image.metadata();
      ensure(meta.format === expected && (!meta.pages || meta.pages === 1), '仅支持静态位图。');
      ensure(
        meta.width > 0 && meta.width <= 4096 && meta.height > 0 && meta.height <= 4096,
        '「' + name + '」的长边不能超过 4096 像素。'
      );
      totalPixels += meta.width * meta.height;
      ensure(totalPixels <= maxTotalPixels, '主题图片合计不能超过 4800 万像素。');
      // A valid header alone does not prove the image data is decodable.
      await image.resize(1, 1, { fit: 'fill' }).raw().toBuffer();
    } catch (error) {
      if (error instanceof ThemePackageError) throw error;
      throw new ThemePackageError('「' + name + '」无法解码，请检查文件是否完整、是否超过 1600 万像素。');
    }
  }
}

function entryName(entry) {
  const name = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(entry.fileNameRaw);
  ensure(
    !name.split('/').some((part) => part === '.DS_Store' || part === '__MACOSX'),
    '请移除 .DS_Store 和 __MACOSX 等系统文件，或使用 npm run theme:pack 打包。'
  );
  ensure(
    name &&
      name.length <= 260 &&
      !yauzl.validateFileName(name) &&
      !name.includes('//') &&
      !name.split('/').includes('.') &&
      !/[\u0000-\u001f:\\]/.test(name),
    'ZIP 内存在不安全的文件路径。请使用相对路径和正斜杠。'
  );
  const directory = name.endsWith('/');
  const mode = entry.externalFileAttributes >>> 16;
  const type = mode & 0xf000;
  ensure(
    (!type || type === (directory ? 0x4000 : 0x8000)) &&
      !(entry.externalFileAttributes & 0x400) &&
      (directory || (!(mode & 0o111) && !(entry.externalFileAttributes & 0x10))),
    '主题包不允许符号链接、特殊文件或可执行文件。'
  );
  ensure(
    !entry.isEncrypted() &&
      !(entry.generalPurposeBitFlag & ~0x080e) &&
      [0, 8].includes(entry.compressionMethod),
    '请使用未加密、采用存储或 Deflate 压缩的 ZIP 文件。'
  );
  ensure(
    [entry.relativeOffsetOfLocalHeader, entry.compressedSize, entry.uncompressedSize].every(
      Number.isSafeInteger
    ),
    'ZIP 文件的大小或偏移量无效。'
  );
  return name;
}

function descriptorEnd(source, entry, end) {
  // Streaming ZIP tools may put the CRC and lengths after the data, with
  // an optional descriptor signature, instead of in the local header.
  if (source.readUInt32LE(end) === 0x08074b50) end += 4;
  ensure(
    source.readUInt32LE(end) === entry.crc32 &&
      source.readUInt32LE(end + 4) === entry.compressedSize &&
      source.readUInt32LE(end + 8) === entry.uncompressedSize,
    'ZIP 数据描述符与文件长度不一致。'
  );
  return end + 12;
}

// Inspect all names and declared lengths before inflating even the first file.
// Strip at most one common enclosing directory (Finder and desktop ZIP tools).
async function inventory(zip, source) {
  ensure(zip.entryCount > 0 && zip.entryCount <= MAX_ENTRIES, 'ZIP 中应有 1 到 64 个条目，包含目录。');
  const end = source.length - 22 - zip.comment.length;
  const central = source.readUInt32LE(end + 16);
  ensure(central + source.readUInt32LE(end + 12) === end, 'ZIP 目录结构无效，请重新打包。');
  const seen = new Set();
  const entries = [];
  let total = 0;
  let cursor = central;
  for await (const entry of zip.eachEntry()) {
    const name = entryName(entry);
    const unique = name.replace(/\/$/, '').toLowerCase();
    ensure(!seen.has(unique), 'ZIP 中有重复文件或仅大小写不同的文件。');
    seen.add(unique);
    total += entry.uncompressedSize;
    ensure(total <= MAX_EXPANDED, '主题包解压后不能超过 12 MiB。');
    cursor += 46 + entry.fileNameLength + entry.extraFieldLength + entry.fileCommentLength;
    entries.push({ entry, name });
  }
  ensure(cursor === end, 'ZIP 中的文件数量与目录不一致。');
  const manifests = entries.filter(({ name }) => /(^|\/)theme\.json$/.test(name));
  ensure(manifests.length === 1, '主题包必须包含且仅包含一个 theme.json。');
  const prefix = manifests[0].name.slice(0, -'theme.json'.length);
  ensure(
    !prefix || /^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._()-]{0,94}\/$/u.test(prefix),
    '请把 theme.json 放在根目录，或只保留一层外包文件夹。'
  );

  let previous = 0;
  let images = 0;
  const files = new Map();
  for (const { entry, name } of entries.sort(
    (a, b) => a.entry.relativeOffsetOfLocalHeader - b.entry.relativeOffsetOfLocalHeader
  )) {
    ensure(name.startsWith(prefix), '所有文件应位于 theme.json 所在的同一目录内。');
    const path = name.slice(prefix.length);
    if (path) checkFile(path, entry.uncompressedSize);
    const local = await zip.readLocalFileHeaderPromise(entry);
    // Some streaming writers (including fflate) set bit 3 only on the
    // local record. In that case require and validate the actual descriptor.
    const descriptor = local.generalPurposeBitFlag & 8;
    // The Unicode-path extra field must not provide a second interpretation.
    ensure(
      entry.fileNameRaw.equals(local.fileName) &&
        yauzl.getFileNameLowLevel(0x800, entry.fileNameRaw, entry.extraFields, true) === name &&
        yauzl.getFileNameLowLevel(0x800, local.fileName, yauzl.parseExtraFields(local.extraField), true) ===
          name &&
        local.generalPurposeBitFlag === (entry.generalPurposeBitFlag | descriptor) &&
        local.compressionMethod === entry.compressionMethod &&
        ['uncompressedSize', 'compressedSize', 'crc32'].every(
          (key) => local[key] === entry[key] || (descriptor && local[key] === 0)
        ),
      'ZIP 文件头与目录记录不一致。'
    );
    const start = local.fileDataStart;
    const stop = start + entry.compressedSize;
    ensure(
      entry.relativeOffsetOfLocalHeader === previous && stop <= central,
      'ZIP 文件重叠、含额外内容或超出目录边界。'
    );
    previous = descriptor ? descriptorEnd(source, entry, stop) : stop;
    if (name.endsWith('/')) {
      ensure(!entry.uncompressedSize && entry.compressedSize <= 2, 'ZIP 目录条目不能包含文件内容。');
      continue;
    }
    if (path !== 'theme.json') ensure(++images <= MAX_IMAGES, '主题包最多包含 32 张图片，含预览图。');
    files.set(path, { entry, raw: source.subarray(start, stop) });
  }
  ensure(previous === central, 'ZIP 中有未列入目录的额外内容。');
  return files;
}

async function readEntry({ entry, raw }) {
  // Bound the actual output even when a ZIP lies about its expanded length.
  let bytes;
  if (entry.compressionMethod === 0) {
    bytes = Buffer.from(raw);
  } else {
    const result = await inflate(raw, { maxOutputLength: entry.uncompressedSize, info: true });
    ensure(result.engine.bytesWritten === raw.length, 'ZIP 压缩数据的长度不匹配。');
    bytes = result.buffer;
  }
  ensure(
    bytes.length === entry.uncompressedSize && crc32(bytes) === entry.crc32,
    'ZIP 校验失败，文件可能已损坏。'
  );
  return bytes;
}

function encode(manifest, assets) {
  const json = Buffer.from(JSON.stringify(manifest, null, 2) + '\n');
  ensure(
    [...assets.values()].reduce((n, data) => n + data.byteLength, json.byteLength) <= MAX_EXPANDED,
    '主题包解压后不能超过 12 MiB。'
  );
  const files = {
    'theme.json': json,
    ...Object.fromEntries([...assets].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))),
  };
  const size = Object.entries(files).reduce(
    (n, [name, data]) => n + data.byteLength + 76 + name.length * 2,
    22
  );
  // Store already-compressed bitmaps directly when possible. A fixed date
  // keeps the same theme reproducible across developer machines.
  const zip = zipSync(files, { level: size <= MAX_THEME_BYTES ? 0 : 6, mtime: new Date(2000, 0, 1) });
  ensure(zip.byteLength <= MAX_THEME_BYTES, '打包后超过 8 MiB，请压缩或移除部分图片。');
  return zip;
}

export async function readThemeZip(bytes) {
  ensure(bytes instanceof Uint8Array, '请选择有效的主题 ZIP 文件。');
  ensure(bytes.byteLength <= MAX_THEME_BYTES, '主题 ZIP 不能超过 8 MiB。');
  const source = Buffer.from(bytes);
  ensure(source.length >= 22 && source.readUInt32LE(0) === 0x04034b50, '请选择有效的主题 ZIP 文件。');
  let zip;
  try {
    zip = await yauzl.fromBufferPromise(source, { decodeStrings: false, validateEntrySizes: true });
    const files = await inventory(zip, source);
    const manifest = parseManifest(await readEntry(files.get('theme.json')));
    const assets = new Map();
    let expanded = 0;
    for (const [name, info] of files) {
      if (name === 'theme.json') continue;
      const image = await readEntry(info);
      assets.set(name, image);
      expanded += image.length;
    }
    await verifyImages(manifest, assets);
    // Ensure even near-limit uploads can be exported as portable ZIPs.
    if (expanded > MAX_THEME_BYTES - 128 * 1024) encode(manifest, assets);
    return { manifest, assets };
  } catch (error) {
    if (error instanceof ThemePackageError) throw error;
    throw new ThemePackageError('无法读取 ZIP，请检查文件是否损坏、加密或包含无效路径。');
  } finally {
    zip?.close();
  }
}

export async function writeThemeZip(input, files = new Map()) {
  const manifest = validateManifest(input);
  ensure(files instanceof Map && files.size <= MAX_IMAGES, '主题包最多包含 32 张图片，含预览图。');
  const assets = new Map();
  let total = 0;
  for (const [name, data] of files) {
    ensure(
      typeof name === 'string' && name !== 'theme.json' && !name.endsWith('/') && data instanceof Uint8Array,
      '主题资源必须使用有效的图片文件名和二进制数据。'
    );
    checkFile(name, data.byteLength);
    total += data.byteLength;
    ensure(total <= MAX_EXPANDED, '主题包解压后不能超过 12 MiB。');
    assets.set(name, Buffer.from(data));
  }
  await verifyImages(manifest, assets);
  return encode(manifest, assets);
}
