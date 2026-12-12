import { defineConfig } from 'astro/config';
import node from '@astrojs/node';
import tailwindcss from '@tailwindcss/vite';

const allowedDomains = [{ hostname: 'localhost' }, { hostname: '127.0.0.1' }];
const siteUrl = process.env.LUMEN_ORIGIN || process.env.SITE_URL;
if (siteUrl) {
  const site = new URL(siteUrl);
  allowedDomains.push({ hostname: site.hostname, protocol: site.protocol.slice(0, -1), port: site.port });
}

export default defineConfig({
  output: 'server',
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
    plugins: [tailwindcss()],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            // Keep the renderer independently cacheable across scene changes.
            if (id.endsWith('/three/build/three.core.js')) return 'three-core';
            if (id.endsWith('/three/build/three.module.js')) return 'three-renderer';
          },
        },
      },
    },
  },
});
