import { describe, expect, it } from 'vitest';
import { handle } from '../src/app';
import { createServer, OWNER } from './setup';

const SECRETS = { TIKTOK_CLIENT_KEY: 'tt-key', TIKTOK_CLIENT_SECRET: 'tt-secret', GOOGLE_CLIENT_ID: 'g-id', GOOGLE_CLIENT_SECRET: 'g-secret', META_APP_ID: 'm-id', META_APP_SECRET: 'm-secret', META_LOGIN_CONFIG_ID: 'm-config' };
const STATE = 's'.repeat(40);
const CHALLENGE = 'c'.repeat(43);
const VERIFIER = 'v'.repeat(64);

/** The platforms are not there: this answers in their place and keeps what was asked. */
async function createPosting(over: Record<string, string> = {}, grant = true) {
  const server = createServer({ POSTING_ENABLED: 'true', ...SECRETS, ...over });
  const asked: { url: string; method: string; form: Record<string, string> }[] = [];
  const reply = { status: 200, body: { access_token: 'user-token', refresh_token: 'user-refresh', expires_in: 7200, refresh_expires_in: 100_000 } as unknown };
  const platforms = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    asked.push({ url: url.origin + url.pathname, method: init?.method ?? 'GET', form: Object.fromEntries(init?.body instanceof URLSearchParams ? init.body : url.searchParams) });
    return new Response(JSON.stringify(reply.body), { status: reply.status });
  }) as typeof fetch;
  const { licence, key } = await server.issue();
  const send = async (path: string, body?: unknown, headers: Record<string, string> = { authorization: `Bearer ${key}` }) => {
    const response = await handle(new Request(`https://ai.example.test${path}`, body === undefined ? { headers } : { method: 'POST', body: JSON.stringify(body), headers }), server.env, { waitUntil: () => undefined }, { fetch: platforms, now: () => server.clock.now });
    const text = await response.text();
    return { status: response.status, location: response.headers.get('location'), body: (text ? JSON.parse(text) : null) as { url?: string; platforms?: string[]; [name: string]: unknown }, text };
  };
  if (grant) await send('/owner/posting', { licence, on: true }, OWNER);
  return { ...server, send, asked, reply, licence };
}

