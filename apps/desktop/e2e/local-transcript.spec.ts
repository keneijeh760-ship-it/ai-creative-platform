import { copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import type { DesktopBridge } from '../src/shared/bridge';
import { allClips, at, bridge, chooseFiles, createProject, exportTimeline, launchApp, newUserDataDir, openProject, seconds } from './support';

/** Editing by words, with real speech. ACP_E2E_TALK is one video of about 100 s in which someone speaks English. */

const talk = process.env.ACP_E2E_TALK;
const plain = (word: string) => word.toLowerCase().replace(/[^a-z0-9']/g, '');

let app: ElectronApplication;
let page: Page;
test.afterEach(async () => {
  await app?.close();
});

const panel = () => page.getByRole('region', { name: 'Transcript', exact: true });
const words = () => panel().getByRole('option');
const shot = async (name: string) => {
  if (process.env.ACP_E2E_SHOTS) await page.screenshot({ path: join(process.env.ACP_E2E_SHOTS, `${name}.png`) });
};

/** Listens to one file and gives its words, through the same calls as the panel. */
const listenTo = (projectId: string, assetId: string) =>
  page.evaluate(
    async ([project, asset]) => {
      const speech = (window as unknown as { acp: DesktopBridge }).acp.captions.speech!;
      let job = await speech.listen(project!, [asset!]);
      while (job.status === 'RUNNING') {
        await new Promise((done) => setTimeout(done, 300));
        job = (await speech.get(job.id)) ?? job;
      }
      if (job.status !== 'SUCCEEDED') throw new Error(job.error ?? job.status);
      return (await speech.words(project!)).find((file) => file.assetId === asset)!.words!;
    },
    [projectId, assetId] as const,
  );

test('words are written down, cut out of the video, found again, and made into short videos', async () => {
  test.skip(!talk || !process.env.WHISPER_MODEL, 'Set WHISPER_PATH, WHISPER_MODEL and ACP_E2E_TALK.');
  test.setTimeout(600_000);
  const dir = await newUserDataDir();
  await copyFile(talk!, join(dir, 'talk.mp4'));
  ({ app, page } = await launchApp(dir));
  const { projectId, assets } = await createProject(app, page, 'Long talk', [join(dir, 'talk.mp4')]);
  await bridge(page, 'addLocalClip', projectId, { assetId: assets[0]!.id, trackKind: 'VIDEO', inPoint: at(0), outPoint: at(70) });
  await openProject(page, 'Long talk');
  const content = () => bridge(page, 'getLocalProjectContent', projectId);
  const before = await content();
  const { undoCount } = await bridge(page, 'getLocalProjectHistory', projectId);

  await page.getByRole('button', { name: 'Transcript', exact: true }).click();
  await panel().getByRole('button', { name: 'Write down what is said' }).click();
  await expect(words().first()).toBeVisible({ timeout: 300_000 });
  const all = await words().allInnerTexts();
  expect(all.length).toBeGreaterThan(40);
  await shot('transcript');

  // Cut out three words with the keyboard.
  await words().nth(10).click();
  await expect(words().nth(10)).toHaveClass(/is-said/);
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Shift+ArrowRight');
  await expect(panel().getByRole('button', { name: 'Cut out 3 words' })).toBeVisible();
  await page.keyboard.press('Delete');
  const kept = [...all.slice(0, 10), ...all.slice(13)];
  await expect(words()).toHaveCount(kept.length);
  expect(await words().allInnerTexts()).toEqual(kept);
  expect((await bridge(page, 'getLocalProjectHistory', projectId)).undoCount).toBe(undoCount + 1);
  const cut = await content();
  const length = (clips: ReturnType<typeof allClips>) => Math.max(...clips.map((clip) => seconds(clip.start) + seconds(clip.duration)));
  expect(length(allClips(cut))).toBeLessThan(70);

  // The words are gone from the exported file too. Listening again is not exact, so most words must agree.
  const heard = async (name: string) => {
    const target = join(dir, `${name}.mp4`);
    await exportTimeline(app, page, projectId, target);
    await chooseFiles(app, [target]);
    const file = (await bridge(page, 'importLocalProjectMedia', projectId)).find((asset) => asset.fileName === `${name}.mp4`)!;
    return (await listenTo(projectId, file.id)).map((word) => word.text);
  };
  const exported = await heard('exported');
  console.log('cut out:', all.slice(8, 15).join(' '), '| kept:', kept.slice(6, 14).join(' '), '| in the file:', exported.slice(5, 16).join(' '));
  const missing = [...new Set(kept.map(plain))].filter((word) => word && !exported.map(plain).includes(word));
  console.log(`words of the text that are missing in the file: ${missing.length} of ${new Set(kept.map(plain)).size}: ${missing.join(' ')}`);
  expect(missing.length).toBeLessThan(kept.length * 0.12);

  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(words()).toHaveCount(all.length);
  expect((await content()).composition).toEqual(before.composition);

  // A word that is only in the part of the file that is not on the timeline opens the file there.
  const spoken = await listenTo(projectId, assets[0]!.id);
  const onTimeline = new Set(all.map(plain));
  const later = spoken.find((word) => word.startSeconds > 72 && plain(word.text).length > 4 && !onTimeline.has(plain(word.text)) && !exported.map(plain).includes(plain(word.text)))!;
  const search = panel().getByRole('searchbox', { name: 'Find what was said' });
  await search.fill(all[20]!);
  await panel().getByRole('list', { name: 'Places where it is said' }).getByRole('button').first().click();
  await search.fill(later.text);
  await expect(panel().getByRole('list', { name: 'Places where it is said' }).getByRole('button').first()).toContainText('talk.mp4');
  await panel().getByRole('list', { name: 'Places where it is said' }).getByRole('button').first().click();
  await expect.poll(() => page.locator('video').evaluateAll((videos) => videos.map((video) => (video as HTMLVideoElement).currentTime))).toEqual(expect.arrayContaining([expect.closeTo(later.startSeconds, 0)]));
  await shot('search');
  await search.fill('');

  await panel().getByRole('button', { name: 'Find parts' }).click();
  const found = panel().getByRole('list', { name: 'Parts found' }).getByRole('listitem');
  await expect(found.first()).toBeVisible();
  await shot('shorts');
  const count = await found.count();
  await panel().getByRole('button', { name: /^Make \d projects?$/ }).click();
  await expect(panel().getByText(/new projects? made/)).toBeVisible();
  const { projects } = await bridge(page, 'listLocalProjects');
  expect(projects).toHaveLength(count + 1);
  const short = await bridge(page, 'getLocalProjectContent', projects.find((project) => project.projectId !== projectId)!.projectId);
  expect(length(allClips(short))).toBeGreaterThanOrEqual(14.9);
  expect(length(allClips(short))).toBeLessThanOrEqual(60.1);
  expect(short.composition.height).toBeGreaterThan(short.composition.width);
  expect((await content()).composition).toEqual(before.composition);
});
