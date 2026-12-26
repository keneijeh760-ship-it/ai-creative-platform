import { createHmac } from 'node:crypto';
import type { Env } from '../src/config';

export const PAYSTACK_KEY = 'sk_test_made_up_for_tests';
export const SIGNING_SECRET = 'whsec_made_up_for_tests';
export const PLAN = 'PLN_made_up';
export const PRICE = 520_000;
export const CREDITS_PRICE = 250_000;

export const settings = (over: Record<string, string> = {}): Omit<Env, 'DB'> => ({
  AI_ENABLED: 'true',
  AI_GATEWAY_API_KEY: 'made-up-provider-key',
  LICENCE_SECRET: 'licence-secret-for-tests-0123456789',
  OWNER_TOKEN: 'owner-token-for-tests-0123456789-abc',
  PUBLIC_URL: 'https://ai.example.test',
  SITE_ORIGIN: 'https://site.example.test',
  PAYSTACK_SECRET_KEY: PAYSTACK_KEY,
  PAYSTACK_PLAN_CODE: PLAN,
  PRICE_MINOR: String(PRICE),
  CREDITS_PRICE_MINOR: String(CREDITS_PRICE),
  ...over,
});

const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });

export interface ProviderCall {
  url: string;
  headers: Headers;
  body: Record<string, unknown>;
}

/** Answers like Vercel AI Gateway does over HTTP. The text says what it is, so nobody takes it for AI. */
export class FakeProvider {
  readonly calls: ProviderCall[] = [];
  content: unknown[] = [{ type: 'text', text: 'Test answer, not AI.' }];
  tokens = { input: 1_000, output: 100 };
  status = 200;
  /** Lets a test hold the answer back. */
  gate: Promise<void> | null = null;

  async answer(url: string, init?: RequestInit): Promise<Response> {
    this.calls.push({ url, headers: new Headers(init?.headers), body: JSON.parse(String(init?.body)) as Record<string, unknown> });
    await this.gate;
    if (this.status !== 200) return json({ error: { message: 'secret prompt text', type: 'x' } }, this.status);
    const { input, output } = this.tokens;
    const kind = (this.content as { type: string }[]).some((part) => part.type === 'tool-call') ? 'tool-calls' : 'stop';
    return json({
      content: this.content,
      finishReason: { unified: kind, raw: kind },
      usage: { inputTokens: { total: input, noCache: input, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: output, text: output, reasoning: 0 } },
      warnings: [],
    });
  }
}

/** The two Paystack calls this server makes, and signed events in the shape of Paystack's published examples. */
export class FakePaystack {
  readonly started: Record<string, unknown>[] = [];
  down = false;

  answer(url: string, init?: RequestInit): Response {
    if (this.down) return json({ status: false }, 503);
    if (new Headers(init?.headers).get('authorization') !== `Bearer ${PAYSTACK_KEY}`) return json({ status: false }, 401);
    if (url.endsWith('/transaction/initialize')) {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      this.started.push(body);
      return json({ status: true, message: 'ok', data: { authorization_url: `https://checkout.paystack.com/${String(body.reference)}`, access_code: 'x', reference: body.reference } });
    }
    const code = /\/subscription\/([^/]+)\/manage\/link$/.exec(url)?.[1];
    return code ? json({ status: true, message: 'ok', data: { link: `https://paystack.com/manage/${code}` } }) : json({ status: false }, 404);
  }
}

export const signOld = (body: string, key = PAYSTACK_KEY): Record<string, string> => ({ 'x-paystack-signature': createHmac('sha512', key).update(body).digest('hex') });
export const signNew = (body: string, now: number, secret = SIGNING_SECRET): Record<string, string> => {
  const time = Math.floor(now / 1000);
  return { 'paystack-signature': `t=${time},v1=whk_other:${'0'.repeat(128)},v1=whk_one:${createHmac('sha512', secret).update(`${time}.${body}`).digest('hex')}` };
};

const customer = (code: string) => ({ id: 1, email: 'ada@example.test', customer_code: code, first_name: null, last_name: null, metadata: null });
const iso = (time: number) => new Date(time).toISOString();

export const events = {
  charge: (reference: string, paidAt: number, over: { amount?: number; currency?: string; customer?: string; plan?: object; domain?: string } = {}) => ({
    event: 'charge.success',
    data: { id: 1, domain: over.domain ?? 'test', status: 'success', reference, amount: over.amount ?? PRICE, currency: over.currency ?? 'NGN', paid_at: iso(paidAt), channel: 'card', metadata: 0, customer: customer(over.customer ?? 'CUS_one'), plan: over.plan ?? { plan_code: PLAN } },
  }),
  subscription: (type: 'create' | 'not_renew' | 'disable', code: string, over: { customer?: string; status?: string } = {}) => ({
    event: `subscription.${type}`,
    data: { domain: 'test', status: over.status ?? { create: 'active', not_renew: 'non-renewing', disable: 'complete' }[type], subscription_code: code, amount: PRICE, plan: { plan_code: PLAN }, customer: customer(over.customer ?? 'CUS_one') },
  }),
  invoice: (type: 'update' | 'payment_failed', subscription: string, reference: string | null, paidAt: number, over: { customer?: string } = {}) => ({
    event: `invoice.${type}`,
    data: {
      domain: 'test', invoice_code: `INV_${reference ?? 'none'}`, amount: PRICE, status: reference ? 'success' : 'pending', paid: Boolean(reference), paid_at: reference ? iso(paidAt) : null,
      subscription: { status: 'active', subscription_code: subscription }, customer: customer(over.customer ?? 'CUS_one'),
      transaction: reference ? { reference, status: 'success', amount: PRICE, currency: 'NGN' } : {}, created_at: iso(paidAt),
    },
  }),
  refund: (reference: string, amount: number = PRICE) => ({ event: 'refund.processed', data: { status: 'processed', transaction_reference: reference, refund_reference: 'R1', amount: String(amount), currency: 'NGN', domain: 'test' } }),
};
