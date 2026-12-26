import { defineConfig } from '@playwright/test';

// Ports of their own, so a preview that someone left open on 4321 is never tested by mistake.
const serve = (command: string, port: number, folder: string) => ({
  command: `${command} && pnpm exec vite preview --port ${port} --outDir ${folder}`,
  url: `http://localhost:${port}`,
  reuseExistingServer: false,
  timeout: 400_000,
});

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:4331', viewport: { width: 1280, height: 800 }, channel: process.env.PLAYWRIGHT_CHANNEL ?? 'msedge' },
  // Started in this order, so the second build finds the editor that the first one made.
  webServer: [serve('pnpm --filter @acp/web build && pnpm build', 4331, 'dist'), serve('pnpm build:drafts', 4332, 'dist-drafts')],
});
