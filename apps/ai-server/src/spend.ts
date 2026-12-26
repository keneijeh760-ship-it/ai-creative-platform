import type { Config } from './config';
import type { Database } from './db';
import { Refusal } from './http';
import { budgetPeriod, type Licence } from './licences';

export interface Scope {
  scope: string;
  period: string;
}
interface Limit extends Scope {
  maxNano: number | null;
  maxCalls: number | null;
  refuse(): Refusal;
}

const MINUTE = 60_000;
const day = (now: number) => new Date(now).toISOString().slice(0, 10);
const plainDate = (time: number) => new Date(time).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const STILL = 'Editing and export still work.';

export function limitsFor(config: Config, licence: Licence, now: number): Limit[] {
  const { limits } = config;
  const month = budgetPeriod(licence, now);
  const mine = `licence:${licence.id}`;
  return [
    { scope: mine, period: `minute ${Math.floor(now / MINUTE)}`, maxNano: null, maxCalls: limits.userCallsPerMinute, refuse: () => new Refusal('too_fast', 'That is a lot of AI requests in one minute. Wait a moment.', { retryable: true, retryAfterMs: MINUTE - (now % MINUTE) }) },
    {
      scope: mine, period: month.period, maxNano: limits.userMonth, maxCalls: null,
      refuse: () => new Refusal('month_used', `Your AI allowance for this month is used up, or too little is left for this step. ${month.endsAt >= licence.paid_until ? `It starts again when your plan renews, around ${plainDate(licence.paid_until)}` : `It starts again on ${plainDate(month.endsAt)}`}. ${STILL}`),
    },
    { scope: mine, period: day(now), maxNano: limits.userDay, maxCalls: null, refuse: () => new Refusal('day_used', `Your AI allowance for today is used up, or too little is left for this step. It starts again at midnight UTC. ${STILL}`) },
    { scope: 'service', period: day(now), maxNano: limits.serviceDay, maxCalls: null, refuse: () => new Refusal('service_used', `AI has reached the daily limit for all users together. It starts again at midnight UTC. ${STILL}`) },
    { scope: 'service', period: day(now).slice(0, 7), maxNano: limits.serviceMonth, maxCalls: null, refuse: () => new Refusal('service_used', `AI has reached the monthly limit for all users together. ${STILL}`) },
  ];
}

/** Bought credits are counted here, whatever the month. */
export const creditScope = (licenceId: string): Scope => ({ scope: `licence:${licenceId}`, period: 'credits' });

export async function boughtCredits(db: Database, licenceId: string): Promise<number> {
  const row = await db.prepare('SELECT COALESCE(SUM(credit_nano), 0) AS nano FROM payments WHERE licence_id = ? AND refunded_at IS NULL').bind(licenceId).first<{ nano: number }>();
  return row!.nano;
}

export async function readSpend(db: Database, scopes: readonly Scope[]): Promise<{ nano: number; calls: number }[]> {
  const { results } = await db
    .prepare(`SELECT scope, period, nano, calls FROM spend WHERE (scope, period) IN (VALUES ${scopes.map(() => '(?, ?)').join(', ')})`)
    .bind(...scopes.flatMap(({ scope, period }) => [scope, period]))
    .all<{ scope: string; period: string; nano: number; calls: number }>();
  return scopes.map((wanted) => results.find((row) => row.scope === wanted.scope && row.period === wanted.period) ?? { nano: 0, calls: 0 });
}

/**
 * Checks every limit and takes the highest possible cost in one database transaction, so two requests that arrive
 * together cannot both take the last of the money. Returns false when the call id was used before.
 */
