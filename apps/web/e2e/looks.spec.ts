import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { BT709, compareEngines } from './engines';
import { addToTimeline, createProject, ffmpeg, importFiles, openEditor, timeline, workFolder } from './support';

const bars = ['-f', 'lavfi', '-i', 'smptebars=size=1280x720:rate=30:duration=2', '-vf', 'scale=out_color_matrix=bt709', ...BT709];
const colours = ['-f', 'lavfi', '-i', 'gradients=size=1280x720:rate=30:duration=2:speed=0.00001:n=2:c0=0x9a6a3c:c1=0x2f6f8f:x0=0:y0=0:x1=1279:y1=719', '-vf', 'scale=out_color_matrix=bt709', ...BT709];

test('flashes, punches, two-tone and coloured dips look the same in all three places', async ({ page }) => {
  await compareEngines(page, 'Flashes', {
    files: { 'bars.mp4': bars, 'colours.mp4': colours },
    clips: [
      { file: 'bars.mp4', startSeconds: 0, seconds: 2, effects: { look: { id: 'duo_peach' }, videoEffects: [{ id: 'flash_beat', amount: 0.7 }], motion: 'zoom_beat' } },
      { file: 'colours.mp4', startSeconds: 2, seconds: 2, effects: { transitionIn: { id: 'push_down', seconds: 0.5 }, look: { id: 'digicam' } } },
      { file: 'bars.mp4', startSeconds: 4, seconds: 2, effects: { transitionIn: { id: 'dip_pink', seconds: 0.6 }, look: { id: 'negative' }, videoEffects: [{ id: 'flash_black', amount: 0.8 }] } },
    ],
    frames: [1, 5, 20, 33, 66, 100, 126, 136, 150],
  });
});

test('mixing and shapes look the same in all three places', async ({ page }) => {
  const on = (blend: string, more = {}) => ({ layout: { x: 0.5, y: 0.5, scale: 0.7, opacity: 0.7 }, blend, ...more });
  const shape = (id: string, more = {}) => ({ layout: { x: 0.5, y: 0.45, scale: 0.8, rotation: 20, flipX: true }, mask: { id, x: 0.4, y: 0.5, size: 0.8, ...more } });
  const tops = [on('multiply'), on('screen'), on('add'), on('overlay'), on('hard_light', { mask: { id: 'circle', x: 0.5, y: 0.5, size: 0.9 } }), shape('heart'), shape('star', { invert: true }), shape('rounded', { feather: 0.3 })];
  const short = [...bars.slice(0, 3), 'smptebars=size=1280x720:rate=30:duration=0.5', ...bars.slice(4)];
  await compareEngines(page, 'Mixes', {
    files: { 'bars.mp4': short, 'colours.mp4': [...colours.slice(0, 3), 'gradients=size=1280x720:rate=30:duration=4:speed=0.00001:n=2:c0=0x9a6a3c:c1=0x2f6f8f:x0=0:y0=0:x1=1279:y1=719', ...colours.slice(4)] },
    clips: [{ file: 'colours.mp4', startSeconds: 0, seconds: 4 }, ...tops.map((effects, i) => ({ file: 'bars.mp4', onTop: true, startSeconds: i * 0.5, seconds: 0.5, effects }))],
    frames: tops.map((_, i) => i * 15 + 7),
  });
});

