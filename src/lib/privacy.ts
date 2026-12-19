import { createHash, timingSafeEqual } from 'node:crypto';
import { listPlacements } from './database/placements';
import { getSettings, type SiteSettings } from './database/settings';
import { SESSION_COOKIE, STUDIO_VIEW_COOKIE } from './database/auth';
import { placementState, trustedCode } from './placements';

export const preferenceCookie = 'lumen_preferences';
export const preferenceAge = 180 * 24 * 3600;

function preferences(request: Request, settings: SiteSettings) {
  const entries = listPlacements(true).filter((row) => placementState(row) === '启用中');
  const cookies = (request.headers.get('cookie') || '').split(';').map((v) => v.trim());
  const privateSession = cookies.some(
    (v) =>
      v.startsWith(SESSION_COOKIE + '=') ||
      v.startsWith(STUDIO_VIEW_COOKIE + '=') ||
      v.startsWith('lumen_unlock_')
  );
  const saved = cookies.find((v) => v.startsWith(preferenceCookie + '='))?.slice(preferenceCookie.length + 1);
  // A cookie only represents browser choices. It never identifies a person or grants access.
  const version = createHash('sha256')
    .update(
      JSON.stringify([
        settings.enable_visit_logging,
        settings.visit_retention_days,
        settings.privacy_note,
        settings.privacy_operator,
        settings.privacy_contact,
        settings.adsense_client,
        entries.filter((r) => r.purpose !== 'functional').map((r) => [r.id, r.revision]),
      ])
    )
    .digest('hex')
    .slice(0, 16);
  const flag = saved?.startsWith(version + '.') ? saved.slice(version.length + 1) : '';
  const chosen = /^[01]{2}$/.test(flag);
  const offerAnalytics =
    settings.enable_visit_logging === '1' || entries.some((r) => r.purpose === 'analytics');
  const offerAds = entries.some((r) => r.purpose === 'ads');
  const analytics = offerAnalytics && chosen && flag[0] === '1';
  const ads = offerAds && chosen && flag[1] === '1';
  const scripts = entries.some((r) => trustedCode(r.format) || ['baidu', 'adsense'].includes(r.format));
  return {
    version,
    chosen,
    analytics,
    ads,
    offerAnalytics,
    offerAds,
    entries,
    scripts,
    privateSession,
    canCount: analytics && settings.enable_visit_logging === '1' && !privateSession,
  };
}

const cache = new WeakMap<Request, ReturnType<typeof preferences>>();
export function readPreferences(request: Request, settings = getSettings()) {
  const known = cache.get(request);
  if (known) return known;
  const result = preferences(request, settings);
  cache.set(request, result);
  return result;
}

export function verifiedSubject(request: Request) {
  const expected = process.env.COMMENT_GATEWAY_TOKEN?.trim() || '';
  const value = request.headers.get('x-lumen-gateway-token') || '';
  const subject = request.headers.get('x-lumen-comment-subject') || '';
  if (expected.length < 32 || !/^[A-Za-z0-9_.:-]{4,100}$/.test(subject)) return '';
  const left = Buffer.from(expected);
  const right = Buffer.from(value);
  return left.length === right.length && timingSafeEqual(left, right) ? subject : '';
}

export function publicAI(settings: SiteSettings) {
  if (
    settings.enable_ai_assistant !== '1' ||
    settings.ai_public_mode !== 'external' ||
    !settings.ai_public_provider ||
    !settings.ai_public_notice
  )
    return null;
  const provider = settings.ai_public_provider;
  const notice = settings.ai_public_notice;
  const registration = settings.ai_registration;
  const model = process.env.AI_MODEL?.trim() || settings.ai_model;
  const base = process.env.AI_BASE_URL?.trim() || settings.ai_base_url;
  const version = createHash('sha256')
    .update(JSON.stringify([provider, notice, registration, model, base]))
    .digest('hex')
    .slice(0, 16);
  return { provider, notice, registration, model, version };
}
