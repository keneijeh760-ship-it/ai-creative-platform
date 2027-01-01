import { defineConfig } from '@playwright/test';

/**
 * Runs the production build in real browsers. Edge is the main target: Playwright's own Chromium has no H.264 or AAC,
 * so it cannot open or make an ordinary MP4. Needs FFmpeg on PATH to make the clips and check the exported file.
 */
export default defineConfig({
  testDir: './e2e',
  // The computers of GitHub are slow at making videos.
  timeout: process.env.CI ? 420_000 : 180_000,
  expect: { timeout: process.env.CI ? 45_000 : 20_000 },
  workers: 1,
  fullyParallel: false,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:4311', viewport: { width: 1440, height: 900 }, acceptDownloads: true, screenshot: 'only-on-failure' },
  projects: [
    { name: 'edge', use: { browserName: 'chromium', channel: process.env.PLAYWRIGHT_CHANNEL ?? 'msedge' } },
    { name: 'firefox', use: { browserName: 'firefox', launchOptions: { executablePath: process.env.FIREFOX_PATH } } },
    { name: 'webkit', use: { browserName: 'webkit', launchOptions: { executablePath: process.env.WEBKIT_PATH } } },
  ],
  webServer: { command: 'pnpm build && pnpm preview', url: 'http://localhost:4311', reuseExistingServer: true, timeout: 180_000 },
});
