import { BUDGET_PERIOD_MS, type Config, GRACE_MS } from './config';
import { hashKey, licenceKey, normaliseKey } from './crypto';
import type { Database, Statement } from './db';
import { bearer, Refusal } from './http';

export interface Licence {
  id: string;
  email: string;
  key_version: number;
  disabled: number;
  source: 'paystack' | 'owner';
  customer_code: string | null;
  period_start: number;
  paid_until: number;
}
export type LicenceState = 'active' | 'grace' | 'ended' | 'off';

export function licenceState(licence: Pick<Licence, 'disabled' | 'paid_until'>, now: number): LicenceState {
  if (licence.disabled) return 'off';
  if (now < licence.paid_until) return 'active';
  return now < licence.paid_until + GRACE_MS ? 'grace' : 'ended';
}

/** Each payment opens one month of AI. The days of grace after it use what is left and open nothing new. */
export function budgetPeriod(licence: Pick<Licence, 'id' | 'period_start' | 'paid_until'>, now: number): { scope: string; period: string; endsAt: number } {
  const at = Math.min(now, licence.paid_until - 1);
  const index = Math.max(0, Math.floor((at - licence.period_start) / BUDGET_PERIOD_MS));
  return { scope: `licence:${licence.id}`, period: `${licence.period_start}+${index}`, endsAt: Math.min(licence.paid_until, licence.period_start + (index + 1) * BUDGET_PERIOD_MS) };
}

/** The same day next month, or the last day when next month is shorter. */
export function addMonth(from: number): number {
  const date = new Date(from);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + 1);
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, last));
  return date.getTime();
}

export async function findByKey(db: Database, key: string): Promise<Licence | null> {
  const plain = normaliseKey(key);
  return plain ? db.prepare('SELECT * FROM licences WHERE key_hash = ?').bind(await hashKey(plain)).first<Licence>() : null;
}

export async function requireLicence(db: Database, request: Request): Promise<{ licence: Licence; key: string }> {
  const given = bearer(request);
  if (!given) throw new Refusal('licence_missing', 'A licence key is needed for AI.');
  const licence = await findByKey(db, given);
  if (!licence) throw new Refusal('licence_unknown', 'This licence key is not known. Check it for typing mistakes.');
  return { licence, key: normaliseKey(given)! };
}

export async function insertLicence(
  db: Database,
  config: Config,
  values: { id: string; email: string; source: Licence['source']; customerCode: string | null; from: number; until: number; now: number },
): Promise<{ statement: Statement; key: string }> {
  const key = await licenceKey(config.licenceSecret, values.id, 1);
  const statement = db
    .prepare('INSERT INTO licences (id, email, key_hash, source, customer_code, period_start, paid_until, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(values.id, values.email, await hashKey(normaliseKey(key)!), values.source, values.customerCode, values.from, values.until, values.now);
  return { statement, key };
}

export const isEmail = (value: string): boolean => value.length <= 200 && /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/.test(value);
