import { db } from './connection';
import { DEFAULT_SETTINGS } from './defaults';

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
  ai_api_key: string;
  ai_model: string;
  about_markdown: string;
  [key: string]: string;
}

// Never derive this from article counts or the presence of the bootstrap file.
// Sites created before the wizard have no flag and are already installed.
export function needsSetup(): boolean {
  return !!db.prepare("SELECT 1 FROM site_settings WHERE key='setup_pending' AND value='1'").get();
}

export function getSettings(): SiteSettings {
  const rows = db.prepare('SELECT key, value FROM site_settings').all() as { key: string; value: string }[];
  const out: Record<string, string> = { ...DEFAULT_SETTINGS };
  for (const r of rows) {
    out[r.key] = r.value;
  }
  return out as SiteSettings;
}

export function updateSettings(partial: Record<string, string>) {
  const upsert = db.prepare(`
    INSERT INTO site_settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `);
  for (const [k, v] of Object.entries(partial)) {
    if (typeof v === 'string') {
      upsert.run(k, v);
    }
  }
}
