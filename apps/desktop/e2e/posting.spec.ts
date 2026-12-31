import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { startFakePlatforms } from './fake-platforms';
import { bridge, createProject, launchApp, makeVideo, newUserDataDir, openProject, startExport } from './support';

/** The real app with the real server of ClipAide on this computer. TikTok, YouTube and Instagram are made up, so nothing is posted. */
const PORT = 8792;
const SERVER = `http://127.0.0.1:${PORT}`;
const OWNER = { authorization: 'Bearer owner-token-for-tests-0123456789-abc' };
let server: ChildProcess;
let fake: Awaited<ReturnType<typeof startFakePlatforms>>;
let userData = '';
let app: ElectronApplication;
let page: Page;

test.beforeAll(async () => {
  test.setTimeout(120_000);
  fake = await startFakePlatforms();
  server = spawn('npx tsx scripts/dev.ts', { cwd: resolve(__dirname, '../../ai-server'), shell: true, stdio: 'inherit', env: { ...process.env, PORT: String(PORT), DB_FILE: ':memory:', FAKE_PLATFORMS: fake.origin } });
  await expect.poll(() => fetch(`${SERVER}/health`).then((response) => response.ok, () => false), { timeout: 90_000 }).toBe(true);
});
test.afterAll(async () => {
  await app?.close();
  if (process.platform === 'win32') spawnSync(`taskkill /pid ${server.pid} /t /f`, { shell: true });
  else server.kill();
  fake.close();
  await rm(userData, { recursive: true, force: true });
});

async function ownerAsks<T>(path: string, body: object): Promise<T> {
  const response = await fetch(`${SERVER}${path}`, { method: 'POST', headers: OWNER, body: JSON.stringify(body) });
  expect(response.status).toBe(200);
  return (await response.json()) as T;
}
const shot = async (name: string) => {
  if (process.env.ACP_E2E_SHOTS) await page.screenshot({ path: join(process.env.ACP_E2E_SHOTS, `${name}.png`) });
};

