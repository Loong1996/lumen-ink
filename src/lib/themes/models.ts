import { db, listPublishedPosts, type SiteSettings, type getSiteStats } from '../database';
import type { ThemeSite, ResolvedTheme, HomeModel, ArchiveModel } from './types';

// Only these public fields belong to the theme contract. Studio configuration,
// consent cookies and server-side credentials stay in the host application.
export function siteModel(s: SiteSettings): ThemeSite {
  const {
    brand_title,
    owner_name,
    owner_alias,
    hero_subtitle,
    hero_badge,
    hero_quote,
    enable_ambient_sound,
    hero_greeting,
    hero_verb_1,
    hero_italic,
    hero_verb_2,
    avatar_url,
    status_emoji,
    status_text,
    site_url,
    social_github,
    social_x,
    social_email,
    social_music,
    social_bilibili,
    social_telegram,
  } = s;
  return {
    brand_title,
    owner_name,
    owner_alias,
    hero_subtitle,
    hero_badge,
    hero_quote,
    enable_ambient_sound,
    hero_greeting,
    hero_verb_1,
    hero_italic,
    hero_verb_2,
    avatar_url,
    status_emoji,
    status_text,
    site_url,
    social_github,
    social_x,
    social_email,
    social_music,
    social_bilibili,
    social_telegram,
  };
}

export function homeModel(
  s: SiteSettings,
  stats: ReturnType<typeof getSiteStats>,
  theme: ResolvedTheme
): HomeModel {
  const { postCount, noteCount, totalChars, days } = stats;
  const lettersEnabled = s.enable_comments === '1';
  const count = theme.engine === 'lumen' || theme.engine === 'washi' ? 2 : 4;
  return {
    site: siteModel(s),
    stats: { postCount, noteCount, totalChars, days },
    lettersEnabled,
    posts: listPublishedPosts({ limit: theme.options.postLimit }),
    notes: db
      .prepare(
        'SELECT id, title, substr(content,1,180) AS content,created_at FROM notes WHERE is_private=0 ORDER BY id DESC LIMIT ?'
      )
      .all(count) as HomeModel['notes'],
    projects: db
      .prepare(
        'SELECT id, name, tagline, description, status, tech_stack, demo_url, repo_url FROM projects ORDER BY sort_order ASC, id DESC LIMIT 3'
      )
      .all() as HomeModel['projects'],
    curations: db
      .prepare('SELECT id, title, kind, status, created_at FROM curations ORDER BY id DESC LIMIT ?')
      .all(count) as HomeModel['curations'],
    latestLetter: lettersEnabled
      ? (db
          .prepare(
            `SELECT author, content FROM published_comments
      WHERE is_owner=0 AND (target_key IN ('guestbook','friends') OR target_key IN
        (SELECT 'post:' || slug FROM posts WHERE draft=0 AND access_password=''))
      ORDER BY id DESC LIMIT 1`
          )
          .get() as HomeModel['latestLetter']) || null
      : null,
  };
}

export function archiveModel(s: SiteSettings, selectedCat: string): ArchiveModel {
  const categories = db
    .prepare('SELECT DISTINCT category FROM posts WHERE draft = 0 ORDER BY category ASC')
    .all()
    .map((row) => String(row.category));
  return {
    site: siteModel(s),
    categories,
    selectedCat,
    posts: listPublishedPosts({ category: selectedCat }),
  };
}
