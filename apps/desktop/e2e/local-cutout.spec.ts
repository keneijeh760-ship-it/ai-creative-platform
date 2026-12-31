import { join } from 'node:path';
import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { allClips, bridge, createProject, ffmpeg, launchApp, newUserDataDir, openProject, programMonitor } from './support';

const SHOTS = process.env.ACP_E2E_SHOTS;
let app: ElectronApplication;
let page: Page;
/** What the page asked for outside of the app, and what the security rules refused. */
let outside: string[];
let refused: string[];

async function open(dir: string): Promise<void> {
  ({ app, page } = await launchApp(dir));
  app.context().on('request', (request) => {
    if (/^(https?|wss?):/.test(request.url()) && !/^http:\/\/localhost:4000\//.test(request.url())) outside.push(request.url());
  });
  app.context().on('console', (message) => {
    if (/content security policy/i.test(message.text())) refused.push(message.text());
  });
}
test.beforeEach(() => {
  outside = [];
  refused = [];
});
test.afterEach(async () => {
  await app.close();
});

test('the person finder runs under the rules of the app, and says when nobody is there', async () => {
  const dir = await newUserDataDir();
  await open(dir);
  const video = join(dir, 'wall.mp4');
  await ffmpeg('-f', 'lavfi', '-i', 'color=0x4070a0:size=640x360:rate=30:duration=0.4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', video);
  const { projectId, assets } = await createProject(app, page, 'Wall', [video]);
  await bridge(page, 'addLocalClip', projectId, { assetId: assets[0]!.id, trackKind: 'VIDEO' });
  await openProject(page, 'Wall');
  await page.locator('.timeline-clip').first().click();
  await page.getByRole('button', { name: 'Remove the background' }).click();
  await expect(page.getByText('No person was found in this clip, so nothing was changed.')).toBeVisible({ timeout: 120_000 });
  expect(await bridge(page, 'listLocalMedia', projectId)).toHaveLength(1);
  expect(outside).toEqual([]);
  expect(refused).toEqual([]);
});

test('text goes behind a person, in one undo step, and is still there after a restart', async () => {
  const clip = process.env.ACP_PERSON_CLIP;
  test.skip(!clip, 'Set ACP_PERSON_CLIP to a video of a person');
  test.setTimeout(600_000);
  const dir = await newUserDataDir();
  await open(dir);
  const { projectId, assets } = await createProject(app, page, 'Person', [clip!]);
  await bridge(page, 'addLocalClip', projectId, { assetId: assets[0]!.id, trackKind: 'VIDEO' });
  await openProject(page, 'Person');
  await page.locator('.timeline-clip').first().click();

  // Stopping leaves nothing behind.
  await page.getByRole('button', { name: 'Put text behind the person' }).click();
  await expect(page.getByText(/Cutting out the person, [1-9]/)).toBeVisible({ timeout: 120_000 });
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  expect(await bridge(page, 'listLocalMedia', projectId)).toHaveLength(1);

  const begun = Date.now();
  await page.getByRole('button', { name: 'Put text behind the person' }).click();
  await expect(page.getByText(/^Done\. The person is now also on a track above/)).toBeVisible({ timeout: 480_000 });
  console.log(`cut out in ${((Date.now() - begun) / 1000).toFixed(1)} s`);
  const clips = async () => allClips(await bridge(page, 'getLocalProjectContent', projectId));
  const cutouts = async () => (await clips()).filter((item) => item.effects?.cutout).length;
  expect(await cutouts()).toBe(1);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(cutouts).toBe(0);
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect.poll(cutouts).toBe(1);

  const { revision } = await bridge(page, 'getLocalProjectContent', projectId);
  await bridge(page, 'setLocalVisuals', projectId, {
    baseRevision: revision,
    titles: [{ id: crypto.randomUUID(), text: 'BEHIND', behind: true, startSeconds: 0, durationSeconds: 2, style: { color: '#ffee00' } }],
  });
  await app.close();
  await open(dir);
  await openProject(page, 'Person');
  expect(await cutouts()).toBe(1);
  await expect(page.locator('.ed-text-behind')).toBeVisible();
  await page.waitForTimeout(2000);
  if (SHOTS) await programMonitor(page).screenshot({ path: join(SHOTS, 'behind.png') });
  expect(outside).toEqual([]);
  expect(refused).toEqual([]);
});