test('an export is posted only after the user has chosen, confirmed and paid, and saving it stays free', async () => {
  test.setTimeout(300_000);
  userData = await newUserDataDir();
  ({ app, page } = await launchApp(userData, { env: { ACP_AI_SERVER_URL: SERVER, ACP_POSTING_TEST_SERVER: fake.origin } }));
  // The browser of the user, where the sign-in is accepted at once. Meta answers through our own server.
  await app.evaluate(({ shell }, address) => {
    const kept = globalThis as unknown as { opened: string[] };
    kept.opened = [];
    shell.openExternal = async (url: string) => {
      kept.opened.push(url);
      const { hostname, searchParams } = new URL(url);
      if (hostname === 'www.facebook.com') void fetch(`${address}/posting/return/instagram?code=good&state=${searchParams.get('state')}`);
      else if (searchParams.get('redirect_uri')) void fetch(`${searchParams.get('redirect_uri')}?code=good&state=${searchParams.get('state')}`);
    };
  }, SERVER);
  const { projectId, assets } = await createProject(app, page, 'Posting', [await makeVideo(join(userData, 'clip.mp4'), 4)]);
  await bridge(page, 'addLocalClip', projectId, { assetId: assets[0]!.id, trackKind: 'VIDEO' });
  await openProject(page, 'Posting');
  let exporting = await startExport(page);
  await expect(exporting.getByRole('button', { name: 'Save MP4' })).toBeVisible({ timeout: 90_000 });
  // Without a plan nothing of it is shown, and the file can be saved.
  await expect(exporting.getByRole('button', { name: 'Post it' })).toHaveCount(0);

  const { licence, key } = await ownerAsks<{ licence: string; key: string }>('/owner/licences', { email: 'ada@example.test', days: 30 });
  await page.evaluate((value) => (window as unknown as { acp: { licence: { setKey(key: string): Promise<unknown> } } }).acp.licence.setKey(value), key);
  await openProject(page, 'Posting');
  exporting = await startExport(page);
  await exporting.getByRole('button', { name: 'Post it' }).click({ timeout: 90_000 });
  let dialog = page.getByRole('dialog', { name: 'Post it' });
  await expect(dialog.getByText(/paid extra that is not part of your plan/)).toBeVisible();
  await expect(dialog.getByRole('button', { name: /^Connect/ })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Close' }).click();

  await ownerAsks('/owner/posting', { licence, on: true });
  await openProject(page, 'Posting');
  exporting = await startExport(page);
  await exporting.getByRole('button', { name: 'Post it' }).click({ timeout: 90_000 });
  dialog = page.getByRole('dialog', { name: 'Post it' });
  await dialog.getByRole('button', { name: 'Connect TikTok' }).click();
  await expect(dialog.getByText('Posting as Test Maker (@test.maker)')).toBeVisible();
  expect((await readFile(join(userData, 'posting.bin'))).includes('tiktok-access')).toBe(false);

  // Nothing is chosen in advance, and what the account does not allow cannot be chosen.
  const post = dialog.getByRole('button', { name: 'Post to TikTok' });
  await expect(post).toBeDisabled();
  await expect(dialog.getByLabel('Who can see it')).toHaveValue('');
  for (const name of ['Comment', 'Duet']) await expect(dialog.getByRole('checkbox', { name })).not.toBeChecked();
  await expect(dialog.getByRole('checkbox', { name: /Stitch/ })).toBeDisabled();
  await dialog.getByLabel('Caption').fill('Made on this computer');
  await dialog.getByLabel('Who can see it').selectOption({ label: 'Everyone' });
  await dialog.getByRole('checkbox', { name: 'Comment' }).check();
  await dialog.getByRole('checkbox', { name: /promotes a brand/ }).check();
  await expect(post).toBeDisabled();
  await dialog.getByRole('checkbox', { name: /Branded content/ }).check();
  await expect(dialog.getByText(/Branded Content Policy and Music Usage Confirmation/)).toBeVisible();
  await shot('posting-tiktok');
  expect(fake.calls.some((call) => call.at.endsWith('video/init/'))).toBe(false);
  await post.click();
  let sent = page.getByRole('dialog', { name: 'Post to TikTok' });
  await expect(sent.getByText(/Posted to TikTok/)).toBeVisible({ timeout: 30_000 });
  await shot('posting-done');
  await sent.getByRole('button', { name: 'Open the post' }).click();
  expect(await app.evaluate(() => (globalThis as unknown as { opened: string[] }).opened.at(-1))).toBe('https://www.tiktok.com/@test.maker/video/7012345678901234567');
  expect(JSON.parse(fake.calls.find((call) => call.at.endsWith('video/init/'))!.body)).toMatchObject({ post_info: { title: 'Made on this computer', privacy_level: 'PUBLIC_TO_EVERYONE', disable_comment: false, disable_duet: true, brand_content_toggle: true } });
  // What arrived is a playable MP4 file.
  expect(fake.files.tiktok!.subarray(4, 8).toString()).toBe('ftyp');

  await sent.getByRole('button', { name: 'Post somewhere else' }).click();
  dialog = page.getByRole('dialog', { name: 'Post it' });
  await dialog.getByRole('button', { name: /^YouTube/ }).click();
  await dialog.getByRole('button', { name: 'Connect YouTube' }).click();
  await expect(dialog.getByText('Posting as Test Channel')).toBeVisible();
  await dialog.getByLabel('Title').fill('My first video');
  await dialog.getByLabel('Who can see it').selectOption({ label: 'Only you' });
  await expect(dialog.getByRole('button', { name: 'Post to YouTube' })).toBeDisabled();
  await dialog.getByRole('radio', { name: /No, it is not/ }).check();
  await shot('posting-youtube');
  await dialog.getByRole('button', { name: 'Post to YouTube' }).click();
  sent = page.getByRole('dialog', { name: 'Post to YouTube' });
  await expect(sent.getByText(/Posted to YouTube/)).toBeVisible({ timeout: 30_000 });
  expect(fake.files.youtube!.equals(fake.files.tiktok!)).toBe(true);

  await sent.getByRole('button', { name: 'Post somewhere else' }).click();
  await dialog.getByRole('button', { name: /^Instagram/ }).click();
  await dialog.getByRole('button', { name: 'Connect Instagram' }).click();
  await expect(dialog.getByText('Posting as @test.maker')).toBeVisible();
  await shot('posting-instagram');
  await dialog.getByRole('button', { name: 'Post to Instagram' }).click();
  sent = page.getByRole('dialog', { name: 'Post to Instagram' });
  await expect(sent.getByText(/Posted to Instagram/)).toBeVisible({ timeout: 30_000 });
  await sent.getByRole('button', { name: 'Post somewhere else' }).click();

  await dialog.getByRole('button', { name: /^TikTok/ }).click();
  await dialog.getByRole('button', { name: 'Disconnect' }).click();
  await expect(dialog.getByRole('button', { name: 'Connect TikTok' })).toBeVisible();
  expect(fake.calls.some((call) => call.at === 'POST open.tiktokapis.com/v2/oauth/revoke/')).toBe(true);
});