export async function reserve(db: Database, limits: readonly Limit[], call: { id: string; licenceId: string; model: string; nano: number; requestHash: string; now: number }): Promise<boolean> {
  const nonce = crypto.randomUUID();
  const { id, licenceId, model, nano, requestHash, now } = call;
  const fits = limits.map(({ maxNano }) =>
    maxNano === null
      ? 'COALESCE((SELECT calls FROM spend WHERE scope = ? AND period = ?), 0) < ?'
      : 'COALESCE((SELECT nano FROM spend WHERE scope = ? AND period = ?), 0) + ? <= ?',
  );
  const scopes = JSON.stringify(limits.map(({ scope, period }) => ({ scope, period })));
  const [taken] = await db.batch([
    db
      .prepare(
        `INSERT INTO calls (id, nonce, licence_id, model, state, nano, scopes, request_hash, created_at)
         SELECT ?, ?, ?, ?, 'reserved', ?, ?, ?, ? WHERE ${fits.join(' AND ')} ON CONFLICT (id) DO NOTHING`,
      )
      .bind(id, nonce, licenceId, model, nano, scopes, requestHash, now, ...limits.flatMap(({ scope, period, maxNano, maxCalls }) => (maxNano === null ? [scope, period, maxCalls] : [scope, period, nano, maxNano]))),
    db
      .prepare(
        `INSERT INTO spend (scope, period, nano, calls, updated_at)
         SELECT column1, column2, ?, 1, ? FROM (VALUES ${limits.map(() => '(?, ?)').join(', ')}) WHERE EXISTS (SELECT 1 FROM calls WHERE id = ? AND nonce = ?)
         ON CONFLICT (scope, period) DO UPDATE SET nano = nano + excluded.nano, calls = calls + 1, updated_at = excluded.updated_at`,
      )
      .bind(nano, now, ...limits.flatMap(({ scope, period }) => [scope, period]), id, nonce),
  ]);
  if (taken!.meta.changes > 0) return true;
  if (await db.prepare('SELECT 1 FROM calls WHERE id = ?').bind(id).first()) return false;
  const used = await readSpend(db, limits);
  const full = limits.find(({ maxNano, maxCalls }, i) => (maxNano === null ? used[i]!.calls >= maxCalls! : used[i]!.nano + nano > maxNano));
  // Room can appear between the two steps when another call settles. Trying again is then right.
  throw full?.refuse() ?? new Refusal('too_fast', 'The AI server is busy. Try again.', { retryable: true, retryAfterMs: 1_000 });
}

/** The allowance of the plan pays first. When it is full, bought credits pay for the whole call. */
export async function reserveForLicence(db: Database, config: Config, licence: Licence, call: Omit<Parameters<typeof reserve>[2], 'licenceId'>): Promise<boolean> {
  const limits = limitsFor(config, licence, call.now);
  const details = { ...call, licenceId: licence.id };
  try {
    return await reserve(db, limits, details);
  } catch (error) {
    if (!(error instanceof Refusal) || (error.error.code !== 'month_used' && error.error.code !== 'day_used')) throw error;
    const maxNano = await boughtCredits(db, licence.id);
    if (maxNano === 0) throw error;
    const [minute, , , ...service] = limits;
    return reserve(db, [minute!, { ...creditScope(licence.id), maxNano, maxCalls: null, refuse: () => error }, ...service], details);
  }
}

/** Replaces the reserved amount with the real one, once. Without this step the full reservation stays counted. */
export async function settle(db: Database, id: string, result: { nano: number; inputTokens: number | null; outputTokens: number | null; reply: string | null }): Promise<void> {
  const call = await db.prepare('SELECT scopes FROM calls WHERE id = ?').bind(id).first<{ scopes: string }>();
  const scopes = JSON.parse(call!.scopes) as Scope[];
  await db.batch([
    db
      .prepare(
        `UPDATE spend SET nano = nano + ? - (SELECT nano FROM calls WHERE id = ?)
         WHERE (scope, period) IN (VALUES ${scopes.map(() => '(?, ?)').join(', ')}) AND EXISTS (SELECT 1 FROM calls WHERE id = ? AND state = 'reserved')`,
      )
      .bind(result.nano, id, ...scopes.flatMap(({ scope, period }) => [scope, period]), id),
    db
      .prepare(`UPDATE calls SET state = 'settled', nano = ?, input_tokens = ?, output_tokens = ?, reply = ? WHERE id = ? AND state = 'reserved'`)
      .bind(result.nano, result.inputTokens, result.outputTokens, result.reply, id),
  ]);
}

/** Counts one try and says whether it is still within the limit. */
export async function countTry(db: Database, scope: string, period: string, max: number, now: number): Promise<boolean> {
  const { meta } = await db
    .prepare('INSERT INTO spend (scope, period, nano, calls, updated_at) VALUES (?, ?, 0, 1, ?) ON CONFLICT (scope, period) DO UPDATE SET calls = calls + 1, updated_at = excluded.updated_at WHERE calls < ?')
    .bind(scope, period, now, max)
    .run();
  return meta.changes > 0;
}
