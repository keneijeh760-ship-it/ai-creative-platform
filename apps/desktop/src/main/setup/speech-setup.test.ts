import type { SpeechStatus } from '@acp/ui';
import { findTranscriber, setInstalledTranscriber } from '@acp/media-local';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { type SpeechFile, SpeechSetup } from './speech-setup';

const onWindows = process.platform === 'win32';
const tar = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
const root = mkdtempSync(join(tmpdir(), 'acp-speech-'));
const model = randomBytes(3_000_000);

type Mode = 'normal' | 'cut' | 'corrupt' | 'no-ranges' | 'silent' | 'error';
let mode: Mode = 'normal';
const cutAt = 1_000_000;
let ranges: string[] = [];
let server: Server;
let base = '';
const contents = new Map<string, Buffer>();

/** A zip shaped like the whisper.cpp release. The program is Windows' own tar, which answers --help with 0. */
function programZip(name: string, change: (program: Buffer) => Buffer = (program) => program): Buffer {
  const folder = join(root, name);
  mkdirSync(join(folder, 'Release'), { recursive: true });
  writeFileSync(join(folder, 'Release', 'whisper-cli.exe'), change(readFileSync(tar)));
  for (const file of ['whisper.dll', 'ggml.dll', 'ggml-base.dll', 'SDL2.dll']) writeFileSync(join(folder, 'Release', file), file);
  execFileSync(tar, ['-a', '-cf', `${folder}.zip`, '-C', folder, 'Release']);
  return readFileSync(`${folder}.zip`);
}

function fileFor(name: string, content: Buffer): SpeechFile {
  contents.set(`/${name}`, content);
  return { name, purpose: name, license: 'MIT', url: `${base}/${name}`, sizeBytes: content.length, sha256: createHash('sha256').update(content).digest('hex') };
}

