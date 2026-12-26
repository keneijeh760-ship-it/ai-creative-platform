/* global window, setTimeout */
/**
 * Reproducible capture of the local editor in the built app. Needs `pnpm --filter @acp/desktop build` and FFmpeg on PATH.
 *
 *   node scripts/qa-capture.mjs [--out <dir>] [--prefix <name>] [--app <dir with package.json and dist>]
 *
 * Uses a temporary user data folder, so it never touches real projects. Prints one JSON object with every step result.
 * The exit code is 1 when a step fails. Data is prepared through window.acp, so only the UI steps depend on markup.
 */
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import { _electron as electron } from '@playwright/test';

const run = promisify(execFile);
const desktop = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { values } = parseArgs({
  options: {
    out: { type: 'string', default: join(desktop, 'test-results', 'qa-capture') },
    prefix: { type: 'string', default: 'after' },
    app: { type: 'string', default: desktop },
  },
});

const started = Date.now();
const out = resolve(values.out);
const work = await mkdtemp(join(tmpdir(), 'acp-qa-'));
const report = { ok: true, app: resolve(values.app), out, steps: [], consoleErrors: [], seconds: 0 };
await mkdir(out, { recursive: true });

async function step(name, action) {
  const at = Date.now();
  try {
    const detail = await action();
    report.steps.push({ name, ok: true, ms: Date.now() - at, ...(detail === undefined ? {} : { detail }) });
    return detail;
  } catch (error) {
    report.ok = false;
    report.steps.push({
      name,
      ok: false,
      ms: Date.now() - at,
      error: String(error?.message ?? error).split('\n')[0],
    });
    return undefined;
  }
}

const media = {
  interview: join(work, 'interview.mp4'),
  broll: join(work, 'city-broll.mp4'),
  music: join(work, 'music-bed.wav'),
  still: join(work, 'title-card.png'),
};

async function makeMedia() {
  const x264 = ['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p'];
  await Promise.all([
    run('ffmpeg', [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=640x360:rate=30:duration=6',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=6',
      ...x264,
      '-c:a',
      'aac',
      '-shortest',
      media.interview,
    ]),
    run('ffmpeg', [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'mandelbrot=size=640x360:rate=30',
      '-t',
      '4',
      ...x264,
      media.broll,
    ]),
    run('ffmpeg', [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'aevalsrc=0.4*sin(2*PI*220*t)*abs(sin(2*PI*t)):d=6',
      media.music,
    ]),
    run('ffmpeg', [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'gradients=size=640x360:c0=0x1d3557:c1=0xe76f51',
      '-frames:v',
      '1',
      media.still,
    ]),
  ]);
}

