import { execFile } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, type Page, test } from '@playwright/test';
import { compileComposition } from '../../../packages/media-local/src/compile-composition';
import { drawFace } from '../../../packages/media-local/src/drawn-face.fixture';
import type { Hide } from '../../../packages/media-local/src/hide';
import { BT709, compareEngines, testId } from './engines';
import { addToTimeline, createProject, exportVideo, ffmpeg, importFiles, openEditor, readPixels, seek, timeline, workFolder } from './support';

const run = promisify(execFile);

/** How many points of the red mouth each frame shows. Nothing else in the picture is that red. */
async function mouths(file: string): Promise<number[]> {
  const [wide, high] = [320, 180];
  const { stdout } = await run('ffmpeg', ['-v', 'error', '-i', file, '-vf', `scale=${wide}:${high},format=rgb24`, '-f', 'rawvideo', '-'], { encoding: 'buffer', maxBuffer: 1 << 29 });
  return Array.from({ length: stdout.length / (wide * high * 3) }, (_, frame) => {
    let red = 0;
    for (let i = frame * wide * high * 3; i < (frame + 1) * wide * high * 3; i += 3) if (stdout[i]! > 130 && stdout[i + 1]! < 90 && stdout[i + 2]! < 90) red += 1;
    return red;
  });
}

const savedClip = (page: Page) =>
  page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((done) => {
      const request = indexedDB.open('clipaide');
      request.onsuccess = () => done(request.result);
    });
    const files = database.transaction('files').objectStore('files');
    const ask = <T>(request: IDBRequest) => new Promise<T>((done) => (request.onsuccess = () => done(request.result as T)));
    const key = (await ask<string[]>(files.getAllKeys())).find((name) => name.endsWith('/content.json'))!;
    const { data } = await ask<{ data: string }>(files.get(key));
    database.close();
    return JSON.parse(data).composition.tracks.flatMap((track: { clips: unknown[] }) => track.clips)[0];
  }) as Promise<{ assetId: string; effects: { hide: Hide } }>;

