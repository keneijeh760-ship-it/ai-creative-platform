import { ServerModelClient } from '@acp/agent-runtime';
import { handle, tidy } from '../src/app';
import type { Env } from '../src/config';
import { events, FakePaystack, FakeProvider, settings, signOld } from './fakes';
import { openDatabase } from './sqlite';

export const START = Date.UTC(2026, 11, 25, 10, 0, 30);
export const OWNER = { authorization: 'Bearer owner-token-for-tests-0123456789-abc' };

/** One server with its database in memory, a clock the test moves, and no network. */
export function createServer(over: Record<string, string> = {}) {
  const db = openDatabase();
  const provider = new FakeProvider();
  const paystack = new FakePaystack();
  const mails: { to: string[]; text: string }[] = [];
  const env = { ...settings(over), DB: db } as Env;
  const clock = { now: START };
  const waiting: Promise<unknown>[] = [];
  const outside = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith('https://api.paystack.co/')) return paystack.answer(url, init);
    if (url.startsWith('https://api.resend.com/')) {
      mails.push(JSON.parse(String(init?.body)) as (typeof mails)[number]);
      return new Response('{}');
    }
    if (url.startsWith('https://ai-gateway.vercel.sh/')) return provider.answer(url, init);
    throw new Error(`Unexpected address ${url}`);
  }) as typeof fetch;
  const parts = { fetch: outside, now: () => clock.now };
  const send = (path: string, init: RequestInit = {}) => handle(new Request(`https://ai.example.test${path}`, init), env, { waitUntil: (work) => void waiting.push(work) }, parts);
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) => send(path, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers });
  const read = async <T>(response: Promise<Response> | Response) => (await (await response).json()) as T;

  return {
    db, env, provider, paystack, mails, clock, send, post, read,
    settled: () => Promise.all(waiting),
    tidy: () => tidy(env, parts),
    /** The desktop app's own client, talking to this server. */
    client: (key: string | null, through: typeof fetch = ((url, init) => send(new URL(String(url)).pathname, init)) as typeof fetch) => new ServerModelClient({ baseURL: 'https://ai.example.test', key: () => key, fetch: through, retryDelayMs: 1 }),
    event: async (event: object, sign: (body: string) => Record<string, string> = signOld) => {
      const body = JSON.stringify(event);
      const response = await send('/webhooks/paystack', { method: 'POST', body, headers: sign(body) });
      return { status: response.status, outcome: ((await response.json()) as { outcome?: string }).outcome };
    },
    issue: async (days = 30) => read<{ licence: string; key: string }>(post('/owner/licences', { email: 'ada@example.test', days }, OWNER)),
    /** From the buy page to the page with the key. */
    async buy(customer = 'CUS_one', oldKey = '') {
      const response = await post('/buy', new URLSearchParams({ email: 'ada@example.test', key: oldKey }).toString());
      const cookie = response.headers.get('set-cookie')?.split(';')[0] ?? '';
      const reference = String(paystack.started.at(-1)?.reference);
      const event = await this.event(events.charge(reference, clock.now, { customer }));
      const html = await (await send(`/paid?reference=${reference}`, { headers: { cookie } })).text();
      return { response, cookie, reference, event, html, key: /<code>(.+?)<\/code>/.exec(html)?.[1] ?? null };
    },
    status: async (key: string) => read<import('@acp/agent-runtime').LicenceStatus>(send('/v1/status', { headers: { authorization: `Bearer ${key}` } })),
    spent: (scope = 'service') => db.raw.prepare('SELECT period, nano, calls FROM spend WHERE scope = ? ORDER BY period').all(scope) as { period: string; nano: number; calls: number }[],
  };
}
