import type { LicenceStatus, ModelClient } from '@acp/agent-runtime';
import { type Config, type Env, loadConfig } from './config';
import type { Database } from './db';
import { aiSwitchedOn, generate, refuseLicence } from './generate';
import { json, readBody, Refusal } from './http';
import { budgetPeriod, licenceState, requireLicence } from './licences';
import { sendWaitingMails } from './mail';
import { owner } from './owner';
import { buyPage, creditsPage, paidPage, price, startCredits, startPurchase } from './pages';
import { applyEvent } from './payments';
import { Paystack, signatureIsValid } from './paystack';
import { posting, postingConfig } from './posting';
import { createProvider } from './provider';
import { boughtCredits, creditScope, limitsFor, readSpend } from './spend';

export interface Context {
  waitUntil(work: Promise<unknown>): void;
}
export interface Parts {
  fetch?: typeof fetch;
  provider?: ModelClient;
  now?: () => number;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

async function status(request: Request, db: Database, config: Config, now: number): Promise<Response> {
  const { licence } = await requireLicence(db, request);
  const limits = limitsFor(config, licence, now);
  const [spend, bought] = await Promise.all([readSpend(db, [...limits, creditScope(licence.id)]), boughtCredits(db, licence.id)]);
  const creditsLeft = Math.max(0, bought - spend.at(-1)!.nano);
  const [, month, day, serviceDay, serviceMonth] = limits.map((limit, i) => ({ used: spend[i]!.nano, limit: limit.maxNano ?? 0, refuse: () => limit.refuse().message }));
  const isFull = ({ used, limit }: { used: number; limit: number }) => used >= limit;
  const midnight = (Math.floor(now / DAY) + 1) * DAY;
  const monthEnds = budgetPeriod(licence, now).endsAt;
  const today = new Date(now);
  const limitReached = [
    { of: serviceDay!, kind: 'service' as const, resetsAt: midnight },
    { of: serviceMonth!, kind: 'service' as const, resetsAt: Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1) },
    ...(creditsLeft > 0 ? [] : [{ of: month!, kind: 'month' as const, resetsAt: monthEnds }, { of: day!, kind: 'day' as const, resetsAt: midnight }]),
  ].find(({ of }) => isFull(of));
  const problem = refuseLicence(licence, now)?.message ?? ((await aiSwitchedOn(db, config)) ? (limitReached?.of.refuse() ?? null) : 'AI is switched off for everyone at the moment. Editing and export still work.');
  const subscription = await db.prepare('SELECT status FROM subscriptions WHERE licence_id = ? ORDER BY updated_at DESC LIMIT 1').bind(licence.id).first<{ status: string }>();
  const body: LicenceStatus = {
    state: licenceState(licence, now),
    paidUntil: licence.paid_until,
    renews: subscription?.status === 'active',
    canManage: Boolean(subscription && config.paystack && subscription.status !== 'ended'),
    ai: { on: problem === null, problem },
    usage: { month: { used: month!.used, limit: month!.limit, resetsAt: monthEnds }, day: { used: day!.used, limit: day!.limit } },
    limit: limitReached ? { kind: limitReached.kind, resetsAt: limitReached.resetsAt } : null,
    credits: { left: creditsLeft, pack: config.sale && config.credits ? { price: price(config.credits.amount, config.sale.currency), months: config.credits.nano / config.limits.userMonth } : null },
  };
  return json(body);
}

async function manage(request: Request, db: Database, config: Config, fetcher: typeof fetch): Promise<Response> {
  const { licence } = await requireLicence(db, request);
  const subscription = await db.prepare("SELECT code FROM subscriptions WHERE licence_id = ? AND status <> 'ended' ORDER BY updated_at DESC LIMIT 1").bind(licence.id).first<{ code: string }>();
  if (!subscription || !config.paystack) throw new Refusal('bad_request', 'This licence has no running subscription.');
  try {
    return json({ url: await new Paystack(config.paystack.key, fetcher).manageLink(subscription.code) });
  } catch {
    throw new Refusal('server', 'Paystack could not be reached. Try again in a few minutes.');
  }
}

async function webhook(request: Request, db: Database, config: Config, fetcher: typeof fetch, now: number, ctx: Context): Promise<Response> {
  if (!config.paystack) return json({ error: 'Not found' }, 404);
  const body = await readBody(request, 250_000);
  if (!(await signatureIsValid(request.headers, body, config.paystack, now))) return json({ error: 'The signature is not valid.' }, 401);
  const outcome = await applyEvent(db, config, body, now);
  if (outcome === 'licence created') ctx.waitUntil(sendWaitingMails(db, config, fetcher));
  return json({ outcome });
}

