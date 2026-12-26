import { describe, expect, it } from 'vitest';
import {
  BudgetedModel,
  BudgetExceededError,
  BudgetLedger,
  type CallRecord,
  costOfUsage,
  DEFAULT_CAPS,
  MemoryLedgerStore,
  ModelCallError,
  type ModelClient,
  type ModelReply,
  type ModelRequest,
  NotConfiguredError,
  PriceTable,
  UnknownPriceError,
  usdToNano,
  worstCaseCost,
} from './index';

const usage = { inputTokens: 1_000, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 200 };
const request = (over: Partial<ModelRequest> = {}): ModelRequest => ({
  model: 'openai/gpt-6-luna',
  system: 'system',
  messages: [{ role: 'user', text: 'hello' }],
  maxOutputTokens: 1_000,
  timeoutMs: 1_000,
  ...over,
});

class FakeClient implements ModelClient {
  readonly provider = 'fake';
  readonly scripted = true;
  calls = 0;
  constructor(private readonly answer: (call: number) => Promise<ModelReply> | ModelReply, private readonly ready = true) {}
  configured() {
    return this.ready;
  }
  async generate() {
    return this.answer(this.calls++);
  }
}
const reply: ModelReply = { text: 'ok', toolCalls: [], usage };
const who = { userId: 'u', taskId: 't', purpose: 'test' };

describe('prices', () => {
  it('counts cached, written and fresh input separately', () => {
    const price = new PriceTable().get('openai/gpt-6-luna');
    // 500 fresh at 0.10, 400 cached at 0.01, 100 written at 0.125, 100 out at 0.50 dollars per million.
    expect(costOfUsage(price, { inputTokens: 1_000, cachedInputTokens: 400, cacheWriteTokens: 100, outputTokens: 100 })).toBe(50_000 + 4_000 + 12_500 + 50_000);
    expect(costOfUsage(price, usage, { batch: true })).toBe(costOfUsage(price, usage) / 2);
  });

  it('refuses a model without a price before anything is sent', async () => {
    const client = new FakeClient(() => reply);
    const model = new BudgetedModel(client, new PriceTable(), await BudgetLedger.open(new MemoryLedgerStore()));
    await expect(model.call(request({ model: 'someone/new-model' }), who)).rejects.toBeInstanceOf(UnknownPriceError);
    expect(client.calls).toBe(0);
  });
});

