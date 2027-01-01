import { test } from '@playwright/test';
import { TEXT_ANIMATIONS, TEXT_FONTS } from '../../../packages/media-local/src/frame-layout';
import { BT709, compareEngines, testId, type TestTitle } from './engines';

const grey = (seconds: number) => ({ 'grey.mp4': ['-f', 'lavfi', '-i', `color=c=0x5a5a5a:size=1280x720:rate=30:duration=${seconds}`, ...BT709] });

test('every font draws the same letters in all three places, with missing letters from another font', async ({ page }) => {
  // Six fonts to a second, in two columns, in the upper part that is compared.
  const titles = TEXT_FONTS.map((font, i): TestTitle => ({
    id: testId(i + 1),
    startSeconds: Math.floor(i / 6),
    durationSeconds: 1,
    text: i % 2 ? 'Ọ́jà ₦5,000 ọ́ ẹ̀ ṣé' : 'Sale ọ́ ẹ̀ ṣé ₦5,000',
    style: { font: font.id, size: 0.8, position: { x: i % 2 ? 0.75 : 0.25, y: 0.15 + 0.22 * Math.floor((i % 6) / 2) } },
  }));
  await compareEngines(page, 'Fonts', { files: grey(4), clips: [{ file: 'grey.mp4', startSeconds: 0, seconds: 4 }], titles, frames: [15, 45, 75, 105] });
});

const FIRST = new Set<string>(['fade', 'rise', 'slide', 'blur', 'pop', 'stomp', 'flicker', 'words', 'typewriter']);
test('the first text animations are at the same point in all three places', async ({ page }) => {
  // As many as fit in the frame. The rest is in text-looks.spec.ts.
  const titles = TEXT_ANIMATIONS.filter(({ id }) => FIRST.has(id)).map((animation, i): TestTitle => ({
    id: testId(i + 1),
    startSeconds: 0,
    durationSeconds: 2,
    text: i % 2 ? 'Big news from us today' : 'Look at ṣé this',
    style: { font: 'poppins', size: 0.8, animation: animation.id, position: { x: i % 2 ? 0.75 : 0.25, y: 0.1 + 0.19 * Math.floor(i / 2) }, ...(i === 7 ? { box: { color: '#111111', opacity: 0.8 } } : {}) },
  }));
  await compareEngines(page, 'Moves', { files: grey(2), clips: [{ file: 'grey.mp4', startSeconds: 0, seconds: 2 }], titles, frames: [2, 4, 6, 12, 30, 57] });
});
