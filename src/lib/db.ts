import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { marked } from 'marked';
import hljs from 'highlight.js';
import sanitizeHtml from 'sanitize-html';

const scryptAsync = promisify(crypto.scrypt);

export const DATA_DIR = path.join(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'lumen.db');

// Singleton across HMR reloads
const globalForDb = globalThis as unknown as { __lumenDb?: DatabaseSync };
export const db: DatabaseSync = globalForDb.__lumenDb ?? new DatabaseSync(DB_PATH);
globalForDb.__lumenDb = db;

db.exec(`
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS site_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT '技术思考',
    tags TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL,
    views INTEGER NOT NULL DEFAULT 0,
    likes INTEGER NOT NULL DEFAULT 0,
    pinned INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL DEFAULT 'note',
    title TEXT NOT NULL DEFAULT '',
    mood TEXT NOT NULL DEFAULT '平静',
    weather TEXT NOT NULL DEFAULT '晴',
    location TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL,
    likes INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    tagline TEXT NOT NULL,
    description TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'running',
    tech_stack TEXT NOT NULL DEFAULT '',
    demo_url TEXT NOT NULL DEFAULT '',
    repo_url TEXT NOT NULL DEFAULT '',
    featured INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS timeline (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date_label TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    tag TEXT NOT NULL DEFAULT '里程碑',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    target_key TEXT NOT NULL,
    author TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    website TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL,
    is_owner INTEGER NOT NULL DEFAULT 0,
    parent_id INTEGER DEFAULT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    expires_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS login_attempts (
    ip TEXT PRIMARY KEY,
    fails INTEGER NOT NULL DEFAULT 0,
    locked_until INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS friends (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    url TEXT NOT NULL,
    avatar TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    approved INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS curations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL DEFAULT 'book',
    title TEXT NOT NULL,
    creator TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT '已阅',
    rating INTEGER NOT NULL DEFAULT 5,
    comment TEXT NOT NULL DEFAULT '',
    link TEXT NOT NULL DEFAULT '',
    cover_url TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS visitors (
    fingerprint TEXT PRIMARY KEY,
    ip TEXT NOT NULL DEFAULT '',
    region TEXT NOT NULL DEFAULT '',
    device TEXT NOT NULL DEFAULT '',
    user_agent TEXT NOT NULL DEFAULT '',
    referer TEXT NOT NULL DEFAULT '',
    last_path TEXT NOT NULL DEFAULT '/',
    first_seen INTEGER NOT NULL,
    last_seen INTEGER NOT NULL,
    last_day TEXT NOT NULL,
    visits INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS visit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ip TEXT NOT NULL,
    region TEXT NOT NULL DEFAULT '',
    path TEXT NOT NULL,
    referer TEXT NOT NULL DEFAULT '',
    device TEXT NOT NULL DEFAULT '',
    user_agent TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS reactions (
    target_key TEXT NOT NULL,
    fingerprint TEXT NOT NULL,
    reaction TEXT NOT NULL DEFAULT 'like',
    created_at INTEGER NOT NULL,
    PRIMARY KEY (target_key, fingerprint, reaction)
  );

  CREATE TABLE IF NOT EXISTS rate_limits (
    bucket_key TEXT PRIMARY KEY,
    expires_at INTEGER NOT NULL
  );
`);

const safeMigrations = [
  'ALTER TABLE posts ADD COLUMN draft INTEGER NOT NULL DEFAULT 0',
  "ALTER TABLE posts ADD COLUMN ai_summary TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE posts ADD COLUMN access_password TEXT NOT NULL DEFAULT ''",
  'ALTER TABLE notes ADD COLUMN is_private INTEGER NOT NULL DEFAULT 0',
  'CREATE INDEX IF NOT EXISTS idx_posts_pub ON posts(draft, pinned, id)',
  'CREATE INDEX IF NOT EXISTS idx_comments_target ON comments(target_key, id)',
  'ALTER TABLE comments ADD COLUMN likes INTEGER NOT NULL DEFAULT 0',
  "ALTER TABLE comments ADD COLUMN ip TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE visitors ADD COLUMN ip TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE visitors ADD COLUMN region TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE visitors ADD COLUMN device TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE visitors ADD COLUMN user_agent TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE visitors ADD COLUMN referer TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE visitors ADD COLUMN last_path TEXT NOT NULL DEFAULT '/'",
];
for (const sql of safeMigrations) {
  try {
    db.exec(sql);
  } catch {
    // column already exists
  }
}

export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

export const DEFAULT_AVATAR = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0.8" y2="1">
        <stop offset="0%" stop-color="#8ec5fc"/>
        <stop offset="52%" stop-color="#c2dbfa"/>
        <stop offset="100%" stop-color="#f6e6d8"/>
      </linearGradient>
      <linearGradient id="mt1" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#5c7fa3" stop-opacity="0.72"/>
        <stop offset="100%" stop-color="#8aa4bf" stop-opacity="0.35"/>
      </linearGradient>
      <linearGradient id="mt2" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#3c5570" stop-opacity="0.85"/>
        <stop offset="100%" stop-color="#5c748c" stop-opacity="0.9"/>
      </linearGradient>
    </defs>
    <rect width="200" height="200" fill="url(#sky)"/>
    <circle cx="136" cy="64" r="22" fill="#fff8eb" fill-opacity="0.92"/>
    <path d="M-10 155 Q48 98 106 136 T210 124 L210 210 L-10 210 Z" fill="url(#mt1)"/>
    <path d="M-10 172 Q72 118 138 152 T210 144 L210 210 L-10 210 Z" fill="url(#mt2)"/>
  </svg>`
)}`;

