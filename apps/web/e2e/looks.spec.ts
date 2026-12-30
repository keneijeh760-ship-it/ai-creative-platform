import { test } from '@playwright/test';
import { BT709, compareEngines } from './engines';

const bars = ['-f', 'lavfi', '-i', 'smptebars=size=1280x720:rate=30:duration=2', '-vf', 'scale=out_color_matrix=bt709', ...BT709];
const colours = ['-f', 'lavfi', '-i', 'gradients=size=1280x720:rate=30:duration=2:speed=0.00001:seed=4', '-vf', 'scale=out_color_matrix=bt709', ...BT709];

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
    files: { 'bars.mp4': short, 'colours.mp4': [...colours.slice(0, 3), 'gradients=size=1280x720:rate=30:duration=4:speed=0.00001:seed=4', ...colours.slice(4)] },
    clips: [{ file: 'colours.mp4', startSeconds: 0, seconds: 4 }, ...tops.map((effects, i) => ({ file: 'bars.mp4', onTop: true, startSeconds: i * 0.5, seconds: 0.5, effects }))],
    frames: tops.map((_, i) => i * 15 + 7),
  });
});
