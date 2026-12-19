import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { DATA_DIR, db } from './connection';
import { updateSettings } from './settings';

const scryptAsync = promisify(crypto.scrypt);

export const SESSION_COOKIE = 'lumen_studio_session';
// A direct arrival from another site omits the Strict login cookie. A separate
// Lax flag suppresses third-party scripts there without granting any access.
export const STUDIO_VIEW_COOKIE = 'lumen_studio_view';
export const BOOTSTRAP_PW_FILE = path.join(DATA_DIR, 'INITIAL_ADMIN_PASSWORD.txt');
const MAX_LOGIN_FAILS = 5;
const LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes lockout after 5 wrong attempts

function hashPasswordScryptSync(password: string, saltHex?: string): string {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export async function hashPasswordScryptAsync(password: string, saltHex?: string): Promise<string> {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  return `${salt}:${derived.toString('hex')}`;
}

async function verifyPasswordScryptAsync(password: string, stored: string): Promise<boolean> {
  const [salt, hashHex] = stored.split(':');
  if (!salt || !hashHex) return false;
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  const expected = Buffer.from(hashHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

// Generate unique random initial password on first boot if none exists (zero hardcoded fallback!)
function ensureBootstrapAdminPassword() {
  if (process.env.ADMIN_PASSWORD) return;
  const row = db.prepare("SELECT value FROM site_settings WHERE key = 'admin_password_hash'").get() as
    { value: string } | undefined;
  if (row?.value) return;

  const generated = crypto.randomBytes(12).toString('base64url');
  const hashed = hashPasswordScryptSync(generated);
  updateSettings({ admin_password_hash: hashed });
  fs.writeFileSync(
    BOOTSTRAP_PW_FILE,
    `Lumen Ink 初始管理口令（完成安装或修改口令后此文件会自动移除）：\n${generated}\n`,
    { mode: 0o600 }
  );
  console.warn(`\n[Lumen Ink] 首次启动已生成随机管理口令，请查看本地文件 data/INITIAL_ADMIN_PASSWORD.txt\n`);
}

ensureBootstrapAdminPassword();

function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function isEnvManagedPassword(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD);
}

export function hasBootstrapPasswordFile(): boolean {
  return !process.env.ADMIN_PASSWORD && fs.existsSync(BOOTSTRAP_PW_FILE);
}

export async function verifyAdminPassword(pw: string): Promise<boolean> {
  if (!pw || pw.length > 256) return false;
  if (process.env.ADMIN_PASSWORD) {
    const a = (await scryptAsync(pw, 'lumen-env-salt', 32)) as Buffer;
    const b = (await scryptAsync(process.env.ADMIN_PASSWORD, 'lumen-env-salt', 32)) as Buffer;
    return crypto.timingSafeEqual(a, b);
  }
  const row = db.prepare("SELECT value FROM site_settings WHERE key = 'admin_password_hash'").get() as
    { value: string } | undefined;
  if (!row?.value) return false;
  if (!(await verifyPasswordScryptAsync(pw, row.value))) return false;
  // A concurrent password change can finish while scrypt is running.
  return !!db
    .prepare("SELECT 1 FROM site_settings WHERE key='admin_password_hash' AND value=?")
    .get(row.value);
}

export async function setCustomAdminPassword(newPassword: string): Promise<void> {
  const hashed = await hashPasswordScryptAsync(newPassword);
  updateSettings({ admin_password_hash: hashed });
  db.prepare('DELETE FROM sessions').run();
  removeBootstrapFile();
}

export function removeBootstrapFile() {
  try {
    if (fs.existsSync(BOOTSTRAP_PW_FILE)) {
      fs.unlinkSync(BOOTSTRAP_PW_FILE);
    }
  } catch {
    // ignore
  }
}

export function checkLoginRateLimit(ip: string): { allowed: boolean; retryAfterSec: number } {
  const row = db.prepare('SELECT fails, locked_until FROM login_attempts WHERE ip = ?').get(ip) as
    { fails: number; locked_until: number } | undefined;
  if (!row) return { allowed: true, retryAfterSec: 0 };
  const now = Date.now();
  if (row.locked_until > now) {
    return { allowed: false, retryAfterSec: Math.ceil((row.locked_until - now) / 1000) };
  }
  if (row.locked_until > 0 && row.locked_until <= now) {
    db.prepare('DELETE FROM login_attempts WHERE ip = ?').run(ip);
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordLoginFailure(ip: string): { locked: boolean; remaining: number } {
  const row = db.prepare('SELECT fails FROM login_attempts WHERE ip = ?').get(ip) as
    { fails: number } | undefined;
  const fails = (row?.fails || 0) + 1;
  const lockedUntil = fails >= MAX_LOGIN_FAILS ? Date.now() + LOCKOUT_MS : 0;
  db.prepare(
    `INSERT INTO login_attempts (ip, fails, locked_until,updated_at) VALUES (?, ?, ?,?)
     ON CONFLICT(ip) DO UPDATE SET fails = excluded.fails, locked_until = excluded.locked_until,updated_at=excluded.updated_at`
  ).run(ip, fails, lockedUntil,Date.now());
  return { locked: lockedUntil > 0, remaining: Math.max(0, MAX_LOGIN_FAILS - fails) };
}

export function clearLoginFailures(ip: string) {
  db.prepare('DELETE FROM login_attempts WHERE ip = ?').run(ip);
}

export function createAdminSession(): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = Date.now() + 1000 * 60 * 60 * 24 * 14; // 14 days
  db.prepare('INSERT INTO sessions (token, expires_at) VALUES (?, ?)').run(tokenHash, expiresAt);
  return rawToken;
}

export function isValidAdminSession(rawToken?: string | null): boolean {
  if (!rawToken) return false;
  const tokenHash = hashSessionToken(rawToken);
  const row = db.prepare('SELECT expires_at FROM sessions WHERE token = ?').get(tokenHash) as
    { expires_at: number } | undefined;
  if (!row) return false;
  if (Date.now() > row.expires_at) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(tokenHash);
    return false;
  }
  return true;
}

export function destroyAdminSession(rawToken?: string | null) {
  if (!rawToken) return;
  const tokenHash = hashSessionToken(rawToken);
  db.prepare('DELETE FROM sessions WHERE token = ?').run(tokenHash);
}