const DEFAULT_SETTINGS: Record<string, string> = {
  owner_name: 'Loong',
  brand_title: 'Loong',
  hero_greeting: "Hi, I'm",
  hero_verb_1: 'I orchestrate',
  hero_italic: 'ideas',
  hero_verb_2: 'into products with',
  hero_badge: 'AI Agents',
  hero_subtitle: 'A PRODUCT-MINDED ENGINEER BUILDING INTERFACES, WORKFLOWS, AND TINY AUTONOMOUS SYSTEMS.',
  hero_quote: '「当第一颗卫星飞向大气层外，我们便以为自己终有一日会征服宇宙。」',
  avatar_url: DEFAULT_AVATAR,
  accent_color: '#af5744',
  status_emoji: '🟢',
  status_text: '公开实验中 · 构建个人数字门户',
  site_launch_date: '2026-06-01',
  total_views: '326',
  social_github: 'https://github.com/Loong1996',
  social_x: 'https://x.com',
  social_email: 'mailto:hello@example.com',
  social_music: 'https://music.163.com',
  social_bilibili: 'https://space.bilibili.com',
  social_telegram: 'https://t.me',
  icp_beian: '',
  gongan_beian: '',
  enable_comments: '1',
  enable_reactions: '1',
  enable_friend_apply: '1',
  enable_visitor_stats: '1',
  enable_sponsor: '1',
  sponsor_title: '杯水微光 · 赞赏支持',
  sponsor_desc: '若这篇文字曾带来片刻启发，欢迎请作者喝一杯清茶。',
  sponsor_wechat_qr: '',
  sponsor_alipay_qr: '',
  enable_ai_assistant: '1',
  enable_ambient_sound: '1',
  scene_style: 'sky',
  ai_base_url: 'https://api.openai.com/v1',
  ai_api_key: '',
  ai_model: 'gpt-4o-mini',
  about_markdown: `## 关于这座数字空间

这里是一座基于 **Lumen Ink（微明笔墨）** 与 **Astro SSR** 构建的个人数字门户。

- **书写优先**：文稿、手记、思考与实验项目拥有各自的叙事节奏，而不是被压进同一种信息流卡片。
- **纸面质感**：浅色模式取自暖白纸张（\`#faf9f5\`），暗夜模式沉入碳黑暖灰（\`#1a1814\`），界面退居其后，让文字与作品本身成为主角。
- **全栈动态**：内置 SQLite 实时存储，支持在线实时状态切换、阅读与共鸣统计、访客回响留言以及免打开代码编辑器的 \`/studio\` 在线创作台。

### 正在探索的方向

1. **AI 原生工作流**：如何把多智能体协作变成可验收、可复用的工程流水线。
2. **克制的界面工程**：在高度动态的 Web 应用中保留纸质出版物般的秩序与呼吸感。
3. **超级个体工具箱**：持续打造小而美的独立产品与开源实验。`,
};

