// Both the form and the server use this closed list of fields. Extra keys in a
// submission (e.g. approval status, visit counts, creation date) are never edited.
export interface Field {
  name: string;
  label: string;
  type?: 'text' | 'textarea' | 'number' | 'select' | 'checkbox' | 'link' | 'image' | 'url';
  required?: boolean;
  wide?: boolean;
  max?: number;
  hint?: string;
  placeholder?: string;
  initial?: string;
  options?: [string, string][];
}
export type EntryKind = 'note' | 'project' | 'curation' | 'timeline' | 'friend';
export interface EntryType {
  title: string;
  list: string;
  action: string;
  fields: Field[];
}
export const contentTypes: Record<EntryKind, EntryType> = {
  note: {
    title: '手记',
    list: '全部手记',
    action: '发布手记',
    fields: [
      { name: 'title', label: '小标题', wide: true, max: 120, placeholder: '选填' },
      {
        name: 'content',
        label: '手记内容',
        type: 'textarea',
        wide: true,
        required: true,
        placeholder: '记下此刻的想法…',
      },
      {
        name: 'kind',
        label: '类型',
        type: 'select',
        options: [
          ['note', '生活手记'],
          ['thinking', '片刻思考'],
        ],
      },
      { name: 'mood', label: '心情', max: 32, placeholder: '平静' },
      { name: 'weather', label: '天气', max: 32, placeholder: '微雨' },
      { name: 'location', label: '地点', max: 48, placeholder: '书房' },
      { name: 'is_private', label: '仅自己可见', type: 'checkbox', wide: true },
    ],
  },
  project: {
    title: '项目',
    list: '全部项目',
    action: '添加项目',
    fields: [
      { name: 'name', label: '项目名称', required: true, max: 80 },
      {
        name: 'status',
        label: '进度',
        type: 'select',
        options: [
          ['running', '进行中'],
          ['experiment', '实验中'],
          ['shipped', '已交付'],
        ],
      },
      { name: 'tagline', label: '一句话介绍', required: true, wide: true, max: 180 },
      { name: 'description', label: '详细介绍', type: 'textarea', wide: true, max: 1000 },
      {
        name: 'tech_stack',
        label: '技术栈',
        max: 180,
        placeholder: 'Astro, TypeScript, SQLite',
        hint: '多项用英文逗号分隔。',
      },
      { name: 'sort_order', label: '排序', type: 'number', initial: '0', hint: '数字越小，位置越靠前。' },
      { name: 'demo_url', label: '项目演示', type: 'link', placeholder: 'https:// 或站内路径' },
      { name: 'repo_url', label: '源码仓库', type: 'url', placeholder: 'https://' },
    ],
  },
  curation: {
    title: '拾遗',
    list: '全部拾遗',
    action: '添加拾遗',
    fields: [
      { name: 'title', label: '名称', required: true, max: 120 },
      { name: 'creator', label: '作者、导演或品牌', max: 80 },
      {
        name: 'kind',
        label: '分类',
        type: 'select',
        options: [
          ['book', '书籍'],
          ['screen', '电影与剧集'],
          ['music', '音乐'],
          ['gear', '好物与装备'],
        ],
      },
      { name: 'status', label: '状态', initial: '在看', max: 24, placeholder: '在看、已读或在用' },
      {
        name: 'rating',
        label: '推荐度',
        type: 'select',
        options: [
          ['5', '5 星'],
          ['4', '4 星'],
          ['3', '3 星'],
          ['2', '2 星'],
          ['1', '1 星'],
          ['0', '不评分'],
        ],
      },
      { name: 'link', label: '详情链接', type: 'link', placeholder: 'https:// 或站内路径' },
      { name: 'cover_url', label: '封面', type: 'image', wide: true },
      { name: 'comment', label: '短评', type: 'textarea', wide: true, max: 1000 },
    ],
  },
  timeline: {
    title: '纪事',
    list: '时光轴',
    action: '添加纪事',
    fields: [
      { name: 'date_label', label: '日期', required: true, max: 32, placeholder: '2026.12' },
      { name: 'tag', label: '标签', initial: '里程碑', max: 24 },
      { name: 'title', label: '标题', required: true, wide: true, max: 120 },
      { name: 'description', label: '详情', type: 'textarea', wide: true, max: 600 },
    ],
  },
  friend: {
    title: '友链',
    list: '友链审核',
    action: '添加并公开',
    fields: [
      { name: 'name', label: '站点名称', required: true, max: 48 },
      { name: 'url', label: '站点地址', required: true, type: 'url', placeholder: 'https://' },
      { name: 'avatar', label: '站点图标', type: 'image', wide: true },
      { name: 'description', label: '简介', type: 'textarea', wide: true, max: 180 },
    ],
  },
};
export function isEntryKind(key: string): key is EntryKind {
  return Object.hasOwn(contentTypes, key);
}
