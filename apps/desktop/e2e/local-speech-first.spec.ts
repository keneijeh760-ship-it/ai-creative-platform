import { createReadStream, existsSync } from 'node:fs';
import { stat, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { basename, join } from 'node:path';
import { type ElectronApplication, type Page, expect, test } from '@playwright/test';
import { bridge, createProject, launchApp, makeVideo, newUserDataDir, openProject } from './support';

/** A new computer: the assistant has to ask for speech recognition itself, or its edits have no captions. */

let app: ElectronApplication;
let page: Page;
let server: Server | null = null;
test.afterEach(async () => {
  await app.close();
  server?.close();
  server = null;
});

const SCRIPTS = [
  { match: 'make this good', turns: [{ toolCalls: [{ name: 'finish', input: { summary: 'The edit was made.', leftUndone: [] } }] }] },
];
const FILES = process.env.ACP_E2E_SPEECH_FILES;

const panel = () => page.getByRole('region', { name: 'Assistant', exact: true });
const words = () => panel().getByRole('textbox', { name: 'Ask the assistant to edit' });
const dialog = () => page.getByRole('dialog', { name: 'Set up speech recognition' });
const tasks = () => panel().getByRole('article', { name: /^Task: / });

async function open(source: string): Promise<void> {
  const dir = await newUserDataDir();
  const scripts = join(dir, 'scripts.json');
  await writeFile(scripts, JSON.stringify(SCRIPTS));
  const env = { ACP_LOCAL_DIRECTOR_MODE: 'mock', ACP_AGENT_SCRIPTED_MODEL: scripts, WHISPER_MODEL: '', WHISPER_PATH: '', ACP_SPEECH_TEST_SOURCE: source };
  ({ app, page } = await launchApp(dir, { env }));
  const { projectId, assets } = await createProject(app, page, 'New computer', [await makeVideo(join(dir, 'clip.mp4'), 4)]);
  await bridge(page, 'addLocalClip', projectId, { assetId: assets[0]!.id, trackKind: 'VIDEO' });
  await openProject(page, 'New computer');
  await page.evaluate(() => sessionStorage.setItem('clipaide.edit-without-speech', 'no'));
  const toggle = page.getByRole('button', { name: 'Assistant panel', exact: true });
  if ((await toggle.getAttribute('aria-pressed')) !== 'true') await toggle.click();
}
async function ask(): Promise<void> {
  await words().fill('make this good');
  await panel().getByRole('button', { name: 'Send', exact: true }).click();
}

test('the assistant asks for speech recognition before its first edit, and the user can go on without it', async () => {
  // Nothing answers there, so the download fails.
  await open('http://127.0.0.1:9');
  await ask();
  await expect(dialog().getByText(/The assistant needs this to hear your video/)).toBeVisible();
  await expect(tasks()).toHaveCount(0);

  await dialog().getByRole('button', { name: 'Download', exact: true }).click();
  await expect(dialog().getByRole('alert')).toBeVisible({ timeout: 30_000 });
  await expect(tasks()).toHaveCount(0);

  await page.keyboard.press('Escape');
  await expect(dialog()).toHaveCount(0);
  await expect(words()).toHaveValue('make this good');
  await expect(tasks()).toHaveCount(0);

  await ask();
  await dialog().getByRole('button', { name: 'Edit without it' }).click();
  await expect(panel().getByText('The edit was made.')).toBeVisible({ timeout: 30_000 });

  await ask();
  await expect(tasks()).toHaveCount(2, { timeout: 30_000 });
  await expect(dialog()).toHaveCount(0);
});

test('the edit starts by itself when the download is done', async () => {
  test.skip(!FILES, 'Set ACP_E2E_SPEECH_FILES to a folder with both speech files.');
  test.setTimeout(240_000);
  server = createServer((req, res) => {
    const file = join(FILES!, basename(req.url ?? ''));
    if (!existsSync(file)) return void res.writeHead(404).end();
    void stat(file).then(({ size }) => {
      res.writeHead(200, { 'content-length': size });
      createReadStream(file).pipe(res);
    });
  });
  await new Promise<void>((done) => server!.listen(0, '127.0.0.1', done));
  await open(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  await ask();
  await dialog().getByRole('button', { name: 'Download', exact: true }).click();
  await expect(dialog()).toHaveCount(0, { timeout: 180_000 });
  await expect(panel().getByText('The edit was made.')).toBeVisible({ timeout: 30_000 });
});
