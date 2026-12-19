import { defineConfig } from '@playwright/test';

// On Linux runners without a GPU, let ANGLE use Mesa through Xvfb.
// Local browsers keep their normal hardware and SwiftShader fallback.
const mesa = process.platform === 'linux' && process.env.LIBGL_ALWAYS_SOFTWARE === '1';

export default defineConfig({
  testDir: './tests/e2e',
  workers: 1,
  timeout: 45_000,
  expect: { timeout: 12_000 },
  use: {
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    launchOptions: {
      args: mesa
        ? ['--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist']
        : ['--enable-unsafe-swiftshader'],
    },
    trace: 'retain-on-failure',
  },
});
