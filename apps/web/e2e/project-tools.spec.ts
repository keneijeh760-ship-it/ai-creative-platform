import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { addToTimeline, createProject, exportVideo, ffmpeg, importFiles, makeCountedVideo, media, openEditor, probe, readCounters, readPixels, seek, timeline, workFolder } from './support';

const BT709 = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-pix_fmt', 'yuv420p'];
const menu = async (page: Page, button: string | RegExp, item: string) => {
  await page.getByRole('button', { name: button }).click();
  await page.getByRole('menu').getByRole('menuitem', { name: item }).or(page.getByRole('menuitemradio', { name: item })).click();
};
const output = async () => {
  const dir = process.env.PT_OUT ? join(process.env.PT_OUT, 'project-tools') : await workFolder();
  await mkdir(dir, { recursive: true });
  return dir;
};
const clipsOn = (page: Page, name: string) => timeline(page).getByRole('button', { name: new RegExp(`^${name.replaceAll('.', '\\.')}`) });
const shelf = (page: Page) => media(page).getByRole('group', { name: 'Show' }).getByRole('button', { name: 'My style' });
const off = (a: Buffer, b: Buffer) => a.reduce((sum, value, i) => sum + Math.abs(value - b[i]!), 0) / a.length;

async function savePicture(page: Page, kind: 'PNG picture' | 'JPG picture', path: string) {
  const download = page.waitForEvent('download');
  await menu(page, 'Save this frame as a picture', kind);
  const file = await download;
  await file.saveAs(path);
  return file.suggestedFilename();
}

test('a copy has its own edits and plays the same files, also after the original is deleted', async ({ page }) => {
  const dir = await output();
  await makeCountedVideo(join(dir, 'count.mp4'), 3);
  await openEditor(page);
  await createProject(page, 'Trip');
  await importFiles(page, [join(dir, 'count.mp4')]);
  await addToTimeline(page, 'count.mp4');
  await expect(clipsOn(page, 'count.mp4').first()).toBeVisible();
  const stored = () => page.evaluate(async () => {
    const names: string[] = [];
    const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle('media');
    for await (const name of (folder as unknown as { keys(): AsyncIterable<string> }).keys()) names.push(name);
    return names.length;
  });
  expect(await stored()).toBe(1);
  await menu(page, 'Project menu', 'Copy this project');
  await expect(page.getByText('Copied as Trip copy.')).toBeVisible();
  await page.getByRole('button', { name: 'Back to local projects' }).click();
  await page.getByRole('button', { name: 'Copy Trip', exact: true }).click();
  await expect(page.getByText('Copied as Trip copy 2.')).toBeVisible();
  expect(await stored()).toBe(1);
  await page.screenshot({ path: join(dir, 'projects.png') });

  // The copy changes. The original does not.
  await page.getByText('Trip copy', { exact: true }).click();
  await clipsOn(page, 'count.mp4').first().click();
  await page.keyboard.press('Delete');
  await expect(clipsOn(page, 'count.mp4')).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to local projects' }).click();
  await page.getByText('Trip', { exact: true }).click();
  await expect(clipsOn(page, 'count.mp4').first()).toBeVisible();
  await page.getByRole('button', { name: 'Back to local projects' }).click();

  for (const [name, left] of [['Trip', 1], ['Trip copy', 1]] as const) {
    await page.getByRole('button', { name: `Delete ${name}`, exact: true }).click();
    await page.getByRole('button', { name: 'Delete project' }).click();
    await expect(page.getByRole('button', { name: `Delete ${name}`, exact: true })).toHaveCount(0);
    expect(await stored()).toBe(left);
  }
  await page.getByText('Trip copy 2', { exact: true }).click();
  await exportVideo(page, join(dir, 'copy.mp4'));
  expect((await readCounters(join(dir, 'copy.mp4'))).slice(0, 5)).toEqual([0, 1, 2, 3, 4]);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Back to local projects' }).click();
  await page.getByRole('button', { name: 'Delete Trip copy 2' }).click();
  await page.getByRole('button', { name: 'Delete project' }).click();
  await expect.poll(stored).toBe(0);
});

