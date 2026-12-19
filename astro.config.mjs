import { defineConfig } from 'astro/config';
import node from '@astrojs/node';
import tailwindcss from '@tailwindcss/vite';
import { paperOnly } from './scripts/edition.mjs';

const publicDir = paperOnly
  ? await (await import('./scripts/paper-assets.mjs')).preparePaperAssets()
  : './public';

const allowedDomains = [{ hostname: 'localhost' }, { hostname: '127.0.0.1' }];
const siteUrl = process.env.LUMEN_ORIGIN || process.env.SITE_URL;
if (siteUrl) {
  const site = new URL(siteUrl);
  allowedDomains.push({ hostname: site.hostname, protocol: site.protocol.slice(0, -1), port: site.port });
}

export default defineConfig({
  output: 'server',
  publicDir,
  devToolbar: {
    enabled: false,
  },
  adapter: node({
    mode: 'standalone',
  }),
  security: {
    checkOrigin: true,
    allowedDomains,
  },
  vite: {
    define: { __LUMEN_PAPER_ONLY__: JSON.stringify(paperOnly) },
    plugins: [tailwindcss()],
    build: {
      // Keep generated entry scripts identifiable for per-request AdSense nonces.
      assetsInlineLimit: (file) => file.endsWith('.js') ? false : undefined,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (paperOnly) return;
            // Keep the renderer independently cacheable across scene changes.
            if (id.endsWith('/three/build/three.core.js')) return 'three-core';
            if (id.endsWith('/three/build/three.module.js')) return 'three-renderer';
          },
        },
      },
    },
  },
});
