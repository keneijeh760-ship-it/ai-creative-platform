import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { BT709, compareEngines, testId, type TestTitle } from './engines';
import { addToTimeline, createProject, ffmpeg, importFiles, media, openEditor, seek, timeline, workFolder } from './support';

const grey = (seconds: number) => ['-f', 'lavfi', '-i', `color=c=0x5f7f8f:size=1280x720:rate=30:duration=${seconds}`, ...BT709];
type Drawn = Pick<TestTitle, 'text' | 'style' | 'graphic'>;
const font = 'poppins';

test('cards and marks look the same and move at the same time in all three places', async ({ page }) => {
  const marks = ['arrow', 'arrow_curved', 'underline', 'circle', 'strike', 'tick', 'cross', 'brackets'].map(
    (id, i): Drawn => ({ text: id, style: { position: { x: 0.15 + 0.23 * (i % 4), y: i < 4 ? 0.3 : 0.7 } }, graphic: { id, drawSeconds: 0.8, angle: i === 0 ? 30 : 0 } }),
  );
  const pages: Drawn[][] = [
    marks,
    [
      { text: 'Wake up early\nPlan the whole day before you open your phone\nẸ káàárọ̀', style: { font, position: { x: 0.25, y: 0.5 } }, graphic: { id: 'list', times: [0.2, 0.8, 1.4] } },
      { text: 'Fast\nFree\nNo sign up', style: { font: 'anton', position: { x: 0.75, y: 0.3 } }, graphic: { id: 'list', bullets: 'tick', accent: '#5cf08a', times: [0.2, 0.8, 1.4] } },
      { text: 'Your name\nWhat you do', style: { font, position: { x: 0.75, y: 0.85 } }, graphic: { id: 'name' } },
    ],
    [
      { text: 'Write what they said here, in one or two lines\nTheir name', style: { font, position: { x: 0.25, y: 0.3 } }, graphic: { id: 'quote' } },
      { text: '$1,250.50\nsaved this year', style: { font, position: { x: 0.75, y: 0.28 } }, graphic: { id: 'counter' } },
      { text: 'Before\nHow it was\nAfter\nHow it is now', style: { font, position: { x: 0.28, y: 0.78 } }, graphic: { id: 'compare', accent: '#5cf08a', times: [0, 0.6] } },
      { text: '1\nWhat to do first', style: { font, position: { x: 0.75, y: 0.75 } }, graphic: { id: 'step' } },
    ],
  ];
  const titles = pages.flatMap((list, p) => list.map((item, i): TestTitle => ({ id: testId(100 * p + i + 1), startSeconds: 2 * p, durationSeconds: 2, ...item })));
  // While it moves, when it is done, and while it fades out.
  const frames = pages.flatMap((_, p) => [4, 14, 26, 45, 56].map((frame) => p * 60 + frame));
  // The preview is photographed at a third of the size, so the many hard edges of the cards count for more than in other tests.
  await compareEngines(page, 'Cards', { files: { 'grey.mp4': grey(6) }, clips: [{ file: 'grey.mp4', startSeconds: 0, seconds: 6 }], titles, frames, whole: true, most: 4 });
});

test('a list is made, changed, undone and still there after opening the project again', async ({ page }) => {
  const dir = await workFolder();
  await ffmpeg(...grey(6), join(dir, 'talk.mp4'));
  for (const [name, color, size] of [['red', 'red', '800x600'], ['blue', 'blue', '600x800'], ['green', 'green', '700x700']]) await ffmpeg('-f', 'lavfi', '-i', `color=${color}:size=${size}`, '-frames:v', '1', join(dir, `${name}.png`));
  await openEditor(page);
  await createProject(page, 'Listed');
  await importFiles(page, [join(dir, 'talk.mp4'), join(dir, 'red.png'), join(dir, 'blue.png'), join(dir, 'green.png')]);
  await addToTimeline(page, 'talk.mp4');
  await media(page).getByRole('button', { name: 'Cards', exact: true }).click();
  await media(page).getByRole('button', { name: 'Add Numbered list' }).click();
  const panel = page.getByRole('region', { name: 'List', exact: true });
  const second = panel.getByRole('textbox', { name: 'Item 2', exact: true });
  await second.fill('Bring water');
  await second.blur();
  const lane = timeline(page).getByRole('button', { name: /^Text First thing/ });
  await expect(lane).toHaveText(/Bring water/);
  await panel.getByRole('button', { name: 'Remove item 1' }).click();
  await expect(panel.getByRole('textbox', { name: /^Item \d$/ })).toHaveCount(2);
  await expect(panel.getByRole('textbox', { name: 'Item 1', exact: true })).toHaveValue('Bring water');
  await expect(panel.getByRole('textbox', { name: 'Item 1 comes after' })).toHaveValue(/^1\.4/);
  await seek(page, 130);
  await page.waitForTimeout(800);
  if (process.env.PT_OUT) await page.screenshot({ path: join(process.env.PT_OUT, 'cards-panel.png') });
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(panel.getByRole('textbox', { name: /^Item \d$/ })).toHaveCount(3);
  await expect(page.getByText(/Saved in this browser/)).toBeVisible();
  await page.reload();
  await page.getByText('Listed', { exact: true }).first().click();
  await lane.click();
  await expect(second).toHaveValue('Bring water');
  await panel.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(lane).toHaveCount(0);

  await media(page).getByRole('button', { name: 'Cards', exact: true }).click();
  await seek(page, 10);
  for (const name of ['red', 'blue', 'green']) await media(page).getByRole('button', { name: `${name}.png in the grid` }).click();
  await media(page).getByRole('button', { name: 'Put the grid on the video' }).click();
  const pictures = timeline(page).getByRole('button', { name: /\.png, starts at/ });
  await expect(pictures).toHaveCount(3);
  await page.waitForTimeout(800);
  if (process.env.PT_OUT) await page.screenshot({ path: join(process.env.PT_OUT, 'cards-grid.png') });
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(pictures).toHaveCount(0);
});
