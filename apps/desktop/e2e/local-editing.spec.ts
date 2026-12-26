import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { type ElectronApplication, type Page, expect, test } from '@playwright/test';
import type { TimelineEditAction } from '@acp/contracts';
import {
  allClips,
  at,
  bridge,
  callBridge,
  chooseFiles,
  createProject,
  exportTimeline,
  launchApp,
  makeStill,
  makeTone,
  makeVideo,
  newUserDataDir,
  openProject,
  peakDb,
  probe,
  seconds,
} from './support';

/** Local editor behaviour below the UI: every call goes through window.acp into the main process and the disk. */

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

const savedContent = (projectId: string) =>
  readFile(join(dir, 'Projects', projectId, 'content.json'), 'utf8');

test('imports video, audio and image files with the right kind and metadata', async () => {
  const files = await Promise.all([
    makeVideo(join(dir, 'clip.mp4'), 2),
    makeVideo(join(dir, 'clip.mov'), 2),
    makeTone(join(dir, 'tone.wav'), 3),
    makeTone(join(dir, 'tone.mp3'), 3),
    makeStill(join(dir, 'still.png')),
    makeStill(join(dir, 'still.jpg')),
  ]);
  const { projectId, assets } = await createProject(app, page, 'Mixed media', files);
  expect(Object.fromEntries(assets.map((asset) => [asset.fileName, asset.kind]))).toEqual({
    'clip.mp4': 'VIDEO',
    'clip.mov': 'VIDEO',
    'tone.wav': 'AUDIO',
    'tone.mp3': 'AUDIO',
    'still.png': 'IMAGE',
    'still.jpg': 'IMAGE',
  });
  const video = assets.find((asset) => asset.fileName === 'clip.mp4')!;
  expect(video).toMatchObject({ width: 640, height: 360, bindingStatus: 'available', codec: 'h264' });
  expect(video.durationSeconds).toBeCloseTo(2, 1);
  expect(JSON.stringify(assets)).not.toContain('absolutePath');
  expect(JSON.stringify(assets)).not.toContain(dir.split('\\').pop());

  await openProject(page, 'Mixed media');
  for (const file of ['clip.mp4', 'clip.mov', 'tone.wav', 'tone.mp3', 'still.png', 'still.jpg']) {
    await expect(
      page.getByRole('region', { name: 'Media', exact: true }).getByText(file, { exact: true }).first(),
    ).toBeVisible();
  }
  expect((await bridge(page, 'getLocalProjectContent', projectId)).assets).toHaveLength(6);
});

test('a file that is not media is rejected with a readable message', async () => {
  const fake = join(dir, 'notes.mp4');
  await writeFile(fake, 'this is not a video');
  const { projectId } = await bridge(page, 'createLocalProject', 'Bad import');
  await chooseFiles(app, [fake]);
  const result = await callBridge(page, 'importLocalProjectMedia', projectId);
  expect(result.error).toBeTruthy();
  expect(result.error).not.toContain('Error invoking remote method');
  expect(result.error).not.toContain(dir);
  expect(result.error).not.toMatch(/ffmpeg is not (available|installed)/i);
});

test('media is served with byte ranges', async () => {
  const { assets } = await createProject(app, page, 'Ranges', [await makeVideo(join(dir, 'clip.mp4'), 2)]);
  const request = (range: string | null) =>
    app.evaluate(
      async ({ net }, [url, header]) => {
        const res = await net.fetch(url!, header ? { headers: { Range: header } } : {});
        const body = Buffer.from(await res.arrayBuffer());
        return {
          status: res.status,
          length: body.byteLength,
          contentRange: res.headers.get('content-range'),
          acceptRanges: res.headers.get('accept-ranges'),
          base64: body.toString('base64'),
        };
      },
      [assets[0]!.previewUrl, range] as [string, string | null],
    );
  const source = await readFile(join(dir, 'clip.mp4'));

  const full = await request(null);
  expect(full).toMatchObject({ status: 200, length: source.length, acceptRanges: 'bytes' });
  const part = await request('bytes=100-299');
  expect(part).toMatchObject({ status: 206, length: 200, contentRange: `bytes 100-299/${source.length}` });
  expect(part.base64).toBe(source.subarray(100, 300).toString('base64'));
  const tail = await request('bytes=-50');
  expect(tail).toMatchObject({ status: 206, length: 50 });
  expect((await request(`bytes=${source.length + 10}-`)).status).toBe(416);
});

