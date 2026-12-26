import { AiUnavailableError, costOfUsage, DEFAULT_MODELS, type ModelRequest, PriceTable, z } from '@acp/agent-runtime';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createServer, OWNER } from './setup';

const ask: ModelRequest = { model: DEFAULT_MODELS.small, system: 'be brief', messages: [{ role: 'user', text: 'private words' }], maxOutputTokens: 1_000, timeoutMs: 5_000 };
const cost = costOfUsage(new PriceTable().get(ask.model), { inputTokens: 1_000, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 100 });
const codeOf = async (work: Promise<unknown>): Promise<string> => {
  const error = await work.then(() => null, (cause: unknown) => cause);
  return error instanceof AiUnavailableError ? error.code : error instanceof Error ? error.message : 'no error';
};
/** About $0.0007 is reserved for `ask`, so these limits hold one such call and not two. */
const ONE_CALL = '0.001';

afterEach(() => vi.restoreAllMocks());

describe('model calls', () => {
  it('answers through the provider, with the key only on the server, and counts the real cost', async () => {
    const server = createServer();
    const { key, licence } = await server.issue();
    const reply = await server.client(key).generate(ask);
    expect(reply.text).toBe('Test answer, not AI.');
    expect(server.provider.calls[0]!.headers.get('authorization')).toBe('Bearer made-up-provider-key');
    expect(JSON.stringify(server.provider.calls[0]!.body)).not.toContain(key);
    expect(server.spent().map((row) => row.nano)).toEqual([cost, cost]);
    expect(server.spent(`licence:${licence}`).every((row) => row.nano === cost && row.calls === 1)).toBe(true);
    expect((await server.status(key)).usage.month).toMatchObject({ used: cost, limit: 1_000_000_000 });
  });

  it('passes tools, pictures, earlier answers and a wanted format on', async () => {
    const server = createServer();
    const { key } = await server.issue();
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0, 90, 0, 160, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9]);
    server.provider.content = [{ type: 'tool-call', toolCallId: 'a', toolName: 'read', input: '{"file":"x"}' }];
    const tools = [{ name: 'read', description: 'Read', inputSchema: { type: 'object', properties: { file: { type: 'string' } } } }];
    const first = { ...ask, tools, mustCall: 'read', messages: [{ role: 'user' as const, text: 'look', images: [{ bytes: jpeg, width: 160, height: 90, caption: 'Frame' }] }] };
    const reply = await server.client(key).generate(first);
    expect(reply.toolCalls).toEqual([{ id: 'a', name: 'read', input: { file: 'x' } }]);
    expect(JSON.stringify(server.provider.calls[0]!.body)).toContain(Buffer.from(jpeg).toString('base64'));
    server.provider.content = [{ type: 'text', text: '{"n":3}' }];
    const schema = z.object({ n: z.number() });
    const history: ModelRequest['messages'] = [...first.messages, { role: 'assistant', text: '', toolCalls: reply.toolCalls, model: ask.model, raw: reply.raw }, { role: 'tool', results: [{ callId: 'a', toolName: 'read', text: 'file text' }] }];
    const second = await server.client(key).generate({ ...ask, messages: history, output: { schema, jsonSchema: z.toJSONSchema(schema) } });
    expect(second.object).toEqual({ n: 3 });
    expect(JSON.stringify(server.provider.calls[1]!.body)).toContain('file text');
    server.provider.content = [{ type: 'text', text: '{"n":"three"}' }];
    await expect(server.client(key).generate({ ...ask, output: { schema, jsonSchema: z.toJSONSchema(schema) } })).rejects.toMatchObject({ details: { invalidOutput: true, usage: { outputTokens: 100 } } });
  });

  it('lets only one of two racing calls have the last of the money', async () => {
    for (const [limit, code] of [['USER_MONTH_USD', 'month_used'], ['USER_DAY_USD', 'day_used'], ['SERVICE_DAY_USD', 'service_used'], ['SERVICE_MONTH_USD', 'service_used']] as const) {
      const server = createServer({ [limit]: ONE_CALL });
      const { key } = await server.issue();
      let open = () => {};
      server.provider.gate = new Promise((resolve) => (open = resolve));
      const client = server.client(key);
      const both = [client.generate(ask), client.generate(ask)].map((work) => work.then(() => 'answered', (error: AiUnavailableError) => error.code));
      await vi.waitFor(() => expect(server.provider.calls).toHaveLength(1));
      expect(await Promise.race(both)).toBe(code);
      open();
      expect((await Promise.all(both)).sort()).toEqual(['answered', code].sort());
      expect(server.provider.calls).toHaveLength(1);
    }
  });

  it('never goes over a limit with many calls at once, from several users', async () => {
    const server = createServer({ SERVICE_DAY_USD: '0.003', USER_CALLS_PER_MINUTE: '100' });
    const keys = await Promise.all([server.issue(), server.issue(), server.issue()]);
    const results = await Promise.all(Array.from({ length: 30 }, (_, i) => server.client(keys[i % 3]!.key).generate(ask).then(() => 1, () => 0)));
    const answered = results.filter(Boolean).length;
    expect(answered).toBeGreaterThan(0);
    expect(server.provider.calls).toHaveLength(answered);
    expect(server.spent()[1]!.nano).toBe(answered * cost);
    expect(answered * cost).toBeLessThanOrEqual(3_000_000);
  });

  it('limits calls in a minute and opens again in the next one', async () => {
    const server = createServer({ USER_CALLS_PER_MINUTE: '2' });
    const { key } = await server.issue();
    await server.client(key).generate(ask);
    await server.client(key).generate(ask);
    await expect(server.client(key).generate(ask)).rejects.toMatchObject({ details: { retryable: true, billable: false, retryAfterMs: 30_000 } });
    server.clock.now += 31_000;
    await expect(server.client(key).generate(ask)).resolves.toBeTruthy();
  });

  it('gives the same answer again after a lost connection, without a second charge', async () => {
    const server = createServer();
    const { key } = await server.issue();
    let drops = 2;
    const shaky = (async (url: string, init: RequestInit) => {
      const response = await server.send(new URL(url).pathname, init);
      if (drops-- > 0) throw new TypeError('connection lost');
      return response;
    }) as unknown as typeof fetch;
    expect((await server.client(key, shaky).generate(ask)).text).toBe('Test answer, not AI.');
    expect(server.provider.calls).toHaveLength(1);
    expect(server.spent()[0]).toMatchObject({ nano: cost, calls: 1 });
  });

  it('keeps an answer only sealed, and deletes it soon', async () => {
    const server = createServer();
    const { key } = await server.issue();
    const headers = { authorization: `Bearer ${key}`, 'idempotency-key': 'a-made-up-request-id' };
    const { system, model, messages, maxOutputTokens, timeoutMs } = ask;
    const body = JSON.stringify({ system, model, messages, maxOutputTokens, timeoutMs });
    expect((await server.post('/v1/generate', body, headers)).status).toBe(200);
    const stored = () => JSON.stringify(server.db.raw.prepare('SELECT * FROM calls').all());
    expect(stored()).not.toContain('Test answer');
    expect(stored()).not.toContain('private words');
    expect((await server.post('/v1/generate', body.replace('private', 'other'), headers)).status).toBe(400);
    expect((await server.post('/v1/generate', body, { ...headers, authorization: `Bearer ${(await server.issue()).key}` })).status).toBe(200);
    expect(server.provider.calls).toHaveLength(2);
    server.clock.now += 601_000;
    await server.tidy();
    expect((await server.post('/v1/generate', body, headers)).status).toBe(410);
    expect(server.provider.calls).toHaveLength(2);
  });

  it('says a call is still running, and gives up on one whose server stopped', async () => {
    const server = createServer();
    const { key } = await server.issue();
    server.provider.gate = new Promise(() => undefined);
    const headers = { authorization: `Bearer ${key}`, 'idempotency-key': 'a-made-up-request-id' };
    const { signal: _signal, ...plain } = ask;
    void server.post('/v1/generate', plain, headers);
    await vi.waitFor(() => expect(server.provider.calls).toHaveLength(1));
    expect(await server.read(server.post('/v1/generate', plain, headers))).toMatchObject({ error: { code: 'in_progress' } });
    server.clock.now += 200_000;
    expect(await server.read(server.post('/v1/generate', plain, headers))).toMatchObject({ error: { code: 'answer_lost' } });
    // What was reserved stays counted, because the provider may have charged for it.
    expect(server.spent()[0]!.nano).toBeGreaterThan(cost);
  });

  it.each([
    [429, true, 0],
    [402, false, 0],
    [503, true, null],
  ])('hands on provider error %i without its text, and charges only what may be billed', async (status, retryable, nano) => {
    const server = createServer();
    const { key } = await server.issue();
    server.provider.status = status;
    const error: unknown = await server.client(key).generate(ask).catch((cause: unknown) => cause);
    expect(error).toMatchObject({ details: { retryable } });
    expect((error as Error).message).not.toContain('secret');
    if (nano === 0) expect(server.spent()[0]!.nano).toBe(0);
    else expect(server.spent()[0]!.nano).toBeGreaterThan(0);
  });

  it('refuses models that are not listed, long requests, false pictures and links hidden in earlier answers', async () => {
    const server = createServer();
    const { key } = await server.issue();
    const client = server.client(key);
    expect(await codeOf(client.generate({ ...ask, model: 'anthropic/claude-opus-5.5' }))).toContain('not offered');
    expect(await codeOf(client.generate({ ...ask, system: 'x'.repeat(1_600_000) }))).toContain('too large');
    expect(await codeOf(client.generate({ ...ask, messages: [{ role: 'user', text: '', images: [{ bytes: new Uint8Array(40), width: 1, height: 1, caption: '' }] }] }))).toContain('picture');
    expect(server.provider.calls).toHaveLength(0);
    const raw = [{ role: 'assistant', content: [{ type: 'file', data: 'https://evil.example/huge.png', mediaType: 'image/png' }] }];
    await client.generate({ ...ask, maxOutputTokens: 90_000, messages: [...ask.messages, { role: 'assistant', text: 'plain', toolCalls: [], model: ask.model, raw }, { role: 'user', text: 'go on' }] });
    const sent = server.provider.calls[0]!.body;
    expect(JSON.stringify(sent)).not.toContain('evil.example');
    expect(sent.maxOutputTokens).toBe(4_000);
  });

  it('stops for everyone with the switch, and says so', async () => {
    const server = createServer();
    const { key } = await server.issue();
    expect(await server.read(server.post('/owner/ai', { on: false }, OWNER))).toEqual({ on: false });
    expect(await codeOf(server.client(key).generate(ask))).toBe('ai_off');
    expect((await server.status(key)).ai).toMatchObject({ on: false, problem: expect.stringContaining('switched off for everyone') as string });
    expect(await server.read(server.send('/health'))).toEqual({ ok: true, ai: 'off' });
    await server.post('/owner/ai', { on: true }, OWNER);
    await expect(server.client(key).generate(ask)).resolves.toBeTruthy();
    expect(await codeOf(createServer({ AI_ENABLED: 'false' }).client(key).generate(ask))).toBe('licence_unknown');
  });

  it('writes no request, answer or key to the logs', async () => {
    const lines: unknown[] = [];
    for (const level of ['log', 'warn', 'error', 'info'] as const) vi.spyOn(console, level).mockImplementation((...args) => void lines.push(...args));
    const server = createServer();
    const { key } = await server.issue();
    await server.client(key).generate(ask);
    server.provider.status = 500;
    await server.client(key).generate(ask).catch(() => undefined);
    server.db.raw.exec('DROP TABLE spend');
    expect(await codeOf(server.client(key).generate(ask))).toContain('had a problem');
    const all = JSON.stringify(lines);
    for (const secret of ['private words', 'Test answer', key, 'made-up-provider-key', 'secret prompt']) expect(all).not.toContain(secret);
  });
});

