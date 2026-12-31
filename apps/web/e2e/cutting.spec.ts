import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { addToTimeline, createProject, exportVideo, ffmpeg, importFiles, makeCountedVideo, openEditor, probe, readBeeps, readCounters, readPixels, seek, timeline, workFolder } from './support';

const starts = async (page: Page, name = '') =>
  (await timeline(page).locator('.timeline-clip').evaluateAll((clips) => clips.map((clip) => clip.getAttribute('aria-label')!)))
    .filter((label) => label.startsWith(name))
    .map((label) => /starts at ([\d:]+)/.exec(label)![1]!)
    .sort();
const at = (page: Page, time: string) => timeline(page).getByRole('button', { name: new RegExp(`starts at ${time}`) });
const wait = (page: Page, expected: string[], name = '') => expect.poll(() => starts(page, name)).toEqual(expected);
async function choose(page: Page, item: string) {
  await timeline(page).getByRole('button', { name: 'More for clips' }).click();
  await page.getByRole('menuitem', { name: item }).click();
}

test('copies, cuts, replaces, marks and groups clips, and the exported file plays the result', async ({ page }) => {
  const dir = await workFolder();
  await ffmpeg('-f', 'lavfi', '-i', 'color=c=red:s=640x360', '-frames:v', '1', join(dir, 'red.png'));
  await ffmpeg('-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=1', '-pix_fmt', 'yuv420p', join(dir, 'silent.mp4'));
  await openEditor(page);
  await createProject(page, 'Cutting');
  await importFiles(page, [await makeCountedVideo(join(dir, 'count.mp4'), 3), join(dir, 'red.png'), join(dir, 'silent.mp4')]);
  await addToTimeline(page, 'count.mp4');
  await at(page, '00:00:00:00').click();

  await test.step('keys', async () => {
    // Trim to two seconds, so that every time below is a whole number.
    await seek(page, 60);
    await page.keyboard.press(']');
    await page.keyboard.press('Control+d');
    await wait(page, ['00:00:00:00', '00:00:02:00']);
    await page.keyboard.press('Control+c');
    await page.keyboard.press('End');
    await page.keyboard.press('Control+v');
    await wait(page, ['00:00:00:00', '00:00:02:00', '00:00:04:00']);
    await page.keyboard.press('Control+v');
    await wait(page, ['00:00:00:00', '00:00:02:00', '00:00:04:00', '00:00:06:00']);
    await at(page, '00:00:02:00').click();
    await page.keyboard.press('Shift+Delete');
    await wait(page, ['00:00:00:00', '00:00:02:00', '00:00:04:00']);
    await at(page, '00:00:04:00').click();
    await page.keyboard.press('Control+x');
    await wait(page, ['00:00:00:00', '00:00:02:00']);
    await page.keyboard.press('Control+z');
    await wait(page, ['00:00:00:00', '00:00:02:00', '00:00:04:00']);
  });

  await test.step('replace', async () => {
    await at(page, '00:00:02:00').click();
    await page.keyboard.press('r');
    const dialog = page.getByRole('dialog', { name: 'Replace with another file' });
    await expect(dialog.getByRole('button', { name: /silent\.mp4.*Shorter/ })).toBeVisible();
    await dialog.getByRole('button', { name: /red\.png/ }).click();
    await wait(page, ['00:00:02:00'], 'red.png');
  });

  await test.step('sound of its own', async () => {
    await at(page, '00:00:04:00').click();
    await choose(page, 'Take the sound out');
    await wait(page, ['00:00:04:00', '00:00:04:00'], 'count.mp4 linked');
  });

  await test.step('markers', async () => {
    await seek(page, 15);
    await page.keyboard.press('m');
    const flag = timeline(page).getByRole('button', { name: /^Marker/ });
    await expect(flag).toHaveCount(1);
    await flag.click();
    const dialog = page.getByRole('dialog', { name: /^Marker at/ });
    await dialog.getByLabel('Name').fill('Joke');
    await dialog.getByRole('radio', { name: 'Green' }).check({ force: true });
    await dialog.getByRole('button', { name: 'Done' }).click();
    await expect(timeline(page).getByRole('button', { name: 'Marker Joke at 00:00:00:15' })).toBeVisible();
    await page.keyboard.press('Home');
    await page.keyboard.press('Shift+M');
    await expect(timeline(page).getByRole('timer', { name: 'Timeline position' })).toHaveText('00:00:00:15');
  });

  await test.step('group, select after and split all', async () => {
    await page.keyboard.press('a');
    await page.keyboard.press('Control+g');
    const dialog = page.getByRole('dialog', { name: 'Group clips' });
    await dialog.getByLabel('Name').fill('Ending');
    await dialog.getByRole('button', { name: 'Group', exact: true }).click();
    await expect(timeline(page).getByRole('button', { name: /in Ending$/ })).toHaveCount(3);
    await page.keyboard.press('Escape');
    await at(page, '00:00:02:00').click();
    await expect(timeline(page).locator('.timeline-clip.is-selected')).toHaveCount(3);
    await page.keyboard.press('Alt+ArrowRight');
    await wait(page, ['00:00:00:00', '00:00:02:01', '00:00:04:01', '00:00:04:01']);
    await page.keyboard.press('Control+z');
    await wait(page, ['00:00:00:00', '00:00:02:00', '00:00:04:00', '00:00:04:00']);
    await seek(page, 150);
    await page.keyboard.press('Control+Shift+B');
    await expect(timeline(page).locator('.timeline-clip')).toHaveCount(6);
    // The preview shows the clip at the new cut: colored bars, not black.
    await expect.poll(async () => {
      const shot = join(dir, 'stage.png');
      await page.getByTestId('program-stage').screenshot({ path: shot });
      const pixels = await readPixels(shot, true);
      return pixels.reduce((sum, value) => sum + value, 0) / pixels.length;
    }, { timeout: 10_000 }).toBeGreaterThan(40);
    if (process.env.PT_OUT) await page.screenshot({ path: join(process.env.PT_OUT, 'cutting.png') });
  });

  await test.step('text is copied with the same keys, and typing is left alone', async () => {
    await page.keyboard.press('Home');
    await page.keyboard.press('Shift+ArrowRight');
    const name = page.getByRole('button', { name: 'Rename project' });
    await name.click();
    const input = page.getByLabel('Project name');
    await input.press('Control+a');
    await input.press('Control+c');
    await input.press('Control+v');
    await input.press('Control+v');
    await expect(input).toHaveValue('CuttingCutting');
    await input.press('Escape');
    await expect(timeline(page).locator('.timeline-clip')).toHaveCount(6);
  });

  await page.reload();
  await page.getByText('Cutting', { exact: true }).first().click();
  await expect(timeline(page).getByRole('button', { name: /in Ending$/ })).toHaveCount(5);
  await expect(timeline(page).getByRole('button', { name: 'Marker Joke at 00:00:00:15' })).toBeVisible();

  const target = join(dir, 'export.mp4');
  await exportVideo(page, target);
  expect((await probe(target)).video!.frames).toBe(180);
  const shown = await readCounters(target);
  for (const [frame, source] of [[10, 10], [55, 55], [125, 5], [160, 40]] as const) expect(Math.abs(shown[frame]! - source), `frame ${frame}`).toBeLessThanOrEqual(1);
  const beeps = await readBeeps(target);
  expect(beeps).toHaveLength(4);
  [0, 1, 4, 5].forEach((second, i) => expect(Math.abs(beeps[i]! - second)).toBeLessThan(0.05));
});

