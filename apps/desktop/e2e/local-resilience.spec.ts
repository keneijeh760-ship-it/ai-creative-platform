import { execFile } from 'node:child_process';
import { readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { type ElectronApplication, type Page, expect, test } from '@playwright/test';
import {
  allClips,
  at,
  bridge,
  chooseFiles,
  createProject,
  exportTimeline,
  launchApp,
  makeVideo,
  newUserDataDir,
  openProject,
  peakDb,
  probe,
  seconds,
} from './support';

/** What happens when things go wrong around an edit: quitting mid export, lost files, shorter replacements. */

const run = promisify(execFile);

let app: ElectronApplication;
let page: Page;
let dir: string;

test.beforeEach(async () => {
  dir = await newUserDataDir();
  ({ app, page } = await launchApp(dir));
});
test.afterEach(async () => {
  await app.close();
});

async function restart(): Promise<void> {
  await app.close();
  ({ app, page } = await launchApp(dir));
}

/** Only FFmpeg processes working on this test's own folder count; other suites may be running their own. */
async function ourEncoders(): Promise<number> {
  const folder = dir.split(/[\\/]/).pop()!;
  const { stdout } =
    process.platform === 'win32'
      ? await run('powershell', [
          '-NoProfile',
          '-Command',
          'Get-CimInstance Win32_Process -Filter "name=\'ffmpeg.exe\'" | ForEach-Object { $_.CommandLine }',
        ])
      : await run('ps', ['-axo', 'command']);
  return stdout.split('\n').filter((line) => line.includes('ffmpeg') && line.includes(folder)).length;
}

async function filesBelow(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true }).catch(() => []);
  return entries.filter((entry) => entry.isFile()).map((entry) => entry.name);
}

test('quitting during an export stops FFmpeg and leaves no output that looks finished', async () => {
  test.setTimeout(120_000);
  const { projectId, assets } = await createProject(app, page, 'Quit', [
    await makeVideo(join(dir, 'long.mp4'), 240),
  ]);
  await bridge(page, 'addLocalClip', projectId, { assetId: assets[0]!.id, trackKind: 'VIDEO' });
  const content = await bridge(page, 'getLocalProjectContent', projectId);
  expect(
    (await bridge(page, 'renderLocalComposition', projectId, content.revision, content.composition)).status,
  ).toBe('RUNNING');
  await expect.poll(ourEncoders, { timeout: 20_000 }).toBeGreaterThan(0);

  await app.close();
  await expect.poll(ourEncoders, { timeout: 10_000 }).toBe(0);
  const renders = join(dir, 'local-media-cache', 'renders');
  expect(await filesBelow(renders)).not.toContain('composition.mp4');

  ({ app, page } = await launchApp(dir));
  await openProject(page, 'Quit');
  expect(allClips(await bridge(page, 'getLocalProjectContent', projectId))).toHaveLength(1);
  expect(await filesBelow(renders)).toEqual([]);
});

test('a project whose content.json is gone is rebuilt from its journal', async () => {
  const { projectId, assets } = await createProject(app, page, 'Rebuild', [
    await makeVideo(join(dir, 'clip.mp4'), 4),
  ]);
  const { clipId } = await bridge(page, 'addLocalClip', projectId, {
    assetId: assets[0]!.id,
    trackKind: 'VIDEO',
  });
  await bridge(page, 'moveLocalClip', projectId, { clipId, start: at(1.5) });
  const before = await bridge(page, 'getLocalProjectContent', projectId);
  await app.close();
  await rm(join(dir, 'Projects', projectId, 'content.json'));

  ({ app, page } = await launchApp(dir));
  const restored = await bridge(page, 'getLocalProjectContent', projectId);
  expect(restored.composition).toEqual(before.composition);
  expect(restored.assets).toEqual(before.assets);
  await bridge(page, 'undoLocalEdit', projectId);
  expect(seconds(allClips(await bridge(page, 'getLocalProjectContent', projectId))[0]!.start)).toBe(0);
});

test('undo still works after media is relinked to a shorter file', async () => {
  const { projectId, assets } = await createProject(app, page, 'Shorter', [
    await makeVideo(join(dir, 'clip.mp4'), 6),
  ]);
  const assetId = assets[0]!.id;
  const { clipId } = await bridge(page, 'addLocalClip', projectId, { assetId, trackKind: 'VIDEO' });
  await bridge(page, 'trimLocalClip', projectId, { clipId, duration: at(1) });

  await chooseFiles(app, [await makeVideo(join(dir, 'short.mp4'), 2, 880)]);
  await rm(join(dir, 'clip.mp4'));
  expect((await bridge(page, 'relinkLocalProjectMedia', projectId, assetId)).status).toBe(
    'needs_confirmation',
  );
  await bridge(page, 'confirmLocalProjectRelink', projectId, assetId, true);

  // Undoing the trim brings back a 6 s clip on a 2 s source. The edit must return, and the project must stay usable.
  const undone = await bridge(page, 'undoLocalEdit', projectId);
  expect(seconds(allClips(undone)[0]!.duration)).toBeCloseTo(6, 1);
  await bridge(page, 'redoLocalEdit', projectId);
  await restart();
  expect(seconds(allClips(await bridge(page, 'getLocalProjectContent', projectId))[0]!.duration)).toBe(1);
  await openProject(page, 'Shorter');
  await expect(
    page.getByRole('region', { name: 'Timeline', exact: true }).locator('.timeline-clip'),
  ).toHaveCount(1);
});

test('a J-cut leads with sound and does not play the clip twice', async () => {
  test.setTimeout(150_000);
  const { projectId, assets } = await createProject(app, page, 'J-cut', [
    await makeVideo(join(dir, 'first.mp4'), 3, null),
    await makeVideo(join(dir, 'talk.mp4'), 5),
  ]);
  const id = (name: string) => assets.find((asset) => asset.fileName === name)!.id;
  await bridge(page, 'addLocalClip', projectId, {
    assetId: id('first.mp4'),
    trackKind: 'VIDEO',
    start: at(0),
  });
  const { clipId } = await bridge(page, 'addLocalClip', projectId, {
    assetId: id('talk.mp4'),
    trackKind: 'VIDEO',
    start: at(3),
    inPoint: at(1),
    outPoint: at(4),
    duration: at(3),
  });
  const plain = join(dir, 'plain.mp4');
  await exportTimeline(app, page, projectId, plain);
  const { revision } = await bridge(page, 'getLocalProjectContent', projectId);
  await bridge(page, 'applyLocalEditBatch', projectId, {
    baseRevision: revision,
    actions: [{ type: 'SetJCut', clipId, lead: at(0.5) }],
  });
  const cut = join(dir, 'jcut.mp4');
  await exportTimeline(app, page, projectId, cut);

  expect((await probe(cut)).duration).toBeCloseTo((await probe(plain)).duration, 0);
  expect(await peakDb(plain, 2.6, 0.3)).toBeLessThan(-60);
  expect(await peakDb(cut, 2.6, 0.3)).toBeGreaterThan(-40);
  // The same tone played twice in phase would be 6 dB louder.
  expect(Math.abs((await peakDb(cut, 4, 1)) - (await peakDb(plain, 4, 1)))).toBeLessThan(2);
});