test('clip effects survive restart, and undo restores the previous look', async () => {
  const { projectId, assets } = await createProject(app, page, 'Effects', [
    await makeVideo(join(dir, 'clip.mp4'), 3),
  ]);
  const { clipId } = await bridge(page, 'addLocalClip', projectId, {
    assetId: assets[0]!.id,
    trackKind: 'VIDEO',
  });
  const first = {
    color: { brightness: 0.2, contrast: 1.1, saturation: 1.4 },
    transform: { scale: 1.5, x: 0.4, y: 0.6 },
  };
  const second = { color: { brightness: -0.3, contrast: 1, saturation: 0 }, audio: { gainDb: -6 } };
  await bridge(page, 'setLocalClipEffects', projectId, { clipId, effects: first });
  await bridge(page, 'setLocalClipEffects', projectId, { clipId, effects: second });

  await restart();
  const effects = async () =>
    allClips(await bridge(page, 'getLocalProjectContent', projectId)).find((clip) => clip.id === clipId)
      ?.effects;
  expect(await effects()).toEqual(second);
  await bridge(page, 'undoLocalEdit', projectId);
  expect(await effects()).toEqual(first);
  await bridge(page, 'redoLocalEdit', projectId);
  expect(await effects()).toEqual(second);

  // Other edits and their undo must carry the effects along.
  await bridge(page, 'splitLocalClip', projectId, { clipId, at: at(1) });
  expect(
    allClips(await bridge(page, 'getLocalProjectContent', projectId)).map((clip) => clip.effects),
  ).toEqual([second, second]);
  await bridge(page, 'undoLocalEdit', projectId);
  await bridge(page, 'removeLocalClip', projectId, { clipId });
  await bridge(page, 'undoLocalEdit', projectId);
  expect(await effects()).toEqual(second);

  const invalid = await callBridge(page, 'setLocalClipEffects', projectId, {
    clipId,
    effects: { color: { brightness: 9, contrast: 1, saturation: 1 } },
  });
  expect(invalid.error).toBeTruthy();
  expect(await effects()).toEqual(second);
});

test('an edit batch is one undo step, and a bad or stale batch changes nothing', async () => {
  const { projectId, assets } = await createProject(app, page, 'Batch', [
    await makeVideo(join(dir, 'clip.mp4'), 6),
  ]);
  const { clipId } = await bridge(page, 'addLocalClip', projectId, {
    assetId: assets[0]!.id,
    trackKind: 'VIDEO',
  });
  const before = await bridge(page, 'getLocalProjectContent', projectId);
  const historyBefore = await bridge(page, 'getLocalProjectHistory', projectId);
  const segment = (start: number, from: number, to: number): TimelineEditAction => ({
    type: 'InsertClipSegment',
    assetId: assets[0]!.id,
    trackKind: 'VIDEO',
    start: at(start),
    inPoint: at(from),
    outPoint: at(to),
  });
  const actions: TimelineEditAction[] = [{ type: 'RemoveClip', clipId }, segment(0, 1, 2), segment(1, 3, 5)];

  const applied = await bridge(page, 'applyLocalEditBatch', projectId, {
    baseRevision: before.revision,
    actions,
  });
  const clips = allClips(applied).sort((a, b) => seconds(a.start) - seconds(b.start));
  expect(clips.map((clip) => [seconds(clip.start), seconds(clip.inPoint), seconds(clip.duration)])).toEqual([
    [0, 1, 1],
    [1, 3, 2],
  ]);
  expect((await bridge(page, 'getLocalProjectHistory', projectId)).undoCount).toBe(
    historyBefore.undoCount + 1,
  );

  // The same proposal again is based on a revision that no longer exists.
  const afterApply = await savedContent(projectId);
  expect(
    (await callBridge(page, 'applyLocalEditBatch', projectId, { baseRevision: before.revision, actions }))
      .error,
  ).toBeTruthy();
  expect(await savedContent(projectId)).toBe(afterApply);

  // A failure in the last action must not leave the earlier ones behind.
  const broken: TimelineEditAction[] = [
    { type: 'RemoveClip', clipId: clips[0]!.id },
    { type: 'RemoveClip', clipId: '11111111-1111-4111-8111-111111111111' },
  ];
  expect(
    (
      await callBridge(page, 'applyLocalEditBatch', projectId, {
        baseRevision: applied.revision,
        actions: broken,
      })
    ).error,
  ).toBeTruthy();
  expect(await savedContent(projectId)).toBe(afterApply);

  const undone = await bridge(page, 'undoLocalEdit', projectId);
  expect(allClips(undone)).toEqual(allClips(before));
});

