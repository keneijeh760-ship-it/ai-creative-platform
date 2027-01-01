import { copyFile, readdir, readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import type { DesktopBridge } from '../src/shared/bridge';
import { allClips, bridge, createProject, exportTimeline, ffmpeg, launchApp, makeVideo, newUserDataDir, openProject } from './support';

/** Captions through the real interface. The second test really listens, so it needs whisper.cpp and a folder of spoken clips. */

let app: ElectronApplication;
let page: Page;

test.afterEach(async () => {
  await app?.close();
});

const panel = () => page.getByRole('region', { name: 'Captions', exact: true });
const text = (n: number) => panel().getByRole('textbox', { name: `Text of caption ${n}`, exact: true });

async function saveSrt(target: string): Promise<string> {
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = (async () => ({ canceled: false, filePath })) as typeof dialog.showSaveDialog;
  }, target);
  await panel().getByRole('button', { name: 'Save SRT file' }).click();
  await expect(panel().getByText('Caption file saved.')).toBeVisible();
  return readFile(target, 'utf8');
}

test('without speech recognition the panel says so, and captions can still be corrected', async () => {
  const dir = await newUserDataDir();
  ({ app, page } = await launchApp(dir, { env: { WHISPER_MODEL: '', WHISPER_PATH: '' } }));
  const { projectId, assets } = await createProject(app, page, 'Words', [await makeVideo(join(dir, 'clip.mp4'), 4)]);
  const { clipId, revision } = await bridge(page, 'addLocalClip', projectId, { assetId: assets[0]!.id, trackKind: 'VIDEO' });
  await openProject(page, 'Words');
  await page.getByRole('button', { name: 'Captions', exact: true }).click();
  await expect(panel().getByText(/Speech recognition is not set up on this computer/)).toBeVisible();
  await expect(panel().getByRole('button', { name: 'Make captions' })).toHaveCount(0);

  await page.evaluate(
    ([project, clip, baseRevision]) =>
      (window as unknown as { acp: DesktopBridge }).acp.captions.set(project, {
        baseRevision,
        clips: [{ clipId: clip, captions: { preset: 'hormozi_pop', cues: [{ startSeconds: 0, endSeconds: 2, text: 'Helo there' }, { startSeconds: 2, endSeconds: 4, text: 'friends' }] } }],
      }),
    [projectId, clipId, revision] as const,
  );
  await openProject(page, 'Words');
  await page.getByRole('button', { name: 'Captions', exact: true }).click();
  await text(1).fill('Hello there');
  await panel().getByRole('button', { name: 'Join caption 1 with the next' }).click();
  await expect(text(1)).toHaveValue('Hello there friends');
  await panel().getByLabel('Style', { exact: true }).selectOption('Small and plain');
  await expect.poll(async () => allClips(await bridge(page, 'getLocalProjectContent', projectId))[0]!.effects?.captions?.preset).toBe('clean_lower');
  // A typed name with another extension never replaces a video.
  await saveSrt(join(dir, 'clip.mp4'));
  expect(await readFile(join(dir, 'clip.mp4.srt'), 'utf8')).toContain('Hello there friends');
  expect(await saveSrt(join(dir, 'words.srt'))).toBe('1\r\n00:00:00,000 --> 00:00:04,000\r\nHello there friends\r\n');
});

const spoken = process.env.ACP_E2E_SPOKEN_CLIPS;

test('makes captions from real speech, with cancel, one undo step, an SRT file and burned-in text', async () => {
  test.skip(!spoken || !process.env.WHISPER_MODEL, 'Set WHISPER_PATH, WHISPER_MODEL and ACP_E2E_SPOKEN_CLIPS.');
  test.setTimeout(600_000);
  const dir = await newUserDataDir();
  const files = await Promise.all(
    (await readdir(spoken!)).filter((name) => name.endsWith('.mp4')).sort().slice(0, 3).map(async (name) => {
      const copy = join(dir, basename(name));
      await copyFile(join(spoken!, name), copy);
      return copy;
    }),
  );
  ({ app, page } = await launchApp(dir));
  const { projectId, assets } = await createProject(app, page, 'Spoken', files);
  for (const file of files) await bridge(page, 'addLocalClip', projectId, { assetId: assets.find((asset) => asset.fileName === basename(file))!.id, trackKind: 'VIDEO' });
  await openProject(page, 'Spoken');
  const { undoCount, revision } = await bridge(page, 'getLocalProjectHistory', projectId);
  await page.getByRole('button', { name: 'Captions', exact: true }).click();
  const make = panel().getByRole('button', { name: 'Make captions' });

  await make.click();
  await expect(panel().getByRole('progressbar', { name: 'Making captions' })).toBeVisible();
  await expect(panel().getByText(/^Listening to /)).toBeVisible();
  await panel().getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(panel().getByText('Cancelled. Nothing was changed.')).toBeVisible();
  expect((await bridge(page, 'getLocalProjectHistory', projectId)).revision).toBe(revision);

  await make.click();
  await expect(panel().getByText(/^Added \d+ captions? to \d+ clips?\./)).toBeVisible({ timeout: 300_000 });
  expect((await bridge(page, 'getLocalProjectHistory', projectId)).undoCount).toBe(undoCount + 1);
  const srt = await saveSrt(join(dir, 'spoken.srt'));
  // Every word that was heard is in the file: first words after a silence once went missing.
  const transcripts = (await readdir(dir, { recursive: true })).filter((name) => /transcripts[\\/][^\\/]+\.json$/.test(name));
  expect(transcripts).toHaveLength(files.length);
  const heard = (await Promise.all(transcripts.map(async (name) => (JSON.parse(await readFile(join(dir, name), 'utf8')) as { text: string }[]).map((word) => word.text)))).flat().filter((word) => !/^(u+[hm]+|e+r+m*|h+m+|m{2,})[.,?!]*$/i.test(word));
  const written = srt.split('\r\n').filter((line) => line && !/^\d+$/.test(line) && !line.includes('-->')).join(' ').split(' ');
  expect(written.sort()).toEqual(heard.sort());
  const starts = [...srt.matchAll(/(\d+):(\d+):(\d+),(\d+) -->/g)].map(([, h, m, s, ms]) => Number(h) * 3600 + Number(m) * 60 + Number(s) + Number(ms) / 1000);
  expect(starts.length).toBeGreaterThan(3);
  expect(starts).toEqual([...starts].sort((a, b) => a - b));

  await panel().getByRole('button', { name: /^Go to caption 1,/ }).click();
  await expect(page.locator('.ed-caption')).toHaveText(await text(1).inputValue());
  if (process.env.ACP_E2E_SHOTS) await page.screenshot({ path: join(process.env.ACP_E2E_SHOTS, 'captions-panel.png') });
  const video = join(dir, 'spoken.mp4');
  await exportTimeline(app, page, projectId, video);
  if (process.env.ACP_E2E_SHOTS) await ffmpeg('-ss', String(starts[0]! + 0.1), '-i', video, '-frames:v', '1', join(process.env.ACP_E2E_SHOTS, 'captions-export.png'));

  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(panel().getByText('No captions yet')).toBeVisible();
});
