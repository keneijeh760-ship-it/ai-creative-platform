import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { addToTimeline, createProject, importFiles, makeCountedVideo, media, openEditor, timeline, workFolder } from './support';

/** Buttons that take up room on the page, also when a panel has to be scrolled to see them. */
const buttons = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('button, [role=button]')]
      .filter((node) => node.checkVisibility({ visibilityProperty: true }) && node.getClientRects().length > 0)
      .map((node) => node.getAttribute('aria-label') ?? node.textContent?.trim() ?? ''),
  );
const picture = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, `${name}.png`) });
};
const inspector = (page: Page) => page.getByRole('region', { name: 'Inspector', exact: true });
const SHELVES = ['Files', 'Music', 'Sounds', 'Text', 'Cards', 'Stickers', 'Filters', 'Cuts', 'Effects', 'Templates', 'My style'];
const TOOLS = ['Select tool', 'Blade tool', 'Delete and close the gap', 'Link', 'Close gaps', 'Beats', 'Add a marker', 'Snap', 'More for clips', 'Zoom out', 'Zoom in', 'Add track', 'Mute V1', 'Lock V1', 'Track options for V1'];

test('a new user gets a few tools, and every other tool is one press away', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const file = await makeCountedVideo(join(await workFolder(), 'talk.mp4'), 6);
  await openEditor(page, 'simple');
  await createProject(page, 'Simple');

  // One next step.
  await expect(page.getByRole('button', { name: 'Import a video' })).toBeVisible();
  await picture(page, 'simple-empty');
  const before = await buttons(page);
  console.warn(`before media: ${before.length}: ${before.join(' | ')}`);
  expect(before.length).toBeLessThanOrEqual(25);
  await page.getByRole('button', { name: 'More things to add' }).click();
  for (const name of SHELVES) await expect(media(page).getByRole('button', { name, exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Fewer things to add' }).click();

  await importFiles(page, [file]);
  await addToTimeline(page, 'talk.mp4');
  const clip = timeline(page).getByRole('button', { name: /^talk\.mp4, starts at/ });
  await clip.first().click();
  await expect(inspector(page).getByRole('button', { name: 'Transform' })).toHaveAttribute('aria-expanded', 'true');
  for (const name of ['Undo', 'Captions', 'Export']) await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
  for (const name of ['Split', 'Delete']) await expect(timeline(page).getByRole('button', { name, exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Video shape' })).toBeVisible();
  await picture(page, 'simple-selected');
  const selected = await buttons(page);
  console.warn(`clip selected: ${selected.length}: ${selected.join(' | ')}`);
  expect(selected.length).toBeLessThanOrEqual(45);
  await expect(timeline(page).locator('[data-track]')).toHaveCount(1);

  // Every hidden tool.
  await page.getByRole('button', { name: 'More things to add' }).click();
  for (const name of SHELVES) await expect(media(page).getByRole('button', { name, exact: true })).toBeVisible();
  await expect(media(page).getByRole('button', { name: 'Record', exact: true })).toBeVisible();
  await expect(media(page).getByRole('searchbox', { name: 'Search media' })).toBeVisible();
  await page.getByRole('button', { name: 'More timeline tools' }).click();
  for (const name of TOOLS) await expect(timeline(page).getByRole('button', { name, exact: true })).toBeVisible();
  expect(await timeline(page).locator('[data-track]').count()).toBeGreaterThan(1);
  await page.getByRole('button', { name: 'More preview tools' }).click();
  for (const name of ['Go to start', 'Go to end', 'Save this frame as a picture', 'Preview size', 'Previous frame', 'Next frame', 'Preview quality']) await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Size and frame rate/ })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Source' })).toBeVisible();
  await page.getByRole('button', { name: 'Project menu' }).click();
  for (const name of ['Rename project', 'Save checkpoint', 'Saved versions', 'Copy this project', 'Keyboard shortcuts ?', 'Hide the media panel', 'Hide the inspector panel', 'Reset panel layout']) await expect(page.getByRole('menuitem', { name, exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await inspector(page).getByRole('button', { name: 'More settings' }).click();
  for (const name of ['Video', 'Effects', 'Audio', 'Info']) await expect(inspector(page).getByRole('tab', { name, exact: true })).toBeVisible();
  for (const name of ['Crop', 'Background', 'Picture on top', 'Keyframes', 'Hide a face or area', 'Light', 'Curves', 'Filter', 'Color', 'Timing']) await expect(inspector(page).getByRole('button', { name, exact: true })).toHaveAttribute('aria-expanded', 'false');
  for (const name of ['1.5x', 'Hold this frame']) await expect(inspector(page).getByRole('button', { name, exact: true })).toBeVisible();
  await picture(page, 'simple-all-open');

  // A section with a changed value says so and is open, also after coming back to the clip.
  await inspector(page).getByRole('button', { name: 'Filter', exact: true }).click();
  await inspector(page).getByRole('combobox', { name: 'Filter' }).selectOption({ index: 1 });
  await expect(inspector(page).getByText('In use')).toBeVisible();
  await inspector(page).getByRole('button', { name: 'Fewer settings' }).click();
  await page.keyboard.press('Escape');
  await expect(clip).toHaveCount(1);
  await clip.first().click();
  await expect(inspector(page).getByRole('button', { name: 'Filter', exact: true })).toHaveAttribute('aria-expanded', 'true');
  await expect(inspector(page).getByRole('button', { name: 'Crop', exact: true })).toHaveCount(0);

  // Shortcuts of tools that are not shown.
  await page.getByRole('button', { name: 'Fewer timeline tools' }).click();
  await page.keyboard.press('b');
  await expect(timeline(page).getByRole('button', { name: 'Blade tool' })).toBeVisible();
  await clip.first().click();
  await expect(clip).toHaveCount(2);
  await page.keyboard.press('v');
  await expect(timeline(page).getByRole('button', { name: 'Blade tool' })).toHaveCount(0);

  // The switch loses nothing and is remembered.
  await page.getByRole('button', { name: 'Full view' }).click();
  await clip.first().click();
  for (const name of SHELVES) await expect(media(page).getByRole('button', { name, exact: true })).toBeVisible();
  for (const name of TOOLS) await expect(timeline(page).getByRole('button', { name, exact: true })).toBeVisible();
  await expect(clip).toHaveCount(2);
  await expect(inspector(page).getByText('In use')).toBeVisible();
  await picture(page, 'full-selected');
  const full = await buttons(page);
  console.warn(`full view, clip selected: ${full.length}`);
  await page.reload();
  await page.getByRole('button', { name: /^Simple 0:06/ }).click();
  await expect(page.getByRole('button', { name: 'Simple view' })).toBeVisible();
  await page.getByRole('button', { name: 'Simple view' }).click();
  await expect(timeline(page).getByRole('button', { name: 'Zoom in' })).toHaveCount(0);

  // A narrow window: nothing runs out of the bars.
  await page.setViewportSize({ width: 960, height: 700 });
  await clip.first().click();
  for (const view of ['simple', 'full']) {
    await picture(page, `${view}-960`);
    for (const bar of ['.ed-topbar', '.tl-toolbar', '.ed-viewer-head', '.ed-transport-row'])
      expect(await page.locator(bar).evaluate((node) => Math.max(...[...node.querySelectorAll('button')].map((item) => item.getBoundingClientRect().right)) - node.getBoundingClientRect().right), `${view} ${bar}`).toBeLessThanOrEqual(0.5);
    if (view === 'simple') await page.getByRole('button', { name: 'Full view' }).click();
  }
});