test('a face that walks, disappears and comes back is covered in every frame of both exports', async ({ page }) => {
  test.setTimeout(400_000);
  const dir = await workFolder();
  const [wide, high] = [640, 360];
  const empty = drawFace(wide, high, { x: -400, y: 150, radius: 55 });
  // Away from 2 to 2.5 seconds, and back at the other side.
  const frames = Array.from({ length: 50 }, (_, i) => Buffer.from(i >= 20 && i < 25 ? empty : drawFace(wide, high, { x: i < 20 ? 110 + i * 9 : 500 - (i - 25) * 7, y: 150 + 20 * Math.sin(i / 4), radius: 55 })));
  await writeFile(join(dir, 'face.rgba'), Buffer.concat(frames));
  await ffmpeg('-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${wide}x${high}`, '-r', '10', '-i', join(dir, 'face.rgba'), '-r', '30', ...BT709, join(dir, 'face.mp4'));
  expect(Math.max(...(await mouths(join(dir, 'face.mp4'))))).toBeGreaterThan(5);

  await openEditor(page);
  await createProject(page, 'Private');
  await importFiles(page, [join(dir, 'face.mp4')]);
  await addToTimeline(page, 'face.mp4');
  await timeline(page).locator('.timeline-clip').first().click();
  const begun = Date.now();
  await page.getByRole('button', { name: 'Find and cover faces' }).click();
  await expect(page.getByText('Check every frame before you post.')).toBeVisible({ timeout: 180_000 });
  console.warn(`Looked through 5 seconds of video in ${Math.round((Date.now() - begun) / 1000)} s`);
  await expect(page.getByRole('button', { name: /^Remove the cover: Face/ })).toHaveCount(1);
  await expect(page.getByText(/Saved in this browser/)).toBeVisible();
  await seek(page, 45);
  await page.waitForTimeout(700);
  const stage = join(dir, 'stage.png');
  await page.getByTestId('program-stage').screenshot({ path: stage });
  expect((await mouths(stage))[0]).toBe(0);
  if (process.env.PT_OUT) await page.screenshot({ path: join(process.env.PT_OUT, 'hide.png') });

  await exportVideo(page, join(dir, 'browser.mp4'));
  const { assetId, effects } = await savedClip(page);
  await compileComposition({
    snapshot: {
      revision: 1,
      width: wide,
      height: high,
      frameRate: 30,
      tracks: [{ kind: 'VIDEO', role: 'PRIMARY_VIDEO', sortIndex: 0, clips: [{ id: 'a', assetId, sourceKind: 'VIDEO', startSeconds: 0, durationSeconds: 5, inPointSeconds: 0, hide: effects.hide }] }],
    },
    paths: { [assetId]: join(dir, 'face.mp4') },
    outFile: join(dir, 'out', 'desktop.mp4'),
  });
  for (const file of [join(dir, 'browser.mp4'), join(dir, 'out', 'desktop.mp4')]) {
    const seen = await mouths(file);
    expect(seen).toHaveLength(150);
    expect(seen.flatMap((count, frame) => (count > 0 ? [frame] : [])), file).toEqual([]);
  }
});

test('covers are the same in the preview and both exports', async ({ page }) => {
  const picture = (seconds: number) => ['-f', 'lavfi', '-i', `testsrc2=s=1280x720:r=30:d=${seconds}`, '-vf', 'scale=out_color_matrix=bt709', ...BT709];
  const hide = (style: Hide['style']): Hide => ({
    style,
    assetId: '',
    covers: [
      { id: testId(1), kind: 'face', keys: [[0, 0.1, 0.2, 0.2, 0.3], [1, 0.5, 0.3, 0.3, 0.45], [2, 0.3, 0.1, 0.2, 0.3]] },
      { id: testId(2), kind: 'area', keys: [[0, 0.75, 0.7, 0.4, 0.2]] },
    ],
  });
  await compareEngines(page, 'covers', {
    files: { 'blur.mp4': picture(2), 'blocks.mp4': picture(2), 'solid.mp4': picture(2), 'still.png': ['-f', 'lavfi', '-i', 'testsrc2=s=640x360', '-frames:v', '1'], 'top.mp4': picture(2) },
    clips: [
      { file: 'blur.mp4', startSeconds: 0, seconds: 2, effects: { hide: hide('blur') } },
      { file: 'blocks.mp4', startSeconds: 2, seconds: 2, effects: { hide: hide('blocks'), transform: { scale: 1.5, x: 0.3, y: 0.4 } } },
      { file: 'solid.mp4', startSeconds: 4, seconds: 2, effects: { hide: hide('solid') } },
      { file: 'still.png', startSeconds: 6, seconds: 2, effects: { hide: hide('blur') } },
      { file: 'top.mp4', onTop: true, startSeconds: 4, seconds: 2, effects: { hide: hide('blocks'), layout: { x: 0.7, y: 0.6, scale: 0.5, rotation: 15, flipX: true } } },
    ],
    frames: [15, 45, 75, 105, 135, 200],
    whole: true,
    most: 4,
  });
});

test('faces in a GIF cannot be followed, so only a fixed area is offered', async ({ page }) => {
  const dir = await workFolder();
  await ffmpeg('-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=10:d=1', join(dir, 'moves.gif'));
  await openEditor(page);
  await createProject(page, 'Gif');
  await importFiles(page, [join(dir, 'moves.gif')]);
  await addToTimeline(page, 'moves.gif');
  await timeline(page).locator('.timeline-clip').first().click();
  await expect(page.getByText('Faces cannot be followed in a GIF.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Find and cover faces' })).toBeDisabled();
  await page.getByRole('button', { name: 'Cover an area' }).click();
  await expect(page.getByRole('button', { name: 'Remove the cover: Area 1' })).toBeVisible();
  await page.getByLabel('Cover with').selectOption('solid');
  const stage = join(dir, 'stage.png');
  // The middle of the picture is black in the preview.
  await expect
    .poll(async () => {
      await page.getByTestId('program-stage').screenshot({ path: stage });
      const pixels = await readPixels(stage, true);
      const middle = (90 * 320 + 160) * 3;
      return Math.max(...pixels.subarray(middle, middle + 3));
    })
    .toBeLessThan(20);
});
