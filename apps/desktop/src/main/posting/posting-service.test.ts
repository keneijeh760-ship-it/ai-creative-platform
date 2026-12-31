import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import type { PostJobView, PostPlatform, PostRequest } from '@acp/ui';
import { startFakePlatforms } from '../../../e2e/fake-platforms';
import type { Cipher } from '../licence/licence-file';
import { AccountsFile } from './accounts-file';
import { PostingService } from './posting-service';

let folder = '';
let fake: Awaited<ReturnType<typeof startFakePlatforms>>;
let allowed: string | null;
const MB = 1024 * 1024;
const cipher: Cipher = {
  isAsyncEncryptionAvailable: async () => true,
  encryptStringAsync: async (text) => Buffer.from(text).map((byte) => byte ^ 90) as Buffer,
  decryptStringAsync: async (data) => ({ result: Buffer.from(data.map((byte) => byte ^ 90)).toString(), shouldReEncrypt: false }),
};

/** The server of ClipAide as far as this needs it. The real one is tested in apps/ai-server, and together with the app in e2e. */
const server = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(String(input));
  if (url.origin !== 'https://ai.test') return fetch(input, init);
  const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, string>) : {};
  if (url.pathname === '/v1/posting') return Response.json({ offered: true, allowed: !allowed, problem: allowed, platforms: ['tiktok', 'youtube', 'instagram'] });
  if (url.pathname === '/v1/posting/start') return Response.json({ url: `https://www.tiktok.com/v2/auth/authorize/?port=${body.port}&state=${body.state}` });
  const path = body.platform === 'instagram' ? 'graph.facebook.com/v27.0/oauth/access_token' : body.platform === 'tiktok' ? `open.tiktokapis.com/v2/oauth/${url.pathname.endsWith('revoke') ? 'revoke' : 'token'}/` : 'oauth2.googleapis.com/token';
  const answer = await fetch(`${fake.origin}/${path}`, { method: 'POST', body: new URLSearchParams(url.pathname.endsWith('refresh') ? { grant_type: 'refresh_token', refresh_token: body.refreshToken! } : { grant_type: 'authorization_code' }) });
  if (!answer.ok) return Response.json({ error: { code: 'bad_request', message: 'The platform did not accept the sign-in. Connect the account again.' } }, { status: 400 });
  const found = (await answer.json()) as Record<string, unknown>;
  return Response.json({ accessToken: found.access_token, refreshToken: found.refresh_token ?? null, lastsMs: Number(found.expires_in) * 1_000 });
}) as typeof fetch;

/** Stands for the browser of the user, who agrees at once. */
let browser = async (url: string) => {
  const { searchParams } = new URL(url);
  await fetch(`http://127.0.0.1:${searchParams.get('port')}/callback/?code=good&state=${searchParams.get('state')}`);
};
const agree = browser;
const video = { size: 25 * MB + 12_345, seconds: 20, width: 1080, height: 1920 };
let bytes: Buffer;

async function make(over: Partial<typeof video> = {}, testServer: string | null = fake.origin) {
  const service = new PostingService({
    file: new AccountsFile(join(folder, 'posting.bin'), cipher),
    serverUrl: 'https://ai.test',
    licenceKey: () => 'CS-TEST',
    video: async () => ({ path: join(folder, 'video.mp4'), ...video, ...over }),
    openExternal: async (url) => void browser(url).catch(() => undefined),
    network: { fetch: server, testServer, pollMs: 5 },
  });
  await service.load();
  return service;
}
const request = (platform: PostPlatform, over: Partial<PostRequest> = {}): PostRequest => ({
  platform,
  accountId: { tiktok: 'test.maker', youtube: 'UC-test', instagram: '1784' }[platform],
  title: platform === 'youtube' ? 'My first video' : '',
  text: 'Hello #first',
  privacy: { tiktok: 'PUBLIC_TO_EVERYONE', youtube: 'unlisted', instagram: 'account' }[platform],
  comments: true,
  duet: false,
  stitch: true,
  yourBrand: false,
  paidPartnership: false,
  madeForKids: platform === 'youtube' ? false : null,
  madeWithAi: false,
  ...over,
});
async function over(service: PostingService, { id }: PostJobView): Promise<PostJobView> {
  for (;;) {
    const job = service.job(id)!;
    if (job.state !== 'sending' && job.state !== 'processing') return job;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'posting-'));
  fake = await startFakePlatforms();
  allowed = null;
  browser = agree;
  bytes = Buffer.alloc(video.size).map((_, i) => (i * 7 + (i >> 12)) & 255) as Buffer;
  await writeFile(join(folder, 'video.mp4'), bytes);
});
afterEach(async () => {
  fake.close();
  await rm(folder, { recursive: true, force: true });
});

for (const [platform, page] of [
  ['tiktok', 'https://www.tiktok.com/@test.maker/video/7012345678901234567'],
  ['youtube', 'https://www.youtube.com/watch?v=abcdefghijk'],
  ['instagram', 'https://www.instagram.com/reel/ABC_123/'],
] as const)
  test(`${platform}: the whole file arrives, also after a lost answer, and the sign-in is stored encrypted`, async () => {
    let service = await make();
    const view = await service.connect(platform);
    assert.match(view.accounts.find((item) => item.platform === platform)!.name!, /Test Maker|Test Channel|@test\.maker/);
    assert.equal((await readFile(join(folder, 'posting.bin'))).includes(`${platform}-access`), false);
    service = await make();
    const choices = await service.choices(platform, 'render');
    assert.equal(choices.problem, null);
    if (platform !== 'instagram') fake.state.failures = 2;
    const done = await over(service, await service.post('render', request(platform)));
    assert.equal(done.state, 'done', done.message ?? '');
    assert.equal(done.progress, 100);
    assert.ok(fake.files[platform]!.equals(bytes));
    let opened = '';
    browser = async (url) => void (opened = url);
    await service.openPost(done.id);
    assert.equal(opened, page);
    assert.equal(JSON.stringify(done).includes('access'), false);
  });

