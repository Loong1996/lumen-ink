import { PAPER_ONLY } from '../edition';

export const DEFAULT_AVATAR = PAPER_ONLY ? '/paper-leaf.svg' : '/lettra/textures/falling-leaf.webp';

// A new installation must not inherit the author's identity.
export const DEFAULT_SETTINGS: Record<string, string> = {
  owner_name: '站长',
  owner_alias: '',
  brand_title: '我的小站',
  hero_greeting: 'Hi, I’m',
  hero_verb_1: '欢迎来到我的小站。',
  hero_italic: '',
  hero_verb_2: '',
  hero_badge: '',
  hero_subtitle: '记录生活与思考，分享我的作品。',
  hero_quote: '每一次记录，都是写给未来的信。',
  avatar_url: DEFAULT_AVATAR,
  accent_color: '#af5744',
  status_emoji: '🟢',
  status_text: '',
  site_launch_date: '',
  site_url: '',
  total_views: '0',
  social_github: '',
  social_x: '',
  social_email: '',
  social_music: '',
  social_bilibili: '',
  social_telegram: '',
  icp_beian: '',
  gongan_beian: '',
  gongan_icon: '',
  gongan_link: '',
  privacy_operator: '',
  privacy_contact: '',
  privacy_note: '',
  terms_note: '',
  visit_retention_days: '30',
  comment_identity: 'review',
  enable_comments: '0',
  enable_reactions: '0',
  enable_friend_apply: '0',
  enable_visit_logging: '0',
  enable_visitor_stats: '0',
  enable_sponsor: '0',
  adsense_client: '',
  ads_txt: '',
  sponsor_title: '请我喝杯咖啡',
  sponsor_desc: '如果这里的代码或笔记帮到了你，谢谢你的支持。',
  sponsor_wechat_qr: '',
  sponsor_alipay_qr: '',
  enable_ai_assistant: '0',
  ai_public_mode: 'local',
  ai_public_provider: '',
  ai_registration: '',
  ai_public_notice: '',
  enable_ambient_sound: '1',
  scene_style: PAPER_ONLY ? 'washi' : 'sky',
  ai_base_url: 'https://api.openai.com/v1',
  ai_api_key: '',
  ai_model: 'gpt-4o-mini',
  about_markdown: '',
};

// Only selected by explicitly opting into the portfolio / demo.
export const LOONG_PROFILE = {
  ...DEFAULT_SETTINGS,
  // Explicit example profiles keep their interactive demonstrations.
  enable_comments: '1',
  enable_reactions: '1',
  enable_friend_apply: '1',
  enable_sponsor: '1',
  enable_ai_assistant: '1',
  owner_name: 'Loong',
  owner_alias: '龙小江',
  brand_title: 'Loong',
  hero_greeting: 'Hi, I’m',
  hero_verb_1: '我开发游戏和',
  hero_italic: 'AI Agent',
  hero_verb_2: '，也把代码背后的故事写下来。',
  hero_badge: '游戏开发者 · Agent 工程师 · 创作者',
  hero_subtitle: '这里收录我的开源项目、开发笔记，以及关于游戏、AI Agent 和创作的思考。',
  hero_quote: '心若有所向往，何惧道阻且长。',
  avatar_url: '/profile/loong.jpg',
  status_emoji: '🟢',
  status_text: '在维护 ImmortalWrt-Airoha',
  social_github: 'https://github.com/Loong1996',
  social_email: 'mailto:galletzeynep481@gmail.com',
  about_markdown: `我做游戏，也开发 **AI Agent**。做游戏时，我关心玩家按下一个键，屏幕上会发生什么。做 Agent 时，我关心用户说完一句话，程序该怎么把事情做完，又该在什么时候停下来问一句。

我也喜欢写作。代码能告诉你一个功能是怎么运行的，文章还能讲清楚当初为什么这样做，试过哪些办法，又放弃了什么。

## 从游戏里拆出来的小问题

写游戏服务端时，我常用 **C++**。服务器每 10 毫秒走一步，要怎么安排一个每 25 毫秒触发的定时器？两名玩家同分，刷新排行榜时，谁应该排在前面？我把这两个问题分别写进了 [TimeWheel](https://github.com/Loong1996/TimeWheel) 和 [Leaderboard](https://github.com/Loong1996/Leaderboard)。

## 代码跑在别处

闲下来，我还会折腾家里的网络设备。我在维护 [ImmortalWrt-Airoha](https://github.com/Loong1996/ImmortalWrt-Airoha)，给采用 Airoha 方案的光猫做固件和浏览器里的恢复界面。

另一个小工具跟看课有关。我写了一个 [Coursera 多语字幕扩展](https://github.com/Loong1996/coursera-bilingual)，可以把英文放在上面、中文放在下面，换一节课也能记住顺序。

## 关于这棵树

这个站的源代码放在 [lumen-ink](https://github.com/Loong1996/lumen-ink)。首页的秋枫、锦鲤池和老式显示器取材于 [JOYCO 的 Lettra](https://lettra.dev/)。喜欢直接读文字的话，点一下「直接阅读」，就能跳到最近的文章。

如果你也在做游戏、开发 Agent，或是有个刚起步的创作想法，欢迎来信聊聊。`,
};
