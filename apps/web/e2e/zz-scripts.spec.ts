import { test } from '@playwright/test';
import { BT709, compareEngines, testId } from './engines';
test('scripts', async ({ page }) => {
  const texts = ['مرحبا بالعالم 2026', 'שלום עולם 2026', 'नमस्ते दुनिया', '你好世界 2026', 'こんにちは世界', '안녕하세요 세계', 'สวัสดีชาวโลก', 'Привет, мир', 'Γειά σου Κόσμε', 'Xin chào thế giới'];
  await compareEngines(page, 'Scripts', { most: 255, whole: true, frames: texts.map((_, i) => i * 30 + 15),
    files: { 'grey.mp4': ['-f', 'lavfi', '-i', `color=c=0x5a5a5a:size=1280x720:rate=30:duration=${texts.length}`, ...BT709] },
    clips: [{ file: 'grey.mp4', startSeconds: 0, seconds: texts.length }],
    titles: texts.map((text, i) => ({ id: testId(i + 1), startSeconds: i, durationSeconds: 1, text, style: { size: 2 } })) });
});
