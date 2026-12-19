import { db } from './connection';
import { DEFAULT_AVATAR } from './defaults';
import { getSettings, updateSettings, normalizeAiBaseUrl } from './settings';
import { PAPER_ONLY } from '../edition';
import { adSellers } from './placements';
import { pruneRecords } from './operations';
import {
  isPublicEmail,
  sanitizeHexColor,
  sanitizeHttpUrl,
  sanitizeMailtoOrHttp,
  sanitizeSiteUrlOrPath,
} from '../validation';

const ALLOWED_SETTING_KEYS = new Set([
  'owner_name',
  'owner_alias',
  'brand_title',
  'site_url',
  'hero_greeting',
  'hero_verb_1',
  'hero_italic',
  'hero_verb_2',
  'hero_badge',
  'hero_subtitle',
  'hero_quote',
  'avatar_url',
  'accent_color',
  'status_emoji',
  'status_text',
  'social_github',
  'social_x',
  'social_email',
  'social_music',
  'social_bilibili',
  'social_telegram',
  'icp_beian',
  'gongan_beian',
  'gongan_icon',
  'gongan_link',
  'privacy_operator',
  'privacy_contact',
  'privacy_note',
  'terms_note',
  'visit_retention_days',
  'comment_identity',
  'ai_public_mode',
  'ai_public_provider',
  'ai_public_notice',
  'ai_registration',
  'adsense_client',
  'ads_txt',
  'enable_comments',
  'enable_reactions',
  'enable_friend_apply',
  'enable_visit_logging',
  'enable_visitor_stats',
  'enable_sponsor',
  'sponsor_title',
  'sponsor_desc',
  'sponsor_wechat_qr',
  'sponsor_alipay_qr',
  'enable_ai_assistant',
  'enable_ambient_sound',
  'scene_style',
  'ai_base_url',
  'ai_api_key',
  'ai_model',
  'about_markdown',
]);

const BOOLEAN_SETTING_KEYS = new Set([
  'enable_comments',
  'enable_reactions',
  'enable_friend_apply',
  'enable_visit_logging',
  'enable_visitor_stats',
  'enable_sponsor',
  'enable_ai_assistant',
  'enable_ambient_sound',
]);

const HTTP_SOCIAL_KEYS = new Set([
  'social_github',
  'social_x',
  'social_music',
  'social_bilibili',
  'social_telegram',
]);

