import { PAPER_ONLY } from '../edition';
import { defaultTheme } from '../themes/catalog';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { db, UPLOADS_DIR } from './connection';
import { DEFAULT_AVATAR } from './defaults';
import { needsSetup, updateSettings } from './settings';
import {
  createAdminSession,
  hashPasswordScryptAsync,
  isEnvManagedPassword,
  isValidAdminSession,
  removeBootstrapFile,
  verifyAdminPassword,
} from './auth';
import { nowFormatted } from '../time';
import { isPublicEmail, sanitizeHttpUrl } from '../validation';

type Completion = { session: string } | { error: string; status: number };

export async function completeSetup(body: Record<string, unknown>, token: string): Promise<Completion> {
  const invalid = (error: string) => ({ error, status: 400 });
  const conflict = { error: '站点已经初始化，请前往创作台修改资料。', status: 409 };
  if (!needsSetup()) return conflict;

  const text = (key: string) => (typeof body[key] === 'string' ? body[key].trim() : '');
  const owner = text('owner_name');
  const title = text('brand_title');
  const email = text('email');
  const intro = text('intro');
  // Older installers chose the starting scene inside the Lumen theme.
  // A missing choice follows the build default, including on seeded sites.
  const legacyScene = text('scene_style');
  const theme = PAPER_ONLY ? defaultTheme : text('theme_id') || (legacyScene ? 'lumen' : defaultTheme);
  const scene = PAPER_ONLY ? 'washi' : legacyScene || 'sky';
  const avatar = text('avatar_url');
  const address = text('site_url');
  if (!owner || owner.length > 24) return invalid('昵称需要 1 到 24 个字符。');
  if (!title || title.length > 40) return invalid('站点名称需要 1 到 40 个字符。');
  if (intro.length > 100) return invalid('个人简介最多 100 个字符。');
  if (email && !isPublicEmail(email)) {
    return invalid('请填写有效的公开邮箱，或将它留空。');
  }
  if (scene !== 'sky' && scene !== 'washi') return invalid('请重新选择首页样式。');
  if (theme !== 'ink' && theme !== 'lumen' && theme !== 'washi') return invalid('请重新选择首页主题。');
  if (
    avatar &&
    (!/^\/uploads\/\d+-[a-f0-9]{10}\.(png|jpg|webp|gif)$/.test(avatar) ||
      !existsSync(join(UPLOADS_DIR, avatar.slice('/uploads/'.length))))
  ) {
    return invalid('头像未找到，请重新上传。');
  }

  let origin = '';
  if (address && !process.env.SITE_URL) {
    if (address.length > 220 || !sanitizeHttpUrl(address))
      return invalid('站点地址需以 https:// 或 http:// 开头。');
    const url = new URL(address);
    if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
      return invalid('请填写站点根地址，不含账号、路径或查询参数。');
    }
    origin = url.origin;
  }

  const settings: Record<string, string> = {
    owner_name: owner,
    brand_title: title,
    avatar_url: avatar || DEFAULT_AVATAR,
    social_email: email ? 'mailto:' + email : '',
    scene_style: scene,
    site_url: origin,
    hero_verb_1: intro || '欢迎来到我的小站。',
    hero_subtitle: intro || title,
    about_markdown: intro || '欢迎来到我的小站。',
    site_launch_date: nowFormatted().slice(0, 10),
    share_image: '/profile/autumn.png',
  };
  const managed = isEnvManagedPassword();
  if (!managed) {
    const password = typeof body.new_password === 'string' ? body.new_password : '';
    if (password.trim().length < 8 || password.length > 200)
      return invalid('新口令长度需在 8 到 200 个字符之间。');
    if (await verifyAdminPassword(password)) return invalid('请设置与初始口令不同的新口令。');
    settings.admin_password_hash = await hashPasswordScryptAsync(password);
  }

  // All asynchronous work precedes the transaction. Only one tab can claim
  // the pending flag, and partial settings never become public.
  db.exec('BEGIN IMMEDIATE');
  let session: string;
  try {
    if (!needsSetup()) {
      db.exec('ROLLBACK');
      return conflict;
    }
    if (!isValidAdminSession(token)) {
      db.exec('ROLLBACK');
      return { error: '登录已失效，请重新验证。', status: 401 };
    }
    updateSettings({ ...settings, setup_pending: '0' });
    if (theme !== defaultTheme) {
      db.prepare('UPDATE theme_state SET active=?, revision=revision+1 WHERE singleton=1').run(theme);
    }
    db.exec('DELETE FROM sessions');
    session = createAdminSession();
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  if (!managed) removeBootstrapFile();
  return { session };
}
