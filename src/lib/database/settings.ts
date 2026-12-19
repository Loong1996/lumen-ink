import { db } from './connection';
import { DEFAULT_AVATAR, DEFAULT_SETTINGS } from './defaults';
import { PAPER_ONLY } from '../edition';
import { encryptStudioKey } from './ai-key';

export { AiKeyError, getAiKeyStatus, normalizeAiBaseUrl } from './ai-key';

export interface SiteSettings {
  owner_name: string;
  owner_alias: string;
  brand_title: string;
  hero_greeting: string;
  hero_verb_1: string;
  hero_italic: string;
  hero_verb_2: string;
  hero_badge: string;
  hero_subtitle: string;
  hero_quote: string;
  avatar_url: string;
  accent_color: string;
  status_emoji: string;
  status_text: string;
  site_launch_date: string;
  site_url: string;
  enable_visit_logging: string;
  total_views: string;
  social_github: string;
  social_x: string;
  social_email: string;
  social_music: string;
  social_bilibili: string;
  social_telegram: string;
  icp_beian: string;
  gongan_beian: string;
  gongan_link: string;
  gongan_icon: string;
  privacy_operator: string;
  privacy_contact: string;
  privacy_note: string;
  terms_note: string;
  visit_retention_days: string;
  comment_identity: string;
  ai_public_mode: string;
  ai_public_provider: string;
  ai_registration: string;
  ai_public_notice: string;
  adsense_client: string;
  ads_txt: string;
  enable_comments: string;
  enable_reactions: string;
  enable_friend_apply: string;
  enable_visitor_stats: string;
  enable_sponsor: string;
  sponsor_title: string;
  sponsor_desc: string;
  sponsor_wechat_qr: string;
  sponsor_alipay_qr: string;
  enable_ai_assistant: string;
  enable_ambient_sound: string;
  scene_style: string;
  ai_base_url: string;
  ai_model: string;
  about_markdown: string;
  [key: string]: string;
}

// Never derive this from article counts or the presence of the bootstrap file.
// Sites created before the wizard have no flag and are already installed.
export function needsSetup(): boolean {
  return !!db.prepare("SELECT 1 FROM site_settings WHERE key='setup_pending' AND value='1'").get();
}

export function getSettings(source = db): SiteSettings {
  // Keep secrets out of page props, previews and exported metadata.
  const rows = source
    .prepare(
      `
    SELECT key, value FROM site_settings
    WHERE key NOT IN ('ai_api_key', 'ai_api_key_encrypted', 'admin_password_hash', 'post_unlock_secret')
  `
    )
    .all() as { key: string; value: string }[];
  const out: Record<string, string> = { ...DEFAULT_SETTINGS };
  delete out.ai_api_key;
  for (const r of rows) {
    out[r.key] = r.value;
  }
  // Keep the same volume usable across editions without rewriting saved preferences.
  if (PAPER_ONLY) {
    out.scene_style = 'washi';
    out.enable_ambient_sound = '0';
    if (out.avatar_url?.startsWith('/lettra/')) out.avatar_url = DEFAULT_AVATAR;
  } else if (out.avatar_url === '/paper-leaf.svg') {
    out.avatar_url = DEFAULT_AVATAR;
  }
  return out as SiteSettings;
}

export function updateSettings(partial: Record<string, string>) {
  // Prepare all values before committing a single statement. A key error
  // cannot leave a new provider URL paired with an old credential.
  const entries: string[][] = [];
  for (const [k, v] of Object.entries(partial)) {
    if (typeof v !== 'string' || k === 'ai_api_key_encrypted') continue;
    if (k === 'ai_api_key') {
      entries.push(['ai_api_key', ''], ['ai_api_key_encrypted', encryptStudioKey(v)]);
    } else {
      entries.push([k, v]);
    }
  }
  if (!entries.length) return;
  db.prepare(
    `
    INSERT INTO site_settings (key, value) VALUES ${entries.map(() => '(?, ?)').join(', ')}
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `
  ).run(...entries.flat());
}
