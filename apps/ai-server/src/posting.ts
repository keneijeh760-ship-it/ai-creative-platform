import { z } from 'zod';
import type { Env } from './config';
import { sameSecret } from './crypto';
import type { Database } from './db';
import { refuseLicence } from './generate';
import { bearer, json, parseJson, readBody, Refusal } from './http';
import { type Licence, licenceState, requireLicence } from './licences';

/**
 * Direct posting. This server holds the secrets of our apps on the platforms and changes a sign-in into tokens. It never
 * sees a video, and it neither keeps nor logs a token: those live encrypted on the computer of the user.
 */

const PLATFORMS = ['tiktok', 'youtube', 'instagram'] as const;
type Platform = (typeof PLATFORMS)[number];
interface PlatformApp {
  id: string;
  secret: string;
  /** The saved login set-up that Facebook Login for Business asks for. */
  setup: string;
}

const GRAPH = 'https://graph.facebook.com/v27.0';
const text = (env: Env, name: string): string => (typeof env[name] === 'string' ? (env[name] as string).trim() : '');

export interface PostingConfig {
  on: boolean;
  ownerToken: string;
  publicUrl: string;
  apps: Partial<Record<Platform, PlatformApp>>;
}

/** Off unless the owner switches it on, and a platform is offered only when its secrets are there. */
export function postingConfig(env: Env, { ownerToken, publicUrl }: { ownerToken: string; publicUrl: string }): PostingConfig {
  const app = (id: string, secret: string, setup = ''): PlatformApp | undefined => (text(env, id) && text(env, secret) ? { id: text(env, id), secret: text(env, secret), setup: setup && text(env, setup) } : undefined);
  const instagram = app('META_APP_ID', 'META_APP_SECRET', 'META_LOGIN_CONFIG_ID');
  return {
    on: text(env, 'POSTING_ENABLED') === 'true',
    ownerToken,
    publicUrl,
    // Meta only sends people back to an address with https, which is ours.
    apps: { tiktok: app('TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET'), youtube: app('GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'), instagram: instagram?.setup && publicUrl ? instagram : undefined },
  };
}

const token = z.string().min(1).max(4_000);
const platform = z.enum(PLATFORMS);
const port = z.number().int().min(1_024).max(65_535);
const Start = z.strictObject({ platform, port, state: z.string().regex(/^[\w-]{32,100}$/), challenge: z.string().regex(/^[\w-]{43,64}$/) });
const Exchange = z.strictObject({ platform, port, code: token, verifier: z.string().regex(/^[\w.~-]{43,128}$/) });
const Refresh = z.strictObject({ platform, refreshToken: token });
const Revoke = z.strictObject({ platform, token });
const Access = z.strictObject({ licence: z.string().min(1).max(100), on: z.boolean() });

async function read<T>(request: Request, shape: z.ZodType<T>): Promise<T> {
  const { success, data } = shape.safeParse(parseJson(await readBody(request, 10_000)));
  if (!success) throw new Refusal('bad_request', 'The request is not valid.');
  return data;
}

const returnTo = (config: PostingConfig, name: Platform, at: number) => (name === 'instagram' ? `${config.publicUrl}/posting/return/instagram` : `http://127.0.0.1:${at}/callback/`);

async function problemFor(db: Database, config: PostingConfig, licence: Licence, now: number): Promise<string | null> {
  if (!config.on) return 'Direct posting is not available yet. You can always save the video and post it yourself.';
  if (refuseLicence(licence, now)) return licenceState(licence, now) === 'off' ? 'This licence was switched off, so direct posting is not available. Export still works.' : 'Your plan has ended, so direct posting is not available. Export still works.';
  const row = await db.prepare('SELECT 1 AS yes FROM posting_access WHERE licence_id = ?').bind(licence.id).first();
  return row ? null : 'Direct posting is a paid extra that is not part of your plan. You can always save the video and post it yourself.';
}

function appFor(config: PostingConfig, name: Platform): PlatformApp {
  const app = config.apps[name];
  if (!app) throw new Refusal('bad_request', 'Posting to this platform is not offered yet.');
  return app;
}

