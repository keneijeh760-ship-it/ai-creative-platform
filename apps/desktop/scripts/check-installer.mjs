/* global document, setTimeout */
/**
 * Installs the finished installer for the current user, uses the app as a person would, and uninstalls it:
 *   node scripts/check-installer.mjs <installer.exe> <empty work folder> <clip.mp4> [folder with the two speech files]
 * PATH has only the folders of Windows, and FFmpeg variables are removed. File dialogs are filled in with
 * window messages. The app stays installed only while this runs. Nothing outside the work folder is touched,
 * apart from the uninstall entry and the shortcuts that the installer itself makes and removes.
 */
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { chromium } from '@playwright/test';

const [installer, workArg, clipArg, speechArg] = process.argv.slice(2);
assert.ok(installer && workArg && clipArg, 'Give the installer, a work folder and a clip.');
const work = resolve(workArg);
const clip = resolve(clipArg);
const installDir = join(work, 'installed');
const userData = join(work, 'user-data');
const output = join(work, 'exported.mp4');
assert.ok(!existsSync(installDir), `${installDir} exists already. Use an empty folder.`);
mkdirSync(work, { recursive: true });

const run = promisify(execFile);
const windows = process.env.SystemRoot;
const cleanPath = [join(windows, 'System32'), windows].join(';');
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const step = (text) => console.log(`${new Date().toISOString().slice(11, 19)} ${text}`);
const powershell = join(windows, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const dialogScript = resolve(fileURLToPath(import.meta.url), '../file-dialog.ps1');
const uninstallKeys = () =>
  execFileSync(powershell, ['-NoProfile', '-Command', "Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' | Where-Object { $_.DisplayName -like 'ClipAide*' } | ForEach-Object { $_.UninstallString }"], { encoding: 'utf8' }).trim();
assert.equal(uninstallKeys(), '', 'ClipAide is installed on this computer already. This check would replace it.');

/** NSIS wants /D last and without quotes, even when the path has spaces. */
function silent(program, args) {
  return new Promise((done, fail) => {
    const child = spawn(program, args, { windowsVerbatimArguments: true, stdio: 'ignore' });
    child.on('error', fail);
    child.on('exit', (code) => (code === 0 ? done() : fail(new Error(`${program} ended with ${code}`))));
  });
}

let speechServer = null;
let speechSource = '';
if (speechArg) {
  speechServer = createServer((request, response) => {
    const file = join(speechArg, request.url.slice(1).replace(/[^\w.-]/g, ''));
    const from = Number(/bytes=(\d+)-/.exec(request.headers.range ?? '')?.[1] ?? 0);
    const size = statSync(file).size;
    response.writeHead(from ? 206 : 200, { 'content-length': size - from, ...(from ? { 'content-range': `bytes ${from}-${size - 1}/${size}` } : {}) });
    // About 40 MB a second, so that the progress and the cancel can be used.
    const stream = createReadStream(file, { start: from, highWaterMark: 1 << 20 });
    stream.on('data', () => (stream.pause(), setTimeout(() => stream.resume(), 25)));
    stream.pipe(response);
    response.on('close', () => stream.destroy());
  });
  await new Promise((done) => speechServer.listen(0, '127.0.0.1', done));
  speechSource = `http://127.0.0.1:${speechServer.address().port}`;
}

let app = null;
let browser = null;
try {
  step('Installing');
  await silent(resolve(installer), ['/S', '/currentuser', `/D=${installDir}`]);
  const program = join(installDir, 'ClipAide.exe');
  assert.ok(existsSync(program), 'The app was not installed.');
  for (const file of ['ffmpeg/bin/ffmpeg.exe', 'ffmpeg/bin/ffprobe.exe', 'ffmpeg/LICENSE.txt', 'ffmpeg/GPL-3.0.txt', 'THIRD_PARTY_NOTICES.txt'])
    assert.ok(existsSync(join(installDir, 'resources', file)), `${file} is missing.`);

  step('Starting without FFmpeg on PATH');
  const env = { ...process.env, PATH: cleanPath, ACP_USER_DATA_DIR: userData, ACP_SPEECH_TEST_SOURCE: speechSource };
  for (const name of Object.keys(env)) if (/^(FFMPEG|FFPROBE|WHISPER|ELECTRON_|ACP_(API|RENDERER|LOCAL|AGENT))/i.test(name) || (name !== 'PATH' && /^path$/i.test(name))) delete env[name];
  assert.throws(() => execFileSync('where.exe', ['ffmpeg'], { env, stdio: 'pipe' }), 'FFmpeg can still be found on PATH.');
  const started = Date.now();
  app = spawn(program, ['--remote-debugging-port=0'], { env, stdio: ['ignore', 'ignore', 'pipe'] });
  const address = await new Promise((done, fail) => {
    let text = '';
    app.stderr.on('data', (chunk) => {
      text += chunk;
      const found = /DevTools listening on (ws:\S+)/.exec(text);
      if (found) done(found[1]);
    });
    app.on('exit', (code) => fail(new Error(`The app closed with ${code}: ${text}`)));
    setTimeout(() => fail(new Error(`The app did not start: ${text}`)), 120_000);
  });
  browser = await chromium.connectOverCDP(address);
  const context = browser.contexts()[0];
  const page = context.pages()[0] ?? (await context.waitForEvent('page'));
  page.setDefaultTimeout(60_000);
  await page.getByRole('heading', { name: 'Local projects', exact: true }).waitFor();
  step(`Start screen after ${((Date.now() - started) / 1000).toFixed(1)} s`);
  assert.equal(await page.getByRole('button', { name: 'Sign in' }).count(), 0, 'There is no server, so there must be no sign-in.');

  await page.getByRole('button', { name: 'About', exact: true }).click();
  const reports = page.getByRole('checkbox', { name: /Save a report/ });
  await reports.waitFor();
  assert.equal(await reports.isChecked(), false, 'Crash reports must be off at first.');
  await page.screenshot({ path: join(work, 'about.png') });

  if (speechSource) {
    await page.getByRole('button', { name: 'Set up speech recognition' }).click();
    const dialog = page.getByRole('dialog', { name: 'Set up speech recognition' });
    await dialog.getByRole('button', { name: 'Download', exact: true }).waitFor();
    await page.screenshot({ path: join(work, 'speech-before.png') });
    await dialog.getByRole('button', { name: 'Download', exact: true }).click();
    await page.waitForFunction(() => Number(document.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow')) >= 20);
    await page.screenshot({ path: join(work, 'speech-progress.png') });
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await dialog.getByText(/MB is here/).waitFor();
    step(`Speech download cancelled: ${await dialog.getByText(/MB is here/).innerText()}`);
    await dialog.getByRole('button', { name: 'Continue download' }).click();
    await dialog.getByText('Ready to use.').waitFor({ timeout: 180_000 });
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    assert.ok(existsSync(join(userData, 'speech', 'whisper-b5130', 'whisper-cli.exe')));
    step('Speech recognition is ready');
  }
  await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();

  const fileDialog = (path) =>
    run(powershell, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', dialogScript, '-ProcessId', String(app.pid), '-Path', path]);
  await page.getByRole('button', { name: 'New local project' }).click();
  await page.getByLabel('Name').fill('Installer check');
  await page.getByRole('button', { name: 'Create local project' }).click();
  const media = page.getByRole('region', { name: 'Media', exact: true });
  await media.getByRole('button', { name: /Import/ }).first().click();
  await fileDialog(clip);
  const name = clip.split(/[\\/]/).at(-1);
  const add = media.getByRole('button', { name: `Add ${name} to timeline` });
  await add.waitFor({ state: 'attached' });
  step('Clip imported');
  await add.click({ force: true });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: join(work, 'editor.png') });

  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Export video' });
  const exportStarted = Date.now();
  await dialog.getByRole('button', { name: 'Start export' }).click();
  const save = dialog.getByRole('button', { name: 'Save MP4' });
  const failed = dialog.getByRole('alert');
  await save.or(failed).first().waitFor({ timeout: 300_000 });
  if (await failed.count()) throw new Error(`Export failed: ${await failed.innerText()}`);
  step(`Rendered in ${((Date.now() - exportStarted) / 1000).toFixed(1)} s`);
  await save.click();
  await fileDialog(output);
  await dialog.getByText('Export complete.').waitFor();
  // Windows stops drawing a window that is covered by another one, so a picture can fail. A click shows that the app still answers.
  await page.screenshot({ path: join(work, 'exported.png'), timeout: 15_000 }).catch(() => step('No picture of the finished export'));
  await dialog.getByRole('button', { name: /^(Close|Done)$/ }).first().click();
  await dialog.waitFor({ state: 'detached' });
  const probe = JSON.parse(
    execFileSync(join(installDir, 'resources/ffmpeg/bin/ffprobe.exe'), ['-v', 'error', '-count_packets', '-show_entries', 'stream=codec_name,profile,width,height,r_frame_rate,nb_read_packets,duration:format=duration,size', '-of', 'json', output], { encoding: 'utf8' }),
  );
  console.log(JSON.stringify(probe));
  assert.deepEqual(probe.streams.map((stream) => stream.codec_name).sort(), ['aac', 'h264']);
  writeFileSync(join(work, 'probe.json'), JSON.stringify(probe, null, 2));
} catch (error) {
  await browser?.contexts()[0]?.pages()[0]?.screenshot({ path: join(work, 'failed.png') }).catch(() => undefined);
  throw error;
} finally {
  speechServer?.closeAllConnections();
  speechServer?.close();
  if (browser) {
    const session = await browser.newBrowserCDPSession().catch(() => null);
    await session?.send('Browser.close').catch(() => undefined);
    await browser.close().catch(() => undefined);
  }
  if (app && app.exitCode === null) {
    await Promise.race([new Promise((done) => app.once('exit', done)), wait(10_000)]);
    if (app.exitCode === null) app.kill();
  }
  const uninstaller = join(installDir, 'Uninstall ClipAide.exe');
  if (existsSync(uninstaller)) {
    step('Uninstalling');
    await silent(uninstaller, ['/currentuser', '/S']);
    // The uninstaller copies itself and goes on after the first process has ended.
    for (let i = 0; i < 60 && (existsSync(join(installDir, 'ClipAide.exe')) || uninstallKeys()); i += 1) await wait(1000);
  }
}
const left = existsSync(installDir) ? readdirSync(installDir) : [];
assert.deepEqual(left, [], `Left behind: ${left.join(', ')}`);
assert.equal(uninstallKeys(), '', 'The uninstall entry is still there.');
for (const folder of [join(process.env.APPDATA, 'Microsoft/Windows/Start Menu/Programs'), join(process.env.USERPROFILE, 'Desktop')])
  assert.ok(!existsSync(join(folder, 'ClipAide.lnk')), `A shortcut is still in ${folder}.`);
assert.ok(existsSync(join(userData, 'Projects')), 'The projects of the user must stay after an uninstall.');
step('Uninstalled. The projects are still there. All checks passed.');
