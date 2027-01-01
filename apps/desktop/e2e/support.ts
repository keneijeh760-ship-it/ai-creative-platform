import { execFile, execFileSync } from 'node:child_process';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { type ElectronApplication, type Locator, type Page, _electron as electron, expect } from '@playwright/test';
import type { DesktopBridge, LocalMediaAsset, LocalProjectContentView } from '../src/shared/bridge';

const execFileAsync = promisify(execFile);

export const API_URL = process.env.ACP_API_URL ?? 'http://localhost:4000';
/** Point ACP_E2E_APP at another built app folder to run the same specs against it, for example a `qa-baseline` build. */
const APP_DIR = process.env.ACP_E2E_APP ?? resolve(__dirname, '..');
export const MAILPIT_URL = process.env.ACP_MAILPIT_URL ?? 'http://localhost:18025';

export async function newUserDataDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'acp-e2e-'));
}

export async function launchApp(
  userDataDir: string,
  options: { env?: Record<string, string>; args?: string[] } = {},
): Promise<{ app: ElectronApplication; page: Page }> {
  const app = await electron.launch({
    args: [...(options.args ?? []), APP_DIR],
    env: { ...process.env, ACP_USER_DATA_DIR: userDataDir, ACP_API_URL: API_URL, ACP_RENDERER_URL: '', ...options.env },
  });
  const page = await app.firstWindow();
  // The tests press every tool, so they use the full view with all settings open and the unfinished features shown.
  const showEverything = () => {
    for (const [key, value] of [['clipaide.editor-view', 'full'], ['clipaide.sections-open', 'yes'], ['clipaide.show-unfinished', 'yes']] as const)
      if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
    // Most tests run without speech recognition. The one about the question takes this away.
    if (sessionStorage.getItem('clipaide.edit-without-speech') === null) sessionStorage.setItem('clipaide.edit-without-speech', 'yes');
  };
  await page.addInitScript(showEverything);
  await page.evaluate(showEverything);
  return { app, page };
}

export async function assertServicesUp(): Promise<void> {
  const res = await fetch(`${API_URL}/health`).catch(() => null);
  if (!res?.ok) throw new Error(`API is not reachable at ${API_URL}. Start it with "pnpm dev:api" before running E2E tests.`);
}

export function uniqueEmail(): string {
  return `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.test`;
}