function seedIfEmpty() {
  const getSettingStmt = db.prepare('SELECT value FROM site_settings WHERE key = ?');
  const insertSettingStmt = db.prepare('INSERT OR IGNORE INTO site_settings (key, value) VALUES (?, ?)');
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    if (!getSettingStmt.get(k)) {
      insertSettingStmt.run(k, v);
    }
  }
  // Upgrade legacy pink accent & monochrome placeholder avatar from initial scaffold
  const curAccent = getSettingStmt.get('accent_color') as { value: string } | undefined;
  if (curAccent?.value === '#c56473') {
    db.prepare('UPDATE site_settings SET value = ? WHERE key = ?').run('#af5744', 'accent_color');
  }
  const curAvatar = getSettingStmt.get('avatar_url') as { value: string } | undefined;
  if (
    curAvatar?.value?.includes('#f0efeb') ||
    curAvatar?.value?.includes('rx%3D%22100%22') ||
    curAvatar?.value?.includes('rx="100"')
  ) {
    db.prepare('UPDATE site_settings SET value = ? WHERE key = ?').run(DEFAULT_AVATAR, 'avatar_url');
  }

  const postCount = (db.prepare('SELECT COUNT(*) as c FROM posts').get() as { c: number }).c;
  if (postCount === 0) {
    const insertPost = db.prepare(`
      INSERT INTO posts (slug, title, summary, category, tags, content, views, likes, pinned, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertPost.run(
      'writing-in-whitespace',
      '在余白处书写：为什么个人门户需要克制的设计秩序',
      '少即多并非减法的口号，而是每一处加法都被审视过的结果。探讨首屏氛围留白与门户信息架构如何共存。',
      '设计思考',
      'Lumen Ink,设计美学,个人门户',
      `首屏是访客踏入一座个人网站时的第一声问候。传统博客习惯在第一屏堆满密集的摘要、标签云与侧边栏小组件，仿佛生怕访客不知道这里有多少存货；而极简简历模板又往往走向另一个极端——单薄得像一张临时打印的传单。

## 首屏立意，下屏立事

真正耐看的个人门户，往往遵循**「首屏如封面，滚屏见乾坤」**的节奏：

1. **第一屏保持静谧**：用恰到好处的留白、考究的中西文字重对比，以及一抹克制的强调色（Accent 不超过画面 5%），在三秒内传达主人的审美与当下状态。
2. **向下滚动展开门户矩阵**：当访客产生兴趣向下滚动或点击顶栏时，文稿、手记、正在运行的实验项目与时光轴井然有序地铺陈开来。

> 三档中性色阶（Surface / Secondary / Body）让阅读节奏天然具备了松紧感；浅色若暖纸，暗色若碳墨。

## 动态能力不应破坏安静感

拥有服务端渲染（SSR）、实时状态指示灯、访客回响与在线发布后台，并不意味着界面必须变得喧闹。最好的技术基建应当隐于幕后——当你打开 \`/studio\` 时，它是一座顺手的创作台；当读者打开首页时，它依然是一卷安静清爽的书页。`,
      186,
      29,
      1,
      '2026-12-01 21:30',
      '2026-12-01 21:30'
    );

    insertPost.run(
      'ai-agent-pipeline-notes',
      '在 AI 时代重新学习做事：从零散对话到可验收流水线',
      '工具每周都在迭代，什么能力不会过期？复盘近期将多智能体引入个人项目开发与内容生产的实践。',
      'AI 实践',
      'AI Agents,工作流,工程效能',
      `过去一年里，大模型与编码智能体的进化速度远超大多数人的预期。但如果只是停留在「一问一答」的聊天框模式，产能很快就会触及天花板。

## 拆解、契约与验收

在构建个人项目的过程中，最有价值的转变有三个：

- **先定契约再写代码**：就像设计系统有明确的 Token 边界一样，给 AI 的任务单也需要清晰的数据结构与验收标准。
- **最小闭环迭代**：每一轮只推进一个可独立验证的目标，跑通真实数据流后再叠加细节。
- **人做审美与方向把关**：技术实现的速度越快，审美品味与问题定义本身的权重就越高。

\`\`\`ts
// 简洁明确的状态流转，胜过复杂的抽象
type ExperimentStage = 'idea' | 'running' | 'shipped';
\`\`\`

这也是建立这座公开实验室门户的初衷：把每一次折腾、试错与沉淀都留在自己的域名之下。`,
      142,
      21,
      1,
      '2026-12-03 16:15',
      '2026-12-03 16:15'
    );

    insertPost.run(
      'astro-ssr-architecture',
      'Astro SSR + SQLite：独立开发者最舒服的单体个人站架构',
      '无需维护繁重的微服务与外部 ORM，用原生 Web 标准与单文件数据库撑起毫秒级响应的动态个人门户。',
      '架构手札',
      'Astro,SQLite,全栈开发',
      `很多时候我们迟迟没有更新个人网站，是因为技术栈本身成了负担：前后端分离部署、数据库冷启动超时、依赖包半年不升就报错。

采用 **Astro SSR + 内置 SQLite** 之后，整个站点的复杂度骤降：

- **零构建等待的即时发布**：在网页后台 \`/studio\` 点击发布，下一秒刷新首页即可看到新文稿与手记。
- **单文件数据备份**：所有文章、手记、项目卡片与访客留言都收纳在一个轻巧的 \`.db\` 文件中，迁移备份只需复制一个文件。
- **极致首屏性能**：默认零冗余客户端框架负担，首屏依然保持纯静态级别的速度。`,
      98,
      15,
      0,
      '2026-12-04 23:40',
      '2026-12-04 23:40'
    );
  }

  const noteCount = (db.prepare('SELECT COUNT(*) as c FROM notes').get() as { c: number }).c;
  if (noteCount === 0) {
    const insertNote = db.prepare(`
      INSERT INTO notes (kind, title, mood, weather, location, content, likes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertNote.run(
      'note',
      '深夜把新站点的纸面色阶调通了',
      '愉悦',
      '夜晴',
      '书房',
      '终于把浅色模式的暖白纸感（#faf9f5）和暗色模式的碳墨底色对齐了。首屏什么都不动的时候，看着光标轻轻闪烁，有种久违的安静感。',
      18,
      '2026-12-05 01:20'
    );

    insertNote.run(
      'thinking',
      '',
      '思索',
      '微风',
      '咖啡馆',
      '独立开发最迷人的地方在于：你的个人网站不再只是一份给别人看的简历，而是你自己每天都愿意打开、记录与打磨的数字客厅。',
      24,
      '2026-12-03 15:10'
    );

    insertNote.run(
      'note',
      '周末阅读摘录',
      '平静',
      '晴',
      '杭州',
      '「好的排版就像一只水晶酒杯——它的存在是为了盛放并衬托酒的色泽，而不是炫耀玻璃本身的雕花。」',
      12,
      '2026-11-30 10:45'
    );
  }

  const projCount = (db.prepare('SELECT COUNT(*) as c FROM projects').get() as { c: number }).c;
  if (projCount === 0) {
    const insertProj = db.prepare(`
      INSERT INTO projects (name, tagline, description, status, tech_stack, demo_url, repo_url, featured, sort_order, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertProj.run(
      'Lumen Ink · 微明笔墨',
      'Astro SSR + SQLite 全栈动态个人网站',
      '融合余白首屏美学与门户级内容矩阵，内置实时在线状态、阅读互动与免代码 Web 创作后台。',
      'running',
      'Astro 5,Tailwind v4,SQLite,TypeScript',
      '/',
      'https://github.com/Loong1996/lumen-ink',
      1,
      1,
      '2026-12-05'
    );

    insertProj.run(
      'AgentFlow Studio',
      '面向超级个体的多智能体任务编排实验',
      '将复杂研发与内容拆解为可独立验收的任务卡片，自动化追踪产物与上下文状态。',
      'experiment',
      'TypeScript,LLM Agents,MCP,CLI',
      '#',
      'https://github.com',
      1,
      2,
      '2026-11-18'
    );

    insertProj.run(
      'PaperClip Reader',
      '极简双链稍后读与高亮摘录归档器',
      '专注于长文沉浸式阅读、段落批注与自动生成周报卡片的轻量桌面/Web 小工具。',
      'shipped',
      'React,Local-First,Markdown',
      '#',
      'https://github.com',
      1,
      3,
      '2026-10-02'
    );
  }

  const timelineCount = (db.prepare('SELECT COUNT(*) as c FROM timeline').get() as { c: number }).c;
  if (timelineCount === 0) {
    const insertTl = db.prepare(`
      INSERT INTO timeline (date_label, title, description, tag, created_at)
      VALUES (?, ?, ?, ?, ?)
    `);

    insertTl.run(
      '2026.12',
      '全新个人门户上线',
      '采用 Astro SSR 与 Lumen Ink 微明笔墨架构构建个人门户，打通文稿、手记、拾遗、造物实验室与在线创作后台。',
      '建站',
      '2026-12-05'
    );
    insertTl.run(
      '2026.09',
      '开启 AI 原生工具公开实验',
      '围绕多智能体协作与自动化生产力工作流展开系列原型实验与复盘写作。',
      '实验',
      '2026-09-15'
    );
    insertTl.run(
      '2026.06',
      '点亮独立域名与第一篇长文',
      '决定脱离碎片化平台算法，在完全可控的个人空间里长期积累数字资产。',
      '起点',
      '2026-06-01'
    );
  }

  const commentCount = (db.prepare('SELECT COUNT(*) as c FROM comments').get() as { c: number }).c;
  if (commentCount === 0) {
    const insertComment = db.prepare(`
      INSERT INTO comments (target_key, author, email, website, content, is_owner, parent_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const res = insertComment.run(
      'guestbook',
      'Lin',
      '',
      'https://example.com',
      '首屏点进来真的好舒服！暖白纸张的底色加上恰到好处的留白，往下滚又有完整的项目门户，太耐看了。',
      0,
      null,
      '2026-12-05 01:30'
    );

    insertComment.run(
      'guestbook',
      DEFAULT_SETTINGS.owner_name,
      '',
      '/',
      '多谢来访！常来坐坐，后续会在这里持续更新实验项目与思考手记。',
      1,
      Number(res.lastInsertRowid),
      '2026-12-05 01:45'
    );
  }

  const friendCount = (db.prepare('SELECT COUNT(*) as c FROM friends').get() as { c: number }).c;
  if (friendCount === 0) {
    const insFriend = db.prepare(
      'INSERT INTO friends (name, url, avatar, description, approved, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    );
    insFriend.run('Innei · 静かな森', 'https://innei.in', 'https://avatars.githubusercontent.com/u/41265413?v=4', '余白 Yohaku 与 Shiro 设计者，独立创造者。', 1, '2026-12-05');
    insFriend.run('Anthony Fu', 'https://antfu.me', 'https://avatars.githubusercontent.com/u/11247099?v=4', 'Vite / Vue / UnoCSS 核心团队成员，开源狂热者。', 1, '2026-12-05');
    insFriend.run('Tangly1024', 'https://tangly1024.com', 'https://www.tangly1024.com/favicon.ico', 'AI 实践公开实验室与 NotionNext 作者。', 1, '2026-12-05');
  }

  const curCount = (db.prepare('SELECT COUNT(*) as c FROM curations').get() as { c: number }).c;
  if (curCount === 0) {
    const insCur = db.prepare(
      `INSERT INTO curations (kind, title, creator, status, rating, comment, link, cover_url, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insCur.run('book', '《设计中的设计》', '原研哉', '重读', 5, '关于「白」与「余白」最通透的东方设计哲学阐释：白不是没有颜色，而是感受性的容器。', '', '', '2026-12-04');
    insCur.run('book', '《软件设计哲学》', 'John Ousterhout', '已读', 5, '对抗系统复杂性的深模块原则，每隔一年重翻都有新体会。', '', '', '2026-11-22');
    insCur.run('screen', '《坂本龙一：杰作 Opus》', '空音央', '已看', 5, '黑白光影与呼吸声同频，钢琴最后一个音符落下后的留白胜过千言万语。', '', '', '2026-11-28');
    insCur.run('music', 'Merry Christmas Mr. Lawrence', 'Ryuichi Sakamoto', '常听', 5, '深夜写代码与整理思绪时最常循环的一首纯钢琴曲。', '', '', '2026-12-01');
    insCur.run('gear', 'MacBook Pro M4 Max + Studio Display', 'Apple', '主力生产力', 5, '安静、冷静、视网膜级中文字体渲染无可挑剔的主力工作台。', '', '', '2026-10-15');
    insCur.run('gear', 'HHKB Professional Hybrid Type-S', 'PFU', '常备外设', 5, '温润克制的静电容段落感，长时间写长文手指毫无负担。', '', '', '2026-09-20');
  }
}

seedIfEmpty();

// --- Query & Mutation Helpers ---

export interface SiteSettings {
  owner_name: string;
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

export function sanitizeHttpUrl(raw: unknown): string {
  const s = String(raw || '').trim().slice(0, 220);
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol === 'http:' || u.protocol === 'https:') {
      return u.toString();
    }
  } catch {
    // invalid URL
  }
  return '';
}

export function sanitizeSiteUrlOrPath(raw: unknown): string {
  const s = String(raw || '').trim().slice(0, 220);
  if (!s) return '';
  if (s.startsWith('/') && !s.startsWith('//')) {
    return s;
  }
  return sanitizeHttpUrl(s);
}

export function sanitizeMailtoOrHttp(raw: unknown): string {
  const s = String(raw || '').trim().slice(0, 220);
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol === 'mailto:' || u.protocol === 'http:' || u.protocol === 'https:') {
      return s;
    }
  } catch {
    // invalid
  }
  return '';
}

