import crypto from 'node:crypto';
import { db } from './connection';
import { updateSettings } from './settings';

function getPostUnlockSecret(): string {
  const row = db.prepare("SELECT value FROM site_settings WHERE key = 'post_unlock_secret'").get() as
    { value: string } | undefined;
  if (row?.value) return row.value;
  const generated = crypto.randomBytes(32).toString('hex');
  updateSettings({ post_unlock_secret: generated });
  return generated;
}

export function hashPostPasscode(passcode: string): string {
  const trimmed = passcode.trim();
  if (!trimmed) return '';
  return crypto.createHmac('sha256', getPostUnlockSecret()).update(`post-pass:${trimmed}`).digest('hex');
}

export function verifyPostPasscode(input: string, storedHash: string): boolean {
  if (!input || !storedHash) return false;
  const candidate = Buffer.from(hashPostPasscode(input), 'hex');
  const expected = Buffer.from(storedHash, 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

export function createPostUnlockCookieValue(postId: number, storedHash: string): string {
  return crypto
    .createHmac('sha256', getPostUnlockSecret())
    .update(`unlock:${postId}:${storedHash}`)
    .digest('hex');
}

export function isValidPostUnlockCookie(
  cookieVal: string | undefined | null,
  postId: number,
  storedHash: string
): boolean {
  if (!cookieVal || !storedHash) return false;
  const expected = Buffer.from(createPostUnlockCookieValue(postId, storedHash), 'hex');
  let actual: Buffer;
  try {
    actual = Buffer.from(cookieVal, 'hex');
  } catch {
    return false;
  }
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}
