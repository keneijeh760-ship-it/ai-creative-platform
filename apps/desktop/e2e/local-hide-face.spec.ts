import { execFile } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { drawFace } from '../../../packages/media-local/src/drawn-face.fixture';
import { allClips, bridge, createProject, exportTimeline, ffmpeg, launchApp, newUserDataDir, openProject } from './support';

let app: ElectronApplication;
let page: Page;
test.afterEach(async () => {
  await app.close();
});

/** Frames that show the red mouth. Nothing else in the picture is that red. */
async function mouths(file: string): Promise<number[]> {
  const size = 160 * 90 * 3;
  const { stdout } = await promisify(execFile)('ffmpeg', ['-v', 'error', '-i', file, '-vf', 'scale=160:90,format=rgb24', '-f', 'rawvideo', '-'], { encoding: 'buffer', maxBuffer: 1 << 28 });
  expect(stdout.length).toBeGreaterThan(size * 80);
  return Array.from({ length: stdout.length / size }, (_, frame) => frame).filter((frame) => {
    for (let i = frame * size; i < (frame + 1) * size; i += 3) if (stdout[i]! > 130 && stdout[i + 1]! < 90 && stdout[i + 2]! < 90) return true;
    return false;
  });
}

test('a covered face stays covered after a split and a restart, and in the exported file', async () => {
  test.setTimeout(400_000);
  const dir = await newUserDataDir();
  ({ app, page } = await launchApp(dir));
  const raw = join(dir, 'face.rgba');
  await writeFile(raw, Buffer.concat(Array.from({ length: 30 }, (_, i) => Buffer.from(drawFace(640, 360, { x: 120 + i * 13, y: 150, radius: 50 })))));
  await ffmpeg('-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', '640x360', '-r', '10', '-i', raw, '-r', '30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(dir, 'face.mp4'));
  expect((await mouths(join(dir, 'face.mp4'))).length).toBeGreaterThan(80);
  const { projectId, assets } = await createProject(app, page, 'Private', [join(dir, 'face.mp4')]);
  await bridge(page, 'addLocalClip', projectId, { assetId: assets[0]!.id, trackKind: 'VIDEO' });
  await openProject(page, 'Private');
  await page.locator('.timeline-clip').first().click();
  await page.getByRole('button', { name: 'Find and cover faces' }).click();
  await expect(page.getByText('Check every frame before you post.')).toBeVisible({ timeout: 180_000 });
  const covered = async () => allClips(await bridge(page, 'getLocalProjectContent', projectId)).map((clip) => clip.effects?.hide?.covers.length ?? 0);
  await expect.poll(covered).toEqual([1]);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(covered).toEqual([0]);
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect.poll(covered).toEqual([1]);
  await page.keyboard.press('Home');
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Control+Shift+B');
  await expect.poll(covered).toEqual([1, 1]);

  await app.close();
  ({ app, page } = await launchApp(dir));
  await openProject(page, 'Private');
  expect(await covered()).toEqual([1, 1]);
  const out = join(dir, 'out.mp4');
  await exportTimeline(app, page, projectId, out);
  expect(await mouths(out)).toEqual([]);
});
