import { join } from 'node:path';
import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { allClips, bridge, createProject, launchApp, makeVideo, newUserDataDir, openMicrophones, openProject, speak } from './support';

/** Voice through the real interface. The voice of Windows speaks and whisper.cpp listens; only the microphone itself is replaced. */

let app: ElectronApplication;
let page: Page;

test.afterEach(async () => {
  await app.close();
});

async function editor(env: Record<string, string> = {}, args: string[] = []): Promise<{ projectId: string; dir: string }> {
  const dir = await newUserDataDir();
  ({ app, page } = await launchApp(dir, { env: { ACP_LOCAL_DIRECTOR_MODE: 'mock', ...env }, args }));
  const { projectId, assets } = await createProject(app, page, 'Voice', [await makeVideo(join(dir, 'clip.mp4'), 6)]);
  await bridge(page, 'addLocalClip', projectId, { assetId: assets[0]!.id, trackKind: 'VIDEO' });
  await openProject(page, 'Voice');
  return { projectId, dir };
}
const clips = async (projectId: string) => allClips(await bridge(page, 'getLocalProjectContent', projectId)).length;
const assistant = () => page.getByRole('region', { name: 'Assistant', exact: true });

test('a spoken request is sent, applied and undone without the keyboard, and then the microphone closes', async () => {
  test.skip(!process.env.WHISPER_MODEL, 'Set WHISPER_PATH and WHISPER_MODEL.');
  test.setTimeout(180_000);
  const { projectId, dir } = await editor();
  await speak(page, dir, ['Keep from one second to three seconds.', 'Apply it.', 'Undo that.']);
  const before = JSON.stringify(allClips(await bridge(page, 'getLocalProjectContent', projectId)));
  await assistant().getByRole('button', { name: 'Talk to the assistant' }).click();
  await expect(assistant().getByText('Listening', { exact: true })).toBeVisible();
  await expect(assistant().getByText(/Sending in \d/)).toBeVisible({ timeout: 40_000 });
  await expect(assistant().getByText('Listening. Say "apply" or "no"')).toBeVisible({ timeout: 40_000 });
  await expect(assistant().getByText(/^Keep from /)).toBeVisible();
  expect(JSON.stringify(allClips(await bridge(page, 'getLocalProjectContent', projectId)))).toBe(before);
  await expect(assistant().getByText('Applied to the timeline')).toBeVisible({ timeout: 40_000 });
  expect(JSON.stringify(allClips(await bridge(page, 'getLocalProjectContent', projectId)))).not.toBe(before);
  await expect(assistant().getByText('Applied, then undone.')).toBeVisible({ timeout: 40_000 });
  await expect(assistant().getByRole('button', { name: 'Talk to the assistant' })).toBeVisible({ timeout: 40_000 });
  expect(await openMicrophones(page)).toBe(0);
});

test('Cancel stops a phrase that was misheard, and ending voice mode closes the microphone at once', async () => {
  test.skip(!process.env.WHISPER_MODEL, 'Set WHISPER_PATH and WHISPER_MODEL.');
  test.setTimeout(120_000);
  const { projectId, dir } = await editor();
  await speak(page, dir, ['Split the clip at the playhead.']);
  await assistant().getByRole('button', { name: 'Talk to the assistant' }).click();
  await expect(assistant().getByText(/Sending in \d/)).toBeVisible({ timeout: 40_000 });
  await assistant().getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.waitForTimeout(3500);
  await expect(assistant().getByRole('textbox')).toHaveValue('');
  expect(await clips(projectId)).toBe(1);
  await assistant().getByRole('button', { name: 'Talk to the assistant' }).click();
  await expect.poll(() => openMicrophones(page)).toBe(1);
  await assistant().getByRole('button', { name: 'End voice mode' }).click();
  expect(await openMicrophones(page)).toBe(0);
});

test('the app may open a real microphone, and without speech files it offers the set-up', async () => {
  await editor({ WHISPER_MODEL: '', WHISPER_PATH: '' }, ['--use-fake-device-for-media-stream']);
  expect(await page.evaluate(async () => (await navigator.mediaDevices.getUserMedia({ audio: true })).getAudioTracks().map((track) => (track.stop(), track.kind)))).toEqual(['audio']);
  await assistant().getByRole('button', { name: 'Talk to the assistant' }).click();
  await expect(page.getByRole('dialog', { name: 'Set up speech recognition' })).toBeVisible();
});
