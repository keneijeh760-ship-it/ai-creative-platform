import { describe, expect, it } from 'vitest';
import { answerSchema, localPrice, OllamaModelClient } from './ollama-client';
import type { ModelRequest, ToolSpec } from './model';

const tools: ToolSpec[] = [{ name: 'list_folder', description: 'List a folder.', inputSchema: { type: 'object', properties: { folder: { type: 'string', maxLength: 400, description: 'x' } }, required: ['folder'], additionalProperties: false } }];
const request: ModelRequest = { model: 'small', system: 'Be brief.', messages: [{ role: 'user', text: 'Look' }], tools, maxOutputTokens: 100, timeoutMs: 1_000 };
const client = (answer: unknown, status = 200, seen: unknown[] = []) =>
  new OllamaModelClient({
    fetch: (async (url: URL, init: RequestInit) => {
      seen.push(url.href, JSON.parse(init.body as string));
      return new Response(JSON.stringify(answer), { status });
    }) as unknown as typeof fetch,
  });

describe('the model on this computer', () => {
  it('holds the answer to the tools and reads the call back', async () => {
    const seen: unknown[] = [];
    const reply = await client({ message: { content: '{"tool":"list_folder","input":{"folder":"Raw"}}' }, prompt_eval_count: 50, eval_count: 9 }, 200, seen).generate(request);
    expect(reply.toolCalls).toMatchObject([{ name: 'list_folder', input: { folder: 'Raw' } }]);
    expect(reply.usage).toMatchObject({ inputTokens: 50, outputTokens: 9 });
    expect(seen[0]).toBe('http://127.0.0.1:11434/api/chat');
    expect((seen[1] as { format: unknown }).format).toEqual(answerSchema(tools));
    expect(JSON.stringify(answerSchema(tools))).not.toContain('maxLength');
  });

  it('makes a repeating model choose something else', async () => {
    const seen: unknown[] = [];
    const again = { role: 'assistant' as const, text: '', toolCalls: [{ id: 'a', name: 'list_folder', input: { folder: 'Raw' } }], model: 'small' };
    const both = [...tools, { ...tools[0]!, name: 'finish' }];
    await client({ message: { content: '{"tool":"finish","input":{}}' } }, 200, seen).generate({ ...request, tools: both, messages: [...request.messages, again, again] });
    expect((seen[1] as { format: unknown }).format).toEqual(answerSchema([both[1]!]));
  });

  it('gives every call its own id', async () => {
    const model = client({ message: { content: '{"tool":"list_folder","input":{"folder":"Raw"}}' } });
    const ids = [await model.generate(request), await model.generate(request)].map((reply) => reply.toolCalls[0]!.id);
    expect(new Set(ids).size).toBe(2);
  });

  it('asks again after an answer that was cut off, and never says it was charged', async () => {
    await expect(client({ message: { content: '{"tool":"list_f' } }).generate(request)).rejects.toMatchObject({ details: { retryable: true, billable: false, invalidOutput: true } });
    await expect(client({}, 404).generate(request)).rejects.toThrow('not installed');
  });

  it('stays on this computer', async () => {
    expect(() => new OllamaModelClient({ baseURL: 'http://example.com' })).toThrow('must run on this computer');
    await expect(client({}).generate({ ...request, model: 'glm-5.2:cloud' })).rejects.toThrow('runs on a server');
    expect(localPrice('small')).toMatchObject({ input: 0, output: 0 });
  });
});
