import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, test } from '@playwright/test';
import { assertServicesUp, launchApp, newUserDataDir, register, uniqueEmail, verifyEmailViaMailpit } from './support';

const execFileAsync = promisify(execFile);

test.beforeAll(assertServicesUp);

test('local import → graph timeline → persisted proposal → apply → render → export', async () => {
  test.setTimeout(300_000);
  const userDataDir = await newUserDataDir();
  const fixture = join(userDataDir, 'local-master.mp4');
  await execFileAsync('ffmpeg', [
    '-y',
    '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=6',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=6',
    '-c:v', 'libx264', '-c:a', 'aac', '-shortest', fixture,
  ]);
  const { app, page } = await launchApp(userDataDir);
  const email = uniqueEmail();
  await register(page, email);
  await verifyEmailViaMailpit(email);
  await page.getByRole('button', { name: 'I have verified' }).click();
  await page.getByRole('button', { name: 'Create your first project' }).click();
  await page.getByLabel('Name').fill('Local-first E2E');
  await page.getByRole('button', { name: 'Create project' }).click();

  await app.evaluate(({ dialog }, filePath) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [filePath] })) as typeof dialog.showOpenDialog;
  }, fixture);
  const media = page.getByRole('region', { name: 'Media' });
  await media.getByRole('button', { name: 'Import local' }).click();
  await expect(media.getByText('Local · indexed')).toBeVisible({ timeout: 90_000 });
  await media.getByRole('listitem').first().hover();
  await media.locator('.add-clip').first().click();
  await expect(page.getByRole('region', { name: 'Timeline' }).getByText('1 clip', { exact: true })).toBeVisible();

  const agent = page.getByRole('region', { name: 'Agent' });
  await agent.getByLabel('Message the agent').fill('Tighten pacing and drop silence');
  await agent.getByRole('button', { name: 'Send' }).click();
  const localProposal = agent.getByLabel('Local edit proposal');
  await expect(localProposal.getByText('Local edit diff')).toBeVisible({ timeout: 90_000 });
  await localProposal.getByRole('button', { name: 'Apply proposal' }).click();
  const confirm = page.getByRole('dialog');
  await confirm.getByRole('button', { name: /confirm/i }).click();

  await page.locator('.timeline-clip').first().click();
  await expect(page.getByRole('region', { name: 'Inspector' })).toBeVisible();

  await page.getByRole('button', { name: 'Deliver', exact: true }).click();
  const deliver = page.getByRole('region', { name: 'Deliver' });
  await expect(deliver).toBeVisible();
  await deliver.getByRole('button', { name: 'Render local MP4' }).click();
  await expect(deliver.locator('video')).toBeVisible({ timeout: 120_000 });
  const target = join(userDataDir, 'local-export.mp4');
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = (async () => ({ canceled: false, filePath })) as typeof dialog.showSaveDialog;
  }, target);
  await deliver.getByRole('button', { name: 'Export MP4' }).click();
  expect((await fs.stat(target)).size).toBeGreaterThan(1024);
  await app.close();
});
