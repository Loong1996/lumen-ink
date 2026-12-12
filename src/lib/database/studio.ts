import { db } from './connection';

export type PostRow = {
  id: number;
  slug: string;
  title: string;
  summary: string;
  category: string;
  tags: string;
  content: string;
  ai_summary: string;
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
};

export type FriendRow = {
  id: number;
  name: string;
  url: string;
  description: string;
  approved: number;
};

export type TimelineRow = {
  id: number;
  date_label: string;
  title: string;
  tag: string;
};

export type CommentRow = {
  id: number;
  target_key: string;
  author: string;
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
          'SELECT id, kind, title, mood, location, content, likes, is_private, created_at FROM notes ORDER BY id DESC'
        )
        .all() as NoteRow[])
    : [];
  const projects = isAuthed
    ? (db
        .prepare(
          'SELECT id, name, tagline, status, created_at FROM projects ORDER BY sort_order ASC, id DESC'
        )
        .all() as ProjectRow[])
    : [];
  const curations = isAuthed
    ? (db
        .prepare('SELECT id, kind, title, creator, status, rating FROM curations ORDER BY id DESC')
        .all() as CurationRow[])
    : [];
  const friends = isAuthed
    ? (db
        .prepare('SELECT id, name, url, description, approved FROM friends ORDER BY approved ASC, id DESC')
        .all() as FriendRow[])
    : [];
  const timelines = isAuthed
    ? (db
        .prepare('SELECT id, date_label, title, tag FROM timeline ORDER BY created_at DESC, id DESC')
        .all() as TimelineRow[])
    : [];
  const comments = isAuthed
    ? (db
        .prepare(
          'SELECT id, target_key, author, content, is_owner, likes, ip, created_at FROM comments ORDER BY id DESC LIMIT 200'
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