test('keys can be changed, with a warning for one in use, and stay changed', async ({ page }) => {
  await openEditor(page);
  await createProject(page, 'Keys');
  await page.keyboard.press('?');
  const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
  await dialog.getByRole('button', { name: /^Add a marker:/ }).click();
  await page.keyboard.press('q');
  await expect(dialog.getByRole('button', { name: 'Add a marker: Q. Change' })).toBeVisible();
  await dialog.getByRole('button', { name: /^Snapping on or off:/ }).click();
  await page.keyboard.press('b');
  await expect(dialog.getByRole('alert')).toContainText('B is already used for "Blade tool"');
  await dialog.getByRole('button', { name: 'Use it anyway' }).click();
  await expect(dialog.getByRole('button', { name: 'Blade tool: no key. Change' })).toBeVisible();
  if (process.env.PT_OUT) await page.screenshot({ path: join(process.env.PT_OUT, 'keys.png') });
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await page.reload();
  await page.getByText('Keys', { exact: true }).first().click();
  const snap = timeline(page).getByRole('button', { name: 'Snap', exact: true });
  await expect(snap).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('b');
  await expect(snap).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('q');
  await expect(timeline(page).getByRole('button', { name: /^Marker/ })).toHaveCount(1);
  await page.keyboard.press('?');
  await dialog.getByRole('button', { name: 'Reset all keys' }).click();
  await expect(dialog.getByRole('button', { name: 'Add a marker: M. Change' })).toBeVisible();
});
