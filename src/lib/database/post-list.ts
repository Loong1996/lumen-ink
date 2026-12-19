import { db } from './connection';

type PostListItem = {
  slug: string;
  title: string;
  summary: string;
  category: string;
  views: number;
  likes: number;
  pinned: number;
  ai_generated: number;
  locked: number;
  created_at: string;
};

// Public listings never need the post body or passcode hash. Only return a
// summary when the reader can open the post without a passcode.
export function listPublishedPosts({ category = '', limit = -1 } = {}): PostListItem[] {
  return db
    .prepare(
      `SELECT slug, title, category, views, likes, pinned,ai_generated, created_at,
              access_password != '' AS locked,
              CASE WHEN access_password = '' THEN summary ELSE '' END AS summary
       FROM posts
       WHERE draft = 0 AND (? = '' OR category = ?)
       ORDER BY pinned DESC, id DESC LIMIT ?`
    )
    .all(category, category, limit) as PostListItem[];
}