test('the assistant proposal does not change the timeline until it is applied', async () => {
  const { projectId, assets } = await createProject(app, page, 'Proposal', [
    await makeVideo(join(dir, 'clip.mp4'), 6),
  ]);
  await bridge(page, 'addLocalClip', projectId, { assetId: assets[0]!.id, trackKind: 'VIDEO' });
  const before = await savedContent(projectId);
  const proposal = await bridge(page, 'runLocalEditAgent', projectId, 'Keep from 1s to 3s', {
    playheadSeconds: 0,
  });
  expect(proposal.isMock).toBe(true);
  expect(proposal.actions.length).toBeGreaterThan(0);
  expect(await savedContent(projectId)).toBe(before);

  const { revision } = await bridge(page, 'getLocalProjectContent', projectId);
  const applied = await bridge(page, 'applyLocalEditBatch', projectId, {
    baseRevision: revision,
    actions: proposal.actions,
  });
  expect(allClips(applied).some((clip) => seconds(clip.inPoint) === 1 && seconds(clip.duration) === 2)).toBe(
    true,
  );
  const undone = await bridge(page, 'undoLocalEdit', projectId);
  expect(allClips(undone)).toEqual(allClips(JSON.parse(before)));
});

test('cancelling an assistant request rejects the running call', async () => {
  // The first run has to index this file, which leaves time to cancel.
  const { projectId, assets } = await createProject(app, page, 'Cancel', [
    await makeVideo(join(dir, 'long.mp4'), 90),
  ]);
  await bridge(page, 'addLocalClip', projectId, { assetId: assets[0]!.id, trackKind: 'VIDEO' });
  const before = await savedContent(projectId);
  const running = callBridge(page, 'runLocalEditAgent', projectId, 'Remove the silent parts', {
    playheadSeconds: 0,
  });
  await page.waitForTimeout(300);
  await bridge(page, 'cancelLocalEditAgent', projectId);
  expect((await running).error).toMatch(/Edit request cancelled/);
  expect(await savedContent(projectId)).toBe(before);
});

test('export keeps the sound of video clips and matches the timeline length', async () => {
  test.setTimeout(120_000);
  const { projectId, assets } = await createProject(app, page, 'Audio export', [
    await makeVideo(join(dir, 'clip.mp4'), 5),
  ]);
  const assetId = assets[0]!.id;
  await bridge(page, 'addLocalClip', projectId, {
    assetId,
    trackKind: 'VIDEO',
    start: at(0),
    inPoint: at(1),
    outPoint: at(3),
    duration: at(2),
  });
  await bridge(page, 'addLocalClip', projectId, {
    assetId,
    trackKind: 'VIDEO',
    start: at(2),
    inPoint: at(0),
    outPoint: at(1),
    duration: at(1),
  });
  const target = join(dir, 'out.mp4');
  await exportTimeline(app, page, projectId, target);
  const info = await probe(target);
  expect(info.streams).toEqual(['audio', 'video']);
  expect(info.duration).toBeGreaterThan(2.9);
  expect(info.duration).toBeLessThan(3.15);
  expect(await peakDb(target, 0.2, 1.5)).toBeGreaterThan(-40);
  expect(await peakDb(target, 2.2, 0.6)).toBeGreaterThan(-40);
});

