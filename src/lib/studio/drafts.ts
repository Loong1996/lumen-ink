// A local draft contains display fields only. Passwords and password hashes
// never belong in this type or in browser storage.
export type DraftFields = {
  title: string;
  slug: string;
  category: string;
  tags: string;
  summary: string;
  ai_summary: string;
  content: string;
  pinned: boolean;
  ai_generated: boolean;
};

type Snapshot = {
  studioId: string | null;
  postId: number | null;
  revision: number | null;
  fields: DraftFields;
  savedAt: number;
};

export type LocalDraft = Snapshot & {
  key: string;
  raw: string;
  time: string;
};

const legacyKey = 'lumen-studio-post-autosave-v1';
const prefix = 'lumen-studio-post-autosave-v2:';

export function isDraftKey(key: string | null) {
  return key === legacyKey || key?.startsWith(prefix);
}

function timestamp(ms: number) {
  return new Date(ms).toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function readDraft(key: string): LocalDraft | undefined {
  try {
    if (!isDraftKey(key)) return;
    const raw = localStorage.getItem(key);
    if (!raw) return;
    const data = JSON.parse(raw);
    // Legacy snapshots came exclusively from the new-post form. Never attach
    // them to whichever server record happens to be open at restore time.
    const legacy = key === legacyKey;
    const fields = legacy ? data : data.fields;
    if (typeof fields?.title !== 'string' && typeof fields?.content !== 'string') return;
    const text = (name: string, fallback = '') =>
      typeof fields[name] === 'string' ? fields[name] : fallback;
    const postId = !legacy && Number.isSafeInteger(data.postId) && data.postId > 0 ? data.postId : null;
    const savedAt = Number.isFinite(data.savedAt) ? data.savedAt : 0;
    return {
      key,
      raw,
      postId,
      studioId: !legacy && typeof data.studioId === 'string' ? data.studioId : null,
      revision: postId && Number.isSafeInteger(data.revision) ? data.revision : null,
      savedAt,
      time: savedAt ? timestamp(savedAt) : typeof data.savedAt === 'string' ? data.savedAt : '旧版存稿',
      fields: {
        title: text('title'),
        slug: text('slug'),
        category: text('category', '技术思考'),
        tags: text('tags'),
        summary: text('summary'),
        ai_summary: text('ai_summary'),
        content: text('content'),
        pinned: fields.pinned === true,
        ai_generated: fields.ai_generated === true,
      },
    };
  } catch {
    return;
  }
}

export function listDrafts() {
  try {
    return Object.keys(localStorage)
      .filter(isDraftKey)
      .map(readDraft)
      .filter((draft): draft is LocalDraft => !!draft)
      .sort((a, b) => b.savedAt - a.savedAt);
  } catch {
    return [];
  }
}

// Another tab may have restored the same draft and changed it in the meantime.
// Leave its newer copy intact when saving or discarding ours.
export function removeDraft(draft: LocalDraft) {
  try {
    if (localStorage.getItem(draft.key) === draft.raw) localStorage.removeItem(draft.key);
    return true;
  } catch {
    return false;
  }
}

export function saveDraft(
  studioId: string,
  previous: LocalDraft | undefined,
  post: { id: number; revision: number } | null,
  fields: DraftFields
): LocalDraft {
  const snapshot: Snapshot = {
    studioId,
    postId: post?.id ?? null,
    revision: post?.revision ?? null,
    fields,
    savedAt: Date.now(),
  };
  const reuse =
    previous &&
    previous.key !== legacyKey &&
    previous.studioId === studioId &&
    previous.postId === snapshot.postId &&
    localStorage.getItem(previous.key) === previous.raw;
  const key = reuse
    ? previous.key
    : prefix + (snapshot.postId ?? 'new') + ':' + crypto.getRandomValues(new Uint32Array(2)).join('-');
  const raw = JSON.stringify(snapshot);
  localStorage.setItem(key, raw);
  if (previous && previous.key !== key) removeDraft(previous);
  return { ...snapshot, key, raw, time: timestamp(snapshot.savedAt) };
}
