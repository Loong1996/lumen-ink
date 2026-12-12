import { db } from './connection';

interface Essay {
  id: number;
  title: string;
  category: string;
  tags: string;
  summary: string;
  content: string;
}
const segmenter = new Intl.Segmenter('zh', { granularity: 'word' });
const common = new Set([
  '一个',
  '我们',
  '以及',
  '自己',
  '可以',
  '如何',
  '什么',
  '这个',
  '的',
  'the',
  'for',
  'and',
  'with',
  'from',
  'that',
  'this',
  'you',
]);

function words(post: Essay) {
  const text = [post.title, post.summary, post.content.slice(0, 1200)]
    .join(' ')
    .toLowerCase()
    .replace(/```[\s\S]*?```|https?:\/\/\S+/g, ' ');
  const result = new Set<string>();
  for (const { segment, isWordLike } of segmenter.segment(text)) {
    if (isWordLike && segment.length >= 2 && !common.has(segment) && !/^\d+$/.test(segment))
      result.add(segment);
    if (result.size >= 70) break;
  }
  return result;
}

function tags(post: Essay) {
  return new Set(
    post.tags
      .toLowerCase()
      .split(/[,，]/)
      .map((t) => t.trim())
      .filter(Boolean)
  );
}

// Rank only public candidates. Cap the text and candidate set before segmentation.
export function relatedPosts(current: Essay) {
  const candidates = db
    .prepare(
      `
    SELECT id, slug, title, category, tags, summary, substr(content, 1, 1200) AS content
    FROM posts WHERE draft = 0 AND access_password = '' AND id != ?
    ORDER BY (category = ?) DESC, id DESC LIMIT 100
  `
    )
    .all(current.id, current.category) as unknown as (Essay & { slug: string })[];
  const keywords = words(current);
  const labels = tags(current);
  return candidates
    .map((post) => {
      const sharedTags = [...tags(post)].filter((t) => labels.has(t));
      const sharedWords = [...words(post)].filter((t) => keywords.has(t));
      const sameCategory = post.category === current.category;
      const score = sharedTags.length * 10 + (sameCategory ? 5 : 0) + Math.min(6, sharedWords.length);
      return { title: post.title, slug: post.slug, category: post.category, score };
    })
    .filter((post) => post.score >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
}
