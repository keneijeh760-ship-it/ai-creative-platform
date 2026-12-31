import { createReadStream } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { measureSound } from '../../../packages/media-local/src/clean-sound';
import { bridge, createProject, exportTimeline, ffmpeg, launchApp, newUserDataDir, openProject } from './support';

const SHARED = join(__dirname, '../../../packages/media-local');

test('voice and music are separated after one download, on this computer', async () => {
  test.setTimeout(300_000);
  const server = createServer((request, response) => {
    const name = /^\/(voice|music)\.onnx$/.exec(request.url ?? '')?.[1];
    if (name) createReadStream(join(SHARED, `models/split/${name}.onnx`)).pipe(response);
    else response.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const dir = await newUserDataDir();
  await ffmpeg('-ss', '30', '-t', '8', '-i', join(SHARED, 'music/new-shoes.mp3'), join(dir, 'song.wav'));
  const { app, page } = await launchApp(dir, { env: { ACP_SPEECH_TEST_SOURCE: `http://127.0.0.1:${(server.address() as AddressInfo).port}` } });
  try {
    const { projectId, assets } = await createProject(app, page, 'Separate', [join(dir, 'song.wav')]);
    await bridge(page, 'addLocalClip', projectId, { assetId: assets[0]!.id, trackKind: 'AUDIO' });
    await openProject(page, 'Separate');
    await page.locator('.timeline-clip').first().click();
    await page.getByRole('tab', { name: 'Audio', exact: true }).last().click();
    const keep = page.getByRole('group', { name: 'Keep' });
    await keep.getByRole('button', { name: 'Only music' }).click();
    await expect(page.getByText(/needs a download of 39 MB/)).toBeVisible();
    await page.getByRole('button', { name: 'Download', exact: true }).click();
    await expect(page.getByText('Ready. Choose what to keep.')).toBeVisible({ timeout: 60_000 });
    const before = (await measureSound(join(dir, 'song.wav'), undefined))!.lufs!;
    const levels: number[] = [];
    for (const [part, name] of [['Only music', 'song (music only).wav'], ['Only voice', 'song (voice only).wav']] as const) {
      await keep.getByRole('button', { name: part }).click();
      await expect.poll(async () => (await bridge(page, 'getLocalProjectContent', projectId)).assets.map((asset) => asset.fileName), { timeout: 120_000 }).toContain(name);
      await expect(keep.getByRole('button', { name: part })).toHaveAttribute('aria-pressed', 'true');
      await expect(keep.getByRole('button', { name: part })).toBeEnabled();
      const out = join(dir, `${part}.mp4`);
      await exportTimeline(app, page, projectId, out);
      levels.push((await measureSound(out, undefined))?.lufs ?? -99);
    }
    console.warn(`before ${before}, music and voice ${levels.join(' ')}`);
    if (process.env.ACP_E2E_SHOTS) await page.screenshot({ path: join(process.env.ACP_E2E_SHOTS, 'split.png') });
    expect(Math.abs(levels[0]! - before)).toBeLessThan(1);
    expect(levels[1]).toBeLessThan(before - 12);
  } finally {
    await app.close();
    server.close();
  }
});
