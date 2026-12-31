import type { ClipEffects, CompositionView } from '@acp/contracts';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { createServer } from 'vite';
import { BT709, compareEngines, testId, type TestTitle } from './engines';
import { addToTimeline, createProject, exportVideo, ffmpeg, importFiles, media, openEditor, readBeeps, timeline, workFolder } from './support';

const color = (name: string, seconds: number, size = '1280x720') => ['-f', 'lavfi', '-i', `color=c=${name}:size=${size}:rate=30:duration=${seconds}`, ...BT709];
const FRAME = { frameRate: { numerator: 30, denominator: 1 }, width: 1920, height: 1080, tracks: [] } as unknown as CompositionView;

/** The code of the interface, loaded the way the app loads it: the test runner cannot read that package by itself. */
async function templates() {
  const server = await createServer({ root: join(import.meta.dirname, '..'), server: { middlewareMode: true, watch: null, hmr: false }, optimizeDeps: { noDiscovery: true }, logLevel: 'error' });
  try {
    return (await server.ssrLoadModule(join(import.meta.dirname, '../../../packages/ui/src/editor/fillTemplates.ts'))) as typeof import('../../../packages/ui/src/editor/fillTemplates');
  } finally {
    await server.close();
  }
}

for (const [name, frames] of [['tips', [30, 100, 200, 270, 370]], ['before_after', [20, 91, 93, 120, 250]]] as const) {
  test(`the filled-in template ${name} looks the same in all three places`, async ({ page }) => {
    const { FILL_TEMPLATES, fillTemplate } = await templates();
    const template = FILL_TEMPLATES.find(({ id }) => id === name)!;
    const files = Object.fromEntries(template.places.map((place, i) => [`${i}.mp4`, color(['0x5f7f8f', '0x8f6f5f', '0x5f8f6f', '0x7f5f8f', '0x8f8f5f'][i]!, place.seconds)]));
    let next = 0;
    const made = fillTemplate(template, template.places.map((place, i) => ({ id: `${i}.mp4`, kind: 'VIDEO' as const, durationSeconds: place.seconds })), FRAME, { replace: true, newId: () => testId(++next) })!;
    const clips = made.fill.clips.map(({ assetId, start, duration, effects }) => ({ file: assetId, startSeconds: start.numerator / start.denominator, seconds: duration.numerator / duration.denominator, effects: (effects ?? {}) as Pick<ClipEffects, 'transitionIn'> }));
    await compareEngines(page, name, { files, clips, titles: made.titles.map((title): TestTitle => ({ ...title, style: title.style ?? {} })), frames: [...frames], whole: true });
  });
}

test('a template is filled in on the beat, taken off in one step, kept, and saved as an own template', async ({ page }) => {
  const dir = await workFolder();
  for (const [name, hue] of [['one', 'red'], ['two', 'green'], ['three', 'blue']]) await ffmpeg(...color(hue!, 9), join(dir, `${name}.mp4`));
  // A drum on every half second, from 0.4 s.
  await ffmpeg('-f', 'lavfi', '-i', "aevalsrc='if(gte(t,0.4),0.8*sin(2*PI*110*t)*exp(-25*mod(t-0.4,0.5)),0)':s=44100:d=20", join(dir, 'drum.wav'));
  await openEditor(page);
  await createProject(page, 'Filled');
  await importFiles(page, ['one.mp4', 'two.mp4', 'three.mp4', 'drum.wav'].map((name) => join(dir, name)));
  await expect(media(page).getByRole('button', { name: /^drum\.wav,/ })).toBeVisible();
  await media(page).getByRole('button', { name: 'Templates', exact: true }).click();
  await media(page).getByRole('button', { name: 'Fill in Quick montage' }).click();
  const make = media(page).getByRole('button', { name: 'Make the video' });
  await expect(make).toBeDisabled();
  for (const name of ['two', 'one', 'three']) await media(page).getByRole('button', { name: `${name}.mp4 in the template` }).click();
  await media(page).getByRole('button', { name: 'Move one.mp4 earlier' }).click();
  await media(page).getByLabel('File', { exact: true }).selectOption({ label: 'drum.wav' });
  await media(page).getByLabel('Change the picture').selectOption('On every second beat');
  await media(page).getByLabel('Keep the sound of my clips').uncheck();
  await expect(media(page).getByText(/^Fills every place/)).toBeVisible();
  if (process.env.PT_OUT) await page.screenshot({ path: join(process.env.PT_OUT, 'templates-fill.png') });
  await make.click();
  const clips = timeline(page).getByRole('button', { name: /\.mp4, starts at/ });
  await expect(clips).toHaveCount(12);
  await expect(timeline(page).getByRole('button', { name: /^one\.mp4, starts at/ })).toHaveCount(4);
  await expect(timeline(page).getByRole('button', { name: /^drum\.wav, starts at/ })).toHaveCount(1);
  await expect(timeline(page).getByRole('button', { name: /^Text YOUR TITLE/ })).toHaveCount(1);
  await page.waitForTimeout(1500);
  if (process.env.PT_OUT) await page.screenshot({ path: join(process.env.PT_OUT, 'templates-made.png') });
  await exportVideo(page, join(dir, 'made.mp4'));
  // The music begins on its first beat, so its drums and the cuts are on whole and half seconds.
  const beeps = await readBeeps(join(dir, 'made.mp4'));
  expect(beeps.length).toBeGreaterThan(10);
  for (const beep of beeps.slice(1)) expect(Math.abs(beep * 2 - Math.round(beep * 2)) / 2).toBeLessThan(0.05);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(clips).toHaveCount(0);
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(clips).toHaveCount(12);

  await media(page).getByLabel('Name of the template').fill('My montage');
  await media(page).getByRole('button', { name: 'Save as template' }).click();
  await expect(page.getByText(/Saved in this browser/)).toBeVisible();
  await page.reload();
  await page.getByText('Filled', { exact: true }).first().click();
  await expect(clips).toHaveCount(12);
  await media(page).getByRole('button', { name: 'Templates', exact: true }).click();
  if (process.env.PT_OUT) await page.screenshot({ path: join(process.env.PT_OUT, 'templates-shelf.png') });
  await media(page).getByRole('button', { name: 'Fill in My montage' }).click();
  await media(page).getByRole('button', { name: 'Choose all' }).click();
  await media(page).getByLabel('Take off what is on the timeline now').check();
  await make.click();
  await expect(clips).toHaveCount(12);
  await media(page).getByRole('button', { name: 'Delete the template My montage' }).click();
  await expect(media(page).getByRole('button', { name: 'Fill in My montage' })).toHaveCount(0);
  await media(page).getByRole('button', { name: 'Files', exact: true }).click();
  await addToTimeline(page, 'one.mp4');
  await expect(clips).toHaveCount(13);
});
