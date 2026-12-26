import type { Config } from './config';
import { hex, hmac, licenceKey, randomToken, sha256 } from './crypto';
import type { Database } from './db';
import { json, readBody, Refusal } from './http';
import { findByKey, isEmail, licenceState, requireLicence } from './licences';
import { Paystack } from './paystack';
import { countTry } from './spend';

const COOKIE = 'claim';
const CLAIM_MS = 7 * 86_400_000;

const escape = (value: string): string => value.replace(/[&<>"']/g, (letter) => `&#${letter.charCodeAt(0)};`);

function page(title: string, body: string, options: { status?: number; headers?: Record<string, string>; refresh?: boolean } = {}): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex">${options.refresh ? '<meta http-equiv="refresh" content="5">' : ''}<title>${title}</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:34rem;margin:3rem auto;padding:0 1rem;color:#1b1b1d;background:#fff}label{display:block;margin:1rem 0 .25rem}input{font:inherit;width:100%;box-sizing:border-box;padding:.5rem;border:1px solid #777;border-radius:4px}button{font:inherit;margin-top:1.25rem;padding:.6rem 1.2rem}code{display:block;padding:1rem;background:#f1f1f3;overflow-wrap:anywhere;user-select:all}</style></head><body><h1>${title}</h1>${body}</body></html>`;
  return new Response(html, {
    status: options.status ?? 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self' https://checkout.paystack.com; frame-ancestors 'none'; base-uri 'none'",
      ...options.headers,
    },
  });
}

const TEST_NOTE = '<p><strong>This is a test shop.</strong> No real money is taken, and only Paystack test cards work.</p>';
const closed = () => page('Not on sale yet', '<p>ClipAide plans cannot be bought yet. The editor works without one.</p>', { status: 503 });

export function price(amount: number, currency: string): string {
  return new Intl.NumberFormat('en-NG', { style: 'currency', currency, trailingZeroDisplay: 'stripIfInteger' }).format(amount / 100);
}

export function buyPage(config: Config, problem?: string): Response {
  if (!config.sale) return closed();
  return page(
    'ClipAide with AI',
    `${TEST_NOTE}${problem ? `<p role="alert"><strong>${escape(problem)}</strong></p>` : ''}
<p>${escape(price(config.sale.amount, config.sale.currency))} each month, paid by card through Paystack. It renews each month until you cancel. The plan includes a fixed amount of AI each month. When that is used up, you can wait for the next month or buy more in the app. The editor keeps working.</p>
<form method="post" action="/buy"><label for="email">Email, for the licence key and receipts</label><input id="email" name="email" type="email" required maxlength="200" autocomplete="email">
<label for="key">Licence key, only if you have one and want to renew it</label><input id="key" name="key" maxlength="60" autocomplete="off"><button>Go to payment</button></form>`,
    problem ? { status: 400 } : {},
  );
}

