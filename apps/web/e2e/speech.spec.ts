import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { addToTimeline, createProject, ffmpeg, importFiles, openEditor, workFolder } from './support';

/**
 * Speech in the browser with the real model. Needs apps/web/.cache/speech (scripts/speech-files.mjs) and ACP_E2E_TALK,
 * a video in which someone speaks English.
 */
const talk = process.env.ACP_E2E_TALK;

test('downloads the speech model once, then makes captions and cuts out words without sending anything', async ({ page }) => {
  test.skip(!talk, 'Set ACP_E2E_TALK.');
  test.setTimeout(900_000);
  const dir = await workFolder();
  await ffmpeg('-i', talk!, '-t', '40', '-c', 'copy', join(dir, 'talk.mp4'));
  const asked: string[] = [];
  page.on('request', (request) => {
    if (/^https?:/.test(request.url())) asked.push(`${request.method()} ${request.url()}`);
  });
  await openEditor(page);
  await createProject(page, 'Talk');
  await importFiles(page, [join(dir, 'talk.mp4')]);
  await addToTimeline(page, 'talk.mp4');

  // Nothing is downloaded before the user says so, and an unfinished download goes on where it stopped.
  await page.getByRole('button', { name: 'Captions', exact: true }).click();
  const captions = page.getByRole('region', { name: 'Captions', exact: true });
  await captions.getByRole('button', { name: 'Set up speech recognition' }).click();
  const dialog = page.getByRole('dialog', { name: 'Set up speech recognition' });
  await expect(dialog.getByText('Not on this computer yet. The download is 77 MB.')).toBeVisible();
  expect(asked.filter((line) => line.includes('/speech/'))).toEqual([]);
  await page.route('**/speech/decoder.1', (route) => route.abort());
  await dialog.getByRole('button', { name: 'Download', exact: true }).click();
  await expect(dialog.getByText(/The download stopped/)).toBeVisible({ timeout: 60_000 });
  await page.unroute('**/speech/decoder.1');
  await dialog.getByRole('button', { name: 'Continue download' }).click();
  await expect(dialog.getByText('Ready to use.')).toBeVisible({ timeout: 60_000 });
  expect(asked.filter((line) => line.endsWith('/speech/encoder.0'))).toHaveLength(1);
  await dialog.getByRole('button', { name: 'Continue', exact: true }).click();

  // Cancel, then listen to the end.
  await captions.getByRole('button', { name: 'Make captions' }).click();
  await captions.getByRole('button', { name: 'Cancel' }).click();
  await expect(captions.getByRole('button', { name: 'Make captions' })).toBeVisible();
  await captions.getByRole('button', { name: 'Make captions' }).click();
  const started = Date.now();
  await expect(captions.getByText(/^Added \d+ captions? to 1 clip\./)).toBeVisible({ timeout: 600_000 });
  console.warn(`40 s of speech took ${Math.round((Date.now() - started) / 1000)} s, isolated: ${await page.evaluate(() => crossOriginIsolated)}`);
  await captions.getByRole('button', { name: 'Color key words' }).click();
  await expect(captions.getByText(/^Key words are colored/)).toBeVisible();

  // The words are kept, also after a reload.
  await page.reload();
  await page.getByText('Talk', { exact: true }).first().click();
  await page.getByRole('button', { name: 'Transcript', exact: true }).click();
  const panel = page.getByRole('region', { name: 'Transcript', exact: true });
  const words = panel.getByRole('option');
  await expect(words.first()).toBeVisible();
  const all = await words.allInnerTexts();
  console.warn(all.join(' '));
  expect(all.join(' ')).toMatch(process.env.ACP_E2E_TALK_SAYS ? new RegExp(process.env.ACP_E2E_TALK_SAYS, 'i') : /\w/);
  await words.nth(5).click();
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Delete');
  await expect(words).toHaveCount(all.length - 2);
  expect(await words.allInnerTexts()).toEqual([...all.slice(0, 5), ...all.slice(7)]);
  if (process.env.PT_OUT) await page.screenshot({ path: join(process.env.PT_OUT, 'speech-web.png') });
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(words).toHaveCount(all.length);
  await panel.getByRole('button', { name: 'Cut out: Um, uh and the like' }).click();
  await expect(panel.getByRole('button', { name: 'Cut out: Um, uh and the like' })).toBeDisabled();

  // Every request went to the site itself, and none of them carried anything.
  const own = new URL(page.url()).origin;
  expect(asked.filter((line) => !line.startsWith(`GET ${own}/`))).toEqual([]);
});
