import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { drawFace } from '../../../packages/media-local/src/drawn-face.fixture';
import { allClips, bridge, createProject, ffmpeg, launchApp, newUserDataDir, openProject } from './support';

let app: ElectronApplication;
let page: Page;
test.afterEach(async () => {
  await app.close();
});

test('a clip is cropped around a face that stays in one place, and one Undo takes it back', async () => {
  const dir = await newUserDataDir();
  ({ app, page } = await launchApp(dir));
  const picture = join(dir, 'face.rgba');
  await writeFile(picture, drawFace(640, 360, { x: 460, y: 150, radius: 50 }));
  await ffmpeg('-stream_loop', '59', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', '640x360', '-r', '30', '-i', picture, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(dir, 'face.mp4'));
  const { projectId, assets } = await createProject(app, page, 'Face', [join(dir, 'face.mp4')]);
  await bridge(page, 'addLocalClip', projectId, { assetId: assets[0]!.id, trackKind: 'VIDEO' });
  await openProject(page, 'Face');
  await page.getByRole('button', { name: 'Video shape' }).click();
  await page.getByRole('menu', { name: 'Video shape' }).getByText(/Vertical/).click();
  await page.locator('.timeline-clip').first().click();
  await page.getByRole('button', { name: 'Keep the face in the frame' }).click();
  const transform = async () => allClips(await bridge(page, 'getLocalProjectContent', projectId))[0]!.effects?.transform;
  await expect.poll(async () => (await transform())?.x ?? 0, { timeout: 60_000 }).toBeGreaterThan(0.6);
  const { scale, x } = (await transform())!;
  // The middle of what is shown is the face, at 460 of 640.
  expect(x * (1 - 1 / scale) + 0.5 / scale).toBeCloseTo(460 / 640, 1);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(async () => (await transform())?.x ?? 0.5).toBeLessThan(0.6);
});
