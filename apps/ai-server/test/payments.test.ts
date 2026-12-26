import { describe, expect, it } from 'vitest';
import { addMonth } from '../src/licences';
import { events, PLAN, PRICE, SIGNING_SECRET, signNew, signOld } from './fakes';
import { createServer, OWNER, START } from './setup';

const DAY = 86_400_000;
const until = async (server: ReturnType<typeof createServer>, key: string) => (await server.status(key)).paidUntil;

describe('buying', () => {
  it('goes from the page to Paystack and back to a key that works', async () => {
    const server = createServer({ RESEND_API_KEY: 'made-up', MAIL_FROM: 'Studio <hello@example.test>' });
    const { response, event, key } = await server.buy();
    expect([response.status, response.headers.get('location')]).toEqual([303, expect.stringContaining('https://checkout.paystack.com/')]);
    expect(server.paystack.started[0]).toMatchObject({ amount: PRICE, plan: PLAN, currency: 'NGN', callback_url: 'https://ai.example.test/paid', channels: ['card'] });
    expect(event).toEqual({ status: 200, outcome: 'licence created' });
    expect(await server.status(key!)).toMatchObject({ state: 'active', paidUntil: addMonth(START), ai: { on: true } });
    await server.settled();
    expect(server.mails).toEqual([expect.objectContaining({ to: ['ada@example.test'], text: expect.stringContaining(key!) as string })]);
    await server.tidy();
    expect(server.mails).toHaveLength(1);
  });

  it('shows the key only in the browser that paid', async () => {
    const server = createServer();
    const { reference, key } = await server.buy();
    const other = await server.send(`/paid?reference=${reference}`, { headers: { cookie: 'claim=guess' } });
    expect([other.status, (await other.text()).includes(key!)]).toEqual([404, false]);
  });

  it('waits when the event is late, and sells nothing without a price', async () => {
    const server = createServer();
    const response = await server.post('/buy', 'email=ada%40example.test');
    const cookie = response.headers.get('set-cookie')!.split(';')[0]!;
    const page = await server.send(`/paid?reference=${String(server.paystack.started[0]!.reference)}`, { headers: { cookie } });
    expect(await page.text()).toContain('not confirmed yet');
    expect((await createServer({ PRICE_MINOR: '' }).send('/buy')).status).toBe(503);
    expect((await server.post('/buy', 'email=<script>')).status).toBe(400);
  });

  it('limits how often one visitor can start a payment', async () => {
    const server = createServer();
    const statuses = [];
    for (let i = 0; i < 6; i++) statuses.push((await server.post('/buy', 'email=ada%40example.test')).status);
    expect(statuses).toEqual([303, 303, 303, 303, 303, 429]);
  });
});