async function route(request: Request, db: Database, config: Config, parts: Required<Pick<Parts, 'fetch' | 'now'>> & Parts, ctx: Context): Promise<Response> {
  const { pathname: path } = new URL(request.url);
  const at = `${request.method} ${path}`;
  const now = parts.now();
  switch (at) {
    case 'GET /health':
      await db.prepare('SELECT 1').first();
      return json({ ok: true, ai: (await aiSwitchedOn(db, config)) ? 'on' : 'off' });
    case 'GET /v1/status':
      return status(request, db, config, now);
    case 'POST /v1/generate':
      return generate(request, { db, config, provider: parts.provider ?? createProvider(config, parts.fetch), now: parts.now, keepAlive: (work) => ctx.waitUntil(work) });
    case 'POST /v1/manage':
      return manage(request, db, config, parts.fetch);
    case 'POST /v1/credits':
      return startCredits(request, { db, config, fetcher: parts.fetch, now });
    case 'POST /webhooks/paystack':
      return webhook(request, db, config, parts.fetch, now, ctx);
    case 'GET /buy':
      return buyPage(config);
    case 'POST /buy':
      return startPurchase(request, { db, config, fetcher: parts.fetch, now });
    case 'GET /credits':
      return creditsPage();
    case 'GET /paid':
      return paidPage(request, { db, config, now });
    default:
      return path.startsWith('/owner/') ? owner(request, path, { db, config, now }) : json({ error: 'Not found' }, 404);
  }
}

/** Only our own site may call the API from a browser. The desktop app and Paystack send no origin. */
async function withOrigin(request: Request, config: Config, answer: () => Promise<Response>): Promise<Response> {
  const from = request.headers.get('origin');
  if (!from || !new URL(request.url).pathname.startsWith('/v1/')) return answer();
  if (from !== config.siteOrigin) return json({ error: 'This page may not use the AI server.' }, 403);
  const headers = { 'access-control-allow-origin': from, vary: 'Origin' };
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { ...headers, 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'authorization, content-type, idempotency-key', 'access-control-max-age': '600' } });
  }
  const response = await answer();
  for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
  return response;
}

export async function handle(request: Request, env: Env, ctx: Context, parts: Parts = {}): Promise<Response> {
  try {
    const config = loadConfig(env);
    const full = { ...parts, fetch: parts.fetch ?? ((input, init) => fetch(input, init)), now: parts.now ?? Date.now } satisfies Parts;
    return await withOrigin(request, config, async () => {
      try {
        const posted = await posting(request, { db: env.DB, config: postingConfig(env, config), fetcher: full.fetch, now: full.now() });
        return posted ?? (await route(request, env.DB, config, full, ctx));
      } catch (error) {
        if (error instanceof Refusal) return json({ error: error.error }, error.status);
        throw error;
      }
    });
  } catch (error) {
    // Only the kind of error. Its text could repeat something a user sent.
    console.error('Request failed', error instanceof Error ? error.name : 'unknown');
    return json({ error: { code: 'server', message: 'The AI server had a problem. Editing and export still work.', retryable: false, billable: false } }, 500);
  }
}


/** Runs every 15 minutes: sends waiting mails and deletes what is no longer needed. */
export async function tidy(env: Env, parts: Parts = {}): Promise<void> {
  const config = loadConfig(env);
  const now = parts.now?.() ?? Date.now();
  await env.DB.batch([
    env.DB.prepare('UPDATE calls SET reply = NULL WHERE reply IS NOT NULL AND created_at < ?').bind(now - 600_000),
    env.DB.prepare('DELETE FROM calls WHERE created_at < ?').bind(now - 60 * 24 * HOUR),
    env.DB.prepare("DELETE FROM spend WHERE updated_at < ? AND (period LIKE 'minute %' OR scope LIKE 'buy%')").bind(now - 24 * HOUR),
    env.DB.prepare("DELETE FROM spend WHERE updated_at < ? AND period <> 'credits'").bind(now - 100 * 24 * HOUR),
    env.DB.prepare('DELETE FROM checkouts WHERE created_at < ? AND NOT EXISTS (SELECT 1 FROM payments WHERE payments.reference = checkouts.reference)').bind(now - 30 * 24 * HOUR),
  ]);
  await sendWaitingMails(env.DB, config, parts.fetch ?? ((input, init) => fetch(input, init)));
}
