import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { callBridge, launchApp, newUserDataDir } from './support';

/**
 * The real app against the real AI server on this computer. The provider and Paystack are made up, so nothing is sent,
 * charged or answered by AI.
 */
const PORT = 8791;
const SERVER = `http://127.0.0.1:${PORT}`;
const OWNER = { authorization: 'Bearer owner-token-for-tests-0123456789-abc' };
const env = { ACP_AI_SERVER_URL: SERVER, ACP_AGENT_SCRIPTED_MODEL: '', ACP_AGENT_LOCAL_MODEL: '', AI_GATEWAY_API_KEY: '', VERCEL_OIDC_TOKEN: '', ACP_LOCAL_DIRECTOR_MODE: '', CI: '' };
let server: ChildProcess;
let userData = '';
let app: ElectronApplication;
let page: Page;

test.beforeAll(async () => {
  server = spawn('npx tsx scripts/dev.ts', { cwd: resolve(__dirname, '../../ai-server'), shell: true, stdio: 'inherit', env: { ...process.env, PORT: String(PORT), DB_FILE: ':memory:' } });
  await expect.poll(() => fetch(`${SERVER}/health`).then((response) => response.ok, () => false), { timeout: 60_000 }).toBe(true);
  userData = await newUserDataDir();
});
test.afterAll(async () => {
  await app?.close();
  if (process.platform === 'win32') spawnSync(`taskkill /pid ${server.pid} /t /f`, { shell: true });
  else server.kill();
  await rm(userData, { recursive: true, force: true });
});

async function buyKey(): Promise<string> {
  const started = await fetch(`${SERVER}/buy`, { method: 'POST', body: 'email=ada%40example.test', redirect: 'manual' });
  const cookie = started.headers.get('set-cookie')!.split(';')[0]!;
  const paid = await fetch(started.headers.get('location')!, { redirect: 'manual' });
  const html = await (await fetch(new URL(paid.headers.get('location')!, SERVER), { headers: { cookie } })).text();
  return /<code>(.+?)<\/code>/.exec(html)![1]!;
}

test('a bought key switches AI on, is stored encrypted, and nothing is locked when AI stops', async () => {
  ({ app, page } = await launchApp(userData, { env }));
  let dialog = page.getByRole('dialog', { name: 'AI and licence' });
  await page.getByRole('button', { name: 'AI and licence' }).click();
  await expect(dialog.getByText('You have no licence key in this app.')).toBeVisible();
  await dialog.getByLabel('Licence key').fill('CS-0000-0000-0000-0000-0000-0000-0000-0000');
  await dialog.getByRole('button', { name: 'Add key' }).click();
  await expect(dialog.getByRole('alert')).toContainText('not known');

  const key = await buyKey();
  await dialog.getByLabel('Licence key').fill(key);
  await dialog.getByRole('button', { name: 'Add key' }).click();
  await expect(dialog.getByText('Your plan is active until')).toBeVisible();
  await expect(dialog.getByText('$0 of $1.00')).toBeVisible();
  if (process.env.ACP_E2E_SHOTS) await page.screenshot({ path: join(process.env.ACP_E2E_SHOTS, 'licence.png') });
  expect((await readFile(join(userData, 'licence.bin'))).includes(key)).toBe(false);
  expect((await callBridge(page, 'getLocalDirectorStatus')).value).toMatchObject({ mode: 'vision', credentialsConfigured: true });

  await app.close();
  await fetch(`${SERVER}/owner/ai`, { method: 'POST', headers: OWNER, body: '{"on":false}' });
  ({ app, page } = await launchApp(userData, { env }));
  dialog = page.getByRole('dialog', { name: 'AI and licence' });
  await page.getByRole('button', { name: 'AI and licence' }).click();
  await expect(dialog.getByText('AI is switched off for everyone at the moment.')).toBeVisible();
  await expect(dialog.getByText(`Licence key ending in ${key.slice(-4)}`)).toBeVisible();
  expect((await callBridge(page, 'getLocalDirectorStatus')).value).toMatchObject({ problem: expect.stringContaining('switched off for everyone') as unknown });
  expect((await callBridge(page, 'createLocalProject', 'Still works')).error).toBeNull();
  await dialog.getByRole('button', { name: 'Remove key from this app' }).click();
  await expect(dialog.getByText('You have no licence key in this app.')).toBeVisible();
});