test('TikTok gets exactly what was chosen, and never more than the account allows', async () => {
  const service = await make();
  await service.connect('tiktok');
  await over(service, await service.post('render', request('tiktok', { paidPartnership: true })));
  const init = JSON.parse(fake.calls.find((call) => call.at.endsWith('video/init/'))!.body) as { post_info: object; source_info: object };
  assert.deepEqual(init.post_info, { title: 'Hello #first', privacy_level: 'PUBLIC_TO_EVERYONE', disable_comment: false, disable_duet: true, disable_stitch: true, brand_organic_toggle: false, brand_content_toggle: true, is_aigc: false });
  assert.deepEqual(init.source_info, { source: 'FILE_UPLOAD', video_size: video.size, chunk_size: 10 * MB, total_chunk_count: 2 });
});

test('nothing is sent without a full answer from the user, for another account, or without the paid extra', async () => {
  const service = await make();
  await service.connect('tiktok');
  await service.connect('youtube');
  const refused = async (given: PostRequest, reason: RegExp) => assert.rejects(service.post('render', given), reason);
  await refused(request('tiktok', { privacy: '' }), /Choose who can see it/);
  await refused(request('tiktok', { privacy: 'FOLLOWER_OF_CREATOR' }), /Choose who can see it/);
  await refused(request('tiktok', { privacy: 'SELF_ONLY', paidPartnership: true }), /cannot be visible only to you/);
  await refused(request('tiktok', { accountId: 'somebody' }), /account has changed/);
  await refused(request('youtube', { madeForKids: null }), /made for kids/);
  await refused(request('youtube', { title: ' ' }), /Write a title/);
  await assert.rejects((await make({ seconds: 601 })).post('render', request('tiktok')), /up to 10 minutes/);
  allowed = 'Direct posting is a paid extra.';
  await refused(request('tiktok'), /paid extra/);
  assert.equal(fake.calls.some((call) => /upload|init/.test(call.at)), false);
});

test('a post can be cancelled while the file is on its way, and only one goes at a time', async () => {
  const service = await make();
  await service.connect('tiktok');
  fake.state.failures = 3;
  const job = await service.post('render', request('tiktok'));
  await assert.rejects(service.post('render', request('tiktok')), /still on its way/);
  service.cancel(job.id);
  const done = await over(service, job);
  assert.deepEqual([done.state, done.message], ['cancelled', 'Nothing was posted.']);
  assert.ok(fake.files.tiktok!.length < video.size);
});

test('an old sign-in is renewed once for everybody who needs it, and a refused one asks to connect again', async () => {
  const service = await make();
  fake.state.lasts = 60;
  await service.connect('tiktok');
  await Promise.all([service.choices('tiktok', 'render'), service.choices('tiktok', 'render')]);
  assert.equal(fake.state.generation, 2);
  // The next start of the app has the new one.
  assert.equal((await (await make()).choices('tiktok', 'render')).accountName, 'Test Maker (@test.maker)');
  fake.state.generation = 9;
  await assert.rejects(service.choices('tiktok', 'render'), /Connect the account again/);
  assert.equal((await service.view()).accounts[0]!.reconnect, true);
  await assert.rejects(service.choices('tiktok', 'render'), /Connect your TikTok account first/);
});

test('the reason of the platform is told in plain words', async () => {
  const service = await make();
  await service.connect('tiktok');
  fake.state.tiktok.fail = 'spam_risk_too_many_posts';
  const done = await over(service, await service.post('render', request('tiktok')));
  assert.equal(done.state, 'failed');
  assert.match(done.message!, /no more posts from this account today/);
});

test('a sign-in answer without the secret word does not count, and waiting can be stopped', async () => {
  const service = await make();
  const status = new Promise<number>((resolve) => {
    browser = async (url) => {
      const { status: found } = await fetch(`http://127.0.0.1:${new URL(url).searchParams.get('port')}/callback/?code=bad&state=wrong`);
      service.cancelConnect();
      resolve(found);
    };
  });
  await assert.rejects(service.connect('tiktok'), /was not finished/);
  assert.equal(await status, 404);
  assert.equal((await service.view()).accounts[0]!.name, null);
});

test('disconnecting tells the platform and leaves nothing on the disk', async () => {
  const service = await make();
  await service.connect('tiktok');
  assert.equal((await service.disconnect('tiktok')).accounts[0]!.name, null);
  assert.ok(fake.calls.some((call) => call.at === 'POST open.tiktokapis.com/v2/oauth/revoke/'));
  await assert.rejects(readFile(join(folder, 'posting.bin')), /ENOENT/);
});

test('a video goes only to an address of the platform itself', async () => {
  const calls: string[] = [];
  const { tiktok } = await import('./platforms');
  const network = {
    testServer: null,
    pollMs: 1,
    fetch: (async (input: string) => {
      calls.push(input);
      return Response.json({ data: { publish_id: '1', upload_url: 'https://tiktokapis.com.example.test/video' }, error: { code: 'ok' } });
    }) as unknown as typeof fetch,
  };
  const { open } = await import('node:fs/promises');
  const handle = await open(join(folder, 'video.mp4'));
  await assert.rejects(
    tiktok(network).send({ token: 'x', accountId: 'a', file: { handle, ...video }, request: request('tiktok'), signal: new AbortController().signal, sent: () => undefined, processing: () => undefined }),
    /not its own/,
  );
  await handle.close();
  assert.deepEqual(calls, ['https://open.tiktokapis.com/v2/post/publish/video/init/']);
});
