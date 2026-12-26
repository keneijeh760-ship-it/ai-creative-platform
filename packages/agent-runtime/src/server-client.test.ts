import { describe, expect, it } from 'vitest';
import { AiUnavailableError, BudgetedModel, BudgetLedger, climb, MemoryLedgerStore, type ModelRequest, PriceTable, type ServerError, ServerModelClient } from './index';

const ask: ModelRequest = { model: 'openai/gpt-6-luna', system: 's', messages: [{ role: 'user', text: 'hi' }], maxOutputTokens: 50, timeoutMs: 2_000 };
const good = { text: 'ok', toolCalls: [], usage: { inputTokens: 10, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 2 } };
const refuse = (error: Partial<ServerError>, status = 400) => () => Response.json({ error: { message: 'words', retryable: false, billable: false, ...error } }, { status });

function client(...answers: (() => Response)[]) {
  const ids: string[] = [];
  const fetchMock = ((_url: URL, init: RequestInit) => {
    ids.push(new Headers(init.headers).get('idempotency-key')!);
    const next = answers.length > 1 ? answers.shift()! : answers[0]!;
    return Promise.resolve().then(next);
  }) as typeof fetch;
  return { ids, model: new ServerModelClient({ baseURL: 'https://ai.example.test', key: () => 'CS-KEY', fetch: fetchMock, retryDelayMs: 1 }) };
}
const drop = () => {
  throw new TypeError('connection lost');
};

describe('client for our own server', () => {
  it('sends one id again after a lost connection, and a new id for a new call', async () => {
    const { model, ids } = client(drop, refuse({ code: 'in_progress', retryable: true, retryAfterMs: 1 }, 409), () => Response.json(good));
    expect((await model.generate(ask)).text).toBe('ok');
    await model.generate(ask);
    expect(new Set(ids.slice(0, 3)).size).toBe(1);
    expect(ids[3]).not.toBe(ids[0]);
  });

  it('gives up without a connection and counts nothing', async () => {
    const { model, ids } = client(drop);
    await expect(model.generate(ask)).rejects.toMatchObject({ details: { retryable: false, billable: false }, message: expect.stringContaining('could not be reached') as string });
    expect(ids).toHaveLength(4);
  });

  it('stops the whole ladder when AI is used up, and frees the local reservation', async () => {
    const { model, ids } = client(refuse({ code: 'month_used' }, 402));
    const ledger = await BudgetLedger.open(new MemoryLedgerStore());
    const budgeted = new BudgetedModel(model, new PriceTable(), ledger);
    const rung = (label: string) => ({ source: { kind: 'model' as const, label }, run: async () => (await budgeted.call(ask, { userId: 'u', taskId: 't', purpose: 'p' })).text });
    await expect(climb({ rungs: [rung('one'), rung('two')], validate: () => ({ ok: true }) })).rejects.toBeInstanceOf(AiUnavailableError);
    expect([ids.length, ledger.spent()]).toEqual([1, 0]);
  });

  it('keeps the local limit as a second guard', async () => {
    const { model, ids } = client(() => Response.json(good));
    const ledger = await BudgetLedger.open(new MemoryLedgerStore(), { totalUsd: 0, dailyUsd: 0, userTotalUsd: 0, userDailyUsd: 0, taskUsd: 0 });
    await expect(new BudgetedModel(model, new PriceTable(), ledger).call(ask, { userId: 'u', taskId: 't', purpose: 'p' })).rejects.toThrow('reached the limit for one request');
    expect(ids).toHaveLength(0);
  });

  it('stops when the user cancels, and is not set up without a key', async () => {
    const { model } = client(drop);
    const controller = new AbortController();
    const pending = model.generate({ ...ask, signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toThrow('Cancelled');
    expect(new ServerModelClient({ baseURL: 'https://x.test', key: () => null }).configured()).toBe(false);
  });
});
