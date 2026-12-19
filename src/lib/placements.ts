// Browser and server share placement names, compatibility rules and limits.
export const inlineMarker = '<!-- lumen-slot -->';
export const locations = {
  head: '网页头部 · </head> 前',
  body_start: '页面起始 · <body> 后',
  page_top: '主内容开头',
  home_middle: '首页 · 近期笔墨之后',
  home_bottom: '首页 · 阅读区末尾',
  post_list: '文稿目录 · 列表末尾',
  article_top: '文章 · 正文之前',
  article_inline: '文章 · 文中标记处',
  article_bottom: '文章 · 正文之后',
  discussion: '留言区之前',
  page_bottom: '主内容末尾',
  footer: '页脚上方',
  body_end: '页面结束 · </body> 前',
} as const;

export const scopes = {
  all: '所有公开内容页',
  home: '首页',
  posts: '文稿目录',
  article: '文章详情',
  projects: '项目',
  notes: '手记',
  curations: '拾遗',
  timeline: '时光轴',
  about: '关于',
  friends: '邻里',
} as const;

export const adFormats = {
  direct: '自营图文',
  adsense: 'Google AdSense',
  baidu: '百度联盟',
} as const;
export const snippetFormats = {
  html: '安全 HTML',
  js: 'JavaScript',
  embed: '原始 HTML + JS',
} as const;
export const formats = { ...adFormats, ...snippetFormats };
export const purposes = {
  analytics: '统计分析 · 同意后加载',
  ads: '广告服务 · 同意后加载',
  functional: '基础展示 · 不采集数据',
} as const;
export type PlacementKind = 'ad' | 'snippet';
export type Position = keyof typeof locations;
export type Scope = keyof typeof scopes;
export type Format = keyof typeof formats;
export type Purpose = keyof typeof purposes;
export type Placement = {
  id: number;
  revision: number;
  enabled: boolean;
  kind: PlacementKind;
  format: Format;
  name: string;
  position: Position;
  scope: Scope;
  path: string;
  priority: number;
  purpose: Purpose;
  starts: number;
  ends: number;
  title: string;
  summary: string;
  url: string;
  image: string;
  advertiser: string;
  evidence: string;
  unit: string;
  code: string;
  hosts: string;
  notice: string;
};
export function accepts(position: Position, scope: Scope) {
  if (scope === 'all') return true;
  if (position.startsWith('home_')) return scope === 'home';
  if (position.startsWith('article_')) return scope === 'article';
  if (position === 'post_list') return scope === 'posts';
  if (position === 'discussion') return ['article', 'friends', 'about'].includes(scope);
  return true;
}
export function validPosition(kind: PlacementKind, position: Position) {
  return kind === 'snippet' || !['head', 'body_start', 'body_end'].includes(position);
}
export function trustedCode(format: Format) {
  return format === 'js' || format === 'embed';
}
export function placementState(row: Placement, now = Date.now()) {
  return !row.enabled
    ? '已停用'
    : row.ends && row.ends <= now
      ? '已到期'
      : row.starts > now
        ? '待投放'
        : '启用中';
}
export function newPlacement(kind: PlacementKind): Placement {
  const ad = kind === 'ad';
  return {
    id: 0,
    revision: 0,
    enabled: false,
    kind,
    name: '',
    scope: 'all',
    path: '',
    format: ad ? 'direct' : 'html',
    position: ad ? 'article_bottom' : 'footer',
    priority: 10,
    purpose: 'functional',
    starts: 0,
    ends: 0,
    title: '',
    summary: '',
    url: '',
    image: '',
    advertiser: '',
    evidence: '',
    unit: '',
    code: '',
    hosts: '',
    notice: '',
  };
}