let app;
try {
  await step('generate media', makeMedia);
  const env = {
    ...process.env,
    ACP_USER_DATA_DIR: join(work, 'user-data'),
    ACP_RENDERER_URL: '',
    ACP_LOCAL_DIRECTOR_MODE: 'mock',
  };
  delete env.ELECTRON_RUN_AS_NODE;
  app = await electron.launch({ args: [resolve(values.app)], env });
  const page = await app.firstWindow();
  page.setDefaultTimeout(10_000);
  page.on('pageerror', (error) => report.consoleErrors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && report.consoleErrors.push(message.text()));
  const shot = async (name) => {
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(out, `${values.prefix}-${name}.png`) });
  };
  const timeline = page.getByRole('region', { name: 'Timeline', exact: true });
  const open = async (name) => {
    await page.reload();
    await page.getByRole('heading', { name: 'Local projects', exact: true }).waitFor();
    await page.getByText(name, { exact: true }).first().click();
    await timeline.waitFor();
  };

  await step('home, empty', async () => {
    await page.getByRole('heading', { name: 'Local projects', exact: true }).waitFor();
    await shot('01-home-empty');
  });
  const projectId = await step('create project', () =>
    page.evaluate(async () => (await window.acp.createLocalProject('Launch teaser')).projectId),
  );
  await step('home', async () => {
    await page.reload();
    await page.getByText('Launch teaser', { exact: true }).first().waitFor();
    await shot('02-home');
  });
  await step('empty project', async () => {
    await open('Launch teaser');
    await shot('03-empty-project');
  });
  await step('import media', async () => {
    await app.evaluate(({ dialog }, filePaths) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths });
    }, Object.values(media));
    const kinds = await page.evaluate(
      async (id) => (await window.acp.importLocalProjectMedia(id)).map((asset) => asset.kind),
      projectId,
    );
    if (kinds.length !== 4) throw new Error(`Expected 4 imported files, got ${kinds.length}`);
    await open('Launch teaser');
    await page.getByText('interview.mp4').first().waitFor();
    await shot('04-media');
    return kinds;
  });
  await step('timeline with selected clip', async () => {
    await page.evaluate(async (id) => {
      const assets = await window.acp.listLocalMedia(id);
      const byName = (name) => assets.find((asset) => asset.fileName === name).id;
      const at = (numerator) => ({ numerator, denominator: 1 });
      await window.acp.addLocalClip(id, {
        assetId: byName('interview.mp4'),
        trackKind: 'VIDEO',
        start: at(0),
      });
      await window.acp.addLocalClip(id, {
        assetId: byName('city-broll.mp4'),
        trackKind: 'VIDEO',
        start: at(6),
      });
      await window.acp.addLocalClip(id, {
        assetId: byName('title-card.png'),
        trackKind: 'VIDEO',
        start: at(10),
      });
      await window.acp.addLocalClip(id, {
        assetId: byName('music-bed.wav'),
        trackKind: 'AUDIO',
        start: at(0),
      });
    }, projectId);
    await open('Launch teaser');
    await timeline.locator('.timeline-clip').first().click();
    await shot('05-timeline-selected');
    return { clips: await timeline.locator('.timeline-clip').count() };
  });
  await step('playback', async () => {
    const play = page.getByRole('button', { name: 'Play', exact: true });
    await play.click();
    await page.waitForTimeout(1500);
    await shot('06-playing');
    const pause = page.getByRole('button', { name: 'Pause', exact: true });
    if (await pause.isVisible()) await pause.click();
    return page.locator('video').evaluateAll((videos) =>
      videos.map((v) => ({
        t: v.currentTime,
        ready: v.readyState,
        muted: v.muted,
        inPreview: !!v.closest('[aria-label="Preview"]'),
      })),
    );
  });
  await step('agent proposal', async () => {
    const composer = page
      .getByRole('textbox', { name: 'Ask the assistant to edit' })
      .or(page.locator('.agent-composer textarea'))
      .first();
    // Narrow windows start with the assistant closed.
    if (!(await composer.isVisible()))
      await page.getByRole('button', { name: 'Assistant panel', exact: true }).click();
    await composer.fill('Keep from 1s to 5s');
    await composer.press('Enter');
    await page
      .getByRole('button', { name: /^(Approve|Apply)/ })
      .first()
      .waitFor({ timeout: 30_000 });
    await shot('07-agent-proposal');
  });
  await step('export', async () => {
    const target = join(work, 'export.mp4');
    await app.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath });
    }, target);
    const status = await page.evaluate(async (id) => {
      const content = await window.acp.getLocalProjectContent(id);
      let job = await window.acp.renderLocalComposition(id, content.revision, content.composition);
      for (let i = 0; i < 160 && job.status === 'RUNNING'; i += 1) {
        await new Promise((done) => setTimeout(done, 250));
        job = await window.acp.getLocalRenderJob(job.id);
      }
      if (job.status === 'SUCCEEDED') await window.acp.exportLocalRender(job.id);
      return job;
    }, projectId);
    if (status.status !== 'SUCCEEDED') throw new Error(`Render ${status.status}: ${status.error}`);
    const probe = await run('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'stream=codec_type:format=duration',
      '-of',
      'json',
      target,
    ]);
    const info = JSON.parse(probe.stdout);
    return {
      bytes: (await stat(target)).size,
      duration: Number(info.format.duration),
      streams: info.streams.map((s) => s.codec_type),
    };
  });
} catch (error) {
  report.ok = false;
  report.steps.push({ name: 'launch', ok: false, error: String(error?.message ?? error).split('\n')[0] });
} finally {
  await app?.close().catch(() => undefined);
  await rm(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => undefined);
}
report.seconds = Math.round((Date.now() - started) / 100) / 10;
console.log(JSON.stringify(report, null, 2));
process.exitCode = report.ok ? 0 : 1;