export async function startPurchase(request: Request, options: { db: Database; config: Config; fetcher: typeof fetch; now: number }): Promise<Response> {
  const { db, config, fetcher, now } = options;
  const { sale } = config;
  if (!sale) return closed();
  const minute = `minute ${Math.floor(now / 60_000)}`;
  // The address is hashed with a secret and its row is deleted within two days.
  const visitor = hex(await hmac(config.licenceSecret, `visitor:${request.headers.get('cf-connecting-ip') ?? 'local'}`)).slice(0, 24);
  if (!(await countTry(db, `buy:${visitor}`, minute, 5, now)) || !(await countTry(db, 'buy', minute, 60, now))) return page('Too many tries', '<p>Wait a minute and try again.</p>', { status: 429 });
  const form = new URLSearchParams(new TextDecoder().decode(await readBody(request, 4_000)));
  const email = (form.get('email') ?? '').trim().toLowerCase();
  if (!isEmail(email)) return buyPage(config, 'Enter a full email address.');
  const oldKey = (form.get('key') ?? '').trim();
  const licence = oldKey ? await findByKey(db, oldKey) : null;
  if (oldKey && !licence) return buyPage(config, 'That licence key is not known. Check it, or leave the field empty for a new one.');
  if (licence?.disabled) return buyPage(config, 'That licence was switched off and cannot be renewed.');
  const reference = `cs-${crypto.randomUUID()}`;
  const claim = randomToken();
  await db
    .prepare('INSERT INTO checkouts (reference, email, claim_hash, amount, currency, licence_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(reference, email, await sha256(claim), sale.amount, sale.currency, licence?.id ?? null, now)
    .run();
  let url: string;
  try {
    url = await new Paystack(sale.key, fetcher).start({ email, amount: sale.amount, currency: sale.currency, plan: sale.plan, reference, callback_url: `${config.publicUrl}/paid` });
  } catch (error) {
    console.error('A payment could not be started', error instanceof Error ? error.name : 'unknown');
    return page('Payment is not available', '<p>Paystack could not be reached. Nothing was charged. Try again in a few minutes.</p>', { status: 502 });
  }
  const secure = config.publicUrl.startsWith('https:') ? '; Secure' : '';
  return new Response(null, { status: 303, headers: { location: url, 'cache-control': 'no-store', 'set-cookie': `${COOKIE}=${claim}; Path=/paid; Max-Age=${CLAIM_MS / 1000}; HttpOnly; SameSite=Lax${secure}` } });
}

/** Starts a single payment for more AI. The app opens the address it gets back in the browser. */
export async function startCredits(request: Request, options: { db: Database; config: Config; fetcher: typeof fetch; now: number }): Promise<Response> {
  const { db, config, fetcher, now } = options;
  const { licence } = await requireLicence(db, request);
  const { sale, credits } = config;
  if (!sale || !credits) throw new Refusal('bad_request', 'More credits are not on sale yet.');
  const state = licenceState(licence, now);
  if (state === 'ended' || state === 'off') throw new Refusal('bad_request', 'Credits work together with a plan. Renew your plan first.');
  if (!(await countTry(db, `buy:${licence.id}`, `minute ${Math.floor(now / 60_000)}`, 5, now))) throw new Refusal('too_fast', 'Too many tries. Wait a minute and try again.', { retryable: true });
  const reference = `cs-${crypto.randomUUID()}`;
  await db
    .prepare('INSERT INTO checkouts (reference, email, claim_hash, amount, currency, licence_id, created_at, credit_nano) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    // Nobody gets this claim: a payment for credits has no key to show.
    .bind(reference, licence.email, await sha256(randomToken()), credits.amount, sale.currency, licence.id, now, credits.nano)
    .run();
  try {
    return json({ url: await new Paystack(sale.key, fetcher).start({ email: licence.email, amount: credits.amount, currency: sale.currency, reference, callback_url: `${config.publicUrl}/credits` }) });
  } catch {
    throw new Refusal('server', 'Paystack could not be reached. Nothing was charged. Try again in a few minutes.');
  }
}

export const creditsPage = (): Response =>
  page('Back to ClipAide', '<p>Your credits are added as soon as Paystack confirms the payment, usually within a few seconds. You can close this page and go on in the app.</p><p>If you did not finish the payment, nothing was charged.</p>');

/** Shows the key only in the browser that started the payment. The reference alone is not enough, because receipts show it. */
export async function paidPage(request: Request, options: { db: Database; config: Config; now: number }): Promise<Response> {
  const { db, config, now } = options;
  const reference = new URL(request.url).searchParams.get('reference') ?? '';
  const claim = new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]+)`).exec(request.headers.get('cookie') ?? '')?.[1] ?? '';
  const checkout = await db
    .prepare('SELECT licence_id FROM checkouts WHERE reference = ? AND claim_hash = ? AND created_at > ?')
    .bind(reference, await sha256(claim), now - CLAIM_MS)
    .first<{ licence_id: string | null }>();
  if (!checkout) return page('Open this page in the same browser', '<p>For safety, the licence key is shown only in the browser that started the payment. If you paid and have no key, contact us with your Paystack receipt.</p>', { status: 404 });
  const paid = await db
    .prepare('SELECT licence_id, refunded_at, key_version FROM payments JOIN licences ON licences.id = licence_id WHERE reference = ?')
    .bind(reference)
    .first<{ licence_id: string; refunded_at: number | null; key_version: number }>();
  if (!paid) return page('Waiting for Paystack', '<p>Your payment is not confirmed yet. This page checks again every few seconds. If you closed the payment page, nothing was charged.</p>', { refresh: true });
  if (paid.refunded_at !== null) return page('Payment returned', '<p>This payment was refunded, so its licence time has ended.</p>');
  if (checkout.licence_id) return page('Your plan is renewed', '<p>The licence key you have goes on working. There is nothing to change in the app.</p>');
  const key = await licenceKey(config.licenceSecret, paid.licence_id, paid.key_version);
  return page('Your licence key', `<code>${key}</code><p>Copy it now and keep it safe. In ClipAide, choose "AI and licence" on the start page and paste it.</p>${config.mail ? '<p>We also send it to your email address.</p>' : '<p>It is not sent by email, so save it before you close this page.</p>'}`);
}
