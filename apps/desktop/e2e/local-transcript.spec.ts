import { execFileSync } from 'node:child_process';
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

const RATE = 16_000;
const soundOf = (file: string): Float32Array => {
  const { buffer, byteOffset, byteLength } = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-map', '0:a:0', '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'], { maxBuffer: 64 * 1024 * 1024 });
  return new Float32Array(buffer.slice(byteOffset, byteOffset + byteLength));
};
/** 1 when two parts are the same sound. Encoders shift it a little, so the best place within 0.05 s counts. */
const likeness = (a: Float32Array, aFrom: number, b: Float32Array, bFrom: number, length: number): number => {
  const size = Math.floor(length * RATE);
  const first = Math.floor(aFrom * RATE);
  let best = -1;
  for (let shift = -0.05 * RATE; shift <= 0.05 * RATE; shift++) {
    const second = Math.max(0, Math.floor(bFrom * RATE) + shift);
    let [both, one, two] = [0, 1e-12, 1e-12];
    for (let i = 0; i < size; i++) {
      const [x, y] = [a[first + i] ?? 0, b[second + i] ?? 0];
      both += x * y;
      one += x * x;
      two += y * y;
    }
    best = Math.max(best, both / Math.sqrt(one * two));
  }
  return best;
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
  const all = (await words().allTextContents()).map((word) => word.trim());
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
  expect((await words().allTextContents()).map((word) => word.trim())).toEqual(kept);
  expect((await bridge(page, 'getLocalProjectHistory', projectId)).undoCount).toBe(undoCount + 1);
  const cut = await content();
  const length = (clips: ReturnType<typeof allClips>) => Math.max(...clips.map((clip) => seconds(clip.start) + seconds(clip.duration)));
  expect(length(allClips(cut))).toBeLessThan(70);

  // The words are gone from the exported file too, and those next to them are not. Listening again is not exact.
  const heard = async (name: string) => {
    const target = join(dir, `${name}.mp4`);
    await exportTimeline(app, page, projectId, target);
    await chooseFiles(app, [target]);
    const file = (await bridge(page, 'importLocalProjectMedia', projectId)).find((asset) => asset.fileName === `${name}.mp4`)!;
    return (await listenTo(projectId, file.id)).map((word) => plain(word.text));
  };
  const exported = await heard('exported');
  // An um next to a cut is often not written down the second time, so its sound itself is compared below.
  const around = kept.slice(4, 16).map(plain).filter((word) => !/^(um|uh|er|hm+)$/.test(word));
  const near = exported.slice(0, 22);
  console.warn('cut out:', all.slice(10, 13).join(' '), '| should be there:', around.join(' '), '| in the file:', near.join(' '));
  expect(around.filter((word) => !near.includes(word)).length).toBeLessThanOrEqual(2);
  expect(near.join(' ')).not.toContain(all.slice(10, 13).map(plain).join(' '));
  const source = await listenTo(projectId, assets[0]!.id);
  const [original, result] = [soundOf(join(dir, 'talk.mp4')), soundOf(join(dir, 'exported.mp4'))];
  const pieces = allClips(cut).filter((clip) => clip.assetId === assets[0]!.id);
  const ums = source.slice(0, 22).filter((word, i) => (i < 10 || i > 12) && /^(um|uh|er|hm+)$/.test(plain(word.text)));
  expect(ums.length).toBeGreaterThan(0);
  for (const um of ums) {
    const middle = (um.startSeconds + um.endSeconds) / 2;
    const piece = pieces.find((clip) => seconds(clip.inPoint) <= middle && middle < seconds(clip.inPoint) + seconds(clip.duration));
    expect(piece, `${um.text} at ${um.startSeconds} was cut`).toBeDefined();
    const from = Math.max(um.startSeconds, seconds(piece!.inPoint));
    const to = Math.min(um.endSeconds, seconds(piece!.inPoint) + seconds(piece!.duration));
    const share = (to - from) / (um.endSeconds - um.startSeconds);
    const same = likeness(original, from, result, from - seconds(piece!.inPoint) + seconds(piece!.start), to - from);
    console.warn(`${um.text} at ${um.startSeconds.toFixed(2)}: ${Math.round(share * 100)}% kept, sound alike ${same.toFixed(2)}`);
    expect(share).toBeGreaterThan(0.8);
    expect(same).toBeGreaterThan(0.8);
  }

  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(words()).toHaveCount(all.length);
  expect((await content()).composition).toEqual(before.composition);

  // The um and uh can go in one step, except the first.
  const list = panel().getByRole('list', { name: 'Um, uh and the like' });
  const fillers = await list.getByRole('listitem').count();
  expect(fillers).toBeGreaterThan(3);
  await list.getByRole('checkbox').first().uncheck();
  await panel().getByRole('button', { name: 'Cut out: Um, uh and the like' }).click();
  // One of them can run into the word next to it, which is then left whole. The panel says that such a cut may not be exact.
  const left = all.length - fillers + 1;
  await expect.poll(() => words().count()).toBeLessThanOrEqual(left + 1);
  expect(await words().count()).toBeGreaterThanOrEqual(left);
  expect(await list.getByRole('listitem').count()).toBeLessThanOrEqual(2);
  await shot('fillers');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(words()).toHaveCount(all.length);

  // A word that is only in the part of the file that is not on the timeline opens the file there.
  const spoken = await listenTo(projectId, assets[0]!.id);
  const onTimeline = new Set(all.map(plain));
  const later = spoken.find((word) => word.startSeconds > 72 && plain(word.text).length > 4 && !onTimeline.has(plain(word.text)) && !exported.includes(plain(word.text)))!;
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

  // Captions leave the um out, and their key words get one color in one step.
  await page.getByRole('button', { name: 'Captions', exact: true }).click();
  const captions = page.getByRole('region', { name: 'Captions', exact: true });
  await captions.getByRole('button', { name: 'Make captions' }).click();
  await expect(captions.getByText(/^Added \d+ captions? to 1 clip\./)).toBeVisible({ timeout: 300_000 });
  const cues = async () => allClips(await content()).flatMap((clip) => clip.effects?.captions?.cues ?? []);
  expect((await cues()).map((cue) => cue.text).join(' ')).not.toMatch(/\b(um|uh)\b/i);
  await captions.getByRole('button', { name: 'Color key words' }).click();
  await expect(captions.getByText(/^Key words are colored/)).toBeVisible();
  const colored = (await cues()).filter((cue) => cue.marks);
  expect(colored.length).toBeGreaterThan(0);
  await shot('key-words');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(async () => (await cues()).some((cue) => cue.marks)).toBe(false);
});