test('a saved version comes back after a reload, and undo takes it off', async ({ page }) => {
  const dir = await output();
  await makeCountedVideo(join(dir, 'count.mp4'), 3);
  await openEditor(page);
  await createProject(page, 'Versions');
  await importFiles(page, [join(dir, 'count.mp4')]);
  await addToTimeline(page, 'count.mp4');
  await menu(page, 'Project menu', 'Saved versions');
  const dialog = page.getByRole('dialog', { name: 'Saved versions' });
  await dialog.getByLabel('Name of this version').fill('First cut');
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('button', { name: 'Bring back First cut' })).toBeVisible();
  await page.screenshot({ path: join(dir, 'versions.png') });
  await dialog.getByRole('button', { name: 'Close' }).click();
  await clipsOn(page, 'count.mp4').first().click();
  await page.keyboard.press('Delete');
  await expect(clipsOn(page, 'count.mp4')).toHaveCount(0);

  await page.reload();
  await page.getByText('Versions', { exact: true }).click();
  await menu(page, 'Project menu', 'Saved versions');
  await dialog.getByRole('button', { name: 'Bring back First cut' }).click();
  await expect(clipsOn(page, 'count.mp4').first()).toBeVisible();
  await expect(page.getByText('First cut is back.')).toBeVisible();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(clipsOn(page, 'count.mp4')).toHaveCount(0);
  await menu(page, 'Project menu', 'Saved versions');
  await dialog.getByRole('button', { name: 'Delete First cut' }).click();
  await dialog.getByRole('button', { name: 'Delete First cut for good' }).click();
  await expect(dialog.getByText('No versions yet.')).toBeVisible();
});

test('the size and frame rate change and nothing moves, and a saved picture is the frame of the export', async ({ page }) => {
  const dir = await output();
  await ffmpeg('-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30:duration=3', '-vf', 'scale=out_color_matrix=bt709', '-c:v', 'libx264', ...BT709, join(dir, 'film.mp4'));
  await openEditor(page);
  await page.getByRole('button', { name: /local project$/i }).first().click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Format');
  await page.getByLabel('Size').selectOption({ label: '1440p (2560 x 1440)' });
  await page.getByLabel('Frames a second').selectOption('60');
  await page.screenshot({ path: join(dir, 'create.png') });
  await page.getByRole('button', { name: 'Create local project' }).click();
  await expect(page.getByText('2560 x 1440, 60 fps')).toBeVisible();
  await importFiles(page, [join(dir, 'film.mp4')]);
  await addToTimeline(page, 'film.mp4');
  await expect(timeline(page).getByRole('button', { name: /^film\.mp4, starts at/ })).toBeVisible();
  await expect(page.getByText(/Saved in this browser/)).toBeVisible();
  await media(page).getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Text' }).click();
  await page.getByRole('button', { name: 'Add Headline' }).click();
  await expect(page.getByRole('textbox', { name: 'Text on the video' })).toHaveValue('BIG NEWS');
  await media(page).getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Filters' }).click();
  await page.getByRole('button', { name: 'Golden hour' }).first().click();
  await page.getByRole('button', { name: /^Size and frame rate/ }).click();
  await page.screenshot({ path: join(dir, 'format-menu.png') });
  await page.keyboard.press('Escape');
  await menu(page, /^Size and frame rate/, '25 frames a second');
  await expect(page.getByText('2560 x 1440, 25 fps')).toBeVisible();
  await menu(page, /^Size and frame rate/, '1080p');
  await expect(page.getByText('1920 x 1080, 25 fps')).toBeVisible();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByText('2560 x 1440, 25 fps')).toBeVisible();
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(page.getByText('1920 x 1080, 25 fps')).toBeVisible();

  await seek(page, 40);
  expect(await savePicture(page, 'PNG picture', join(dir, 'frame.png'))).toBe('Format.png');
  await expect(page.getByText('Picture saved.')).toBeVisible();
  expect(await savePicture(page, 'JPG picture', join(dir, 'frame.jpg'))).toBe('Format.jpg');
  await exportVideo(page, join(dir, 'video.mp4'));
  const { video, duration } = await probe(join(dir, 'video.mp4'));
  expect([video!.width, video!.height, video!.rate, video!.frames]).toEqual([1920, 1080, '25/1', 75]);
  expect(Math.abs(duration - 3)).toBeLessThan(0.1);
  const exported = async (n: number) => {
    await ffmpeg('-i', join(dir, 'video.mp4'), '-vf', `select=eq(n\\,${n}),scale=in_color_matrix=bt709,format=rgb24`, '-frames:v', '1', join(dir, `video-${n}.png`));
    return readPixels(join(dir, `video-${n}.png`), true);
  };
  for (const name of ['frame.png', 'frame.jpg']) {
    const picture = await probe(join(dir, name));
    expect([picture.video!.width, picture.video!.height]).toEqual([1920, 1080]);
    const pixels = await readPixels(join(dir, name), true);
    const same = off(pixels, await exported(40));
    console.warn(`${name}: ${same.toFixed(2)} from the exported frame`);
    expect(same).toBeLessThan(3);
    for (const n of [39, 41]) expect(same).toBeLessThan(off(pixels, await exported(n)));
  }
});

