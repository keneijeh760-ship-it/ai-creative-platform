import { execFile } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, test } from '@playwright/test';
import { drawFace } from '../../../packages/media-local/src/drawn-face.fixture';
import { addToTimeline, createProject, exportVideo, ffmpeg, importFiles, openEditor, timeline, workFolder } from './support';

const run = promisify(execFile);
const WIDTH = 640;
const HEIGHT = 360;

/** Where the red mouth is, as a share of the width. Nothing else in the picture is that red. */
async function mouthAt(file: string, seconds: number): Promise<number | null> {
  const { stdout } = await run('ffmpeg', ['-v', 'error', '-ss', String(seconds), '-i', file, '-frames:v', '1', '-vf', 'scale=90:160,format=rgb24', '-f', 'rawvideo', '-'], { encoding: 'buffer', maxBuffer: 1 << 24 });
  const found: number[] = [];
  for (let i = 0; i < stdout.length; i += 3) if (stdout[i]! > 130 && stdout[i + 1]! < 90 && stdout[i + 2]! < 90) found.push((i / 3) % 90);
  return found.length === 0 ? null : found.reduce((sum, x) => sum + x, 0) / found.length / 90;
}

test('a wide video is cropped around the face, and the frame follows somebody who moves', async ({ page }) => {
  const dir = await workFolder();
  const pictures = join(dir, 'raw');
  await mkdir(pictures);
  const film = async (name: string, at: (second: number) => number) => {
    const frames = Array.from({ length: 60 }, (_, i) => Buffer.from(drawFace(WIDTH, HEIGHT, { x: at(i / 10), y: 150, radius: 55 })));
    await writeFile(join(pictures, `${name}.rgba`), Buffer.concat(frames));
    await ffmpeg('-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${WIDTH}x${HEIGHT}`, '-r', '10', '-i', join(pictures, `${name}.rgba`), '-r', '30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(dir, `${name}.mp4`));
  };
  await film('walks', (second) => (second < 1.5 ? 130 : second > 4.5 ? 510 : 130 + (380 * (second - 1.5)) / 3));

  await openEditor(page);
  await createProject(page, 'Faces');
  await importFiles(page, [join(dir, 'walks.mp4')]);
  await addToTimeline(page, 'walks.mp4');
  await page.getByRole('button', { name: 'Video shape' }).click();
  await page.getByRole('menu', { name: 'Video shape' }).getByText(/9:16/).click();
  await timeline(page).locator('.timeline-clip').first().click();
  const button = page.getByRole('button', { name: 'Keep the face in the frame' });
  await button.click();
  await expect(page.getByText('Looking for the face')).toBeVisible();
  // The clip now moves with keyframes, so the button makes room for the settings of a placed picture.
  await expect(page.getByText('Looking for the face')).toBeHidden({ timeout: 60_000 });
  await expect(button).toBeHidden();

  const out = join(dir, 'out.mp4');
  await (await exportVideo(page, out)).getByRole('button', { name: 'Close' }).first().click();
  for (const second of [0.5, 2.5, 3.5, 5.5]) {
    const place = await mouthAt(out, second);
    expect(place, `at ${second} s`).not.toBeNull();
    expect(place!).toBeGreaterThan(0.22);
    expect(place!).toBeLessThan(0.78);
  }
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(button).toBeVisible();
});
