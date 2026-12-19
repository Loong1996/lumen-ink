import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_DIR, db } from './connection';

const keyFile = join(DATA_DIR, 'ai-secret.key');
const context = Buffer.from('lumen-ink:ai_api_key:v1');
const ivLength = 12;
const authTagLength = 16;

// Public messages only. Never include provider credentials, file contents or crypto errors.
export class AiKeyError extends Error {}

function masterKey(create: boolean) {
  const configured = process.env.AI_SECRET_KEY;
  if (configured) {
    if (!/^[a-f\d]{64}$/i.test(configured.trim())) {
      throw new AiKeyError('AI_SECRET_KEY 应为 64 位十六进制字符串，请检查部署配置。');
    }
    return Buffer.from(configured.trim(), 'hex');
  }

  try {
    // Only an explicit save or a legacy migration can create this file.
    // Reading a restored database with a missing key must never replace it.
    if (create && !lstatSync(keyFile, { throwIfNoEntry: false })) {
      try {
        writeFileSync(keyFile, randomBytes(32).toString('hex') + '\n', {
          flag: 'wx',
          mode: 0o600,
          flush: true,
        });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      }
    }
    const info = lstatSync(keyFile);
    if (!info.isFile() || info.size > 66 || (process.platform !== 'win32' && info.mode & 0o077)) {
      throw new Error();
    }
    const hex = readFileSync(keyFile, 'utf8').trim();
    if (!/^[a-f\d]{64}$/i.test(hex)) throw new Error();
    return Buffer.from(hex, 'hex');
  } catch {
    throw new AiKeyError('无法使用 data/ai-secret.key，请检查文件内容、所有者和读写权限（600）。');
  }
}

function seal(value: string) {
  const iv = randomBytes(ivLength);
  const cipher = createCipheriv('aes-256-gcm', masterKey(true), iv, { authTagLength });
  cipher.setAAD(context);
  const packet = Buffer.concat([iv, cipher.update(value, 'utf8'), cipher.final(), cipher.getAuthTag()]);
  return 'v1:' + packet.toString('base64url');
}

function unseal(value: string) {
  if (!value.startsWith('v1:')) throw new Error();
  const packet = Buffer.from(value.slice(3), 'base64url');
  if (packet.length <= ivLength + authTagLength || packet.toString('base64url') !== value.slice(3)) {
    throw new Error();
  }
  const decipher = createDecipheriv('aes-256-gcm', masterKey(false), packet.subarray(0, ivLength), {
    authTagLength,
  });
  decipher.setAAD(context);
  decipher.setAuthTag(packet.subarray(-authTagLength));
  return Buffer.concat([
    decipher.update(packet.subarray(ivLength, -authTagLength)),
    decipher.final(),
  ]).toString('utf8');
}

function storedValue(key: string) {
  const row = db.prepare('SELECT value FROM site_settings WHERE key = ?').get(key);
  return String(row?.value || '');
}

function migrateLegacyKey() {
  const legacy = storedValue('ai_api_key');
  if (!legacy) return;
  try {
    db.exec('PRAGMA secure_delete = ON');
    if (storedValue('ai_api_key_encrypted')) throw new Error();
    // Move the credential atomically. An older version sees an empty key after rollback.
    db.prepare(
      `
      UPDATE OR REPLACE site_settings SET key = 'ai_api_key_encrypted', value = ?
      WHERE key = 'ai_api_key' AND value = ? AND NOT EXISTS (
        SELECT 1 FROM site_settings WHERE key = 'ai_api_key_encrypted' AND value <> ''
      )
    `
    ).run(seal(legacy), legacy);
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  } catch {
    console.warn('[Lumen Ink] 旧版 AI 密钥未完成迁移，请检查主密钥配置和数据目录权限。');
  }
}

migrateLegacyKey();

export function encryptStudioKey(value: string) {
  if (!value) return '';
  if (process.env.AI_API_KEY?.trim()) {
    throw new AiKeyError('AI 服务密钥由 AI_API_KEY 管理，请在部署配置中修改。');
  }
  if (value.length > 4096 || /[\r\n]/.test(value)) {
    throw new AiKeyError('AI 服务密钥应为单行文本，且不超过 4096 个字符。');
  }
  return seal(value);
}

function readStoredKey() {
  if (storedValue('ai_api_key')) return { status: 'legacy' as const, value: '' };
  const encrypted = storedValue('ai_api_key_encrypted');
  if (!encrypted) return { status: 'empty' as const, value: '' };
  try {
    return { status: 'encrypted' as const, value: unseal(encrypted) };
  } catch {
    return { status: 'locked' as const, value: '' };
  }
}

// Only the AI handler needs the credential. Studio receives status alone.
export function getAiApiKey() {
  return process.env.AI_API_KEY?.trim() || readStoredKey().value;
}

export function getAiKeyStatus() {
  return {
    managed: !!process.env.AI_API_KEY?.trim(),
    stored: readStoredKey().status,
    keySource: process.env.AI_SECRET_KEY ? ('env' as const) : ('file' as const),
  };
}

export function normalizeAiBaseUrl(raw: string) {
  const value = raw.trim();
  if (value.length > 220 || !/^https?:\/\/[^\s\\?#]+$/i.test(value)) return '';
  try {
    const url = new URL(value);
    if (url.username || url.password) return '';
    return url.href.replace(/\/+$/, '');
  } catch {
    return '';
  }
}