function signInPage(config: PostingConfig, { platform: name, port: at, state, challenge }: z.infer<typeof Start>): string {
  const app = appFor(config, name);
  const common = { redirect_uri: returnTo(config, name, at), response_type: 'code' };
  const pkce = { code_challenge: challenge, code_challenge_method: 'S256' };
  const [page, values] = {
    tiktok: ['https://www.tiktok.com/v2/auth/authorize/', { client_key: app.id, scope: 'video.publish', state, ...common, ...pkce }],
    youtube: ['https://accounts.google.com/o/oauth2/v2/auth', { client_id: app.id, scope: 'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly', access_type: 'offline', prompt: 'consent select_account', state, ...common, ...pkce }],
    // The port comes back in the state, so that our address can hand the answer to the app that asked.
    instagram: ['https://www.facebook.com/v27.0/dialog/oauth', { client_id: app.id, config_id: app.setup, override_default_response_type: 'true', state: `${at}.${state}`, ...common }],
  }[name] as [string, Record<string, string>];
  return `${page}?${new URLSearchParams(values)}`;
}

interface Tokens {
  accessToken: string;
  refreshToken: string | null;
  /** In milliseconds from now. Null when it does not say. */
  lastsMs: number | null;
  refreshLastsMs: number | null;
}

async function ask(fetcher: typeof fetch, url: string, form: Record<string, string>, method: 'POST' | 'GET' | 'DELETE' = 'POST'): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    const body = new URLSearchParams(form);
    response = await (method === 'POST' ? fetcher(url, { method, body, redirect: 'error' }) : fetcher(`${url}?${body}`, { method, redirect: 'error' }));
  } catch {
    throw new Refusal('server', 'The platform could not be reached. Try again in a few minutes.', { retryable: true });
  }
  const answer = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  // Its text could repeat a token, so only the kind of answer goes on.
  if (response.status >= 500 || response.status === 429) throw new Refusal('server', 'The platform has a problem at the moment. Try again in a few minutes.', { retryable: true });
  if (!response.ok || (typeof answer.error === 'string' && answer.error)) throw new Refusal('bad_request', 'The platform did not accept the sign-in. Connect the account again.');
  return answer;
}

function tokens(answer: Record<string, unknown>): Tokens {
  const seconds = (name: string) => (typeof answer[name] === 'number' ? answer[name] * 1_000 : null);
  if (typeof answer.access_token !== 'string') throw new Refusal('bad_request', 'The platform did not accept the sign-in. Connect the account again.');
  return { accessToken: answer.access_token, refreshToken: typeof answer.refresh_token === 'string' ? answer.refresh_token : null, lastsMs: seconds('expires_in'), refreshLastsMs: seconds('refresh_expires_in') };
}

const TIKTOK = 'https://open.tiktokapis.com/v2/oauth';
const GOOGLE = 'https://oauth2.googleapis.com';

async function exchange(config: PostingConfig, fetcher: typeof fetch, { platform: name, port: at, code, verifier }: z.infer<typeof Exchange>): Promise<Tokens> {
  const { id, secret } = appFor(config, name);
  const redirect_uri = returnTo(config, name, at);
  const grant = { code, redirect_uri, grant_type: 'authorization_code', code_verifier: verifier };
  if (name === 'tiktok') return tokens(await ask(fetcher, `${TIKTOK}/token/`, { client_key: id, client_secret: secret, ...grant }));
  if (name === 'youtube') return tokens(await ask(fetcher, `${GOOGLE}/token`, { client_id: id, client_secret: secret, ...grant }));
  const short = tokens(await ask(fetcher, `${GRAPH}/oauth/access_token`, { client_id: id, client_secret: secret, code, redirect_uri }));
  // The first one lasts an hour or so, this one about 60 days.
  return tokens(await ask(fetcher, `${GRAPH}/oauth/access_token`, { grant_type: 'fb_exchange_token', client_id: id, client_secret: secret, fb_exchange_token: short.accessToken }));
}

