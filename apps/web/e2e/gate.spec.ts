import { expect, test } from '@playwright/test';

test('a narrow window gets an explanation, and can still open the editor', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Use a computer for this one' })).toBeVisible();
  await page.getByRole('button', { name: 'Open it anyway' }).click();
  await expect(page.getByRole('heading', { name: 'Local projects' })).toBeVisible();
});