test('looks, text styles and the brand are there in every project', async ({ page }) => {
  const dir = await output();
  await ffmpeg('-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30:duration=3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(dir, 'film.mp4'));
  await ffmpeg('-f', 'lavfi', '-i', 'color=c=red@0.99:s=400x100,format=rgba', '-frames:v', '1', join(dir, 'shop.png'));
  await openEditor(page);
  await createProject(page, 'One');
  await importFiles(page, [join(dir, 'film.mp4')]);
  await addToTimeline(page, 'film.mp4');
  await media(page).getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Filters' }).click();
  await page.getByRole('button', { name: 'Golden hour' }).first().click();
  const inspector = page.getByRole('region', { name: 'Inspector' });
  await inspector.getByRole('tab', { name: 'Effects' }).click();
  await inspector.getByRole('button', { name: 'Save this look' }).click();
  await inspector.getByLabel('Name of this look').fill('Evening');
  await page.keyboard.press('Enter');
  await expect(inspector.getByText('Saved as Evening.')).toBeVisible();

  await shelf(page).click();
  const panel = media(page);
  await panel.getByLabel('New brand color').fill('#12ab34');
  await panel.getByRole('button', { name: 'Add color' }).click();
  await expect(panel.getByText('#12ab34')).toBeVisible();
  await panel.getByLabel('First font').selectOption({ label: await panel.getByLabel('First font').locator('option').nth(9).innerText() });
  const chooser = page.waitForEvent('filechooser');
  await panel.getByRole('button', { name: 'Choose a logo' }).click();
  await (await chooser).setFiles(join(dir, 'shop.png'));
  await expect(panel.getByRole('img', { name: 'Your logo, shop.png' })).toBeVisible();
  const font = await panel.getByLabel('First font').locator('option:checked').innerText();

  await media(page).getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Text' }).click();
  await page.getByRole('button', { name: 'Add Price' }).click();
  const text = page.getByRole('region', { name: 'Text', exact: true });
  await expect(text.getByRole('group', { name: 'Text color choices' }).getByRole('button').first()).toHaveAccessibleName('Text color #12ab34');
  await expect(text.getByRole('group', { name: 'Font' }).getByRole('button').first()).toHaveText(font);
  await text.getByRole('group', { name: 'Text color choices' }).getByRole('button').first().click();
  await text.getByRole('button', { name: 'Save this text style' }).click();
  await text.getByLabel('Name of this look').fill('Green price');
  await page.keyboard.press('Enter');
  await expect(text.getByText('Saved as Green price.')).toBeVisible();
  await page.screenshot({ path: join(dir, 'text.png') });

  await page.getByRole('button', { name: 'Back to local projects' }).click();
  await createProject(page, 'Two');
  await importFiles(page, [join(dir, 'film.mp4')]);
  await addToTimeline(page, 'film.mp4');
  await shelf(page).click();
  await panel.getByRole('button', { name: 'Use Evening' }).click();
  await inspector.getByRole('tab', { name: 'Video' }).click();
  await expect(inspector.getByRole('combobox', { name: 'Filter' }).locator('option:checked')).toHaveText('Golden hour');
  await panel.getByRole('button', { name: 'Use Green price' }).click();
  await expect(text.getByRole('textbox', { name: 'Text on the video' })).toHaveValue('Your text');
  await panel.getByRole('button', { name: 'Bottom right' }).click();
  await expect(page.getByText('Your logo is on the whole video.')).toBeVisible();
  await panel.getByRole('button', { name: 'Top right' }).click();
  await expect(clipsOn(page, 'shop.png')).toHaveCount(1);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: join(dir, 'style.png') });
  await savePicture(page, 'PNG picture', join(dir, 'logo.png'));
  // Red at the top right, 43 pixels from both edges.
  const pixels = await readPixels(join(dir, 'logo.png'), true);
  const at = (x: number, y: number) => [...pixels.subarray((y * 320 + x) * 3, (y * 320 + x) * 3 + 3)];
  expect(at(290, 13)[0]! - at(290, 13)[1]!).toBeGreaterThan(200);
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  await expect(clipsOn(page, 'shop.png')).toHaveCount(0);

  await panel.getByRole('button', { name: 'Rename Evening' }).click();
  await page.keyboard.type('Night');
  await page.keyboard.press('Enter');
  await expect(panel.getByRole('button', { name: 'Use Night' })).toBeVisible();
  await panel.getByRole('button', { name: 'Delete Night' }).click();
  await expect(panel.getByRole('button', { name: 'Use Night' })).toHaveCount(0);
  await page.reload();
  await page.getByText('Two', { exact: true }).click();
  await shelf(page).click();
  await expect(panel.getByRole('button', { name: 'Use Green price' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Use Night' })).toHaveCount(0);
});