test('borders, round corners and shadows look the same in all three places', async ({ page }) => {
  const layout = { x: 0.5, y: 0.5, scale: 0.6 };
  const border = { color: '#ffffff', width: 0.04 };
  const tops = [
    { layout, frame: { corners: 0.3, border, shadow: 0.7 } },
    { layout: { ...layout, rotation: 15, flipX: true, opacity: 0.7 }, frame: { border: { color: '#ff3366', width: 0.08 } }, look: { id: 'duo_peach' } },
    { layout, mask: { id: 'circle', x: 0.4, y: 0.5, size: 0.9 }, frame: { border, shadow: 1 } },
    { layout, frame: { corners: 1, shadow: 1 } },
    { layout, frame: { corners: 0.2, border, shadow: 0.8 }, keyframes: [{ at: 0, x: 0.3, y: 0.4, scale: 0.3, opacity: 1 }, { at: 0.5, x: 0.7, y: 0.6, scale: 0.7, opacity: 1 }] },
  ];
  const short = [...bars.slice(0, 3), 'smptebars=size=1280x720:rate=30:duration=0.5', ...bars.slice(4)];
  await compareEngines(page, 'Frames', {
    files: { 'bars.mp4': short, 'colours.mp4': [...colours.slice(0, 3), 'gradients=size=1280x720:rate=30:duration=2.5:speed=0.00001:n=2:c0=0x9a6a3c:c1=0x2f6f8f:x0=0:y0=0:x1=1279:y1=719', ...colours.slice(4)] },
    clips: [{ file: 'colours.mp4', startSeconds: 0, seconds: 2.5 }, ...tops.map((effects, i) => ({ file: 'bars.mp4', onTop: true, startSeconds: i * 0.5, seconds: 0.5, effects }))],
    frames: tops.map((_, i) => i * 15 + 7),
    whole: true,
  });
});

const second = (source: string) => ['-f', 'lavfi', '-i', source.replace('duration=2', 'duration=1'), ...bars.slice(4)];

test('whips, blurred transitions and cards look the same in all three places', async ({ page }) => {
  const moves = ['whip_left', 'whip_down', 'blur_through', 'blur_zoom', 'cards_left', 'spin'];
  await compareEngines(page, 'Whips', {
    files: { 'bars.mp4': second(bars[3]!), 'colours.mp4': second(colours[3]!) },
    clips: [undefined, ...moves].map((id, i) => ({ file: i % 2 ? 'colours.mp4' : 'bars.mp4', startSeconds: i, seconds: 1, effects: id ? { transitionIn: { id, seconds: 0.5 } } : {} })),
    frames: moves.flatMap((_, i) => [3, 7, 12].map((frame) => (i + 1) * 30 + frame)),
    whole: true,
  });
});

test('glow, grain, glitch and a changing focus look the same in all three places', async ({ page }) => {
  const effects = ['glow', 'grain', 'glitch', 'focus_in', 'focus_out', 'light_leak', 'glare'];
  await compareEngines(page, 'Lights', {
    files: { 'bars.mp4': second(bars[3]!), 'colours.mp4': second(colours[3]!) },
    clips: effects.map((id, i) => ({ file: i % 2 ? 'colours.mp4' : 'bars.mp4', startSeconds: i, seconds: 1, effects: { // Single grains land a little differently after scaling, so stronger grain says nothing more.
    videoEffects: [{ id, amount: id === 'grain' ? 0.3 : 1 }] } })),
    frames: [15, 35, 50, 60, 64, 71, 80, 92, 105, 125, 146, 160, 190, 200],
    whole: true,
  });
});

test('a border, round corners and a shadow are set in the Inspector and undone', async ({ page }) => {
  const dir = await workFolder();
  await ffmpeg(...bars, join(dir, 'bars.mp4'));
  await openEditor(page);
  await createProject(page, 'Edges');
  await importFiles(page, [join(dir, 'bars.mp4')]);
  await addToTimeline(page, 'bars.mp4');
  await timeline(page).getByRole('button', { name: /^bars\.mp4, starts at/ }).click();
  await page.getByLabel('Show over the tracks below').check();
  const change = async (label: string, value: string) => {
    const field = page.getByRole('textbox', { name: `${label} value in percent`, exact: true });
    await field.fill(value);
    await field.press('Enter');
    await field.blur();
  };
  await change('Round corners', '30');
  await change('Shadow', '80');
  await change('Border', '5');
  await expect(page.getByText('Border color')).toBeVisible();
  const rim = page.locator('.ed-rim').first();
  await expect(rim).toHaveCSS('background-image', /^url/);
  if (process.env.PT_OUT) await page.screenshot({ path: join(process.env.PT_OUT, 'edges-panel.png') });
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(rim).toHaveCSS('background-image', 'none');
});
