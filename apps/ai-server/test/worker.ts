import { type Context, handle, tidy } from '../src/app';
import type { Env } from '../src/config';
import { FakePaystack, FakeProvider, settings } from './fakes';

/** The real server inside Cloudflare's own runtime, with a made-up provider and Paystack. Only for scripts/check-worker.ts. */
const provider = new FakeProvider();
const paystack = new FakePaystack();
const outside = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input);
  if (url.startsWith('https://ai-gateway.vercel.sh/')) {
    await new Promise((resolve) => setTimeout(resolve, 200));
    return provider.answer(url, init);
  }
  if (url.startsWith('https://api.paystack.co/')) return paystack.answer(url, init);
  throw new Error('The test server calls nobody');
}) as typeof fetch;

export default {
  fetch: (request: Request, env: Env, ctx: Context): Promise<Response> => {
    const url = new URL(request.url);
    if (url.pathname === '/test/provider-calls') return Promise.resolve(Response.json(provider.calls.length));
    return handle(request, { ...settings({ USER_DAY_USD: '0.001', USER_CALLS_PER_MINUTE: '100' }), DB: env.DB } as Env, ctx, { fetch: outside });
  },
  scheduled: (_event: unknown, env: Env, ctx: Context): void => ctx.waitUntil(tidy({ ...settings(), DB: env.DB } as Env, { fetch: outside })),
};
