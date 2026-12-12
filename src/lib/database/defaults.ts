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

export const DEFAULT_SETTINGS: Record<string, string> = {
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
