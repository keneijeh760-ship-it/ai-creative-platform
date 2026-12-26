import type { z } from 'zod';
import { type Config, GRACE_MS } from './config';
import { sha256 } from './crypto';
import type { Database, Statement } from './db';
import { addMonth, insertLicence, type Licence } from './licences';
import { ChargeData, DisputeData, Envelope, InvoiceData, RefundData, SubscriptionData } from './paystack';

/** `review` means a person has to look. The owner's summary lists these. */
export type Outcome = 'licence created' | 'renewed' | 'credits added' | 'already counted' | 'noted' | 'refunded' | 'ignored' | 'waiting for invoice' | 'review';

interface Checkout {
  reference: string;
  email: string;
  amount: number;
  currency: string;
  licence_id: string | null;
  credit_nano: number | null;
}
interface Payment {
  reference: string;
  licence_id: string | null;
  amount: number;
  granted_ms: number;
  credit_nano: number;
  refunded_at: number | null;
}
interface Paid {
  reference: string;
  amount: number;
  currency: string;
  paidAt: number;
  customerCode: string | null;
}
interface Plan {
  outcome: Outcome;
  reference: string | null;
  steps: Statement[];
  /** Set when the steps change nothing if another payment got in between. True only after they took effect. */
  guard?: string;
}

/** A renewal a few days early still starts a new month of AI. */
const EARLY_MS = 3 * 86_400_000;

function renewal(licence: Licence, paidAt: number): { until: number; start: number; granted: number } {
  const from = Math.max(licence.paid_until, paidAt);
  const until = addMonth(from);
  return { until, granted: until - from, start: licence.paid_until - paidAt > EARLY_MS ? licence.period_start : paidAt };
}

class Events {
  constructor(
    private readonly db: Database,
    private readonly config: Config,
    private readonly now: number,
  ) {}

  private one<T>(sql: string, ...values: (string | number | null)[]): Promise<T | null> {
    return this.db.prepare(sql).bind(...values).first<T>();
  }

