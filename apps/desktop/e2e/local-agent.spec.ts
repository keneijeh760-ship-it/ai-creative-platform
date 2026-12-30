import { join } from 'node:path';
import { type ElectronApplication, type Page, expect, test } from '@playwright/test';
import {
  allClips,
  at,
  bridge,
  createProject,
  launchApp,
  makeVideo,
  newUserDataDir,
  openProject,
} from './support';

/** The assistant panel in the local editor: propose, reject, apply, undo and stale handling through the real UI. */

let app: ElectronApplication;
let page: Page;
let projectId: string;

test.beforeEach(async () => {
  const dir = await newUserDataDir();
  ({ app, page } = await launchApp(dir, { env: { ACP_LOCAL_DIRECTOR_MODE: 'mock' } }));
  const project = await createProject(app, page, 'Assistant', [await makeVideo(join(dir, 'clip.mp4'), 6)]);
  projectId = project.projectId;
  await bridge(page, 'addLocalClip', projectId, { assetId: project.assets[0]!.id, trackKind: 'VIDEO' });
  await openProject(page, 'Assistant');
});
test.afterEach(async () => {
  await app.close();
});

const assistant = () => page.getByRole('region', { name: 'Assistant', exact: true });
const apply = () => assistant().getByRole('button', { name: 'Apply', exact: true });
const reject = () => assistant().getByRole('button', { name: 'Reject', exact: true });

async function send(text: string): Promise<void> {
  // Narrow windows start with the panel closed.
  const toggle = page.getByRole('button', { name: 'Assistant panel', exact: true });
  if ((await toggle.getAttribute('aria-pressed')) !== 'true') await toggle.click();
  await assistant().getByRole('textbox', { name: 'Ask the assistant to edit' }).fill(text);
  await assistant().getByRole('button', { name: 'Send', exact: true }).click();
}

async function ask(text: string): Promise<void> {
  await send(text);
  await expect(apply()).toBeVisible({ timeout: 30_000 });
}

test('rejecting a proposal leaves the project untouched', async () => {
  const before = await bridge(page, 'getLocalProjectContent', projectId);
  await ask('Keep from 1s to 3s');
  await reject().click();
  await expect(apply()).toHaveCount(0);
  expect(await bridge(page, 'getLocalProjectContent', projectId)).toEqual(before);
});

test('an applied proposal is undone with one Undo', async () => {
  const before = await bridge(page, 'getLocalProjectContent', projectId);
  await ask('Keep from 1s to 3s');
  await apply().click();
  await expect
    .poll(async () => (await bridge(page, 'getLocalProjectContent', projectId)).revision)
    .toBeGreaterThan(before.revision);
  await expect(apply()).toHaveCount(0);
  expect(allClips(await bridge(page, 'getLocalProjectContent', projectId))).not.toEqual(allClips(before));
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect
    .poll(async () => allClips(await bridge(page, 'getLocalProjectContent', projectId)))
    .toEqual(allClips(before));
});

test('a proposal made before another edit is refused', async () => {
  await ask('Keep from 1s to 3s');
  const clip = allClips(await bridge(page, 'getLocalProjectContent', projectId))[0]!;
  const moved = await bridge(page, 'moveLocalClip', projectId, { clipId: clip.id, start: at(2) });
  await apply().click();
  await expect(assistant().getByRole('alert')).toContainText(
    'The timeline changed after this edit was prepared.',
  );
  await expect(apply()).toHaveCount(0);
  expect(await bridge(page, 'getLocalProjectContent', projectId)).toEqual(moved);
});

test('mock output is labelled as mock', async () => {
  await ask('Keep from 1s to 3s');
  await expect(assistant().getByText('Built-in rules, not AI')).toBeVisible();
});

test('full auto is explained once, then applies an edit without a question', async () => {
  const before = await bridge(page, 'getLocalProjectContent', projectId);
  await assistant().getByRole('button', { name: 'How it works: Quick edit' }).click();
  await page.getByRole('menuitemradio', { name: /^Full auto/ }).click();
  await page.getByRole('dialog', { name: 'Turn on Full auto?' }).getByRole('button', { name: 'Turn on' }).click();
  await send('Keep from 1s to 3s');
  await expect(assistant().getByText('Applied to the timeline')).toBeVisible({ timeout: 30_000 });
  await expect(assistant().getByText('Built-in rules, not AI')).toBeVisible();
  expect((await bridge(page, 'getLocalProjectContent', projectId)).revision).toBe(before.revision + 1);
  await assistant().getByRole('button', { name: 'Undo this edit' }).click();
  await expect(assistant().getByText('Applied, then undone.')).toBeVisible();
  await page.reload();
  await openProject(page, 'Assistant');
  await expect(assistant().getByRole('button', { name: 'How it works: Full auto' })).toBeVisible();
});

test('a request it cannot carry out gets a plain answer and changes nothing', async () => {
  const before = await bridge(page, 'getLocalProjectContent', projectId);
  await send('Tighten this clip');
  const answer = assistant().getByRole('alert');
  await expect(answer).toBeVisible({ timeout: 30_000 });
  await expect(answer).not.toContainText('Error invoking remote method');
  await expect(apply()).toHaveCount(0);
  expect(await bridge(page, 'getLocalProjectContent', projectId)).toEqual(before);
});

test('a filter, text and a sound of the app come from one request and go with one Undo', async () => {
  const before = await bridge(page, 'getLocalProjectContent', projectId);
  await ask('Add the Sepia filter and add the title "Buenos días" at the top at 1s and add a whoosh at 1s');
  await expect(assistant().getByText('Buenos días', { exact: true })).toBeVisible();
  await expect(assistant().getByText('Whoosh', { exact: true })).toBeVisible();
  // Nothing comes into the project before the yes.
  expect((await bridge(page, 'getLocalProjectContent', projectId)).revision).toBe(before.revision);
  await apply().click();
  await expect(assistant().getByText('Applied to the timeline')).toBeVisible({ timeout: 30_000 });
  const after = await bridge(page, 'getLocalProjectContent', projectId);
  expect(allClips(after).map((clip) => clip.label).sort()).toEqual(['Whoosh.wav', 'clip.mp4']);
  expect(allClips(after).find((clip) => clip.label === 'clip.mp4')!.effects).toEqual({ look: { id: 'sepia' } });
  expect(after.composition.titles).toMatchObject([{ text: 'Buenos días', startSeconds: 1, durationSeconds: 3 }]);
  await assistant().getByRole('button', { name: 'Undo this edit' }).click();
  await expect(assistant().getByText('Applied, then undone.')).toBeVisible();
  const undone = await bridge(page, 'getLocalProjectContent', projectId);
  expect(undone.composition).toEqual(before.composition);
});
