import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { assertServicesUp, launchApp, newUserDataDir, register, uniqueEmail, verifyEmailViaMailpit } from './support';

test.beforeAll(assertServicesUp);

/**
 * The core journey through the desktop UI against the running stack (API, control-plane worker, Python AI worker).
 * Uses the labelled mock providers, so it also checks that mock output is never presented as real.
 */
test('brief → interpretation → approve direction → generate with confirmation → inspect, download and delete', async () => {
  test.setTimeout(240_000);
  const userDataDir = await newUserDataDir();
  const email = uniqueEmail();
  const { app, page } = await launchApp(userDataDir);

  await register(page, email);
  await verifyEmailViaMailpit(email);
  await page.getByRole('button', { name: 'I have verified' }).click();
  await expect(page.getByText('to run AI jobs')).toBeHidden();
  await page.getByRole('radio', { name: 'Guided' }).click();

  await page.getByRole('button', { name: 'Create your first project' }).click();
  await page.getByLabel('Name').fill('Journey project');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Journey project' })).toBeVisible();

  await page.getByLabel('What do you want to create?').fill('A launch visual for a solar-powered phone charger aimed at students in Lagos.');
  await page.getByRole('region', { name: 'Brief' }).getByLabel('Aspect ratio').selectOption('1:1');
  await page.getByLabel('Must include').fill('the charger');
  await page.getByLabel('Must include').press('Enter');
  await page.getByRole('button', { name: 'Save brief' }).click();
  await expect(page.getByText(/Version 1/)).toBeVisible();

  // Creative Director: proposals are labelled as mock and need explicit approval.
  const directionsPanel = page.getByRole('region', { name: 'Creative directions' });
  await directionsPanel.getByRole('button', { name: 'Interpret brief' }).click();
  const cards = directionsPanel.getByRole('article');
  await expect(cards).toHaveCount(3, { timeout: 60_000 });
  await expect(directionsPanel.getByText('Mock output')).toBeVisible();
  const first = cards.first();
  const title = (await first.getByRole('heading').textContent())!;
  await first.getByRole('button', { name: 'Approve' }).click();
  await expect(first.getByText('Approved')).toBeVisible();

  // Generation: prompt comes from the approved direction; the cost is confirmed before anything is reserved.
  const generatePanel = page.getByRole('region', { name: 'Generate images' });
  await expect(generatePanel.getByText(title)).toBeVisible();
  await expect(generatePanel.getByLabel('Prompt')).not.toHaveValue('');
  await generatePanel.getByLabel('Images').selectOption('2');
  await expect(generatePanel.getByText(/Estimated 2 credits/)).toBeVisible();
  await generatePanel.getByRole('button', { name: 'Generate' }).click();
  const confirm = page.getByRole('dialog', { name: 'Confirm generation' });
  await expect(confirm.getByText(/Up to 2 credits will be reserved/)).toBeVisible();
  await confirm.getByRole('button', { name: 'Confirm' }).click();

  const gallery = page.getByRole('region', { name: 'Assets' });
  await expect(gallery.getByRole('listitem')).toHaveCount(2, { timeout: 90_000 });
  await expect(generatePanel.getByText('2 credits charged')).toBeVisible();
  // Images actually load (presigned URL, CSP and storage all line up).
  await expect
    .poll(() => gallery.locator('img').first().evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0), { timeout: 20_000 })
    .toBe(true);

  // Inspector shows provenance and the mock disclaimer.
  await gallery.getByRole('listitem').first().click();
  const inspector = gallery.getByLabel('Asset details');
  await expect(inspector.getByText(/mock placeholder produced for development/)).toBeVisible();
  await expect(inspector.getByText('mock-image-v1 (mock)')).toBeVisible();

  // Download goes through the main process to a user-chosen path (the save dialog is stubbed for the test).
  const target = join(userDataDir, 'downloaded.png');
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = (async () => ({ canceled: false, filePath })) as typeof dialog.showSaveDialog;
  }, target);
  await inspector.getByRole('button', { name: 'Download' }).click();
  await expect(inspector.getByText(`Saved to ${target}`)).toBeVisible();
  const bytes = await readFile(target);
  expect(bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(true);

  // Deleting is high risk and needs confirmation.
  await inspector.getByRole('button', { name: 'Delete' }).click();
  const del = page.getByRole('dialog', { name: 'Delete asset?' });
  await expect(del.getByText(/permanent/)).toBeVisible();
  await del.getByRole('button', { name: 'Delete' }).click();
  await expect(gallery.getByRole('listitem')).toHaveCount(1);

  // Advanced mode shows the full operation history, including the agent's contribution.
  await page.getByRole('radio', { name: 'Advanced' }).click();
  const history = page.getByRole('region', { name: 'History' });
  await expect(history.getByText(/Creative Director proposed 3 directions/)).toBeVisible();
  await expect(history.getByText('Deleted an asset')).toBeVisible();

  await page.screenshot({ path: join(__dirname, '..', 'test-results', 'journey.png'), fullPage: true });
  await app.close();
});