before(async () => {
  server = createServer((request, response) => {
    const full = contents.get(request.url ?? '');
    if (!full || mode === 'error') return void response.writeHead(503).end();
    const isModel = request.url === '/model.bin';
    const range = request.headers.range;
    if (range) ranges.push(range);
    const from = range && mode !== 'no-ranges' ? Number(/bytes=(\d+)-/.exec(range)![1]) : 0;
    let body = full.subarray(from);
    if (mode === 'corrupt' && isModel) body = Buffer.concat([Buffer.from([body[0]! ^ 1]), body.subarray(1)]);
    const head = { 'content-length': body.length, ...(from ? { 'content-range': `bytes ${from}-${full.length - 1}/${full.length}` } : {}) };
    response.writeHead(from ? 206 : 200, head);
    if (isModel && mode === 'cut') return void response.write(body.subarray(0, cutAt), () => setTimeout(() => response.destroy(), 50));
    if (isModel && mode === 'silent') return void response.write(body.subarray(0, cutAt));
    response.end(body);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(() => {
  setInstalledTranscriber(null);
  server.closeAllConnections();
  server.close();
  rmSync(root, { recursive: true, force: true });
});

let counter = 0;
function newSetup(zip: Buffer, options: { folder?: string; stallMs?: number } = {}) {
  mode = 'normal';
  ranges = [];
  const folder = options.folder ?? join(root, `data-${++counter}`);
  const seen: SpeechStatus[] = [];
  const setup = new SpeechSetup({
    folder,
    fetch: (url, init) => fetch(url, init),
    files: { program: fileFor('program.zip', zip), model: fileFor('model.bin', model) },
    onChange: (status) => seen.push(status),
    stallMs: options.stallMs,
  });
  const go = async () => {
    setup.start();
    await setup.settled();
    return setup.status();
  };
  return { setup, folder, seen, go };
}

test('downloads, checks and unpacks, and then the transcriber is found', { skip: !onWindows }, async () => {
  const { setup, folder, seen, go } = newSetup(programZip('good'));
  setInstalledTranscriber({ program: setup.program, model: setup.model });
  const first = await setup.status();
  assert.equal(first.phase, 'missing');
  assert.equal(first.receivedBytes, 0);
  assert.equal(first.sources[0]!.host, new URL(base).host);
  assert.equal(await findTranscriber({}), null);

  const done = await go();
  assert.equal(done.phase, 'ready');
  assert.equal(done.error, null);
  assert.equal(done.receivedBytes, done.totalBytes);
  assert.deepEqual(await findTranscriber({}), { program: setup.program, model: setup.model });
  assert.ok(seen.some((status) => status.phase === 'checking'));
  assert.equal(existsSync(join(folder, 'download')), false);
  assert.equal(existsSync(join(folder, 'whisper-b5130', 'ggml-base.dll')), true);
  assert.equal(existsSync(join(folder, 'whisper-b5130', 'SDL2.dll')), false, 'only the needed files are unpacked');

  assert.equal((await newSetup(programZip('good'), { folder }).setup.status()).phase, 'ready', 'also after a restart');
});

test('goes on from where a broken connection stopped, also after a restart', { skip: !onWindows }, async () => {
  const zip = programZip('good');
  const first = newSetup(zip);
  mode = 'cut';
  const stopped = await first.go();
  assert.equal(stopped.phase, 'paused');
  assert.ok(stopped.error);
  setInstalledTranscriber({ program: first.setup.program, model: first.setup.model });
  assert.equal(await findTranscriber({}), null, 'an unfinished model is never used');
  const arrived = stopped.receivedBytes - zip.length;
  assert.ok(arrived > 0 && arrived < model.length);

  const second = newSetup(zip, { folder: first.folder });
  assert.equal((await second.setup.status()).phase, 'paused');
  assert.equal((await second.go()).phase, 'ready');
  assert.deepEqual(ranges, [`bytes=${arrived}-`]);
  assert.ok(readFileSync(second.setup.model).equals(model));
});

test('starts the file again when the server cannot resume', { skip: !onWindows }, async () => {
  const { setup, go } = newSetup(programZip('good'));
  mode = 'cut';
  await go();
  mode = 'no-ranges';
  assert.equal((await go()).phase, 'ready');
  assert.ok(readFileSync(setup.model).equals(model));
});

test('a cancel keeps the part, and the part can be deleted', { skip: !onWindows }, async () => {
  const { setup, folder } = newSetup(programZip('good'));
  mode = 'silent';
  setup.start();
  while (((await setup.status()).receivedBytes) < cutAt) await new Promise((resolve) => setTimeout(resolve, 20));
  await setup.cancel();
  const cancelled = await setup.status();
  assert.equal(cancelled.phase, 'paused');
  assert.equal(cancelled.error, null, 'a cancel is not an error');
  await setup.discard();
  assert.equal((await setup.status()).phase, 'missing');
  assert.equal(existsSync(join(folder, 'download')), false);
});

test('a wrong checksum is deleted and never used', { skip: !onWindows }, async () => {
  const { setup, folder, go } = newSetup(programZip('good'));
  mode = 'corrupt';
  const failed = await go();
  assert.equal(failed.phase, 'paused');
  assert.match(failed.error!, /model\.bin did not match its checksum/);
  assert.equal(existsSync(setup.model), false);
  assert.equal(existsSync(join(folder, 'download', 'model.bin.part')), false);
  mode = 'normal';
  assert.equal((await go()).phase, 'ready');
});

test('a silent connection and a server error give a plain message', { skip: !onWindows }, async () => {
  const { go } = newSetup(programZip('good'), { stallMs: 300 });
  mode = 'silent';
  assert.match((await go()).error!, /Nothing has arrived for a while/);
  mode = 'error';
  assert.match((await go()).error!, /error 503/);
});

test('says when the Visual C++ runtime is missing, and works after it is there', { skip: !onWindows }, async () => {
  // The same program with one library renamed gives the real Windows error for a missing library.
  const broken = programZip('broken', (program) => {
    const changed = Buffer.from(program);
    for (let at = changed.indexOf('archiveint.dll'); at >= 0; at = changed.indexOf('archiveint.dll', at + 1)) changed.write('archivenot', at, 'latin1');
    return changed;
  });
  const { setup, folder, go } = newSetup(broken);
  const status = await go();
  assert.equal(status.phase, 'needs-runtime');
  assert.equal(status.error, null);
  assert.equal(existsSync(setup.program), false, 'a program that cannot run is not offered to the transcriber');
  assert.equal((await setup.status()).phase, 'needs-runtime');

  // "Check again" must not download anything again.
  mode = 'error';
  assert.equal((await go()).phase, 'needs-runtime');
  assert.ok(existsSync(join(folder, 'download', 'program.zip.part')));
});
