import { ServerModelClient } from '@acp/agent-runtime';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { events, signOld } from '../test/fakes';

/** Runs the server in Cloudflare's runtime with its own local D1, and checks what plain Node cannot show. Needs no account. */
const WRANGLER = 'pnpm dlx wrangler@4.177.0';
const port = 8799;
const server = `http://127.0.0.1:${port}`;
const data = mkdtempSync(join(tmpdir(), 'ai-server-'));
const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: 'true' };
const migrated = spawnSync(`${WRANGLER} d1 migrations apply creative-studio-ai --local --persist-to "${data}"`, { shell: true, stdio: 'inherit', env });
assert.equal(migrated.status, 0);
const running = spawn(`${WRANGLER} dev test/worker.ts --local --port ${port} --persist-to "${data}"`, { shell: true, stdio: 'inherit', env });
const stop = () => {
  if (process.platform === 'win32') spawnSync(`taskkill /pid ${running.pid} /t /f`, { shell: true });
  else running.kill();
};

try {
  for (let i = 0; ; i++) {
    const ready = await fetch(`${server}/health`).then((response) => response.ok, () => false);
    if (ready) break;
    assert.ok(i < 120, 'the server did not start');
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  const owner = { authorization: 'Bearer owner-token-for-tests-0123456789-abc' };
  const post = async (path: string, body: string, headers: Record<string, string> = {}) => fetch(`${server}${path}`, { method: 'POST', body, headers, redirect: 'manual' });
  const calls = async () => (await (await fetch(`${server}/test/provider-calls`)).json()) as number;
  const issue = async () => ((await (await post('/owner/licences', '{"email":"ada@example.test","days":30}', owner)).json()) as { key: string }).key;
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0, 90, 0, 160, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]), Buffer.alloc(40_000, 7), Buffer.from([0xff, 0xd9])]);
  const ask = { model: 'openai/gpt-6-luna', system: 'be brief', messages: [{ role: 'user' as const, text: 'hello' }], maxOutputTokens: 1_000, timeoutMs: 20_000 };

  const racing = new ServerModelClient({ baseURL: server, key: ((key) => () => key)(await issue()) });
  const results = await Promise.all(Array.from({ length: 6 }, () => racing.generate(ask).then(() => 'answered', (error: { code?: string }) => error.code)));
  assert.equal(results.filter((result) => result === 'answered').length, 1, String(results));
  assert.equal(results.filter((result) => result === 'day_used').length, 5, String(results));
  assert.equal(await calls(), 1);

  const seeing = new ServerModelClient({ baseURL: server, key: ((key) => () => key)(await issue()) });
  const images = Array.from({ length: 8 }, (_, i) => ({ bytes: new Uint8Array(jpeg), width: 160, height: 90, caption: `Frame ${i}` }));
  assert.equal((await seeing.generate({ ...ask, messages: [{ role: 'user', text: 'look', images }] })).text, 'Test answer, not AI.');

  const bought = await post('/buy', 'email=ada%40example.test');
  const reference = new URL(bought.headers.get('location')!).pathname.slice(1);
  const body = JSON.stringify(events.charge(reference, Date.now()));
  assert.equal((await post('/webhooks/paystack', body, signOld(body, 'sk_test_wrong'))).status, 401);
  const reports = await Promise.all(Array.from({ length: 5 }, async () => ((await (await post('/webhooks/paystack', body, signOld(body))).json()) as { outcome: string }).outcome));
  assert.deepEqual(reports.sort(), ['already counted', 'already counted', 'already counted', 'already counted', 'licence created']);
  const page = await (await fetch(`${server}/paid?reference=${reference}`, { headers: { cookie: bought.headers.get('set-cookie')!.split(';')[0]! } })).text();
  assert.match(page, /<code>CS-/);
  assert.equal((await fetch(`${server}/owner/summary`, { headers: owner })).status, 200);
  console.warn('Passed in the Cloudflare runtime: racing calls, pictures, wrong signature, repeated payment, key page, owner summary.');
} finally {
  stop();
  await new Promise((resolve) => setTimeout(resolve, 1_500));
  rmSync(data, { recursive: true, force: true, maxRetries: 5 });
}
