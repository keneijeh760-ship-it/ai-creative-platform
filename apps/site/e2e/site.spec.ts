import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

const PAGES = ['/', '/features/', '/how-it-works/', '/editor/', '/pricing/', '/download/', '/support/', '/terms/', '/refunds/', '/privacy/', '/404.html'];
/** The same site with the unapproved legal pages in it. */
const REVIEW = 'http://localhost:4332';
const axe = createRequire(import.meta.url).resolve('axe-core');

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
    if (link.startsWith('mailto:')) {
      expect(link).toMatch(/^mailto:support@clipaide\.app(\?|$)/);
      continue;
    }
    // Only asked about, not fetched, when it is elsewhere: the installer is 150 MB.
    const response = await (link.startsWith('http://localhost') ? request.get(link) : request.head(link));
    expect(response.status(), link).toBe(200);
    // The preview server answers an unknown address with the home page or a 404. Every real page has its own title.
    if (link.endsWith('/') && !link.endsWith('4331/')) expect(await response.text(), link).not.toContain('edit video without uploading it</title>');
  }
});

for (const path of [...PAGES, ...['terms', 'refunds', 'privacy'].map((id) => `${REVIEW}/${id}/`)]) {
  test(`${path} passes axe on a computer and on a phone`, async ({ page }) => {
    for (const [name, width, height] of [['computer', 1440, 900], ['phone', 360, 740]] as const) {
      await page.setViewportSize({ width, height });
      await page.goto(path);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), name).toBeLessThanOrEqual(0);
      await page.addScriptTag({ path: axe });
      const problems = await page.evaluate(async () => {
        const { violations } = await (window as unknown as { axe: { run: () => Promise<{ violations: { id: string; nodes: { html: string }[] }[] }> } }).axe.run();
        return violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.html).join(' ')}`);
      });
      expect(problems, name).toEqual([]);
      // SITE_SHOTS=folder saves a picture of every page to look at.
      if (process.env.SITE_SHOTS) {
        mkdirSync(process.env.SITE_SHOTS, { recursive: true });
        // Pictures load when they come near the window, so a full page capture needs them fetched first.
        await page.evaluate(() => Promise.all([...document.images].map((image) => ((image.loading = 'eager'), image.decode().catch(() => undefined)))));
        const id = path.replace(REVIEW, 'draft').replace(/\W+/g, '-').replace(/^-|-$/g, '') || 'home';
        await page.screenshot({ path: join(process.env.SITE_SHOTS, `${name}-${id}.png`), fullPage: true });
      }
    }
  });
}

test('every link and button on the new pages can be reached and seen with the keyboard', async ({ page }) => {
  for (const path of ['/pricing/', '/download/', '/support/', '/how-it-works/']) {
    await page.goto(path);
    const stops = await page.locator('a[href], button, [tabindex="0"]').count();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to the content' }), path).toBeInViewport();
    for (let i = 1; i < stops; i++) {
      await page.keyboard.press('Tab');
      const focused = page.locator(':focus');
      await expect(focused, path).toBeInViewport();
      expect(await focused.evaluate((element) => getComputedStyle(element).outlineStyle), path).toBe('solid');
    }
  }
});

test('a normal build hides the legal drafts, and the review copy keeps search engines out', async ({ page, request }) => {
  await page.goto('/privacy/');
  await expect(page.getByText('This page is not published yet.')).toBeVisible();
  await page.goto(`${REVIEW}/privacy/`);
  await expect(page.getByText('Do not publish it.')).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
  expect(await (await request.get(`${REVIEW}/robots.txt`)).text()).toContain('Disallow: /');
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
