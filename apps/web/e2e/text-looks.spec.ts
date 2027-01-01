import { test } from '@playwright/test';
import { BT709, compareEngines, type TestClip, testId, type TestTitle } from './engines';

/** Titles one after another on grey, two seconds each. */
const show = (looks: Omit<TestTitle, 'id' | 'startSeconds' | 'durationSeconds'>[]) => ({
  files: { 'grey.mp4': ['-f', 'lavfi', '-i', `color=c=0x5a5a5a:size=1280x720:rate=30:duration=${looks.length * 2}`, ...BT709] },
  clips: [{ file: 'grey.mp4', startSeconds: 0, seconds: looks.length * 2 }] satisfies TestClip[],
  titles: looks.map((look, i): TestTitle => ({ id: testId(i + 1), startSeconds: i * 2, durationSeconds: 2, ...look })),
});

test('the rough, typed and italic fonts look the same in all three places', async ({ page }) => {
  const looks = ['distressed', 'protest', 'rocksalt', 'typewriter', 'poppinsitalic', 'dmserif', 'instrument'].map((font) => ({ text: 'Office gift: ₦500 ṣé €9\nfind Quick fjords', style: { font, size: 1.4 } }));
  await compareEngines(page, 'Rough fonts', { ...show(looks), frames: looks.map((_, i) => i * 60 + 30), whole: true });
});

test('the thin, script and narrow fonts look the same in all three places', async ({ page }) => {
  const looks = ['italiana', 'bodoni', 'cormorant', 'allura', 'delafield', 'shoulders'].map((font) => ({ text: 'Office gift: ₦500 ṣé €9\nfind Quick fjords', style: { font, size: 1.4 } }));
  await compareEngines(page, 'Title fonts', { ...show(looks), frames: looks.map((_, i) => i * 60 + 30), whole: true });
});

test('glow, two colors, spacing, tilt and blur look the same in all three places', async ({ page }) => {
  const looks = [
    { text: 'Night drive', style: { font: 'poppins', size: 2, glow: '#ff2bd6' } },
    { text: 'Golden hour\nin Lisbon', style: { font: 'anton', size: 2.4, color: '#ffe14d', gradient: '#e0218a' } },
    { text: 'S P A C E and more words to break', style: { font: 'inter', size: 2, spacing: 0.3, highlight: '#ffe14d' } },
    { text: 'Tilted\nbox', style: { font: 'marker', size: 2, angle: -12, box: { color: '#7c3aed', opacity: 0.8 }, position: { x: 0.35, y: 0.4 } } },
    { text: 'Blurry start', style: { font: 'montserrat', size: 2, animation: 'blur', gradient: '#22c7c7' } },
    { text: 'All together', style: { font: 'poppins', size: 2, angle: 8, spacing: 0.1, glow: '#22c7c7', gradient: '#3b82f6', animation: 'pop' } },
  ];
  const frames = [30, 90, 150, 210, 244, 249, 255, 270, 303, 330];
  await compareEngines(page, 'Glow', { ...show(looks), frames, whole: true });
});

test('emoji look the same in all three places', async ({ page }) => {
  const looks = [
    { text: 'Party 🎉 time 🥳\nlove ❤️ this', style: { size: 2 } },
    { text: '👍🏾 yes 👩🏽‍🚀 🇳🇬 🇧🇷 1️⃣ ❤️‍🔥', style: { font: 'inter', size: 2, box: { color: '#7c3aed', opacity: 0.7 } } },
    { text: '😂', style: { size: 4, animation: 'pop' } },
    { text: 'fire 🔥 tilt', style: { font: 'anton', size: 2, angle: 15, spacing: 0.1, glow: '#22c7c7', highlight: '#ffe14d' } },
    { text: 'box 😍 word', style: { size: 2, highlightBox: '#e0218a', animation: 'words' } },
    { text: 'type 🚀 it', style: { font: 'typewriter', size: 2, animation: 'typewriter' } },
  ];
  await compareEngines(page, 'Emoji', { ...show(looks), frames: [30, 90, 123, 150, 210, 275, 319, 350], whole: true });
});

test('cut-out and bent text look the same in all three places', async ({ page }) => {
  const looks = [
    { text: 'SUMMER\nṣé ₦5', style: { font: 'anton', size: 3, cutout: true } },
    { text: 'Tilted hole', style: { font: 'rocksalt', size: 2, spacing: 0.05, cutout: true, angle: -10, box: { color: '#ffe14d', opacity: 0.8 }, animation: 'fade' } },
    { text: 'Best day ever', style: { font: 'poppins', size: 2.4, curve: 120 } },
    { text: 'Smile for\nthe camera 😀', style: { font: 'pacifico', size: 2, curve: -90, highlight: '#ffe14d' } },
  ];
  const picture = show(looks);
  picture.files['grey.mp4'][3] = 'testsrc2=size=1280x720:rate=30:duration=8';
  await compareEngines(page, 'Holes', { ...picture, frames: [30, 63, 90, 150, 210], whole: true });
});

const MOVING = ['drop', 'climb', 'sink', 'slideright', 'whip', 'whipright', 'zoomin', 'zoomout', 'bounce', 'jelly', 'punch', 'heartbeat', 'grow', 'shrink', 'swoop', 'toss', 'slam', 'cinema', 'dream', 'focus', 'neon'];
for (const part of [0, 7, 14]) {
  test(`the animations ${MOVING.slice(part, part + 7).join(', ')} look the same in all three places`, async ({ page }) => {
    const looks = MOVING.slice(part, part + 7).map((animation) => ({ text: 'New day', style: { font: 'montserrat', size: 2, animation } }));
    // While it moves, just after, and while it leaves.
    await compareEngines(page, `Moving ${part}`, { ...show(looks), frames: looks.flatMap((_, i) => [i * 60 + 4, i * 60 + 9, i * 60 + 40]), whole: true });
  });
}