test('a muted track is saved, silent in the export, and undoable', async () => {
  test.setTimeout(120_000);
  const { projectId, assets } = await createProject(app, page, 'Muted', [
    await makeVideo(join(dir, 'silent.mp4'), 2, null),
    await makeTone(join(dir, 'tone.wav'), 2),
  ]);
  const id = (name: string) => assets.find((asset) => asset.fileName === name)!.id;
  await bridge(page, 'addLocalClip', projectId, { assetId: id('silent.mp4'), trackKind: 'VIDEO' });
  const { content, clipId } = await bridge(page, 'addLocalClip', projectId, {
    assetId: id('tone.wav'),
    trackKind: 'AUDIO',
  });
  const trackId = content.composition.tracks.find((track) =>
    track.clips.some((clip) => clip.id === clipId),
  )!.id;
  const audible = join(dir, 'audible.mp4');
  await exportTimeline(app, page, projectId, audible);
  expect(await peakDb(audible)).toBeGreaterThan(-40);

  await bridge(page, 'setLocalTrackState', projectId, { trackId, muted: true });
  await restart();
  const muted = async () =>
    (await bridge(page, 'getLocalProjectContent', projectId)).composition.tracks.find(
      (track) => track.id === trackId,
    )?.muted;
  expect(await muted()).toBe(true);
  const silent = join(dir, 'silent-out.mp4');
  await exportTimeline(app, page, projectId, silent);
  if ((await probe(silent)).streams.includes('audio')) expect(await peakDb(silent)).toBeLessThan(-80);
  await bridge(page, 'undoLocalEdit', projectId);
  expect(await muted()).toBe(false);
});

test('a moved source is reported missing, blocks export, and comes back when the file returns', async () => {
  const source = await makeVideo(join(dir, 'clip.mp4'), 2);
  const { projectId, assets } = await createProject(app, page, 'Missing', [source]);
  await bridge(page, 'addLocalClip', projectId, { assetId: assets[0]!.id, trackKind: 'VIDEO' });
  const status = async () => (await bridge(page, 'listLocalMedia', projectId))[0]!.bindingStatus;
  expect(await status()).toBe('available');
  await rename(source, join(dir, 'renamed.mp4'));
  expect(await status()).toBe('missing');
  const content = await bridge(page, 'getLocalProjectContent', projectId);
  const job = await bridge(page, 'renderLocalComposition', projectId, content.revision, content.composition);
  expect(job).toMatchObject({ status: 'FAILED' });
  expect(job.error).toMatch(/offline|missing/i);
  await rename(join(dir, 'renamed.mp4'), source);
  expect(await status()).toBe('available');
});

test('a damaged media list is kept, not replaced with an empty one', async () => {
  const { projectId } = await createProject(app, page, 'Damaged', [
    await makeVideo(join(dir, 'clip.mp4'), 1),
  ]);
  const file = join(dir, 'local-media', `${projectId}.json`);
  const damaged = `${(await readFile(file, 'utf8')).slice(0, -20)}`;
  await app.close();
  await writeFile(file, damaged);
  ({ app, page } = await launchApp(dir));
  await callBridge(page, 'listLocalMedia', projectId);
  const { readdir } = await import('node:fs/promises');
  const folder = join(dir, 'local-media');
  const contents = await Promise.all(
    (await readdir(folder)).map((name) => readFile(join(folder, name), 'utf8')),
  );
  expect(contents).toContain(damaged);
});
