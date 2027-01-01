import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { allClips, bridge, createProject, exportTimeline, ffmpeg, launchApp, newUserDataDir, openProject, probe, seconds } from './support';

/** "Make my first cut" with real speech. ACP_E2E_TALK is a video in which someone speaks English. The agent is a script here, not AI. */

const talk = process.env.ACP_E2E_TALK;
let app: ElectronApplication;
let page: Page;
test.afterEach(async () => {
  await app?.close();
});
const shot = async (name: string) => {
  if (process.env.ACP_E2E_SHOTS) await page.screenshot({ path: join(process.env.ACP_E2E_SHOTS, `${name}.png`) });
};
const step = (name: string, input: unknown) => ({ toolCalls: [{ name, input }] });
const plan = step('update_plan', { steps: [{ title: 'Edit', status: 'doing' }] });

test('makes a first cut of real speech, and falls back to it when the agent does not finish', async () => {
  test.skip(!talk || !process.env.WHISPER_MODEL, 'Set WHISPER_PATH, WHISPER_MODEL and ACP_E2E_TALK.');
  test.setTimeout(900_000);
  const dir = await newUserDataDir();
  const clip = join(dir, 'talk.mp4');
  // Speech with two pauses that are surely there.
  await ffmpeg('-i', talk!, '-t', '30', '-af', "volume=0:enable='between(t,8,9.5)+between(t,18,20)'", '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', clip);
  const scripts = join(dir, 'scripts.json');
  const all = { pauses: true, zooms: true, music: true, noCaptions: 'user_does_not_want_them' };
  await writeFile(
    scripts,
    JSON.stringify([
      // Runs out of turns after an edit, which counts as a failure of the model.
      { match: 'make this good', turns: [plan, step('first_cut', all)] },
      { match: 'edit this for me', turns: [plan, step('first_cut', all), step('finish', { summary: 'The cut is made.', leftUndone: [] })] },
    ]),
  );
  ({ app, page } = await launchApp(dir, { env: { ACP_LOCAL_DIRECTOR_MODE: 'mock', ACP_AGENT_SCRIPTED_MODEL: scripts } }));
  const { projectId } = await createProject(app, page, 'First', [clip]);
  await openProject(page, 'First');
  const content = () => bridge(page, 'getLocalProjectContent', projectId);
  const undoCount = async () => (await bridge(page, 'getLocalProjectHistory', projectId)).undoCount;
  const bar = page.getByRole('region', { name: 'First cut' });
  await expect(bar).toBeVisible({ timeout: 60_000 });
  await bar.getByRole('button', { name: 'Make my first cut' }).click();
  const choose = page.getByRole('dialog', { name: 'Make my first cut' });
  await expect(choose.getByRole('button', { name: 'Let the test model make it' })).toBeVisible();
  await expect(choose.getByRole('checkbox', { name: 'Captions' })).toBeChecked();
  await shot('fc-choose');
  const start = await undoCount();

  // Cancelled while it listens: nothing changes.
  await choose.getByRole('button', { name: 'Make the cut without AI' }).click();
  const working = page.getByRole('dialog', { name: 'Making your first cut' });
  await expect(working.getByText(/Writing down what is said/)).toBeVisible({ timeout: 60_000 });
  await shot('fc-working');
  await working.getByRole('button', { name: 'Cancel' }).click();
  await expect(working).toHaveCount(0);
  expect(allClips(await content())).toEqual([]);

  await bar.getByRole('button', { name: 'Make my first cut' }).click();
  await choose.getByRole('button', { name: 'Make the cut without AI' }).click();
  const done = page.getByRole('dialog', { name: 'Your first cut is ready' });
  await expect(done).toBeVisible({ timeout: 300_000 });
  const lines = await done.getByRole('listitem').allTextContents();
  console.warn(lines.join(' | '));
  await shot('fc-done');
  const made = await content();
  const main = made.composition.tracks.find((track) => track.role === 'PRIMARY_VIDEO')!.clips;
  const cues = main.flatMap((item) => item.effects?.captions?.cues ?? []);
  const music = allClips(made).find((item) => item.effects?.audio?.duckUnderVoiceDb !== undefined)!;
  const length = main.reduce((sum, item) => sum + seconds(item.duration), 0);
  const removed = Number(/Removed \d+ pauses?, ([\d.]+) s/.exec(lines[1]!)![1]);
  console.warn(`${main.length} pieces, ${length.toFixed(2)} s, ${cues.length} captions, music ${JSON.stringify(music.effects!.audio)}`);
  console.warn(cues.map((cue) => cue.text).join(' / '));
  expect(Math.abs(30 - length - removed)).toBeLessThan(0.2);
  expect(removed).toBeGreaterThan(3);
  expect(lines[2]).toContain(`Added ${cues.length} captions`);
  expect(lines[3]).toContain(`${main.filter((item) => item.effects?.transform).length} piece`);
  expect(await undoCount()).toBe(start + 1);
  await done.getByRole('button', { name: 'Keep it' }).click();
  await shot('fc-timeline');
  const out = join(dir, 'out.mp4');
  await exportTimeline(app, page, projectId, out);
  expect(Math.abs((await probe(out)).duration - length)).toBeLessThan(0.2);
  if (process.env.ACP_E2E_SHOTS) await ffmpeg('-ss', '3', '-i', out, '-frames:v', '1', join(process.env.ACP_E2E_SHOTS, 'fc-export.png'));
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(async () => allClips(await content()).length).toBe(0);

  // The agent edits and then fails: its edit goes, and the cut without AI is offered.
  const assistant = page.getByRole('region', { name: 'Assistant', exact: true });
  const ask = async (text: string) => {
    await assistant.getByRole('textbox', { name: 'Ask the assistant to edit' }).fill(text);
    await assistant.getByRole('button', { name: 'Send', exact: true }).click();
    await assistant.getByRole('group', { name: 'Make a first cut' }).getByRole('button', { name: 'Allow', exact: true }).click({ timeout: 60_000 });
  };
  await ask('make this good');
  await expect(choose.getByText(/The assistant could not make the cut\..*Your project is as it was\./)).toBeVisible({ timeout: 90_000 });
  await shot('fc-failed');
  expect(allClips(await content())).toEqual([]);
  await choose.getByRole('checkbox', { name: 'Captions' }).uncheck();
  await choose.getByRole('button', { name: 'Make the cut without AI' }).click();
  await done.getByRole('button', { name: 'Undo all' }).click({ timeout: 90_000 });
  await expect(done).toHaveCount(0);
  await expect.poll(async () => allClips(await content()).length).toBe(0);

  // The agent finishes, and all of it goes back at once.
  await ask('edit this for me');
  await expect(bar.getByRole('button', { name: 'Undo all' })).toBeVisible({ timeout: 90_000 });
  expect(allClips(await content()).length).toBeGreaterThan(2);
  await shot('fc-agent');
  await bar.getByRole('button', { name: 'Undo all' }).click();
  await expect.poll(async () => allClips(await content()).length).toBe(0);
});
