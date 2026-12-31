import { mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { handle, tidy } from '../src/app';
import type { Env } from '../src/config';
import { events, FakePaystack, FakeProvider, settings, signOld } from '../test/fakes';
import { openDatabase } from '../test/sqlite';

/**
 * Runs the server on this computer with a made-up provider and a made-up Paystack. No account, no key and no cost.
 * Its answers say that they are not AI. Data stays in apps/ai-server/.data, which git ignores.
 */
const port = Number(process.env.PORT ?? 8788);
const address = `http://127.0.0.1:${port}`;
const folder = fileURLToPath(new URL('../.data/', import.meta.url));
mkdirSync(folder, { recursive: true });
const provider = new FakeProvider();
const paystack = new FakePaystack();
const fakePlatforms = /^http:\/\/127\.0\.0\.1:\d+$/.exec(process.env.FAKE_PLATFORMS ?? '')?.[0];
const postingApps = { POSTING_ENABLED: 'true', TIKTOK_CLIENT_KEY: 'made-up', TIKTOK_CLIENT_SECRET: 'made-up', GOOGLE_CLIENT_ID: 'made-up', GOOGLE_CLIENT_SECRET: 'made-up', META_APP_ID: 'made-up', META_APP_SECRET: 'made-up', META_LOGIN_CONFIG_ID: 'made-up' };
const callbacks = new Map<string, { url: string; amount: number }>();
const env = { ...settings({ PUBLIC_URL: address, SITE_ORIGIN: '', ...(fakePlatforms ? postingApps : {}), ...(process.env.USER_DAY_USD ? { USER_DAY_USD: process.env.USER_DAY_USD } : {}) }), DB: openDatabase(process.env.DB_FILE ?? `${folder}local.sqlite`) } as Env;
const outside = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input);
  if (url.startsWith('https://ai-gateway.vercel.sh/')) return provider.answer(url, init);
  // Direct posting is tested against made-up platforms on this computer.
  if (fakePlatforms && !url.startsWith('https://api.paystack.co/')) return fetch(url.replace('https://', `${fakePlatforms}/`), init);
  if (!url.startsWith('https://api.paystack.co/')) throw new Error('The local server calls nobody');
  const answer = paystack.answer(url, init);
  if (!url.endsWith('/transaction/initialize')) return answer;
  const reference = String(paystack.started.at(-1)!.reference);
  callbacks.set(reference, { url: String(paystack.started.at(-1)!.callback_url), amount: Number(paystack.started.at(-1)!.amount) });
  return Response.json({ status: true, message: 'ok', data: { authorization_url: `${address}/pretend-to-pay?reference=${reference}`, access_code: 'x', reference } });
}) as typeof fetch;
const ctx = { waitUntil: (work: Promise<unknown>) => void work.catch((error: unknown) => console.error(error)) };

createServer((incoming, outgoing) => {
  void (async () => {
    const url = new URL(incoming.url ?? '/', address);
    if (url.pathname === '/pretend-to-pay') {
      const reference = url.searchParams.get('reference') ?? '';
      const { url: back, amount } = callbacks.get(reference)!;
      const body = JSON.stringify(events.charge(reference, Date.now(), { amount }));
      await handle(new Request(`${address}/webhooks/paystack`, { method: 'POST', body, headers: signOld(body) }), env, ctx, { fetch: outside });
      outgoing.writeHead(303, { location: `${back}?reference=${reference}` }).end();
      return;
    }
    const hasBody = incoming.method !== 'GET' && incoming.method !== 'HEAD';
    const request = new Request(url, {
      method: incoming.method,
      headers: Object.entries(incoming.headers).flatMap(([name, value]): [string, string][] => (typeof value === 'string' ? [[name, value]] : [])),
      ...(hasBody ? { body: Readable.toWeb(incoming) as ReadableStream, duplex: 'half' } : {}),
    } as RequestInit);
    const response = await handle(request, env, ctx, { fetch: outside });
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  })().catch((error: unknown) => {
    console.error(error);
    outgoing.writeHead(500).end();
  });
}).listen(port, '127.0.0.1', () => {
  console.warn(`Test server on ${address}. Its answers are not AI and no money is taken.\nGet a test key at ${address}/buy, then start the desktop app with ACP_AI_SERVER_URL=${address}`);
  setInterval(() => void tidy(env, { fetch: outside }), 900_000).unref();
});
