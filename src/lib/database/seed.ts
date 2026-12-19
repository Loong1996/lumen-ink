import { db } from './connection';
import { DEFAULT_SETTINGS, LOONG_PROFILE } from './defaults';
import { insertPortfolio } from './portfolio';
import { nowFormatted } from '../time';

function initializeSite() {
  // Upgraded installations already have settings. An empty content table is
  // never a signal to recreate demo material.
  const firstRun = !db
    .prepare("SELECT 1 FROM site_settings WHERE key IN ('owner_name','initialized') LIMIT 1")
    .get();
  const demo = process.env.SEED_DEMO === 'true';
  const profile = process.env.SEED_PROFILE === 'true';
  const settings = firstRun && (profile || demo) ? LOONG_PROFILE : DEFAULT_SETTINGS;
  const insert = db.prepare('INSERT OR IGNORE INTO site_settings (key, value) VALUES (?, ?)');
  for (const [key, value] of Object.entries(settings)) {
    insert.run(key, key === 'site_launch_date' ? nowFormatted().slice(0, 10) : value);
  }
  insert.run('initialized', '1');
  // Give upgraded installations a full retention period to export older statistics.
  insert.run('retention_since', firstRun ? '0' : String(Date.now()));
  if (!firstRun) return;
  if (demo) insertExamples();
  else if (profile) insertPortfolio(db, nowFormatted());
  else insert.run('setup_pending', '1');
}

function insertExamples() {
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
      '',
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
      '',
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
      '',
      '首屏点进来真的好舒服！暖白纸张的底色加上恰到好处的留白，往下滚又有完整的项目门户，太耐看了。',
      0,
      null,
      '2026-12-05 01:30'
    );

    insertComment.run(
      'guestbook',
      LOONG_PROFILE.owner_name,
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
    insFriend.run(
      'Innei · 静かな森',
      'https://innei.in',
      'https://avatars.githubusercontent.com/u/41265413?v=4',
      '余白 Yohaku 与 Shiro 设计者，独立创造者。',
      1,
      '2026-12-05'
    );
    insFriend.run(
      'Anthony Fu',
      'https://antfu.me',
      'https://avatars.githubusercontent.com/u/11247099?v=4',
      'Vite / Vue / UnoCSS 核心团队成员，开源狂热者。',
      1,
      '2026-12-05'
    );
    insFriend.run(
      'Tangly1024',
      'https://tangly1024.com',
      'https://www.tangly1024.com/favicon.ico',
      'AI 实践公开实验室与 NotionNext 作者。',
      1,
      '2026-12-05'
    );
  }

  const curCount = (db.prepare('SELECT COUNT(*) as c FROM curations').get() as { c: number }).c;
  if (curCount === 0) {
    const insCur = db.prepare(
      `INSERT INTO curations (kind, title, creator, status, rating, comment, link, cover_url, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insCur.run(
      'book',
      '《设计中的设计》',
      '原研哉',
      '重读',
      5,
      '关于「白」与「余白」最通透的东方设计哲学阐释：白不是没有颜色，而是感受性的容器。',
      '',
      '',
      '2026-12-04'
    );
    insCur.run(
      'book',
      '《软件设计哲学》',
      'John Ousterhout',
      '已读',
      5,
      '对抗系统复杂性的深模块原则，每隔一年重翻都有新体会。',
      '',
      '',
      '2026-11-22'
    );
    insCur.run(
      'screen',
      '《坂本龙一：杰作 Opus》',
      '空音央',
      '已看',
      5,
      '黑白光影与呼吸声同频，钢琴最后一个音符落下后的留白胜过千言万语。',
      '',
      '',
      '2026-11-28'
    );
    insCur.run(
      'music',
      'Merry Christmas Mr. Lawrence',
      'Ryuichi Sakamoto',
      '常听',
      5,
      '深夜写代码与整理思绪时最常循环的一首纯钢琴曲。',
      '',
      '',
      '2026-12-01'
    );
    insCur.run(
      'gear',
      'MacBook Pro M4 Max + Studio Display',
      'Apple',
      '主力生产力',
      5,
      '安静、冷静、视网膜级中文字体渲染无可挑剔的主力工作台。',
      '',
      '',
      '2026-10-15'
    );
    insCur.run(
      'gear',
      'HHKB Professional Hybrid Type-S',
      'PFU',
      '常备外设',
      5,
      '温润克制的静电容段落感，长时间写长文手指毫无负担。',
      '',
      '',
      '2026-09-20'
    );
  }
}

db.exec('BEGIN IMMEDIATE');
try {
  initializeSite();
  db.exec('COMMIT');
} catch (error) {
  db.exec('ROLLBACK');
  throw error;
}
