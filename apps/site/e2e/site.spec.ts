import { expect, test } from '@playwright/test';

const PAGES = ['/', '/features/', '/editor/', '/windows/', '/pricing/', '/privacy/', '/faq/'];

test('every link on every page leads somewhere, and nothing scrolls sideways on a phone', async ({ page, request }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const links = new Set<string>();
  for (const path of PAGES) {
    await page.goto(path);
    await expect(page.locator('h1')).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0);
    for (const link of await page.locator('a[href]').evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).href))) links.add(link.split('#')[0]!);
  }
  for (const link of links) {
    const response = await request.get(link);
    expect(response.status(), link).toBe(200);
    // The preview server answers an unknown address with the home page or a 404. Every real page has its own title.
    if (link.endsWith('/') && !link.endsWith('4321/')) expect(await response.text(), link).not.toContain('edit video without uploading it</title>');
  }
});

test('Open the editor opens the real editor', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('main').getByRole('link', { name: 'Open the editor' }).first().click();
  await expect(page.getByRole('heading', { name: 'Local projects', exact: true })).toBeVisible();
});

test.describe('the timeline on the home page', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('splits, deletes, trims and undoes', async ({ page }) => {
    await page.goto('/');
    const demo = page.locator('#demo');
    const clips = demo.locator('.clip');
    await expect(clips).toHaveCount(4);
    await demo.getByRole('button', { name: 'Split' }).click();
    await expect(clips).toHaveCount(5);
    await clips.nth(1).getByRole('button').click();
    await demo.getByRole('button', { name: 'Delete' }).click();
    await expect(clips).toHaveCount(4);
    await demo.getByRole('button', { name: 'Undo' }).click();
    await demo.getByRole('button', { name: 'Undo' }).click();
    await expect(clips).toHaveCount(4);

    const last = clips.nth(3);
    await last.getByRole('button').click();
    const before = (await last.boundingBox())!;
    const handle = (await last.locator('[data-edge="start"]').boundingBox())!;
    await page.mouse.move(handle.x + 4, handle.y + 40);
    await page.mouse.down();
    await page.mouse.move(handle.x + 104, handle.y + 40, { steps: 5 });
    await page.mouse.up();
    expect(before.width - (await last.boundingBox())!.width).toBeCloseTo(100, -1);
    await expect(last).toHaveClass(/is-selected/);
  });

  test('works from the keyboard and does not play by itself when less motion is asked for', async ({ page }) => {
    await page.goto('/');
    const demo = page.locator('#demo');
    await page.waitForTimeout(1200);
    await expect(demo.getByRole('button', { name: 'Play' })).toBeVisible();
    await demo.getByRole('slider', { name: 'Playhead' }).focus();
    for (let i = 0; i < 3; i++) await page.keyboard.press('PageUp');
    await page.keyboard.press('s');
    await expect(demo.locator('.clip')).toHaveCount(5);
    await page.keyboard.press('Control+z');
    await expect(demo.locator('.clip')).toHaveCount(4);
  });
});

test('the demo plays once by itself, and Pause stops it', async ({ page }) => {
  await page.goto('/');
  const pause = page.locator('#demo').getByRole('button', { name: 'Pause' });
  await pause.click();
  const clock = page.locator('[data-demo="clock"]');
  const at = await clock.textContent();
  await page.waitForTimeout(500);
  expect(await clock.textContent()).toBe(at);
});
