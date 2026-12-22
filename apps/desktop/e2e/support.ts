import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { type ElectronApplication, type Page, _electron as electron, expect } from '@playwright/test';

export const API_URL = process.env.ACP_API_URL ?? 'http://localhost:4000';
export const MAILPIT_URL = process.env.ACP_MAILPIT_URL ?? 'http://localhost:18025';

export async function newUserDataDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'acp-e2e-'));
}

export async function launchApp(userDataDir: string): Promise<{ app: ElectronApplication; page: Page }> {
  const app = await electron.launch({
    args: [resolve(__dirname, '..')],
    env: { ...process.env, ACP_USER_DATA_DIR: userDataDir, ACP_API_URL: API_URL, ACP_RENDERER_URL: '' },
  });
  const page = await app.firstWindow();
  return { app, page };
}

export async function assertServicesUp(): Promise<void> {
  const res = await fetch(`${API_URL}/health`).catch(() => null);
  if (!res?.ok) throw new Error(`API is not reachable at ${API_URL}. Start it with "pnpm dev:api" before running E2E tests.`);
}

export function uniqueEmail(): string {
  return `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.test`;
}

/** Finds the verification email in Mailpit and opens the link, as the user would from their inbox. */
export async function verifyEmailViaMailpit(email: string): Promise<void> {
  await expect
    .poll(async () => {
      const res = await fetch(`${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`);
      const body = (await res.json()) as { messages?: { ID: string }[] };
      return body.messages?.[0]?.ID ?? null;
    }, { timeout: 30_000 })
    .not.toBeNull();
  const search = (await (await fetch(`${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json()) as { messages: { ID: string }[] };
  const message = (await (await fetch(`${MAILPIT_URL}/api/v1/message/${search.messages[0]!.ID}`)).json()) as { Text: string };
  const link = /https?:\/\/\S+verify-email\?token=[\w-]+/.exec(message.Text)?.[0];
  if (!link) throw new Error('Verification link not found in email');
  const res = await fetch(link);
  expect(await res.text()).toContain('Email verified');
}

export async function openSignIn(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { name: /^(Local projects|Sign in)$/ })).toBeVisible();
  if (await page.getByRole('heading', { name: 'Local projects', exact: true }).isVisible()) {
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  }
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
}

export async function register(page: Page, email: string, name = 'E2E Tester'): Promise<void> {
  await openSignIn(page);
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('correct horse battery staple');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Projects', exact: true })).toBeVisible();
}
