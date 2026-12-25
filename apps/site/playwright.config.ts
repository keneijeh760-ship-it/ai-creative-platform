import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:4321', viewport: { width: 1280, height: 800 }, channel: process.env.PLAYWRIGHT_CHANNEL ?? 'msedge' },
  webServer: { command: 'pnpm --filter @acp/web build && pnpm build && pnpm preview', url: 'http://localhost:4321', reuseExistingServer: true, timeout: 240_000 },
});
