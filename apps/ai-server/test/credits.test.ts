import type { ModelRequest } from '@acp/agent-runtime';
import { describe, expect, it } from 'vitest';
import { CREDITS_PRICE, events } from './fakes';
import { createServer, START } from './setup';

const DAY = 86_400_000;
const ask: ModelRequest = { model: 'openai/gpt-6-luna', system: '', messages: [{ role: 'user', text: 'cut the pause' }], maxOutputTokens: 200, timeoutMs: 60_000, signal: new AbortController().signal };
const until = async (server: ReturnType<typeof createServer>, key: string) => {
  for (let i = 0; i < 200; i++) {
    try {
      await server.client(key).generate(ask);
    } catch (error) {
      return { answered: i, code: (error as { code?: string }).code };
    }
  }
  throw new Error('No limit was reached');
};
const order = async (server: ReturnType<typeof createServer>, key: string) => {
  const response = await server.post('/v1/credits', '', { authorization: `Bearer ${key}` });
  return { status: response.status, body: (await response.json()) as { url?: string; error?: { message: string } }, reference: String(server.paystack.started.at(-1)?.reference) };
};
const small = { USER_DAY_USD: '0.002', CREDITS_USD: '0.001', USER_CALLS_PER_MINUTE: '1000' };

describe('extra credits', () => {
  it('take over when the allowance is full, once per payment, and run out too', async () => {
    const server = createServer(small);
    const { key } = await server.buy();
    expect((await until(server, key!)).code).toBe('day_used');
    const { status, body, reference } = await order(server, key!);
    expect([status, body.url]).toEqual([200, expect.stringContaining('https://checkout.paystack.com/')]);
    expect(server.paystack.started.at(-1)).toMatchObject({ amount: CREDITS_PRICE, callback_url: 'https://ai.example.test/credits' });
    expect(server.paystack.started.at(-1)).not.toHaveProperty('plan');
    const charge = events.charge(reference, START, { amount: CREDITS_PRICE, plan: {} });
    const outcomes = await Promise.all([server.event(charge), server.event({ ...charge, again: true })]);
    expect(outcomes.map(({ outcome }) => outcome).sort()).toEqual(['already counted', 'credits added']);
    expect(await server.status(key!)).toMatchObject({ ai: { on: true }, limit: null, credits: { left: 1_000_000 } });
    const more = await until(server, key!);
    expect(more.answered).toBeGreaterThan(0);
    expect(more.code).toBe('day_used');
    expect(server.spent(`licence:${(server.db.raw.prepare('SELECT id FROM licences').get() as { id: string }).id}`).find(({ period }) => period === 'credits')!.nano).toBeLessThanOrEqual(1_000_000);
  });

  it('do not change the plan, are not used before the allowance, and stay after a long time', async () => {
    const server = createServer(small);
    const { key } = await server.buy();
    const before = await server.status(key!);
    const { reference } = await order(server, key!);
    await server.event(events.charge(reference, START, { amount: CREDITS_PRICE }));
    await server.client(key!).generate(ask);
    const after = await server.status(key!);
    expect([after.paidUntil, after.credits!.left]).toEqual([before.paidUntil, 1_000_000]);
    await until(server, key!);
    const { left } = (await server.status(key!)).credits!;
    server.clock.now += 200 * DAY;
    await server.tidy();
    expect((await server.status(key!)).credits!.left).toBe(left);
  });

  it('go away with a refund, and the plan stays', async () => {
    const server = createServer(small);
    const { key } = await server.buy();
    const { reference } = await order(server, key!);
    await server.event(events.charge(reference, START, { amount: CREDITS_PRICE }));
    expect((await server.event(events.refund(reference, CREDITS_PRICE))).outcome).toBe('refunded');
    expect(await server.status(key!)).toMatchObject({ state: 'active', credits: { left: 0 } });
  });

  it('are not given for too little money, and not sold without a price or a running plan', async () => {
    const server = createServer(small);
    const { key } = await server.buy();
    const { reference } = await order(server, key!);
    expect((await server.event(events.charge(reference, START, { amount: 100 }))).outcome).toBe('review');
    expect((await server.status(key!)).credits!.left).toBe(0);
    server.clock.now += 60 * DAY;
    expect((await order(server, key!)).body.error!.message).toContain('Renew your plan first');
    const closed = createServer({ CREDITS_PRICE_MINOR: '' });
    const { key: other } = await closed.buy();
    expect((await closed.status(other!)).credits!.pack).toBeNull();
    expect((await order(closed, other!)).status).toBe(400);
  });

  it('says which limit is reached and when it opens again', async () => {
    const server = createServer({ USER_DAY_USD: '0' });
    const { key } = await server.buy();
    expect(await server.status(key!)).toMatchObject({ limit: { kind: 'day', resetsAt: Date.UTC(2026, 11, 26) }, credits: { pack: { price: '₦2,500', months: 1 } } });
    const all = createServer({ SERVICE_DAY_USD: '0' });
    expect((await all.status((await all.buy()).key!)).limit).toMatchObject({ kind: 'service' });
    expect(await (await server.send('/credits')).text()).toContain('Back to ClipAide');
  });
});