  private payment(paid: Paid, licenceId: string | null, granted: number, over: { refundedAt?: number; creditNano?: number } = {}): Statement {
    return this.db
      .prepare('INSERT INTO payments (reference, licence_id, amount, currency, granted_ms, paid_at, refunded_at, credit_nano) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(paid.reference, licenceId, paid.amount, paid.currency, granted, paid.paidAt, over.refundedAt ?? null, over.creditNano ?? 0);
  }

  private async extend(paid: Paid, licenceId: string): Promise<Plan> {
    const licence = await this.one<Licence>('SELECT * FROM licences WHERE id = ?', licenceId);
    if (!licence) return { outcome: 'review', reference: paid.reference, steps: [] };
    const { until, start, granted } = renewal(licence, paid.paidAt);
    return {
      outcome: 'renewed',
      reference: paid.reference,
      guard: 'EXISTS (SELECT 1 FROM payments WHERE reference = ?)',
      steps: [
        this.db
          .prepare('INSERT INTO payments (reference, licence_id, amount, currency, granted_ms, paid_at) SELECT ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM licences WHERE id = ? AND paid_until = ?)')
          .bind(paid.reference, licence.id, paid.amount, paid.currency, granted, paid.paidAt, licence.id, licence.paid_until),
        this.db
          .prepare('UPDATE licences SET paid_until = ?, period_start = ?, customer_code = COALESCE(?, customer_code) WHERE id = ? AND paid_until = ?')
          .bind(until, start, paid.customerCode, licence.id, licence.paid_until),
        this.db.prepare("UPDATE subscriptions SET status = 'active', updated_at = ? WHERE licence_id = ? AND status = 'payment failed'").bind(this.now, licence.id),
        ...this.linkSubscription(licence.id, paid.customerCode),
      ],
    };
  }

  private linkSubscription(licenceId: string, customerCode: string | null): Statement[] {
    return customerCode ? [this.db.prepare('UPDATE subscriptions SET licence_id = ? WHERE customer_code = ? AND licence_id IS NULL').bind(licenceId, customerCode)] : [];
  }

  /** A payment that began on our own page. */
  private async purchase(paid: Paid, checkout: Checkout): Promise<Plan> {
    if (paid.currency !== checkout.currency || paid.amount < checkout.amount) return { outcome: 'review', reference: paid.reference, steps: [] };
    if (checkout.credit_nano) return { outcome: 'credits added', reference: paid.reference, steps: [this.payment(paid, checkout.licence_id, 0, { creditNano: checkout.credit_nano })] };
    if (checkout.licence_id) return this.extend(paid, checkout.licence_id);
    const id = crypto.randomUUID();
    const until = addMonth(paid.paidAt);
    const { statement } = await insertLicence(this.db, this.config, { id, email: checkout.email, source: 'paystack', customerCode: paid.customerCode, from: paid.paidAt, until, now: this.now });
    return {
      outcome: 'licence created',
      reference: paid.reference,
      steps: [
        // First, so a second copy of this event fails here and nothing else is written.
        this.payment(paid, id, until - paid.paidAt),
        statement,
        ...this.linkSubscription(id, paid.customerCode),
        this.db.prepare("INSERT INTO mails (id, licence_id, state, created_at) VALUES (?, ?, 'waiting', ?)").bind(crypto.randomUUID(), id, this.now),
      ],
    };
  }

  private async paid(paid: Paid, subscription: string | null, isOurPlan: boolean): Promise<Plan> {
    const { reference } = paid;
    if (await this.one('SELECT 1 FROM payments WHERE reference = ?', reference)) return { outcome: 'already counted', reference, steps: [] };
    const checkout = await this.one<Checkout>('SELECT * FROM checkouts WHERE reference = ?', reference);
    if (checkout) return this.purchase(paid, checkout);
    if (subscription) {
      const known = await this.one<{ licence_id: string | null }>('SELECT licence_id FROM subscriptions WHERE code = ?', subscription);
      return known?.licence_id ? this.extend(paid, known.licence_id) : { outcome: 'review', reference, steps: [] };
    }
    if (!isOurPlan) return { outcome: 'ignored', reference, steps: [] };
    // A renewal names the customer but not the subscription. With two licences only the invoice can tell which one.
    const { results } = await this.db.prepare('SELECT id FROM licences WHERE customer_code = ? LIMIT 2').bind(paid.customerCode).all<{ id: string }>();
    return results.length === 1 ? this.extend(paid, results[0]!.id) : { outcome: 'waiting for invoice', reference, steps: [] };
  }

  private async subscription(type: string, data: z.infer<typeof SubscriptionData>): Promise<Plan> {
    const customerCode = data.customer?.customer_code ?? null;
    const status = type === 'subscription.disable' ? 'ended' : data.status;
    // The first payment and this event can arrive in either order. The other half of the link is in linkSubscription.
    const licence = await this.one<{ id: string }>(
      `SELECT id FROM licences WHERE customer_code = ? AND NOT EXISTS (SELECT 1 FROM subscriptions WHERE licence_id = licences.id AND status = 'active') ORDER BY created_at DESC LIMIT 1`,
      customerCode,
    );
    return {
      outcome: 'noted',
      reference: data.subscription_code,
      steps: [
        this.db
          .prepare(
            `INSERT INTO subscriptions (code, customer_code, licence_id, status, updated_at) VALUES (?, ?, ?, ?, ?)
             ON CONFLICT (code) DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at, licence_id = COALESCE(licence_id, excluded.licence_id)`,
          )
          .bind(data.subscription_code, customerCode, type === 'subscription.create' ? (licence?.id ?? null) : null, status, this.now),
      ],
    };
  }

  private async refund(data: z.infer<typeof RefundData>): Promise<Plan> {
    const reference = data.transaction_reference;
    const payment = await this.one<Payment>('SELECT * FROM payments WHERE reference = ?', reference);
    if (!payment) {
      const ours = await this.one<Checkout>('SELECT * FROM checkouts WHERE reference = ?', reference);
      // The payment itself has not arrived yet. This row makes sure it will not count when it does.
      const steps = ours ? [this.payment({ reference, amount: ours.amount, currency: ours.currency, paidAt: this.now, customerCode: null }, null, 0, { refundedAt: this.now })] : [];
      return { outcome: ours ? 'refunded' : 'review', reference, steps };
    }
    if (payment.refunded_at !== null) return { outcome: 'already counted', reference, steps: [] };
    if (data.amount < payment.amount || !payment.licence_id) return { outcome: 'review', reference, steps: [] };
    if (payment.credit_nano > 0) {
      return { outcome: 'refunded', reference, steps: [this.db.prepare('UPDATE payments SET refunded_at = ? WHERE reference = ? AND refunded_at IS NULL').bind(this.now, reference)] };
    }
    const licence = (await this.one<Licence>('SELECT * FROM licences WHERE id = ?', payment.licence_id))!;
    const left = licence.paid_until - payment.granted_ms;
    // Money that was given back leaves no days of grace.
    const until = left > this.now ? left : Math.min(licence.paid_until, this.now - GRACE_MS);
    return {
      outcome: 'refunded',
      reference,
      guard: 'EXISTS (SELECT 1 FROM payments WHERE reference = ? AND refunded_at IS NOT NULL)',
      steps: [
        this.db
          .prepare('UPDATE payments SET refunded_at = ? WHERE reference = ? AND refunded_at IS NULL AND EXISTS (SELECT 1 FROM licences WHERE id = ? AND paid_until = ?)')
          .bind(this.now, reference, licence.id, licence.paid_until),
        this.db.prepare('UPDATE licences SET paid_until = ? WHERE id = ? AND paid_until = ?').bind(until, licence.id, licence.paid_until),
      ],
    };
  }

  async plan(type: string, data: unknown): Promise<Plan> {
    const review: Plan = { outcome: 'review', reference: null, steps: [] };
    switch (type) {
      case 'charge.success': {
        const { success, data: charge } = ChargeData.safeParse(data);
        if (!success || charge.status !== 'success') return review;
        const paid = { reference: charge.reference, amount: charge.amount, currency: charge.currency, paidAt: charge.paid_at, customerCode: charge.customer?.customer_code ?? null };
        return this.paid(paid, null, Boolean(this.config.sale) && charge.plan?.plan_code === this.config.sale!.plan);
      }
      case 'invoice.update':
      case 'invoice.payment_failed': {
        const { success, data: invoice } = InvoiceData.safeParse(data);
        if (!success) return review;
        const subscription = invoice.subscription.subscription_code;
        const { reference, amount, currency } = invoice.transaction ?? {};
        if (type === 'invoice.update' && invoice.paid && reference && amount && currency) {
          return this.paid({ reference, amount, currency, paidAt: invoice.paid_at ?? this.now, customerCode: invoice.customer?.customer_code ?? null }, subscription, true);
        }
        if (type === 'invoice.update') return { outcome: 'noted', reference: subscription, steps: [] };
        // Paystack tries again. The licence goes on until the paid time and the days of grace are over.
        return { outcome: 'noted', reference: subscription, steps: [this.db.prepare("UPDATE subscriptions SET status = 'payment failed', updated_at = ? WHERE code = ?").bind(this.now, subscription)] };
      }
      case 'subscription.create':
      case 'subscription.not_renew':
      case 'subscription.disable': {
        const parsed = SubscriptionData.safeParse(data);
        return parsed.success ? this.subscription(type, parsed.data) : review;
      }
      case 'refund.processed': {
        const parsed = RefundData.safeParse(data);
        return parsed.success ? this.refund(parsed.data) : review;
      }
      case 'charge.dispute.create':
        return { ...review, reference: DisputeData.safeParse(data).data?.transaction?.reference ?? null };
      default:
        return { outcome: 'ignored', reference: null, steps: [] };
    }
  }
}

/** The signature was checked before this. Each event takes effect once, however often and in whatever order it arrives. */
export async function applyEvent(db: Database, config: Config, body: Uint8Array<ArrayBuffer>, now: number): Promise<Outcome> {
  const id = await sha256(body);
  let parsed: z.infer<typeof Envelope>;
  try {
    parsed = Envelope.parse(JSON.parse(new TextDecoder().decode(body)));
  } catch {
    return 'ignored';
  }
  const { event: type, data } = parsed;
  if (data.domain !== undefined && data.domain !== 'test') return 'ignored';
  const events = new Events(db, config, now);
  for (let attempt = 0; ; attempt++) {
    if (await db.prepare('SELECT 1 FROM webhook_events WHERE id = ?').bind(id).first()) return 'already counted';
    const plan = await events.plan(type, data);
    try {
      const results = await db.batch([
        ...plan.steps,
        db
          .prepare(`INSERT INTO webhook_events (id, type, reference, outcome, received_at) SELECT ?, ?, ?, ?, ? WHERE ${plan.guard ?? '1'}`)
          .bind(id, type, plan.reference, plan.outcome, now, ...(plan.guard ? [plan.reference] : [])),
      ]);
      if (results.at(-1)!.meta.changes > 0) return plan.outcome;
    } catch (error) {
      // Another copy of the same payment was written in the meantime. The next round sees it.
      if (attempt >= 3) throw error;
      continue;
    }
    if (attempt >= 3) throw new Error('The licence kept changing');
  }
}
