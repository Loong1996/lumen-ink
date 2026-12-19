// The public theme contract. This module contains no runtime or database imports.
export type ThemeBlock = 'intro' | 'posts' | 'projects' | 'notes' | 'curations' | 'letter' | 'heatmap';
export type Engine = 'lumen' | 'washi' | 'ink' | 'folio' | 'minimal';
export type MenuLink = { label: string; href: string };
export interface ThemeOptions {
  accent: string;
  darkAccent: string;
  background: string;
  darkBackground: string;
  font: 'serif' | 'sans' | 'mono';
  width: number;
  radius: number;
  archive: 'list' | 'grid';
  home: ThemeBlock[];
  heroTitle: string;
  heroSubtitle: string;
  cover: string;
  postLimit: number;
  showSummary: boolean;
  showToc: boolean;
  menu: MenuLink[];
  css: string;
}
export interface ThemeManifest {
  themeApi: 1;
  id: string;
  name: string;
  version: string;
  author: string;
  description?: string;
  engine: 'folio' | 'minimal';
  preview?: string;
  defaults?: Partial<Omit<ThemeOptions, 'menu' | 'css'>>;
  styles?: Record<string, Record<string, string>>;
}
export interface ThemeItem {
  id: string;
  name: string;
  version: string;
  author: string;
  description: string;
  engine: Engine;
  source: 'builtin' | 'package' | 'developer';
  preview: string;
  covers: string[];
  options: ThemeOptions;
  defaults: ThemeOptions;
  canRollback: boolean;
  available: boolean;
}
export interface ThemeState {
  active: string;
  defaultId: string;
  previous: string | null;
  revision: number;
  paperOnly: boolean;
  forcedDefault: boolean;
  themes: ThemeItem[];
}
export interface ResolvedTheme {
  id: string;
  engine: Engine;
  name: string;
  source: ThemeItem['source'];
  options: ThemeOptions;
  coverUrl: string;
  preview: boolean;
  previewId?: string;
}
export type ThemeSite = {
  brand_title: string;
  owner_name: string;
  owner_alias: string;
  hero_subtitle: string;
  hero_badge: string;
  hero_quote: string;
  enable_ambient_sound?: string;
  hero_greeting: string;
  hero_verb_1: string;
  hero_italic: string;
  hero_verb_2: string;
  avatar_url: string;
  status_emoji: string;
  status_text: string;
  site_url: string;
  social_github: string;
  social_x: string;
  social_email: string;
  social_music: string;
  social_bilibili: string;
  social_telegram: string;
};
export interface ThemePost {
  slug: string;
  title: string;
  summary: string;
  category: string;
  created_at: string;
  views: number;
  likes: number;
  pinned: number;
  locked: number;
  ai_generated: number;
}
export interface HomeModel {
  site: ThemeSite;
  posts: ThemePost[];
  notes: { id: number; title: string; content: string; created_at: string }[];
  projects: {
    id: number;
    name: string;
    tagline: string;
    description: string;
    status: string;
    tech_stack: string;
    demo_url: string;
    repo_url: string;
  }[];
  curations: { id: number; title: string; kind: string; status: string; created_at: string }[];
  latestLetter: { author: string; content: string } | null;
  lettersEnabled: boolean;
  stats: { postCount: number; noteCount: number; totalChars: number; days: number };
}
export interface ArchiveModel {
  site: ThemeSite;
  posts: ThemePost[];
  categories: string[];
  selectedCat: string;
}
export interface ArticleHeadingModel {
  slug: string;
  title: string;
  summary: string;
  category: string;
  tags: string[];
  created_at: string;
  updated_at: string;
  ai_generated: number;
}