/** Finds the verification email in Mailpit and opens the link, as the user would from their inbox. */
export async function verifyEmailViaMailpit(email: string): Promise<void> {
  await expect
    .poll(async () => {
      const res = await fetch(`${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`);
      const body = (await res.json()) as { messages?: { ID: string }[] };
      return body.messages?.[0]?.ID ?? null;
    }, { timeout: 30_000 })
    .not.toBeNull();
  const search = (await (await fetch(`${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json()) as { messages: { ID: string }[] };
  const message = (await (await fetch(`${MAILPIT_URL}/api/v1/message/${search.messages[0]!.ID}`)).json()) as { Text: string };
  const link = /https?:\/\/\S+verify-email\?token=[\w-]+/.exec(message.Text)?.[0];
  if (!link) throw new Error('Verification link not found in email');
  const res = await fetch(link);
  expect(await res.text()).toContain('Email verified');
}

export async function openSignIn(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { name: /^(Local projects|Sign in)$/ })).toBeVisible();
  if (await page.getByRole('heading', { name: 'Local projects', exact: true }).isVisible()) {
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  }
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
}

export async function register(page: Page, email: string, name = 'E2E Tester'): Promise<void> {
  await openSignIn(page);
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('correct horse battery staple');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Projects', exact: true })).toBeVisible();
}

// Local editor helpers. They go through the same preload bridge as the renderer, so they do not depend on markup.

type AcpWindow = { acp: DesktopBridge };
type LocalClip = LocalProjectContentView['composition']['tracks'][number]['clips'][number];

export const seconds = (value: { numerator: number; denominator: number }) => value.numerator / value.denominator;
export const at = (value: number) => ({ numerator: Math.round(value * 1000), denominator: 1000 });
export const allClips = (content: LocalProjectContentView): LocalClip[] =>
  content.composition.tracks.flatMap((track) => track.clips);

/** The parts of the bridge that are one function, not a group of them. */
type BridgeMethod = { [K in keyof DesktopBridge]: DesktopBridge[K] extends (...args: never[]) => unknown ? K : never }[keyof DesktopBridge];

/** Calls one bridge method and returns either its value or the error message the renderer would see. */
export async function callBridge<K extends BridgeMethod>(
  page: Page,
  method: K,
  ...args: Parameters<DesktopBridge[K]>
): Promise<{ value: Awaited<ReturnType<DesktopBridge[K]>>; error: null } | { value: null; error: string }> {
  return (await page.evaluate(
    async ([name, params]) => {
      const acp = (window as unknown as AcpWindow).acp as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>;
      try {
        return { value: await acp[name]!(...params), error: null };
      } catch (error) {
        return { value: null, error: error instanceof Error ? error.message : String(error) };
      }
    },
    [method, args] as [string, unknown[]],
  )) as never;
}

/** Like callBridge, but fails the test when the call is rejected. */
export async function bridge<K extends BridgeMethod>(
  page: Page,
  method: K,
  ...args: Parameters<DesktopBridge[K]>
): Promise<Awaited<ReturnType<DesktopBridge[K]>>> {
  const result = await callBridge(page, method, ...args);
  expect(result.error, `${method} was rejected`).toBeNull();
  return result.value as Awaited<ReturnType<DesktopBridge[K]>>;
}

export async function chooseFiles(app: ElectronApplication, filePaths: string[]): Promise<void> {
  await app.evaluate(({ dialog }, paths) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: paths })) as typeof dialog.showOpenDialog;
  }, filePaths);
}

export async function createProject(
  app: ElectronApplication,
  page: Page,
  name: string,
  files: string[] = [],
): Promise<{ projectId: string; assets: LocalMediaAsset[] }> {
  const { projectId } = await bridge(page, 'createLocalProject', name);
  if (files.length === 0) return { projectId, assets: [] };
  await chooseFiles(app, files);
  return { projectId, assets: await bridge(page, 'importLocalProjectMedia', projectId) };
}

/** Reloads first so the editor reads what the bridge calls wrote instead of cached queries. */
export async function openProject(page: Page, name: string): Promise<void> {
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Local projects', exact: true })).toBeVisible();
  await page.getByText(name, { exact: true }).first().click();
  await expect(page.getByRole('region', { name: 'Timeline', exact: true })).toBeVisible();
}

export function programMonitor(page: Page): Locator {
  return page.getByRole('region', { name: 'Preview', exact: true });
}

/** Opens the export dialog, starts the render and returns the dialog. */
export async function startExport(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Export video' });
  await dialog.getByRole('button', { name: 'Start export' }).click();
  return dialog;
}

export async function saveCheckpoint(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Project menu' }).click();
  await page.getByRole('menuitem', { name: 'Save checkpoint' }).click();
}

export async function addVideoTrack(page: Page): Promise<void> {
  await page.getByRole('region', { name: 'Timeline', exact: true }).getByRole('button', { name: 'Add track' }).click();
  await page.getByRole('menuitem', { name: 'Video track' }).click();
}

export async function ffmpeg(...args: string[]): Promise<string> {
  const { stderr } = await execFileAsync('ffmpeg', ['-y', '-hide_banner', ...args], { maxBuffer: 1 << 26 });
  return stderr;
}

const X264 = ['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p'];

/** Moving test pattern, so any two moments have different pixels. `tone` adds an audio stream. */
export async function makeVideo(path: string, duration: number, tone: number | null = 440): Promise<string> {
  const audio = tone === null ? [] : ['-f', 'lavfi', '-i', `sine=frequency=${tone}:duration=${duration}`];
  await ffmpeg(
    ...['-f', 'lavfi', '-i', `testsrc2=size=640x360:rate=30:duration=${duration}`],
    ...audio,
    ...X264,
    ...(tone === null ? [] : ['-c:a', 'aac', '-shortest']),
    path,
  );
  return path;
}

export async function makeTone(path: string, duration: number, tone = 220): Promise<string> {
  await ffmpeg('-f', 'lavfi', '-i', `sine=frequency=${tone}:duration=${duration}`, path);
  return path;
}

export async function makeStill(path: string): Promise<string> {
  await ffmpeg('-f', 'lavfi', '-i', 'testsrc=size=640x360', '-frames:v', '1', path);
  return path;
}

/** Renders the saved composition and writes it to `target`, through the same calls the export button makes. */
export async function exportTimeline(app: ElectronApplication, page: Page, projectId: string, target: string): Promise<void> {
  const content = await bridge(page, 'getLocalProjectContent', projectId);
  let job = await bridge(page, 'renderLocalComposition', projectId, content.revision, content.composition);
  await expect
    .poll(
      async () => {
        job = (await bridge(page, 'getLocalRenderJob', job.id)) ?? job;
        return job.status;
      },
      { timeout: Number(process.env.ACP_E2E_EXPORT_MS ?? 90_000) },
    )
    .not.toBe('RUNNING');
  expect(job.error).toBeNull();
  expect(job.status).toBe('SUCCEEDED');
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = (async () => ({ canceled: false, filePath })) as typeof dialog.showSaveDialog;
  }, target);
  expect((await bridge(page, 'exportLocalRender', job.id)).saved).toBe(true);
}

export async function probe(path: string): Promise<{ duration: number; streams: string[] }> {
  const { stdout } = await execFileAsync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type:format=duration', '-of', 'json', path]);
  const info = JSON.parse(stdout) as { streams: { codec_type: string }[]; format: { duration: string } };
  return { duration: Number(info.format.duration), streams: info.streams.map((stream) => stream.codec_type).sort() };
}

/** Loudest sample in dBFS for a time window. Silence reads about -91. */
export async function peakDb(path: string, from = 0, duration = 60): Promise<number> {
  const log = await ffmpeg('-ss', String(from), '-t', String(duration), '-i', path, '-vn', '-af', 'volumedetect', '-f', 'null', '-');
  const value = /max_volume: (-?[\d.]+|-inf) dB/.exec(log)?.[1];
  if (value === undefined) throw new Error('volumedetect gave no reading');
  return value === '-inf' ? -91 : Number(value);
}

/** Every time the app opens the microphone it hears the next phrase, and then silence. */
export async function speak(page: Page, dir: string, phrases: string[]): Promise<void> {
  const sounds: string[] = [];
  for (const [i, phrase] of phrases.entries()) {
    const file = join(dir, `phrase-${i}.wav`);
    execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.SetOutputToWaveFile('${file}'); $s.Speak('${phrase}'); $s.Dispose()`]);
    sounds.push((await readFile(file)).toString('base64'));
  }
  await page.evaluate((files) => {
    const waiting = [...files];
    const tracks: MediaStreamTrack[] = [];
    (window as unknown as { tracks: MediaStreamTrack[] }).tracks = tracks;
    navigator.mediaDevices.getUserMedia = async () => {
      const context = new AudioContext();
      const out = context.createMediaStreamDestination();
      const next = waiting.shift();
      if (next) {
        const source = context.createBufferSource();
        source.buffer = await context.decodeAudioData(Uint8Array.from(atob(next), (c) => c.charCodeAt(0)).buffer);
        source.connect(out);
        source.start(context.currentTime + 0.4);
      }
      tracks.push(...out.stream.getTracks());
      return out.stream;
    };
  }, sounds);
}
export const openMicrophones = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { tracks: MediaStreamTrack[] }).tracks.filter((track) => track.readyState === 'live').length);
