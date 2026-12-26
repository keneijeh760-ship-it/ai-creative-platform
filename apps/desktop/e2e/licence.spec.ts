import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { bridge, callBridge, createProject, launchApp, makeVideo, newUserDataDir, openProject } from './support';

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

async function startServer(limits: Record<string, string>): Promise<void> {
  server = spawn('npx tsx scripts/dev.ts', { cwd: resolve(__dirname, '../../ai-server'), shell: true, stdio: 'inherit', env: { ...process.env, PORT: String(PORT), DB_FILE: ':memory:', ...limits } });
  await expect.poll(() => fetch(`${SERVER}/health`).then((response) => response.ok, () => false), { timeout: 60_000 }).toBe(true);
}
test.beforeEach(async () => {
  userData = await newUserDataDir();
});
test.afterEach(async () => {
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
  await startServer({});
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
  await expect(dialog).not.toContainText('$');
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

test('when the AI is used up a pop-up offers to wait or to buy, and bought credits open the way', async () => {
  await startServer({ USER_DAY_USD: '0' });
  const key = await buyKey();
  ({ app, page } = await launchApp(userData, { env }));
  await app.evaluate(({ shell }) => {
    shell.openExternal = async (url: string) => {
      (globalThis as unknown as { opened: string }).opened = url;
    };
  });
  expect((await page.evaluate((value) => (window as unknown as { acp: { licence: { setKey(key: string): Promise<{ limit: unknown }> } } }).acp.licence.setKey(value), key)).limit).toMatchObject({ kind: 'day' });
  const { projectId, assets } = await createProject(app, page, 'Limit', [await makeVideo(join(userData, 'clip.mp4'), 4)]);
  await bridge(page, 'addLocalClip', projectId, { assetId: assets[0]!.id, trackKind: 'VIDEO' });
  await openProject(page, 'Limit');
  const panel = page.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByRole('textbox').fill('Make it livelier');
  await panel.getByRole('button', { name: 'Send', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'You have used your AI for today' });
  await expect(dialog.getByText(/It starts again (today|tomorrow) at /)).toBeVisible();
  await expect(dialog.getByText(/₦2,500 gives you as much AI as one month of your plan/)).toBeVisible();
  if (process.env.ACP_E2E_SHOTS) await page.screenshot({ path: join(process.env.ACP_E2E_SHOTS, 'limit.png') });
  await dialog.getByRole('button', { name: 'Wait' }).click();
  await expect(panel.getByRole('textbox')).toHaveValue('Make it livelier');
  await panel.getByRole('button', { name: 'Send', exact: true }).click();
  await dialog.getByRole('button', { name: 'Buy more credits' }).click();
  await expect(dialog.getByText(/Finish the payment in your browser/)).toBeVisible();
  expect((await fetch(await app.evaluate(() => (globalThis as unknown as { opened: string }).opened))).ok).toBe(true);
  await page.getByRole('dialog', { name: 'Your credits are added' }).getByRole('button', { name: 'Go on' }).click({ timeout: 20_000 });
  await panel.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(panel.getByRole('textbox')).toHaveValue('');
});
