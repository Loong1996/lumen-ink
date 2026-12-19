import { randomUUID } from 'node:crypto';
import { db } from './connection';

// A new database on the same origin can reuse both article IDs and revisions.
// Assign the installation a stable identity on the first signed-in Studio visit.
export function getStudioId(): string {
  const lookup = db.prepare("SELECT value FROM site_settings WHERE key = 'studio_instance_id'");
  const existing = lookup.get();
  if (existing) return String(existing.value);
  db.prepare("INSERT OR IGNORE INTO site_settings (key, value) VALUES ('studio_instance_id', ?)").run(
    randomUUID()
  );
  return String(lookup.get()!.value);
}

export type PostRow = {
  id: number;
  slug: string;
  revision: number;
  updated_at: string;
  title: string;
  summary: string;
  category: string;
  tags: string;
  content: string;
  ai_summary: string;
  ai_generated: number;
  access_password: string;
  pinned: number;
  draft: number;
  views: number;
  likes: number;
  created_at: string;
};

export type NoteRow = {
  id: number;
  kind: string;
  title: string;
  mood: string;
  weather: string;
  location: string;
  content: string;
  likes: number;
  is_private: number;
  created_at: string;
};

export type ProjectRow = {
  id: number;
  name: string;
  tagline: string;
  description: string;
  tech_stack: string;
  demo_url: string;
  repo_url: string;
  sort_order: number;
  status: string;
  created_at: string;
};

export type CurationRow = {
  id: number;
  kind: string;
  title: string;
  creator: string;
  status: string;
  rating: number;
  cover_url: string;
  comment: string;
  link: string;
};

export type FriendRow = {
  id: number;
  name: string;
  url: string;
  avatar: string;
  description: string;
  approved: number;
};

export type TimelineRow = {
  id: number;
  date_label: string;
  description: string;
  title: string;
  tag: string;
};

export type CommentRow = {
  id: number;
  status: 'pending' | 'published' | 'rejected';
  verified_id: string;
  email: string;
  visible: number;
  website: string;
  ai_generated: number;
  target_key: string;
  author: string;
  parent_id: number | null;
  content: string;
  is_owner: number;
  likes: number;
  ip: string;
  created_at: string;
};

export type VisitorRow = {
  fingerprint: string;
  ip: string;
  region: string;
  device: string;
  referer: string;
  last_path: string;
  visits: number;
  last_seen: number;
};

export type VisitLogRow = {
  id: number;
  ip: string;
  region: string;
  path: string;
  referer: string;
  device: string;
  created_at: string;
};

export function readStudioData(isAuthed: boolean) {
  const posts = isAuthed ? (db.prepare('SELECT * FROM posts ORDER BY id DESC').all() as PostRow[]) : [];
  const notes = isAuthed
    ? (db
        .prepare(
          'SELECT id, kind, title, mood, weather, location, content, likes, is_private, created_at FROM notes ORDER BY id DESC'
        )
        .all() as NoteRow[])
    : [];
  const projects = isAuthed
    ? (db
        .prepare(
          'SELECT id, name, tagline, description, tech_stack, demo_url, repo_url, sort_order, status, created_at FROM projects ORDER BY sort_order ASC, id DESC'
        )
        .all() as ProjectRow[])
    : [];
  const curations = isAuthed
    ? (db
        .prepare(
          'SELECT id, kind, title, creator, status, rating, cover_url, comment, link FROM curations ORDER BY id DESC'
        )
        .all() as CurationRow[])
    : [];
  const friends = isAuthed
    ? (db
        .prepare(
          'SELECT id, name, url, avatar, description, approved FROM friends ORDER BY approved ASC, id DESC'
        )
        .all() as FriendRow[])
    : [];
  const timelines = isAuthed
    ? (db
        .prepare(
          'SELECT id, date_label, title, description, tag FROM timeline ORDER BY created_at DESC, id DESC'
        )
        .all() as TimelineRow[])
    : [];
  const comments = isAuthed
    ? (db
        .prepare(
          "SELECT id, target_key, author, parent_id, content, is_owner, likes, ip, created_at,status,verified_id,website,email,ai_generated,id IN (SELECT id FROM published_comments) AS visible FROM comments ORDER BY (status='pending') DESC, id DESC LIMIT 200"
        )
        .all() as CommentRow[])
    : [];
  const visitorProfiles = isAuthed
    ? (db
        .prepare(
          'SELECT fingerprint, ip, region, device, referer, last_path, visits, last_seen FROM visitors ORDER BY last_seen DESC LIMIT 60'
        )
        .all() as VisitorRow[])
    : [];
  const visitLogs = isAuthed
    ? (db
        .prepare(
          'SELECT id, ip, region, path, referer, device, created_at FROM visit_logs ORDER BY id DESC LIMIT 80'
        )
        .all() as VisitLogRow[])
    : [];
  return { posts, notes, projects, curations, friends, timelines, comments, visitorProfiles, visitLogs };
}
