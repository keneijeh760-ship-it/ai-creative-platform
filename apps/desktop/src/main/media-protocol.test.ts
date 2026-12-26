import assert from 'node:assert/strict';
import { createReadStream, type ReadStream } from 'node:fs';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  decodeUrlPath,
  parseByteRange,
  parseFrameRequest,
  resolveInside,
  serveMediaFile,
} from './media-protocol';

const ORIGIN = 'app://acp';
const ASSET = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

async function media(bytes: Buffer): Promise<string> {
  const path = join(await mkdtemp(join(tmpdir(), 'acp-media-')), 'clip.mp4');
  await writeFile(path, bytes);
  return path;
}

const request = (range?: string, method = 'GET') =>
  new Request('https://local/clip', { method, headers: range ? { Range: range } : {} });

function assertCors(response: Response): void {
  assert.equal(response.headers.get('access-control-allow-origin'), ORIGIN);
  assert.equal(response.headers.get('vary'), 'Origin');
  assert.match(
    response.headers.get('access-control-expose-headers') ?? '',
    /Content-Range, Accept-Ranges, Content-Length/,
  );
}

describe('media protocol', () => {
  it('parses closed, open, suffix, unsatisfiable and ignorable ranges', () => {
    assert.deepEqual(parseByteRange('bytes=2-5', 10), { start: 2, end: 5 });
    assert.deepEqual(parseByteRange('bytes=2-', 10), { start: 2, end: 9 });
    assert.deepEqual(parseByteRange('bytes=2-500', 10), { start: 2, end: 9 });
    assert.deepEqual(parseByteRange('bytes=-3', 10), { start: 7, end: 9 });
    assert.deepEqual(parseByteRange('bytes=-50', 10), { start: 0, end: 9 });
    assert.equal(parseByteRange('bytes=10-', 10), 'unsatisfiable');
    assert.equal(parseByteRange('bytes=-0', 10), 'unsatisfiable');
    for (const ignored of [null, 'bytes=-', 'bytes=5-2', 'items=0-1', 'bytes=0-1,4-5'])
      assert.equal(parseByteRange(ignored, 10), null);
  });

  it('serves the full file, partial content, HEAD, 416 and 404 with CORS for the renderer only', async () => {
    const bytes = Buffer.from('0123456789');
    const path = await media(bytes);
    const full = await serveMediaFile(request(), path, 'video/mp4', ORIGIN);
    assert.equal(full.status, 200);
    assert.equal(full.headers.get('accept-ranges'), 'bytes');
    assert.equal(full.headers.get('content-length'), '10');
    assert.equal(await full.text(), '0123456789');

    const partial = await serveMediaFile(request('bytes=3-6'), path, 'video/mp4', ORIGIN);
    assert.equal(partial.status, 206);
    assert.equal(partial.headers.get('content-range'), 'bytes 3-6/10');
    assert.equal(partial.headers.get('content-length'), '4');
    assert.equal(partial.headers.get('content-type'), 'video/mp4');
    assert.equal(await partial.text(), '3456');

    const suffix = await serveMediaFile(request('bytes=-2'), path, 'video/mp4', ORIGIN);
    assert.equal(await suffix.text(), '89');

    const head = await serveMediaFile(request('bytes=0-3', 'HEAD'), path, 'video/mp4', ORIGIN);
    assert.equal(head.status, 206);
    assert.equal(head.headers.get('content-length'), '4');
    assert.equal(head.body, null);

    const outside = await serveMediaFile(request('bytes=10-'), path, 'video/mp4', ORIGIN);
    assert.equal(outside.status, 416);
    assert.equal(outside.headers.get('content-range'), 'bytes */10');

    const missing = await serveMediaFile(request(), `${path}.gone`, 'video/mp4', ORIGIN);
    assert.equal(missing.status, 404);
    for (const response of [full, partial, suffix, head, outside, missing]) assertCors(response);
  });

  it('streams large files in chunks and destroys the file handle on cancel', async () => {
    const path = await media(Buffer.alloc(5_000_000, 7));
    let opened: ReadStream | null = null;
    const open = (target: string, range: { start: number; end: number }) =>
      (opened = createReadStream(target, range));
    const response = await serveMediaFile(request('bytes=1000-'), path, 'video/mp4', ORIGIN, open);
    assert.equal(opened, null);
    const reader = response.body!.getReader();
    const first = await reader.read();
    assert.ok(first.value!.byteLength < 1_000_000);
    await reader.cancel();
    assert.equal((opened as ReadStream | null)?.destroyed, true);

    const whole = await serveMediaFile(request(), path, 'video/mp4', ORIGIN);
    assert.equal((await whole.arrayBuffer()).byteLength, 5_000_000);
  });

  it('refuses frame and renderer paths that leave their folder', () => {
    assert.deepEqual(parseFrameRequest(`${ASSET}/frame-0001.jpg`), {
      assetId: ASSET,
      fileName: 'frame-0001.jpg',
    });
    for (const path of [
      '../frame-0001.jpg',
      '..\\..\\x/frame.jpg',
      `${ASSET}/..\\frame.jpg`,
      `${ASSET}/a/frame.jpg`,
      `${ASSET}/secret.json`,
      ASSET,
    ]) {
      assert.equal(parseFrameRequest(path), null, path);
    }
    const root = join(tmpdir(), 'renderer');
    assert.equal(resolveInside(root, '/assets/app.js'), join(root, 'assets', 'app.js'));
    for (const path of [
      '/../main/main.js',
      '/assets/../../main.js',
      ...(process.platform === 'win32' ? ['/..\\main.js'] : []),
    ])
      assert.equal(resolveInside(root, path), null, path);
    assert.equal(decodeUrlPath('/%E0%A4%A'), null);
    assert.equal(decodeUrlPath('/a%00b'), null);
  });
});