async function refresh(config: PostingConfig, fetcher: typeof fetch, { platform: name, refreshToken }: z.infer<typeof Refresh>): Promise<Tokens> {
  const { id, secret } = appFor(config, name);
  const grant = { client_secret: secret, grant_type: 'refresh_token', refresh_token: refreshToken };
  if (name === 'tiktok') return tokens(await ask(fetcher, `${TIKTOK}/token/`, { client_key: id, ...grant }));
  if (name === 'youtube') return tokens(await ask(fetcher, `${GOOGLE}/token`, { client_id: id, ...grant }));
  throw new Refusal('bad_request', 'The sign-in has run out. Connect the account again.');
}

async function revoke(config: PostingConfig, fetcher: typeof fetch, { platform: name, token: given }: z.infer<typeof Revoke>): Promise<void> {
  const { id, secret } = appFor(config, name);
  if (name === 'tiktok') await ask(fetcher, `${TIKTOK}/revoke/`, { client_key: id, client_secret: secret, token: given });
  else if (name === 'youtube') await ask(fetcher, `${GOOGLE}/revoke`, { token: given });
  else await ask(fetcher, `${GRAPH}/me/permissions`, { access_token: given }, 'DELETE');
}

/** Hands the answer of Meta to the app on the same computer. It can lead nowhere else. */
function instagramReturn(url: URL): Response {
  const found = /^(\d{4,5})\.([\w-]{32,100})$/.exec(url.searchParams.get('state') ?? '');
  if (!found || !port.safeParse(Number(found[1])).success) return json({ error: 'Not found' }, 404);
  const code = url.searchParams.get('code');
  const answer = new URLSearchParams({ state: found[2]!, ...(code ? { code } : { error: 'refused' }) });
  return new Response(null, { status: 302, headers: { location: `http://127.0.0.1:${found[1]}/callback/?${answer}`, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });
}

/** Null when the address is not one of these. */
export async function posting(request: Request, { db, config, fetcher, now }: { db: Database; config: PostingConfig; fetcher: typeof fetch; now: number }): Promise<Response | null> {
  const url = new URL(request.url);
  const at = `${request.method} ${url.pathname}`;
  if (at === 'GET /posting/return/instagram') return instagramReturn(url);
  if (at === 'POST /owner/posting') {
    if (!(await sameSecret(config.ownerToken, bearer(request)))) return json({ error: 'Not found' }, 404);
    const { licence, on } = await read(request, Access);
    if (!(await db.prepare('SELECT 1 AS yes FROM licences WHERE id = ?').bind(licence).first())) throw new Refusal('bad_request', 'There is no such licence.');
    await (on ? db.prepare('INSERT INTO posting_access (licence_id, granted_at) VALUES (?, ?) ON CONFLICT (licence_id) DO NOTHING').bind(licence, now) : db.prepare('DELETE FROM posting_access WHERE licence_id = ?').bind(licence)).run();
    return json({ licence, on });
  }
  if (!url.pathname.startsWith('/v1/posting')) return null;
  const { licence } = await requireLicence(db, request);
  // Taking the access back must work for everybody, whatever they have paid.
  if (at === 'POST /v1/posting/revoke') {
    await revoke(config, fetcher, await read(request, Revoke));
    return json({ done: true });
  }
  const problem = await problemFor(db, config, licence, now);
  if (at === 'GET /v1/posting') return json({ offered: config.on && Object.values(config.apps).some(Boolean), allowed: problem === null, problem, platforms: problem ? [] : PLATFORMS.filter((name) => config.apps[name]) });
  if (problem) throw new Refusal('licence_off', problem);
  if (at === 'POST /v1/posting/start') return json({ url: signInPage(config, await read(request, Start)) });
  if (at === 'POST /v1/posting/token') return json(await exchange(config, fetcher, await read(request, Exchange)));
  if (at === 'POST /v1/posting/refresh') return json(await refresh(config, fetcher, await read(request, Refresh)));
  return null;
}
