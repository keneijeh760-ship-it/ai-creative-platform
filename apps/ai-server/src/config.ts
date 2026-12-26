import { DEFAULT_MODELS, usdToNano } from '@acp/agent-runtime';
import type { Database } from './db';

export interface Env {
  DB: Database;
  [name: string]: unknown;
}

export interface Config {
  aiEnabled: boolean;
  provider: 'openrouter' | 'vercel';
  providerKey: string;
  licenceSecret: string;
  ownerToken: string;
  publicUrl: string;
  /** The one web address whose pages may call the API. The desktop app sends no origin. */
  siteOrigin: string | null;
  models: readonly string[];
  limits: { userMonth: number; userDay: number; userCallsPerMinute: number; serviceDay: number; serviceMonth: number };
  /** Null when nothing is on sale. */
  sale: { key: string; plan: string; amount: number; currency: string } | null;
  /** Extra AI that a plan holder can buy. Null when it is not offered. */
  credits: { amount: number; nano: number } | null;
  /** Checks webhooks. The signing secret replaces the older way, which uses the secret key itself. */
  paystack: { key: string; signingSecret: string | null } | null;
  mail: { key: string; from: string } | null;
}

/** Limits on one request, whatever the user has left. */
export const REQUEST = { maxBytes: 1_500_000, maxMessages: 200, maxTools: 60, maxImages: 8, maxImageSide: 2_048, maxOutputTokens: 4_000, maxTimeoutMs: 90_000 } as const;

const DAY = 86_400_000;
/** Paystack tries a failed card again, so AI goes on for a short time after the paid period. */
export const GRACE_MS = 3 * DAY;
export const BUDGET_PERIOD_MS = 31 * DAY;

const text = (env: Env, name: string): string => (typeof env[name] === 'string' ? (env[name] as string).trim() : '');

function number(env: Env, name: string, normal: number, max: number): number {
  const raw = text(env, name);
  const value = raw === '' ? normal : Number(raw);
  if (!Number.isFinite(value) || value < 0 || value > max) throw new Error(`The setting ${name} is not valid.`);
  return value;
}

function origin(value: string, name: string): string | null {
  if (!value) return null;
  const url = new URL(value);
  if (url.protocol !== 'https:' && url.hostname !== '127.0.0.1' && url.hostname !== 'localhost') throw new Error(`The setting ${name} must start with https.`);
  return url.origin;
}

/** Throws when a setting is wrong or a needed secret is missing, and then nothing is served. */
export function loadConfig(env: Env): Config {
  const licenceSecret = text(env, 'LICENCE_SECRET');
  const ownerToken = text(env, 'OWNER_TOKEN');
  if (licenceSecret.length < 32 || ownerToken.length < 32) throw new Error('LICENCE_SECRET and OWNER_TOKEN must have at least 32 characters.');
  const paystackKey = text(env, 'PAYSTACK_SECRET_KEY');
  // Real charges are not switched on by a setting. That needs a decision by the owner and a change here.
  if (paystackKey && !paystackKey.startsWith('sk_test_')) throw new Error('Only a Paystack test key is accepted.');
  const amount = number(env, 'PRICE_MINOR', 0, 1_000_000_000);
  const creditAmount = number(env, 'CREDITS_PRICE_MINOR', 0, 1_000_000_000);
  const creditNano = usdToNano(number(env, 'CREDITS_USD', 1, 100));
  const plan = text(env, 'PAYSTACK_PLAN_CODE');
  const publicUrl = origin(text(env, 'PUBLIC_URL'), 'PUBLIC_URL');
  const mailKey = text(env, 'RESEND_API_KEY');
  const from = text(env, 'MAIL_FROM');
  const models = text(env, 'MODELS');
  const openRouterKey = text(env, 'OPENROUTER_API_KEY');
  const sale = paystackKey && publicUrl && plan && Number.isInteger(amount) && amount > 0 ? { key: paystackKey, plan, amount, currency: text(env, 'CURRENCY') || 'NGN' } : null;
  return {
    aiEnabled: text(env, 'AI_ENABLED') === 'true',
    provider: openRouterKey ? 'openrouter' : 'vercel',
    providerKey: openRouterKey || text(env, 'AI_GATEWAY_API_KEY'),
    licenceSecret,
    ownerToken,
    publicUrl: publicUrl ?? '',
    siteOrigin: origin(text(env, 'SITE_ORIGIN'), 'SITE_ORIGIN'),
    models: models ? models.split(',').map((model) => model.trim()) : Object.values(DEFAULT_MODELS),
    limits: {
      userMonth: usdToNano(number(env, 'USER_MONTH_USD', 1, 100)),
      userDay: usdToNano(number(env, 'USER_DAY_USD', 0.25, 100)),
      userCallsPerMinute: number(env, 'USER_CALLS_PER_MINUTE', 20, 1_000),
      serviceDay: usdToNano(number(env, 'SERVICE_DAY_USD', 1, 1_000)),
      serviceMonth: usdToNano(number(env, 'SERVICE_MONTH_USD', 10, 10_000)),
    },
    sale,
    credits: sale && Number.isInteger(creditAmount) && creditAmount > 0 && creditNano > 0 ? { amount: creditAmount, nano: creditNano } : null,
    paystack: paystackKey ? { key: paystackKey, signingSecret: text(env, 'PAYSTACK_WEBHOOK_SECRET') || null } : null,
    mail: mailKey && from ? { key: mailKey, from } : null,
  };
}
