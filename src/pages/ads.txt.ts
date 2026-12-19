import type { APIRoute } from 'astro';
import { getSettings } from '../lib/database';
import { adSellers, extensionsPaused } from '../lib/database/placements';

export const GET: APIRoute = () => {
  const { adsense_client, ads_txt } = getSettings();
  const text = extensionsPaused() ? '' : adSellers(adsense_client, ads_txt);
  return new Response(text ? text + '\n' : '', {
    status: text ? 200 : 404,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache' },
  });
};
