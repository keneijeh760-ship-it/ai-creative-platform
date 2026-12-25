import { join } from 'node:path';
import { type ElectronApplication, type Page, expect, test } from '@playwright/test';
import {
  allClips,
  bridge,
  createProject,
  launchApp,
  makeVideo,
  newUserDataDir,
  openProject,
  programMonitor,
} from './support';

/** Inspector and track controls through the real UI: what the user sets is previewed, stored, undoable and survives restart. */

let app: ElectronApplication;
let page: Page;
let dir: string;
let projectId: string;

test.beforeEach(async () => {
  dir = await newUserDataDir();
  ({ app, page } = await launchApp(dir));
  const project = await createProject(app, page, 'Inspector', [await makeVideo(join(dir, 'clip.mp4'), 4)]);
  projectId = project.projectId;
  await bridge(page, 'addLocalClip', projectId, { assetId: project.assets[0]!.id, trackKind: 'VIDEO' });
  await openProject(page, 'Inspector');
});
test.afterEach(async () => {
  await app.close();
});

const timeline = () => page.getByRole('region', { name: 'Timeline', exact: true });
const inspector = () => page.getByRole('region', { name: 'Inspector', exact: true });
const saturation = () => inspector().getByRole('slider', { name: 'Saturation' });
const storedEffects = async () =>
  allClips(await bridge(page, 'getLocalProjectContent', projectId))[0]!.effects;

test('an inspector change shows in the monitor, is one undo step, and is still there after restart', async () => {
  await timeline().locator('.timeline-clip').first().click();
  const picture = programMonitor(page).locator('video').filter({ visible: true }).first();
  await expect
    .poll(() => picture.evaluate((el: HTMLVideoElement) => el.readyState))
    .toBeGreaterThanOrEqual(2);
  const before = await picture.screenshot();
  const { undoCount } = await bridge(page, 'getLocalProjectHistory', projectId);

  const value = inspector().getByRole('textbox', { name: 'Saturation value' });
  await value.fill('0');
  await value.press('Enter');
  await expect.poll(async () => (await storedEffects())?.color?.saturation).toBe(0);
  expect((await bridge(page, 'getLocalProjectHistory', projectId)).undoCount).toBe(undoCount + 1);
  expect((await picture.screenshot()).equals(before)).toBe(false);

  await app.close();
  ({ app, page } = await launchApp(dir));
  await openProject(page, 'Inspector');
  await timeline().locator('.timeline-clip').first().click();
  await expect(saturation()).toHaveValue('0');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(saturation()).toHaveValue('100');
  await expect.poll(storedEffects).toBeNull();
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(saturation()).toHaveValue('0');
});

test('dragging a slider writes one history entry', async () => {
  await timeline().locator('.timeline-clip').first().click();
  const { undoCount } = await bridge(page, 'getLocalProjectHistory', projectId);
  await saturation().scrollIntoViewIfNeeded();
  const box = (await saturation().boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width / 3, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.9, y, { steps: 15 });
  await page.mouse.up();
  await expect.poll(async () => (await storedEffects())?.color?.saturation ?? 0).toBeGreaterThan(2);
  await page.waitForTimeout(800);
  expect((await bridge(page, 'getLocalProjectHistory', projectId)).undoCount).toBe(undoCount + 1);
});

test('hiding a video track clears the monitor, and locking it stops edits', async () => {
  const picture = programMonitor(page).locator('video').filter({ visible: true });
  await expect(picture).toHaveCount(1);
  await timeline().getByRole('button', { name: 'Mute V1', exact: true }).click();
  await expect(picture).toHaveCount(0);
  await timeline().getByRole('button', { name: 'Mute V1', exact: true }).click();
  await expect(picture).toHaveCount(1);

  await timeline().getByRole('button', { name: 'Lock V1', exact: true }).click();
  await expect
    .poll(
      async () =>
        (await bridge(page, 'getLocalProjectContent', projectId)).composition.tracks.find(
          (t) => t.clips.length > 0,
        )?.locked,
    )
    .toBe(true);
  // A clip on a locked track is aria-disabled but can still be selected to look at its settings.
  await expect(timeline().locator('.timeline-clip').first()).toHaveAttribute('aria-disabled', 'true');
  await timeline().locator('.timeline-clip').first().click({ force: true });
  await expect(saturation()).toBeDisabled();
  await page.keyboard.press('Delete');
  await page.waitForTimeout(500);
  expect(allClips(await bridge(page, 'getLocalProjectContent', projectId))).toHaveLength(1);
});
