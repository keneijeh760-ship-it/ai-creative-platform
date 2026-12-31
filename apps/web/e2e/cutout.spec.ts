import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { BT709, compareEngines, testId } from './engines';
import { addToTimeline, createProject, exportVideo, importFiles, openEditor, workFolder } from './support';

const video = (source: string) => ['-f', 'lavfi', '-i', source, '-vf', 'scale=out_color_matrix=bt709', ...BT709];
/** Stands in for a person who walks from left to right. */
const walking = ['-f', 'lavfi', '-i', "color=black:s=256x256:r=30:d=2,format=gray,geq=lum='255*between(X,20+2*N,100+2*N)*between(Y,40,220)',scale=in_range=pc:out_range=tv:out_color_matrix=bt709", ...BT709];

test('a person who is cut out, and text behind the person, look the same in all three places', async ({ page }) => {
  const cutout = { maskAssetId: 'file:mask.mp4', startSeconds: 0, seconds: 2 };
  const layout = { x: 0.5, y: 0.5, scale: 1 };
  await compareEngines(page, 'People', {
    files: {
      'person.mp4': video('smptebars=size=1280x720:rate=30:duration=2'),
      'room.mp4': video('gradients=size=1280x720:rate=30:duration=2:speed=0.00001:n=2:c0=0x9a6a3c:c1=0x2f6f8f:x0=0:y0=0:x1=1279:y1=719'),
      'mask.mp4': walking,
    },
    clips: [
      { file: 'room.mp4', startSeconds: 0, seconds: 2 },
      { file: 'room.mp4', startSeconds: 2, seconds: 2 },
      { file: 'room.mp4', startSeconds: 4, seconds: 2 },
      { file: 'person.mp4', onTop: true, startSeconds: 0, seconds: 2, effects: { cutout, layout } },
      { file: 'person.mp4', onTop: true, startSeconds: 2, seconds: 2, effects: { cutout, layout: { x: 0.45, y: 0.55, scale: 0.7, rotation: 12, flipX: true, opacity: 0.8 }, crop: { left: 0.1, top: 0.1, right: 0.2, bottom: 0 }, frame: { shadow: 1, border: { color: '#ffffff', width: 0.05 } } } },
      { file: 'person.mp4', onTop: true, startSeconds: 4, seconds: 2, effects: { cutout, layout, look: { id: 'duo_peach' }, fadeInSeconds: 0.5 } },
    ],
    titles: [
      { id: testId(1), startSeconds: 0, durationSeconds: 5, text: 'BEHIND', style: { size: 3, position: { x: 0.5, y: 0.5 } }, behind: true },
      { id: testId(2), startSeconds: 0.5, durationSeconds: 5, text: 'in front', style: { position: { x: 0.5, y: 0.8 } } },
    ],
    frames: [2, 30, 57, 75, 110, 125, 150, 170],
    whole: true,
    most: 4,
  });
});

test('a real person is cut out in the browser, without asking the network for anything', async ({ page, baseURL }) => {
  const clip = process.env.ACP_PERSON_CLIP;
  test.skip(!clip, 'Set ACP_PERSON_CLIP to a video of a person');
  test.setTimeout(400_000);
  const outside: string[] = [];
  page.context().on('request', (request) => {
    if (/^(https?|wss?):/.test(request.url()) && !request.url().startsWith(baseURL!)) outside.push(request.url());
  });
  await openEditor(page);
  await createProject(page, 'Real');
  await importFiles(page, [clip!]);
  await addToTimeline(page, clip!.split(/[\\/]/).pop()!);
  await page.locator('.timeline-clip').first().click();
  await page.getByRole('button', { name: 'Remove the background' }).click();
  await expect(page.getByText(/^Done\. Put a video or picture/)).toBeVisible({ timeout: 300_000 });
  await page.waitForTimeout(1500);
  const shots = process.env.PT_OUT ?? (await workFolder());
  await page.getByTestId('program-stage').screenshot({ path: join(shots, 'real.png') });
  await exportVideo(page, join(shots, 'real.mp4'));
  expect(outside).toEqual([]);
});
