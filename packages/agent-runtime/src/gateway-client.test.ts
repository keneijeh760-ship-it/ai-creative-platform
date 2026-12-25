import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { GatewayModelClient, type ModelRequest } from './index';

const usage = { inputTokens: { total: 120, noCache: 20, cacheRead: 100, cacheWrite: 0 }, outputTokens: { total: 9, text: 5, reasoning: 4 } };
const base: ModelRequest = { model: 'openai/gpt-6-luna', system: 'be brief', messages: [{ role: 'user', text: 'hi' }], maxOutputTokens: 50, timeoutMs: 500 };

function client(respond: (body: Record<string, unknown>) => Response | Promise<Response>) {
  const sent: { url: string; body: Record<string, unknown> }[] = [];
  const fetchMock = (async (url: string | URL | Request, init?: RequestInit) => {
    if (init?.signal?.aborted) throw init.signal.reason;
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    sent.push({ url: String(url), body });
    return Promise.race([
      respond(body),
      new Promise<never>((_, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal!.reason as Error))),
    ]);
  }) as typeof fetch;
  return { sent, model: new GatewayModelClient({ apiKey: 'test-key', baseURL: 'http://gateway.test/v4/ai', fetch: fetchMock }) };
}
const json = (value: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json', ...headers } });
const answer = (content: unknown[], reason = 'stop') => json({ content, finishReason: { unified: reason, raw: reason }, usage, warnings: [] });

describe('gateway client over mock HTTP', () => {
  it('sends the output limit and the no training rule, and reads usage back', async () => {
    const { model, sent } = client(() => answer([{ type: 'text', text: 'hello' }]));
    const reply = await model.generate(base);
    expect(reply.text).toBe('hello');
    expect(reply.usage).toEqual({ inputTokens: 120, cachedInputTokens: 100, cacheWriteTokens: 0, outputTokens: 9 });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.body.maxOutputTokens).toBe(50);
    expect(sent[0]!.body.providerOptions).toMatchObject({ gateway: { disallowPromptTraining: true, caching: 'auto' } });
  });

  it('passes tools out and tool calls back without running them', async () => {
    const { model, sent } = client(() => answer([{ type: 'tool-call', toolCallId: 'a', toolName: 'read', input: '{"file":"x"}' }], 'tool-calls'));
    const reply = await model.generate({ ...base, tools: [{ name: 'read', description: 'Read', inputSchema: { type: 'object', properties: { file: { type: 'string' } } } }] });
    expect(reply.toolCalls).toEqual([{ id: 'a', name: 'read', input: { file: 'x' } }]);
    expect(JSON.stringify(sent[0]!.body.tools)).toContain('"read"');
    const again = client(() => answer([{ type: 'text', text: 'done' }]));
    await again.model.generate({
      ...base,
      messages: [...base.messages, { role: 'assistant', text: '', toolCalls: reply.toolCalls, model: base.model, raw: reply.raw }, { role: 'tool', results: [{ callId: 'a', toolName: 'read', text: 'file text' }] }],
    });
    expect(JSON.stringify(again.sent[0]!.body.prompt)).toContain('file text');
  });

  it('marks an answer in the wrong format as wrong but paid for', async () => {
    const { model } = client(() => answer([{ type: 'text', text: '{"n":"not a number"}' }]));
    const schema = z.object({ n: z.number() });
    const failure = model.generate({ ...base, output: { schema, jsonSchema: z.toJSONSchema(schema) } });
    await expect(failure).rejects.toMatchObject({ details: { invalidOutput: true, billable: true, usage: { outputTokens: 9 } } });
  });

  it.each([
    [401, false, 'did not accept the key'],
    [402, false, 'no credit left'],
    [429, true, 'busy'],
    [503, true, 'had a problem'],
  ])('turns status %i into a clear message', async (status, retryable, text) => {
    const { model, sent } = client(() => json({ error: { message: 'secret prompt text', type: 'x' } }, status, { 'retry-after': '2' }));
    const error: unknown = await model.generate(base).catch((cause: unknown) => cause);
    expect(error).toMatchObject({ details: { retryable } });
    expect((error as Error).message).toContain(text);
    expect((error as Error).message).not.toContain('secret');
    expect(sent).toHaveLength(1);
  });

  it('gives up when the time is over or the user cancels', async () => {
    const { model } = client(() => new Promise<Response>(() => undefined));
    await expect(model.generate({ ...base, timeoutMs: 30 })).rejects.toThrow('too long');
    const controller = new AbortController();
    const pending = model.generate({ ...base, signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toThrow('Cancelled');
  });

  it('is not set up without a key', () => {
    expect(new GatewayModelClient({ env: {} }).configured()).toBe(false);
    expect(new GatewayModelClient({ env: { AI_GATEWAY_API_KEY: '  ' } }).configured()).toBe(false);
  });
});