// Restrict audit detail to known field names, never user values.
export function settingNames(raw: object) {
  return Object.keys(raw)
    .filter((key) => ALLOWED_SETTING_KEYS.has(key))
    .join(',');
}
export function saveSiteSettings(raw: unknown) {
  const invalid = (error: string) => Response.json({ error }, { status: 400 });
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return invalid('请选择要保存的设置。');
  const filtered: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!ALLOWED_SETTING_KEYS.has(k) || typeof v !== 'string') continue;
    if (PAPER_ONLY && (k === 'scene_style' || k === 'enable_ambient_sound')) {
      return invalid('当前构建只包含宣纸模式。');
    }
    let value = v.trim();
    if (BOOLEAN_SETTING_KEYS.has(k)) {
      if (!['0', '1'].includes(value)) return invalid('功能开关的值无效。');
    } else if (k === 'visit_retention_days') {
      if (!['7', '30', '90', '180'].includes(value)) return invalid('请选择可用的访问记录保留期限。');
    } else if (k === 'comment_identity') {
      if (!['review', 'verified'].includes(value)) return invalid('请选择留言身份策略。');
    } else if (k === 'ai_public_mode') {
      if (!['local', 'external'].includes(value)) return invalid('请选择公开问答方式。');
    } else if (k === 'gongan_link' && value) {
      if (
        value.length > 400 ||
        !/^https:\/\/(?:beian\.mps\.gov\.cn|www\.beian\.gov\.cn)\/[^\s\\]*$/i.test(value)
      )
        return invalid('请填写公安备案系统提供的 HTTPS 查询链接。');
    } else if (k === 'gongan_icon' && value) {
      if (!/^\/(?!\/)[^\s\\?#]+\.(?:png|webp|jpg|jpeg|gif)$/i.test(value) || value.length > 220)
        return invalid('备案图标请使用上传的本站图片路径。');
    } else if (k === 'privacy_contact' && value) {
      if (!isPublicEmail(value)) return invalid('请填写有效的隐私联系邮箱。');
    } else if (k === 'adsense_client' && value) {
      if (!/^ca-pub-\d{16}$/.test(value)) return invalid('发布商 ID 应为 ca-pub- 加 16 位数字。');
    } else if (k === 'ads_txt') {
      if (value.length > 12000) return invalid('ads.txt 最多 12000 字符。');
      value = adSellers('', value);
    } else if (k === 'privacy_note' || k === 'terms_note') {
      if (value.length > 5000) return invalid('补充说明最多 5000 字。');
    } else if (k === 'scene_style') {
      if (!['sky', 'washi'].includes(value)) return invalid('请选择可用的首页样式。');
    } else if (k === 'owner_name' || k === 'brand_title' || k === 'owner_alias') {
      if (!value && k !== 'owner_alias') return invalid('昵称和站名不能为空。');
      if (value.length > (k === 'brand_title' ? 40 : 24)) return invalid('昵称或站名过长。');
    } else if (k === 'accent_color') {
      value = sanitizeHexColor(value, '');
      if (!value) return invalid('请用 # 加六位十六进制数字填写主题色。');
    } else if (k === 'site_url' && value) {
      if (value.length > 220 || !sanitizeHttpUrl(value)) return invalid('请填写有效的站点地址。');
      const origin = new URL(value);
      if (origin.pathname !== '/' || origin.search || origin.hash || origin.username || origin.password) {
        return invalid('站点地址只填根域名，不能带路径、账号或查询参数。');
      }
      value = origin.origin;
    } else if (k === 'social_email' && value) {
      if (isPublicEmail(value)) value = 'mailto:' + value;
      if (!sanitizeMailtoOrHttp(value) || (value.startsWith('mailto:') && !isPublicEmail(value.slice(7)))) {
        return invalid('请填写有效的公开邮箱或联系链接。');
      }
    } else if (k === 'ai_base_url') {
      value = normalizeAiBaseUrl(value);
      if (!value) return invalid('请填写有效的模型服务地址，不含账号、参数或片段。');
    } else if (HTTP_SOCIAL_KEYS.has(k) && value) {
      if (value.length > 220 || !sanitizeHttpUrl(value)) return invalid('请使用完整的 http 或 https 网址。');
      value = sanitizeHttpUrl(value);
    } else if (k === 'sponsor_wechat_qr' || k === 'sponsor_alipay_qr' || k === 'avatar_url') {
      if (!value && k === 'avatar_url') value = DEFAULT_AVATAR;
      if (value && (value.length > 220 || !sanitizeSiteUrlOrPath(value)))
        return invalid('请检查图片链接或站内路径。');
      value = sanitizeSiteUrlOrPath(value);
    } else if (k === 'ai_api_key') {
      if (!value || value === '__KEEP__') continue;
      if (value.length > 4096) return invalid('API 密钥过长。');
      if (value === '__CLEAR__') value = '';
    } else {
      if (k === 'about_markdown') value = v;
      if (value.length > (k === 'about_markdown' ? 50_000 : 500)) return invalid('内容过长，请缩短后重试。');
    }
    filtered[k] = value;
  }
  if (Object.keys(filtered).some((k) => k.startsWith('ai_public_'))) {
    const next = { ...getSettings(), ...filtered };
    if (next.ai_public_mode === 'external' && (!next.ai_public_provider || !next.ai_public_notice))
      return invalid('对外调用模型前，请填写服务提供方和数据处理说明。');
  }
  if (
    filtered.adsense_client !== undefined &&
    filtered.adsense_client !== getSettings().adsense_client &&
    db
      .prepare(
        "SELECT 1 FROM placements WHERE kind='ad' AND enabled=1 AND json_extract(config,'$.format')='adsense'"
      )
      .get()
  )
    return invalid('修改发布商 ID 前请先停用所有 AdSense 广告。');
  if (filtered.visit_retention_days) filtered.retention_since = '0';
  updateSettings(filtered);
  if (filtered.visit_retention_days) pruneRecords(true);
  return Response.json({ ok: true });
}
