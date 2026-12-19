import type { APIContext } from 'astro';
import type { SiteSettings } from '../database';
import { readPreferences } from '../privacy';
import { relatedPosts } from '../database/related-posts';
import {
  db,
  getVisitorFingerprint,
  isValidAdminSession,
  isValidPostUnlockCookie,
  recordPageVisit,
  SESSION_COOKIE,
} from '../database';
import { renderMarkdownWithToc } from '../markdown';

type PostRow = {
  id: number;
  slug: string;
  title: string;
  summary: string;
  category: string;
  tags: string;
  content: string;
  ai_summary: string;
  ai_generated: number;
  access_password: string;
  views: number;
  likes: number;
  draft: number;
  created_at: string;
  updated_at: string;
};

type AdjacentPost = {
  slug: string;
  title: string;
  category: string;
};

export function readArticle(
  context: Pick<APIContext, 'cookies' | 'request' | 'clientAddress' | 'locals'>,
  slug: string,
  settings: SiteSettings
) {
  const { cookies, request, clientAddress } = context;
  const preview = !!context.locals.theme?.preview;
  const isOwnerViewer = !preview && isValidAdminSession(cookies.get(SESSION_COOKIE)?.value);
  const post = db.prepare('SELECT * FROM posts WHERE slug = ?').get(slug || '') as PostRow | undefined;

  if (!post || (post.draft === 1 && !isOwnerViewer)) {
    return null;
  }

  const isPublic = !post.draft && !post.access_password;

  const isLocked =
    Boolean(post.access_password) &&
    !isOwnerViewer &&
    (preview ||
      !isValidPostUnlockCookie(cookies.get(`lumen_unlock_${post.id}`)?.value, post.id, post.access_password));

  const related = isPublic ? relatedPosts(post) : [];
  const reactionsEnabled = settings.enable_reactions !== '0';
  const sponsorEnabled = settings.enable_sponsor !== '0';
  const hasSponsorQr = Boolean(settings.sponsor_wechat_qr || settings.sponsor_alipay_qr);

  const countView = isPublic && readPreferences(request, settings).canCount;
  if (countView) recordPageVisit(request, clientAddress);
  if (countView) {
    db.prepare('UPDATE posts SET views = views + 1 WHERE id = ?').run(post.id);
  }
  const views = post.views + Number(countView);

  const {
    html: htmlContent,
    afterSlot,
    toc,
  } = isLocked ? { html: '', afterSlot: undefined, toc: [] } : renderMarkdownWithToc(post.content);
  const tags = post.tags
    ? post.tags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
    : [];
  const charCount = post.content.replace(/\s+/g, '').length;
  const readMins = Math.max(1, Math.ceil(charCount / 380));
  const aiSummaryLines =
    !isLocked && post.ai_summary
      ? post.ai_summary
          .split('\n')
          .map((l) => l.replace(/^[-*•\d.)\s]+/, '').trim())
          .filter(Boolean)
      : [];

  const prevPost = db
    .prepare('SELECT slug, title, category FROM posts WHERE draft = 0 AND id < ? ORDER BY id DESC LIMIT 1')
    .get(post.id) as AdjacentPost | undefined;
  const nextPost = db
    .prepare('SELECT slug, title, category FROM posts WHERE draft = 0 AND id > ? ORDER BY id ASC LIMIT 1')
    .get(post.id) as AdjacentPost | undefined;

  const targetKey = `post:${post.slug}`;
  const fp = getVisitorFingerprint(request, clientAddress);

  const reactionRows = db
    .prepare('SELECT reaction, COUNT(*) as c FROM reactions WHERE target_key = ? GROUP BY reaction')
    .all(targetKey) as { reaction: string; c: number }[];
  const myReactions = new Set(
    (
      db
        .prepare('SELECT reaction FROM reactions WHERE target_key = ? AND fingerprint = ?')
        .all(targetKey, fp) as { reaction: string }[]
    ).map((r) => r.reaction)
  );

  const countsMap: Record<string, number> = {};
  for (const r of reactionRows) countsMap[r.reaction] = r.c;

  const reactionsConfig = [
    { key: 'like', icon: '♥', label: '共鸣', count: post.likes },
    { key: 'idea', icon: '💡', label: '启发', count: countsMap.idea || 0 },
    { key: 'tea', icon: '🍵', label: '耐读', count: countsMap.tea || 0 },
    { key: 'clap', icon: '👏', label: '赞赏', count: countsMap.clap || 0 },
  ];
  // The renderer never receives the raw password hash, original Markdown or
  // (for a locked post) its summary, tags or extracted outline.
  return {
    post: {
      id: post.id,
      title: post.title,
      summary: isLocked ? '' : post.summary,
      category: post.category,
      slug: post.slug,
      protected: !!post.access_password,
      ai_generated: post.ai_generated,
      draft: post.draft,
      created_at: post.created_at,
      updated_at: post.updated_at,
    },
    isOwnerViewer,
    isPublic,
    isLocked,
    related,
    reactionsEnabled,
    sponsorEnabled,
    hasSponsorQr,
    views,
    htmlContent,
    afterSlot,
    toc,
    tags: isLocked ? [] : tags,
    charCount,
    readMins,
    aiSummaryLines,
    prevPost,
    nextPost,
    targetKey,
    reactionsConfig,
    myReactions,
  };
}
export type ArticleView = NonNullable<ReturnType<typeof readArticle>>;