describe('budget ledger', () => {
  it('lets parallel agents use the last of the budget only once', async () => {
    const ledger = await BudgetLedger.open(new MemoryLedgerStore(), { ...DEFAULT_CAPS, dailyUsd: 0.01, userDailyUsd: 1, taskUsd: 1 });
    const results = await Promise.allSettled(
      Array.from({ length: 50 }, (_, i) => ledger.reserve(usdToNano(0.003), { userId: `u${i % 3}`, taskId: `t${i}` })),
    );
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(3);
    expect(ledger.spent()).toBeLessThanOrEqual(usdToNano(0.01));
  });

  it('never goes over the cap while many calls run and settle', async () => {
    const caps = { ...DEFAULT_CAPS, dailyUsd: 0.002, userDailyUsd: 0.002, taskUsd: 0.002 };
    const ledger = await BudgetLedger.open(new MemoryLedgerStore(), caps);
    let peak = 0;
    const client = new FakeClient(async () => {
      peak = Math.max(peak, ledger.spent());
      await new Promise((resolve) => setTimeout(resolve, Math.random() * 4));
      return reply;
    });
    const model = new BudgetedModel(client, new PriceTable(), ledger);
    const agent = async (id: number) => {
      for (;;) await model.call(request(), { ...who, taskId: `t${id % 2}` });
    };
    const ends = await Promise.allSettled(Array.from({ length: 8 }, (_, i) => agent(i)));
    expect(ends.every((end) => end.status === 'rejected' && end.reason instanceof BudgetExceededError)).toBe(true);
    expect(client.calls).toBeGreaterThan(5);
    expect(peak).toBeLessThanOrEqual(usdToNano(0.002));
    expect(ledger.spent()).toBe(client.calls * costOfUsage(new PriceTable().get('openai/gpt-6-luna'), usage));
  });

  it('enforces the task, user, daily and total limits and names the one that stopped it', async () => {
    for (const cap of ['taskUsd', 'userDailyUsd', 'userTotalUsd', 'dailyUsd', 'totalUsd'] as const) {
      const ledger = await BudgetLedger.open(new MemoryLedgerStore(), { totalUsd: 5, dailyUsd: 5, userTotalUsd: 5, userDailyUsd: 5, taskUsd: 5, [cap]: 1 });
      await ledger.reserve(usdToNano(0.9), who);
      await expect(ledger.reserve(usdToNano(0.2), who)).rejects.toMatchObject({ cap });
    }
  });

  it('counts a reservation that was open when the app closed as spent', async () => {
    const store = new MemoryLedgerStore();
    const first = await BudgetLedger.open(store);
    await first.settle(await first.reserve(1_000, who), 400);
    await first.reserve(5_000, who);
    const second = await BudgetLedger.open(store);
    expect(second.spent()).toBe(5_400);
  });

  it('does not open a new day when the clock is turned back', async () => {
    let now = Date.parse('2026-12-25T10:00:00Z');
    const ledger = await BudgetLedger.open(new MemoryLedgerStore(), { ...DEFAULT_CAPS, dailyUsd: 1, userDailyUsd: 1, taskUsd: 1 }, () => now);
    await ledger.reserve(usdToNano(1), who);
    now = Date.parse('2026-12-20T10:00:00Z');
    await expect(ledger.reserve(1, who)).rejects.toBeInstanceOf(BudgetExceededError);
    now = Date.parse('2026-12-26T00:00:01Z');
    await expect(ledger.reserve(1, { ...who, taskId: 'other' })).resolves.toBeTypeOf('string');
  });

  it('does not count an amount that could not be written down, and does not allow it either', async () => {
    const ledger = await BudgetLedger.open({ load: async () => [], append: async () => Promise.reject(new Error('disk full')) });
    await expect(ledger.reserve(10, who)).rejects.toThrow('disk full');
    expect(ledger.spent()).toBe(0);
  });

  it('refuses limits that are not real numbers', () => {
    for (const bad of [Number.NaN, -1, Infinity, 5_000]) expect(() => BudgetLedger.checkCaps({ ...DEFAULT_CAPS, totalUsd: bad })).toThrow();
  });
});

describe('budgeted calls', () => {
  const setup = async (answer: (call: number) => Promise<ModelReply> | ModelReply, ready = true) => {
    const client = new FakeClient(answer, ready);
    const ledger = await BudgetLedger.open(new MemoryLedgerStore());
    const log: CallRecord[] = [];
    return { client, ledger, log, model: new BudgetedModel(client, new PriceTable(), ledger, { onCall: (record) => log.push(record), retryDelayMs: 1 }) };
  };

  it('says that AI is not set up instead of calling anything', async () => {
    const { model, client } = await setup(() => reply, false);
    await expect(model.call(request(), who)).rejects.toBeInstanceOf(NotConfiguredError);
    expect(client.calls).toBe(0);
  });

  it('retries a busy provider at most twice and writes down every attempt', async () => {
    const { model, client, log, ledger } = await setup(() => {
      throw new ModelCallError('busy', { retryable: true, billable: false });
    });
    await expect(model.call(request(), who)).rejects.toThrow('busy');
    expect(client.calls).toBe(3);
    expect(log).toHaveLength(3);
    expect(ledger.spent()).toBe(0);
  });

  it('counts the whole reservation when it is unknown what a failed call cost', async () => {
    const { model, ledger } = await setup(() => {
      throw new Error('socket closed');
    });
    await expect(model.call(request(), who)).rejects.toThrow('socket closed');
    expect(ledger.spent()).toBeGreaterThan(worstCaseCost(new PriceTable().get('openai/gpt-6-luna'), 1_000, 1_000) - 1);
  });

  it('does not start when the user already cancelled', async () => {
    const { model, client } = await setup(() => reply);
    await expect(model.call(request({ signal: AbortSignal.abort() }), who)).rejects.toThrow('Cancelled');
    expect(client.calls).toBe(0);
  });
});
