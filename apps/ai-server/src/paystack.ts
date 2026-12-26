import { z } from 'zod';
import type { Config } from './config';
import { hmacMatches } from './crypto';

const API = 'https://api.paystack.co';
const MAX_AGE_SECONDS = 300;

/**
 * Paystack signs the raw body. With a signing secret, only the newer header counts: it also covers the time, so an old
 * copy is refused. Without one, the older header is checked with the secret key. Paystack calls that one deprecated.
 */
export async function signatureIsValid(headers: Headers, body: Uint8Array<ArrayBuffer>, secrets: NonNullable<Config['paystack']>, now: number): Promise<boolean> {
  if (!secrets.signingSecret) return hmacMatches(secrets.key, body, headers.get('x-paystack-signature') ?? '', 'SHA-512');
  const parts = (headers.get('paystack-signature') ?? '').split(',').map((part) => part.trim());
  const time = parts.find((part) => part.startsWith('t='))?.slice(2) ?? '';
  if (!/^\d{1,12}$/.test(time) || Math.abs(now / 1000 - Number(time)) > MAX_AGE_SECONDS) return false;
  const signed = new Uint8Array(Buffer.concat([Buffer.from(`${time}.`), body]));
  for (const part of parts.filter((item) => item.startsWith('v1=')).slice(0, 4)) {
    if (await hmacMatches(secrets.signingSecret, signed, part.slice(part.lastIndexOf(':') + 1).replace(/^v1=/, ''), 'SHA-512')) return true;
  }
  return false;
}

const code = z.string().min(1).max(200);
const amount = z.coerce.number().int().positive();
const customer = z.object({ customer_code: code.optional(), email: z.string().optional() }).optional();
const time = z.string().transform((value) => Date.parse(value)).refine(Number.isFinite);

export const Envelope = z.object({ event: z.string().max(100), data: z.object({ domain: z.string().optional() }).loose() });
export const ChargeData = z.object({ reference: code, status: z.string(), amount, currency: code, paid_at: time, customer, plan: z.object({ plan_code: code.optional() }).nullish().catch(null) });
export const InvoiceData = z.object({
  paid: z.boolean(),
  paid_at: time.nullish(),
  subscription: z.object({ subscription_code: code }),
  customer,
  transaction: z.object({ reference: code.optional(), status: z.string().optional(), amount: amount.optional(), currency: code.optional() }).nullish(),
});
export const SubscriptionData = z.object({ subscription_code: code, status: z.string().max(40), customer });
export const RefundData = z.object({ transaction_reference: code, amount, status: z.string().optional() });
export const DisputeData = z.object({ transaction: z.object({ reference: code }).nullish() });

const Started = z.object({ status: z.literal(true), data: z.object({ authorization_url: z.url(), reference: code }) });
const Link = z.object({ status: z.literal(true), data: z.object({ link: z.url() }) });

export class Paystack {
  constructor(
    private readonly key: string,
    private readonly fetcher: typeof fetch,
  ) {}

  private async call(path: string, body?: object): Promise<unknown> {
    const response = await this.fetcher(`${API}${path}`, {
      method: body ? 'POST' : 'GET',
      signal: AbortSignal.timeout(20_000),
      headers: { authorization: `Bearer ${this.key}`, 'content-type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!response.ok) throw new Error(`Paystack answered with code ${response.status}`);
    return response.json();
  }

  /** With a plan, Paystack charges the plan's own amount, and subscriptions need a card. A single payment may use any way to pay. */
  async start(values: { email: string; amount: number; currency: string; plan?: string; reference: string; callback_url: string }): Promise<string> {
    return Started.parse(await this.call('/transaction/initialize', { ...values, ...(values.plan ? { channels: ['card'] } : {}) })).data.authorization_url;
  }

  /** A page by Paystack where the customer changes the card or cancels. */
  async manageLink(subscription: string): Promise<string> {
    return Link.parse(await this.call(`/subscription/${encodeURIComponent(subscription)}/manage/link`)).data.link;
  }
}
