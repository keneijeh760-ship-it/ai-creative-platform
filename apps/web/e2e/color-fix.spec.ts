import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { BT709, compareEngines } from './engines';
import { addToTimeline, createProject, ffmpeg, importFiles, openEditor, timeline, workFolder } from './support';

const picture = (source: string, change = '') => ['-f', 'lavfi', '-i', source, '-vf', `${change}scale=out_color_matrix=bt709`, ...BT709];
const bars = (seconds: number) => picture(`smptebars=size=1280x720:rate=30:duration=${seconds}`);
const scene = (seconds: number, change = '') => picture(`gradients=size=1280x720:rate=30:duration=${seconds}:speed=0.00001:n=3:c0=0x101418:c1=0x9a7a5c:c2=0xe8eef4:x0=0:y0=0:x1=1279:y1=719`, change);

test('light, curves and sharper pictures look the same in all three places', async ({ page }) => {
  const effects = [
    { look: { exposure: 0.6 } },
    { look: { exposure: -0.5, highlights: 0.8, shadows: 0.8 } },
    { look: { shadows: -1, highlights: -1, id: 'cinema' }, color: { brightness: 0.05, contrast: 1.2, saturation: 1.2 } },
    { look: { curves: { all: [0, 0.15, 0.5, 0.85, 1], red: [0.1, 0.3, 0.5, 0.7, 0.8], blue: [0, 0.4, 0.6, 0.8, 1] } } },
    { videoEffects: [{ id: 'sharpen', amount: 1 }] },
  ];
  await compareEngines(page, 'Tones', {
    files: { 'bars.mp4': bars(1), 'scene.mp4': scene(1), 'small.mp4': bars(1) },
    clips: [
      ...effects.map((item, i) => ({ file: i % 2 ? 'scene.mp4' : 'bars.mp4', startSeconds: i, seconds: 1, effects: item })),
      { file: 'small.mp4', onTop: true, startSeconds: 0, seconds: 1, effects: { layout: { x: 0.7, y: 0.6, scale: 0.4 }, look: { exposure: 0.5, curves: { green: [0, 0.4, 0.7, 0.9, 1] } } } },
    ],
    frames: effects.map((_, i) => i * 30 + 15),
    whole: true,
  });
});

test('a clip is corrected with one press, matched to another, and given a curve', async ({ page }) => {
  const dir = await workFolder();
  await ffmpeg(...scene(2, 'colorchannelmixer=rr=0.5:gg=0.45:bb=0.25,'), join(dir, 'dark.mp4'));
  await ffmpeg(...scene(2), join(dir, 'good.mp4'));
  await openEditor(page);
  await createProject(page, 'Fix');
  await importFiles(page, [join(dir, 'dark.mp4'), join(dir, 'good.mp4')]);
  await addToTimeline(page, 'dark.mp4');
  await addToTimeline(page, 'good.mp4');
  await expect(page.getByText(/Saved in this browser/)).toBeVisible();
  await page.keyboard.press('Home');
  await timeline(page).getByRole('button', { name: /^dark\.mp4, starts at/ }).click();
  await expect(page.locator('.ed-inspector-title')).toContainText('dark.mp4');
  const exposure = page.getByRole('textbox', { name: /^Exposure value/ });
  const undo = page.getByRole('button', { name: 'Undo', exact: true });
  const shot = async (name: string) => {
    if (process.env.PT_OUT) await page.screenshot({ path: join(process.env.PT_OUT, `color-${name}.png`) });
  };
  await expect(async () => {
    await page.getByRole('button', { name: 'Correct automatically' }).click();
    await expect(page.getByText('Corrected. Fine-tune it below.')).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });
  const contrast = page.getByRole('textbox', { name: 'Contrast value in percent', exact: true });
  const lighter = async () => Number(await exposure.inputValue()) + Number(await contrast.inputValue()) - 100;
  expect(await lighter()).toBeGreaterThan(5);
  await shot('corrected');
  await undo.click();
  await expect.poll(lighter).toBe(0);

  await page.getByLabel('Clip to match').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Match its color' }).click();
  await expect(page.getByText(/^Matched to good\.mp4/)).toBeVisible();
  expect(Number(await exposure.inputValue())).toBeGreaterThan(0);
  await shot('matched');

  const graph = page.getByTestId('color-curve');
  await graph.scrollIntoViewIfNeeded();
  const box = (await graph.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.2, { steps: 4 });
  await page.mouse.up();
  const level = page.getByRole('textbox', { name: 'Level value in percent', exact: true });
  await expect(level).toHaveValue('80');
  await shot('curve');
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect(level).toHaveValue('50');
  // One drag is one step: the match is still there.
  expect(Number(await exposure.inputValue())).toBeGreaterThan(0);
});