export function sanitizeHexColor(raw: unknown, fallback = '#af5744'): string {
  const s = String(raw || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : fallback;
}

export function extractClientIp(request: Request, clientAddress?: string): string {
  const trustProxy = (process.env.TRUST_PROXY || '').toLowerCase().trim();
  let candidate = '';

  if (trustProxy === 'cloudflare') {
    candidate = request.headers.get('cf-connecting-ip') || '';
  } else if (trustProxy === 'true' || trustProxy === '1') {
    const xff = request.headers.get('x-forwarded-for');
    if (xff) {
      const hops = xff.split(',').map((h) => h.trim()).filter(Boolean);
      candidate = hops[hops.length - 1] || '';
    }
    if (!candidate) {
      candidate = request.headers.get('x-real-ip')?.trim() || '';
    }
  }

  const raw = (candidate || clientAddress || '127.0.0.1').replace(/^::ffff:/, '').slice(0, 45);
  return /^[0-9a-fA-F.:]+$/.test(raw) ? raw : '127.0.0.1';
}

export function parseUserAgentSummary(ua: string): string {
  if (!ua) return '未知设备';
  if (/bot|spider|crawl|slurp|curl|python/i.test(ua)) {
    return /curl/i.test(ua) ? 'CLI · curl' : 'Bot / 爬虫';
  }
  let os = '其他系统';
  if (/iphone|ipad|ipod/i.test(ua)) os = 'iOS';
  else if (/android/i.test(ua)) os = 'Android';
  else if (/mac os x|macintosh/i.test(ua)) os = 'macOS';
  else if (/windows/i.test(ua)) os = 'Windows';
  else if (/linux/i.test(ua)) os = 'Linux';

  let browser = 'Browser';
  if (/micromessenger/i.test(ua)) browser = '微信内置';
  else if (/edg\//i.test(ua)) browser = 'Edge';
  else if (/chrome\//i.test(ua) && !/edg\//i.test(ua)) browser = 'Chrome';
  else if (/firefox\//i.test(ua)) browser = 'Firefox';
  else if (/safari\//i.test(ua) && !/chrome\//i.test(ua)) browser = 'Safari';

  return `${os} · ${browser}`;
}

export function extractVisitorMeta(request: Request, clientAddress?: string, overridePath?: string) {
  const ip = extractClientIp(request, clientAddress);
  const ua = (request.headers.get('user-agent') || '').slice(0, 260);
  const device = parseUserAgentSummary(ua);
  const referer = sanitizeHttpUrl(request.headers.get('referer') || '');

  const trustProxy = (process.env.TRUST_PROXY || '').toLowerCase().trim();
  const country = trustProxy
    ? (request.headers.get('cf-ipcountry') || request.headers.get('x-vercel-ip-country') || '').slice(0, 16)
    : '';
  const city = trustProxy
    ? (request.headers.get('cf-ipcity') || request.headers.get('x-vercel-ip-city') || '').slice(0, 30)
    : '';

  let region = [country, city].filter(Boolean).join(' ').slice(0, 48);
  if (!region) {
    if (ip === '127.0.0.1' || ip === '::1') region = '本地回环';
    else if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)) region = '局域网';
    else region = '直连访问';
  }

  let pathname = '/';
  if (overridePath && overridePath.startsWith('/')) {
    pathname = overridePath.slice(0, 160);
  } else {
    try {
      const u = new URL(request.url);
      pathname = (u.pathname + (u.search || '')).slice(0, 160);
    } catch {
      pathname = '/';
    }
  }

  const fingerprint = crypto.createHash('sha256').update(`${ip}::${ua}`).digest('hex').slice(0, 24);
  return { fingerprint, ip, region, device, ua, referer, pathname };
}

export function getVisitorFingerprint(request: Request, clientAddress?: string): string {
  return extractVisitorMeta(request, clientAddress).fingerprint;
}

export function isValidTargetKey(targetKey: string, mode: 'comment' | 'reaction'): boolean {
  if (!targetKey || targetKey.length > 120) return false;
  if (mode === 'comment') {
    if (targetKey === 'guestbook' || targetKey === 'friends') return true;
    if (targetKey.startsWith('post:')) {
      const slug = targetKey.slice(5);
      return Boolean(db.prepare('SELECT 1 FROM posts WHERE slug = ? AND draft = 0').get(slug));
    }
    return false;
  }

  // reaction mode
  if (targetKey.startsWith('post:')) {
    const rest = targetKey.slice(5);
    if (/^\d+$/.test(rest)) {
      return Boolean(db.prepare('SELECT 1 FROM posts WHERE id = ? AND draft = 0').get(Number(rest)));
    }
    return Boolean(db.prepare('SELECT 1 FROM posts WHERE slug = ? AND draft = 0').get(rest));
  }
  if (targetKey.startsWith('note:')) {
    const id = Number(targetKey.slice(5));
    return Number.isInteger(id) && Boolean(db.prepare('SELECT 1 FROM notes WHERE id = ?').get(id));
  }
  if (targetKey.startsWith('comment:')) {
    const id = Number(targetKey.slice(8));
    return Number.isInteger(id) && Boolean(db.prepare('SELECT 1 FROM comments WHERE id = ?').get(id));
  }
  return false;
}

export function checkActionRateLimit(bucketKey: string, cooldownMs: number): boolean {
  const now = Date.now();
  db.prepare('DELETE FROM rate_limits WHERE expires_at <= ?').run(now);
  const row = db
    .prepare('SELECT expires_at FROM rate_limits WHERE bucket_key = ?')
    .get(bucketKey) as { expires_at: number } | undefined;
  if (row && row.expires_at > now) {
    return false;
  }
  db.prepare(
    `INSERT INTO rate_limits (bucket_key, expires_at) VALUES (?, ?)
     ON CONFLICT(bucket_key) DO UPDATE SET expires_at = excluded.expires_at`
  ).run(bucketKey, now + cooldownMs);
  return true;
}

export function recordPageVisit(request?: Request, clientAddress?: string, overridePath?: string) {
  const cur = parseInt(getSettings().total_views || '0', 10) || 0;
  const next = cur + 1;
  updateSettings({ total_views: String(next) });

  if (request) {
    const meta = extractVisitorMeta(request, clientAddress, overridePath);
    const now = Date.now();
    const nowStr = nowFormatted();
    const today = nowStr.slice(0, 10);

    db.prepare(
      `INSERT INTO visitors (fingerprint, ip, region, device, user_agent, referer, last_path, first_seen, last_seen, last_day, visits)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
       ON CONFLICT(fingerprint) DO UPDATE SET
         ip = excluded.ip,
         region = excluded.region,
         device = excluded.device,
         user_agent = excluded.user_agent,
         referer = CASE WHEN excluded.referer != '' THEN excluded.referer ELSE visitors.referer END,
         last_path = excluded.last_path,
         last_seen = excluded.last_seen,
         last_day = excluded.last_day,
         visits = visitors.visits + 1`
    ).run(
      meta.fingerprint,
      meta.ip,
      meta.region,
      meta.device,
      meta.ua,
      meta.referer,
      meta.pathname,
      now,
      now,
      today
    );

    db.prepare(
      `INSERT INTO visit_logs (ip, region, path, referer, device, user_agent, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(meta.ip, meta.region, meta.pathname, meta.referer, meta.device, meta.ua, nowStr);

    // Cap visit_logs at 500 and visitors at 10,000 rows to bound disk/memory growth
    db.prepare(
      'DELETE FROM visit_logs WHERE id NOT IN (SELECT id FROM visit_logs ORDER BY id DESC LIMIT 500)'
    ).run();
    db.prepare(
      'DELETE FROM visitors WHERE fingerprint NOT IN (SELECT fingerprint FROM visitors ORDER BY last_seen DESC LIMIT 10000)'
    ).run();
  }
  return next;
}

export function incrementSiteViews(): number {
  return recordPageVisit();
}

export function getSiteStats() {
  const settings = getSettings();
  const postAgg = db
    .prepare(
      "SELECT COUNT(*) as c, COALESCE(SUM(LENGTH(REPLACE(REPLACE(REPLACE(content, ' ', ''), char(10), ''), char(13), ''))), 0) as chars FROM posts WHERE draft = 0"
    )
    .get() as { c: number; chars: number };
  const noteAgg = db
    .prepare(
      "SELECT COUNT(*) as c, COALESCE(SUM(LENGTH(REPLACE(REPLACE(REPLACE(content, ' ', ''), char(10), ''), char(13), ''))), 0) as chars FROM notes WHERE is_private = 0"
    )
    .get() as { c: number; chars: number };

  const postCount = postAgg.c;
  const noteCount = noteAgg.c;
  const totalChars = postAgg.chars + noteAgg.chars;

  const wanWords = (totalChars / 10000).toFixed(1);
  const launch = new Date(settings.site_launch_date || '2026-06-01').getTime();
  const days = Math.max(1, Math.floor((Date.now() - launch) / (1000 * 60 * 60 * 24)));

  const uvRow = db.prepare('SELECT COUNT(*) as c FROM visitors').get() as { c: number };
  const todayStr = nowFormatted().slice(0, 10);
  const todayRow = db
    .prepare('SELECT COUNT(*) as c FROM visitors WHERE last_day = ?')
    .get(todayStr) as { c: number };
  const onlineCutoff = Date.now() - 5 * 60 * 1000;
  const onlineRow = db
    .prepare('SELECT COUNT(*) as c FROM visitors WHERE last_seen >= ?')
    .get(onlineCutoff) as { c: number };

  return {
    postCount,
    noteCount,
    totalChars,
    wanWords,
    days,
    totalViews: parseInt(settings.total_views || '0', 10) || 0,
    uniqueVisitors: Math.max(1, uvRow?.c || 1),
    todayVisitors: Math.max(1, todayRow?.c || 1),
    onlineNow: Math.max(1, onlineRow?.c || 1),
  };
}

export interface TocHeading {
  id: string;
  text: string;
  level: number;
}

const markdownRenderer = new marked.Renderer();
markdownRenderer.code = ({ text, lang }: { text: string; lang?: string }) => {
  const cleanLang = (lang || '')
    .trim()
    .split(/\s+/)[0]
    .toLowerCase()
    .replace(/[^a-z0-9+#-]/g, '');
  let highlighted = '';
  try {
    if (cleanLang && hljs.getLanguage(cleanLang)) {
      highlighted = hljs.highlight(text, { language: cleanLang, ignoreIllegals: true }).value;
    } else {
      highlighted = hljs.highlightAuto(text).value;
    }
  } catch {
    highlighted = text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }
  const langAttr = cleanLang || 'code';
  const cls = cleanLang ? `hljs language-${cleanLang}` : 'hljs';
  return `<pre data-lang="${langAttr}"><code class="${cls}">${highlighted}</code></pre>`;
};

function escapeHtmlAttr(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

markdownRenderer.image = ({ href, title, text }: { href: string; title?: string | null; text: string }) => {
  const safeHref = escapeHtmlAttr(href || '');
  const safeAlt = escapeHtmlAttr(text || '');
  const captionText = (title || (text && !['插图', '图片', 'image', 'screenshot'].includes(text.trim().toLowerCase()) ? text.trim() : '')).trim();
  const captionHtml = captionText
    ? `<figcaption class="lumen-figcaption">${escapeHtmlAttr(captionText)}</figcaption>`
    : '';
  return `<figure class="lumen-figure"><img src="${safeHref}" alt="${safeAlt}" loading="lazy" />${captionHtml}</figure>`;
};

const SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'p', 'blockquote', 'ul', 'ol', 'li',
    'pre', 'code', 'strong', 'em', 'del', 'hr', 'br',
    'a', 'img', 'figure', 'figcaption', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'span',
  ],
  allowedAttributes: {
    a: ['href', 'title', 'target', 'rel'],
    img: ['src', 'alt', 'title', 'width', 'height', 'loading'],
    figure: ['class'],
    figcaption: ['class'],
    pre: ['data-lang'],
    code: ['class'],
    span: ['class'],
    h2: ['id'],
    h3: ['id'],
    th: ['align'],
    td: ['align'],
  },
  allowedClasses: {
    figure: ['lumen-figure'],
    figcaption: ['lumen-figcaption'],
    code: ['hljs', /^language-[a-z0-9+#-]+$/],
    span: [/^hljs(-[a-z0-9_-]+)*$/],
  },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowedSchemesByTag: {
    img: ['http', 'https'],
  },
  allowProtocolRelative: false,
  transformTags: {
    a: (tagName, attribs) => {
      const href = attribs.href || '';
      if (href.startsWith('http://') || href.startsWith('https://')) {
        return {
          tagName,
          attribs: {
            ...attribs,
            target: '_blank',
            rel: 'noopener noreferrer',
          },
        };
      }
      return { tagName, attribs };
    },
  },
};

export function renderMarkdown(md: string): string {
  const raw = marked.parse(md || '', { async: false, renderer: markdownRenderer }) as string;
  return sanitizeHtml(raw, SANITIZE_OPTIONS);
}

export function renderMarkdownWithToc(md: string): { html: string; toc: TocHeading[] } {
  const rawHtml = renderMarkdown(md);
  const toc: TocHeading[] = [];
  let idx = 0;
  const html = rawHtml.replace(/<h([23])(?:\s+[^>]*)?>([\s\S]*?)<\/h\1>/gi, (_match, lvlStr, inner) => {
    const level = Number(lvlStr);
    const plainText = inner.replace(/<[^>]+>/g, '').trim();
    const id = `sec-${idx++}`;
    if (plainText) {
      toc.push({ id, text: plainText, level });
    }
    return `<h${level} id="${id}">${inner}</h${level}>`;
  });
  return { html, toc };
}

export function nowFormatted(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// --- Admin Auth & Brute-Force Protection Helpers ---

export const SESSION_COOKIE = 'lumen_studio_session';
export const BOOTSTRAP_PW_FILE = path.join(DATA_DIR, 'INITIAL_ADMIN_PASSWORD.txt');
const MAX_LOGIN_FAILS = 5;
const LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes lockout after 5 wrong attempts

function hashPasswordScryptSync(password: string, saltHex?: string): string {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

async function hashPasswordScryptAsync(password: string, saltHex?: string): Promise<string> {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  return `${salt}:${derived.toString('hex')}`;
}

async function verifyPasswordScryptAsync(password: string, stored: string): Promise<boolean> {
  const [salt, hashHex] = stored.split(':');
  if (!salt || !hashHex) return false;
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  const expected = Buffer.from(hashHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

// Generate unique random initial password on first boot if none exists (zero hardcoded fallback!)
function ensureBootstrapAdminPassword() {
  if (process.env.ADMIN_PASSWORD) return;
  const row = db
    .prepare("SELECT value FROM site_settings WHERE key = 'admin_password_hash'")
    .get() as { value: string } | undefined;
  if (row?.value) return;

  const generated = crypto.randomBytes(12).toString('base64url');
  const hashed = hashPasswordScryptSync(generated);
  updateSettings({ admin_password_hash: hashed });
  fs.writeFileSync(
    BOOTSTRAP_PW_FILE,
    `Lumen Ink 首次启动随机管理口令（登录 /studio 修改口令后此文件会自动销毁）：\n${generated}\n`,
    { mode: 0o600 }
  );
  console.warn(
    `\n[Lumen Ink] 首次启动已生成随机管理口令，请查看本地文件 data/INITIAL_ADMIN_PASSWORD.txt\n`
  );
}

ensureBootstrapAdminPassword();

function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function isEnvManagedPassword(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD);
}

export function hasBootstrapPasswordFile(): boolean {
  return !process.env.ADMIN_PASSWORD && fs.existsSync(BOOTSTRAP_PW_FILE);
}

export async function verifyAdminPassword(pw: string): Promise<boolean> {
  if (!pw || pw.length > 256) return false;
  if (process.env.ADMIN_PASSWORD) {
    const a = (await scryptAsync(pw, 'lumen-env-salt', 32)) as Buffer;
    const b = (await scryptAsync(process.env.ADMIN_PASSWORD, 'lumen-env-salt', 32)) as Buffer;
    return crypto.timingSafeEqual(a, b);
  }
  const row = db
    .prepare("SELECT value FROM site_settings WHERE key = 'admin_password_hash'")
    .get() as { value: string } | undefined;
  if (!row?.value) return false;
  return verifyPasswordScryptAsync(pw, row.value);
}

export async function setCustomAdminPassword(newPassword: string): Promise<void> {
  const hashed = await hashPasswordScryptAsync(newPassword);
  updateSettings({ admin_password_hash: hashed });
  db.prepare('DELETE FROM sessions').run();
  try {
    if (fs.existsSync(BOOTSTRAP_PW_FILE)) {
      fs.unlinkSync(BOOTSTRAP_PW_FILE);
    }
  } catch {
    // ignore
  }
}

export function checkLoginRateLimit(ip: string): { allowed: boolean; retryAfterSec: number } {
  const row = db
    .prepare('SELECT fails, locked_until FROM login_attempts WHERE ip = ?')
    .get(ip) as { fails: number; locked_until: number } | undefined;
  if (!row) return { allowed: true, retryAfterSec: 0 };
  const now = Date.now();
  if (row.locked_until > now) {
    return { allowed: false, retryAfterSec: Math.ceil((row.locked_until - now) / 1000) };
  }
  if (row.locked_until > 0 && row.locked_until <= now) {
    db.prepare('DELETE FROM login_attempts WHERE ip = ?').run(ip);
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordLoginFailure(ip: string): { locked: boolean; remaining: number } {
  const row = db
    .prepare('SELECT fails FROM login_attempts WHERE ip = ?')
    .get(ip) as { fails: number } | undefined;
  const fails = (row?.fails || 0) + 1;
  const lockedUntil = fails >= MAX_LOGIN_FAILS ? Date.now() + LOCKOUT_MS : 0;
  db.prepare(
    `INSERT INTO login_attempts (ip, fails, locked_until) VALUES (?, ?, ?)
     ON CONFLICT(ip) DO UPDATE SET fails = excluded.fails, locked_until = excluded.locked_until`
  ).run(ip, fails, lockedUntil);
  return { locked: lockedUntil > 0, remaining: Math.max(0, MAX_LOGIN_FAILS - fails) };
}

export function clearLoginFailures(ip: string) {
  db.prepare('DELETE FROM login_attempts WHERE ip = ?').run(ip);
}

export function createAdminSession(): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = Date.now() + 1000 * 60 * 60 * 24 * 14; // 14 days
  db.prepare('INSERT INTO sessions (token, expires_at) VALUES (?, ?)').run(tokenHash, expiresAt);
  return rawToken;
}

export function isValidAdminSession(rawToken?: string | null): boolean {
  if (!rawToken) return false;
  const tokenHash = hashSessionToken(rawToken);
  const row = db.prepare('SELECT expires_at FROM sessions WHERE token = ?').get(tokenHash) as
    | { expires_at: number }
    | undefined;
  if (!row) return false;
  if (Date.now() > row.expires_at) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(tokenHash);
    return false;
  }
  return true;
}

export function destroyAdminSession(rawToken?: string | null) {
  if (!rawToken) return;
  const tokenHash = hashSessionToken(rawToken);
  db.prepare('DELETE FROM sessions WHERE token = ?').run(tokenHash);
}

// --- Per-Article Passcode Protection Helpers ---

function getPostUnlockSecret(): string {
  const row = db
    .prepare("SELECT value FROM site_settings WHERE key = 'post_unlock_secret'")
    .get() as { value: string } | undefined;
  if (row?.value) return row.value;
  const generated = crypto.randomBytes(32).toString('hex');
  updateSettings({ post_unlock_secret: generated });
  return generated;
}

export function hashPostPasscode(passcode: string): string {
  const trimmed = passcode.trim();
  if (!trimmed) return '';
  return crypto
    .createHmac('sha256', getPostUnlockSecret())
    .update(`post-pass:${trimmed}`)
    .digest('hex');
}

export function verifyPostPasscode(input: string, storedHash: string): boolean {
  if (!input || !storedHash) return false;
  const candidate = Buffer.from(hashPostPasscode(input), 'hex');
  const expected = Buffer.from(storedHash, 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

export function createPostUnlockCookieValue(postId: number, storedHash: string): string {
  return crypto
    .createHmac('sha256', getPostUnlockSecret())
    .update(`unlock:${postId}:${storedHash}`)
    .digest('hex');
}

export function isValidPostUnlockCookie(
  cookieVal: string | undefined | null,
  postId: number,
  storedHash: string
): boolean {
  if (!cookieVal || !storedHash) return false;
  const expected = Buffer.from(createPostUnlockCookieValue(postId, storedHash), 'hex');
  let actual: Buffer;
  try {
    actual = Buffer.from(cookieVal, 'hex');
  } catch {
    return false;
  }
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}