describe('access', () => {
  it('needs a known, running licence', async () => {
    const server = createServer();
    const { key, licence } = await server.issue(10);
    expect(await codeOf(server.client(null).generate(ask))).toBe('licence_missing');
    expect(await codeOf(server.client('CS-0000-0000-0000-0000-0000-0000-0000-0000').generate(ask))).toBe('licence_unknown');
    await server.post(`/owner/licences/${licence}`, { action: 'switch-off' }, OWNER);
    expect(await codeOf(server.client(key).generate(ask))).toBe('licence_off');
    await server.post(`/owner/licences/${licence}`, { action: 'switch-on' }, OWNER);
    server.clock.now += 12 * 86_400_000;
    expect((await server.status(key)).state).toBe('grace');
    await expect(server.client(key).generate(ask)).resolves.toBeTruthy();
    server.clock.now += 2 * 86_400_000;
    expect(await codeOf(server.client(key).generate(ask))).toBe('licence_ended');
    expect((await server.status(key)).ai.problem).toContain('projects, editing and export still work');
  });

  it('accepts a key typed by hand, and a replaced key stops at once', async () => {
    const server = createServer();
    const { key, licence } = await server.issue();
    expect((await server.status(key.toLowerCase().replaceAll('-', ' ').replaceAll('0', 'o'))).state).toBe('active');
    expect(JSON.stringify(server.db.raw.prepare('SELECT * FROM licences').all())).not.toContain(key);
    const next = await server.read<{ key: string }>(server.post(`/owner/licences/${licence}`, { action: 'replace-key' }, OWNER));
    expect(next.key).not.toBe(key);
    expect(await codeOf(server.client(key).generate(ask))).toBe('licence_unknown');
    expect((await server.status(next.key)).state).toBe('active');
  });

  it('shows the owner pages to nobody else', async () => {
    const server = createServer();
    expect((await server.send('/owner/summary')).status).toBe(404);
    expect((await server.send('/owner/summary', { headers: { authorization: 'Bearer wrong' } })).status).toBe(404);
    const { key } = await server.issue();
    await server.client(key).generate(ask);
    const text = await (await server.send('/owner/summary', { headers: OWNER })).text();
    expect(JSON.parse(text)).toMatchObject({ spending: { today: cost / 1e9, todayLimit: 1, callsToday: 1 }, licences: { total: 1, active: 1 }, sale: { open: true, test: true } });
    expect(text).not.toContain('ada@example.test');
  });

  it('lets only our own site call from a browser', async () => {
    const server = createServer();
    expect((await server.send('/v1/status', { method: 'OPTIONS', headers: { origin: 'https://other.example' } })).status).toBe(403);
    const allowed = await server.send('/v1/status', { method: 'OPTIONS', headers: { origin: 'https://site.example.test' } });
    expect([allowed.status, allowed.headers.get('access-control-allow-origin')]).toEqual([204, 'https://site.example.test']);
  });

  it('serves nothing when a secret is missing, or the Paystack key is a live one', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect((await createServer({ LICENCE_SECRET: 'short' }).send('/health')).status).toBe(500);
    expect((await createServer({ PAYSTACK_SECRET_KEY: 'sk_live_x' }).send('/health')).status).toBe(500);
  });
});