describe('direct posting', () => {
  it('is off by default, and then only for licences the owner names', async () => {
    const off = await createPosting({ POSTING_ENABLED: '' });
    expect((await off.send('/v1/posting')).body).toMatchObject({ offered: false, allowed: false, platforms: [] });
    const { send, licence, clock } = await createPosting({}, false);
    expect((await send('/v1/posting')).body).toMatchObject({ allowed: false, problem: expect.stringContaining('paid extra') });
    expect((await send('/v1/posting/start', { platform: 'youtube', port: 5000, state: STATE, challenge: CHALLENGE })).status).toBe(403);
    expect((await send('/owner/posting', { licence, on: true })).status).toBe(404);
    expect((await send('/owner/posting', { licence, on: true }, OWNER)).status).toBe(200);
    expect((await send('/v1/posting')).body).toEqual({ offered: true, allowed: true, problem: null, platforms: ['tiktok', 'youtube', 'instagram'] });
    clock.now += 60 * 86_400_000;
    expect((await send('/v1/posting')).body).toMatchObject({ allowed: false, problem: expect.stringContaining('plan has ended') });
    clock.now -= 60 * 86_400_000;
    await send('/owner/posting', { licence, on: false }, OWNER);
    expect((await send('/v1/posting/token', { platform: 'youtube', port: 5000, code: 'x', verifier: VERIFIER })).status).toBe(403);
    expect((await send('/v1/posting', undefined, {})).status).toBe(401);
  });

  it('offers only platforms whose secrets are set', async () => {
    const { send } = await createPosting({ TIKTOK_CLIENT_SECRET: '', META_LOGIN_CONFIG_ID: '' });
    expect((await send('/v1/posting')).body.platforms).toEqual(['youtube']);
    expect((await send('/v1/posting/start', { platform: 'tiktok', port: 5000, state: STATE, challenge: CHALLENGE })).status).toBe(400);
  });

  it('makes sign-in pages without a secret in them, which lead back to the same computer', async () => {
    const { send, asked } = await createPosting();
    for (const [platform, host] of [['tiktok', 'www.tiktok.com'], ['youtube', 'accounts.google.com'], ['instagram', 'www.facebook.com']] as const) {
      const { body } = await send('/v1/posting/start', { platform, port: 5123, state: STATE, challenge: CHALLENGE });
      const url = new URL(body.url as string);
      expect(url.host).toBe(host);
      expect(body.url).not.toContain('secret');
      expect(url.searchParams.get('redirect_uri')).toBe(platform === 'instagram' ? 'https://ai.example.test/posting/return/instagram' : 'http://127.0.0.1:5123/callback/');
      expect(url.searchParams.get('state')).toBe(platform === 'instagram' ? `5123.${STATE}` : STATE);
    }
    expect(asked).toEqual([]);
    const back = await send(`/posting/return/instagram?state=5123.${STATE}&code=abc`, undefined, {});
    expect([back.status, back.location]).toEqual([302, `http://127.0.0.1:5123/callback/?state=${STATE}&code=abc`]);
    for (const state of ['evil.example', `80.${STATE}`, `99999.${STATE}`, `5123@evil.example.${STATE}`]) expect((await send(`/posting/return/instagram?state=${encodeURIComponent(state)}&code=abc`, undefined, {})).status).toBe(404);
  });

  it('adds the secret on the way out and keeps no token', async () => {
    const { send, asked, db } = await createPosting();
    const answer = await send('/v1/posting/token', { platform: 'tiktok', port: 5123, code: 'one-time', verifier: VERIFIER });
    expect(answer.body).toEqual({ accessToken: 'user-token', refreshToken: 'user-refresh', lastsMs: 7_200_000, refreshLastsMs: 100_000_000 });
    expect(asked[0]).toMatchObject({ url: 'https://open.tiktokapis.com/v2/oauth/token/', form: { client_secret: 'tt-secret', code: 'one-time', code_verifier: VERIFIER } });
    await send('/v1/posting/refresh', { platform: 'youtube', refreshToken: 'user-refresh' });
    expect(asked[1]).toMatchObject({ url: 'https://oauth2.googleapis.com/token', form: { client_secret: 'g-secret', grant_type: 'refresh_token' } });
    await send('/v1/posting/token', { platform: 'instagram', port: 5123, code: 'one-time', verifier: VERIFIER });
    expect(asked.slice(2).map(({ form }) => form.grant_type ?? 'code')).toEqual(['code', 'fb_exchange_token']);
    const tables = db.raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[];
    for (const { name } of tables) expect(JSON.stringify(db.raw.prepare(`SELECT * FROM "${name}"`).all())).not.toMatch(/user-token|user-refresh/);
  });

  it('says what to do when a platform refuses, without repeating its text, and lets people disconnect after their plan ended', async () => {
    const { send, reply, clock, asked } = await createPosting();
    reply.status = 400;
    reply.body = { error: 'invalid_grant', error_description: 'user-refresh is bad' };
    const refused = await send('/v1/posting/refresh', { platform: 'tiktok', refreshToken: 'user-refresh' });
    expect(refused.status).toBe(400);
    expect(refused.text).toContain('Connect the account again');
    expect(refused.text).not.toContain('user-refresh');
    reply.status = 200;
    reply.body = {};
    clock.now += 90 * 86_400_000;
    expect((await send('/v1/posting/revoke', { platform: 'instagram', token: 'user-token' })).status).toBe(200);
    expect(asked.at(-1)).toMatchObject({ method: 'DELETE', url: 'https://graph.facebook.com/v27.0/me/permissions' });
  });
});