describe('Paystack events', () => {
  it('refuses wrong, missing and old signatures', async () => {
    const server = createServer();
    const event = events.charge('any', START);
    expect((await server.event(event, () => ({}))).status).toBe(401);
    expect((await server.event(event, (body) => signOld(body, 'sk_test_other'))).status).toBe(401);
    expect((await server.event(event, (body) => signOld(`${body} `))).status).toBe(401);
    const strict = createServer({ PAYSTACK_WEBHOOK_SECRET: SIGNING_SECRET });
    expect((await strict.event(event)).status).toBe(401);
    expect((await strict.event(event, (body) => signNew(body, START, 'whsec_other'))).status).toBe(401);
    expect((await strict.event(event, (body) => signNew(body, START - 301_000))).status).toBe(401);
    expect((await strict.event(event, (body) => signNew(body, START))).status).toBe(200);
    expect(server.db.raw.prepare('SELECT COUNT(*) AS n FROM webhook_events').get()).toEqual({ n: 0 });
  });

  it('counts a payment once, however often and however close together it is reported', async () => {
    const server = createServer();
    await server.post('/buy', 'email=ada%40example.test');
    const reference = String(server.paystack.started[0]!.reference);
    const charge = events.charge(reference, START);
    const outcomes = await Promise.all([server.event(charge), server.event(charge), server.event({ ...charge, resent: true }), server.event(events.invoice('update', 'SUB_one', reference, START))]);
    expect(outcomes.filter(({ outcome }) => outcome === 'licence created')).toHaveLength(1);
    expect(outcomes.every(({ status }) => status === 200)).toBe(true);
    expect(server.db.raw.prepare('SELECT paid_until FROM licences').all()).toEqual([{ paid_until: addMonth(START) }]);
  });

  it('renews by invoice and by charge, once, whichever comes first', async () => {
    for (const order of ['invoice first', 'charge first']) {
      const server = createServer();
      const { key } = await server.buy();
      await server.event(events.subscription('create', 'SUB_one'));
      server.clock.now = addMonth(START) + 3_600_000;
      const both = [events.invoice('update', 'SUB_one', 'renewal', server.clock.now), events.charge('renewal', server.clock.now)];
      if (order === 'charge first') both.reverse();
      expect((await server.event(both[0]!)).outcome).toBe('renewed');
      expect((await server.event(both[1]!)).outcome).toBe('already counted');
      expect(await until(server, key!)).toBe(addMonth(server.clock.now));
    }
  });

  it('counts two different payments that arrive together', async () => {
    const server = createServer();
    const { key } = await server.buy();
    await server.event(events.subscription('create', 'SUB_one'));
    await Promise.all([server.event(events.charge('second', START)), server.event(events.charge('third', START))]);
    expect(await until(server, key!)).toBe(addMonth(addMonth(addMonth(START))));
  });

  it('links the subscription when it is reported before the payment', async () => {
    const server = createServer();
    await server.event(events.subscription('create', 'SUB_early'));
    const { key } = await server.buy();
    expect(await server.status(key!)).toMatchObject({ renews: true, canManage: true });
    expect(await server.read(server.post('/v1/manage', '', { authorization: `Bearer ${key}` }))).toEqual({ url: 'https://paystack.com/manage/SUB_early' });
  });

  it('keeps two licences of one customer apart', async () => {
    const server = createServer();
    const first = await server.buy();
    await server.event(events.subscription('create', 'SUB_one'));
    const second = await server.buy();
    await server.event(events.subscription('create', 'SUB_two'));
    expect((await server.event(events.charge('renewal', server.clock.now))).outcome).toBe('waiting for invoice');
    expect((await server.event(events.invoice('update', 'SUB_two', 'renewal', server.clock.now))).outcome).toBe('renewed');
    expect(await until(server, first.key!)).toBe(addMonth(START));
    expect(await until(server, second.key!)).toBe(addMonth(addMonth(START)));
  });

  it('opens a new month of AI with a renewal, and none in the days of grace', async () => {
    const server = createServer();
    const { key } = await server.buy();
    await server.event(events.subscription('create', 'SUB_one'));
    server.db.raw.exec(`INSERT INTO spend SELECT 'licence:' || id, period_start || '+0', 1000000000, 1, 0 FROM licences`);
    expect((await server.status(key!)).ai.problem).toContain('allowance for this month is used up');
    server.clock.now = addMonth(START) + DAY;
    await server.event(events.invoice('payment_failed', 'SUB_one', null, server.clock.now));
    expect(await server.status(key!)).toMatchObject({ state: 'grace', renews: false, ai: { on: false } });
    expect(await server.read(server.send('/owner/summary', { headers: OWNER }))).toMatchObject({ failedRenewals: [{ code: 'SUB_one' }] });
    await server.event(events.invoice('update', 'SUB_one', 'renewal', server.clock.now));
    expect(await server.status(key!)).toMatchObject({ state: 'active', renews: true, ai: { on: true }, usage: { month: { used: 0 } } });
  });

  it('keeps a cancelled plan until the paid time is over', async () => {
    const server = createServer();
    const { key } = await server.buy();
    await server.event(events.subscription('create', 'SUB_one'));
    await server.event(events.subscription('not_renew', 'SUB_one'));
    expect(await server.status(key!)).toMatchObject({ state: 'active', renews: false, ai: { on: true } });
    server.clock.now = addMonth(START) + 4 * DAY;
    await server.event(events.subscription('disable', 'SUB_one'));
    expect(await server.status(key!)).toMatchObject({ state: 'ended', canManage: false, ai: { on: false } });
    const again = await server.buy('CUS_one', key!);
    expect(again.html).toContain('Your plan is renewed');
    expect(await server.status(key!)).toMatchObject({ state: 'active' });
  });

  it('ends a licence after a refund, once, also when the refund comes first', async () => {
    const server = createServer();
    const { key, reference, cookie } = await server.buy();
    expect((await server.event(events.refund(reference, 100))).outcome).toBe('review');
    expect((await server.status(key!)).state).toBe('active');
    expect((await server.event(events.refund(reference))).outcome).toBe('refunded');
    expect((await server.event({ ...events.refund(reference), resent: true })).outcome).toBe('already counted');
    expect((await server.status(key!)).state).toBe('ended');
    expect(await (await server.send(`/paid?reference=${reference}`, { headers: { cookie } })).text()).not.toContain(key!);
    await server.post('/buy', 'email=ada%40example.test');
    const early = String(server.paystack.started.at(-1)!.reference);
    expect((await server.event(events.refund(early))).outcome).toBe('refunded');
    expect((await server.event(events.charge(early, START))).outcome).toBe('already counted');
  });

  it('takes back only the refunded month', async () => {
    const server = createServer();
    const { key } = await server.buy();
    await server.event(events.charge('second', START));
    await server.event(events.refund('second'));
    expect(await until(server, key!)).toBe(addMonth(START));
  });

  it('gives nothing for too little money, another currency, another product or a live event', async () => {
    const server = createServer();
    await server.post('/buy', 'email=ada%40example.test');
    const reference = String(server.paystack.started[0]!.reference);
    expect((await server.event(events.charge(reference, START, { amount: 100 }))).outcome).toBe('review');
    expect((await server.event(events.charge(reference, START, { currency: 'GHS' }))).outcome).toBe('review');
    expect((await server.event(events.charge(reference, START, { domain: 'live' }))).outcome).toBe('ignored');
    expect((await server.event(events.charge('elsewhere', START, { plan: {} }))).outcome).toBe('ignored');
    expect(server.db.raw.prepare('SELECT COUNT(*) AS n FROM licences').get()).toEqual({ n: 0 });
    expect(await server.read(server.send('/owner/summary', { headers: OWNER }))).toMatchObject({ paymentsToLookAt: [{ reference }, { reference }] });
  });
});

it('adds a month without skipping short ones', () => {
  expect(new Date(addMonth(Date.UTC(2027, 0, 31, 9))).toISOString()).toBe('2027-02-28T09:00:00.000Z');
  expect(new Date(addMonth(Date.UTC(2026, 11, 25))).toISOString()).toBe('2027-01-25T00:00:00.000Z');
});
