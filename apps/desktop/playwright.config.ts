import { defineConfig } from '@playwright/test';

/**
 * Electron end-to-end tests. They drive the built app (`pnpm --filter @acp/desktop build`) against locally running
 * services: API on :4000, control-plane worker, Python AI worker, and the Docker services (Postgres, Temporal,
 * object storage, Mailpit). See README "End-to-end tests".
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 180_000,
  expect: { timeout: 20_000 },
  workers: 1,
  fullyParallel: false,
  reporter: [['list']],
  use: { trace: 'retain-on-failure', screenshot: 'only-on-failure' },
});
