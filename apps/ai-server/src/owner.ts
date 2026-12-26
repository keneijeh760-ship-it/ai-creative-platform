import { NANO_PER_USD } from '@acp/agent-runtime';
import { z } from 'zod';
import { type Config, GRACE_MS } from './config';
import { hashKey, licenceKey, normaliseKey, sameSecret } from './crypto';
import type { Database } from './db';
import { aiSwitchedOn } from './generate';
import { bearer, json, parseJson, readBody } from './http';
import { insertLicence, isEmail, type Licence } from './licences';
import { readSpend } from './spend';

const usd = (nano: number): number => Math.round((nano / NANO_PER_USD) * 1e6) / 1e6;

async function summary(db: Database, config: Config, now: number): Promise<Response> {
  const today = new Date(now).toISOString().slice(0, 10);
  const service = [today, today.slice(0, 7)].map((period) => ({ scope: 'service', period }));
  const [[day, month], people, top, events, mails, failed] = await Promise.all([
    readSpend(db, service),
    db
      .prepare('SELECT COUNT(*) AS total, SUM(disabled) AS off, SUM(disabled = 0 AND paid_until > ?) AS active, SUM(disabled = 0 AND paid_until <= ? AND paid_until > ?) AS grace FROM licences')
      .bind(now, now, now - GRACE_MS)
      .first<Record<string, number | null>>(),
    db
      .prepare("SELECT licence_id, SUM(nano) AS nano, COUNT(*) AS calls FROM calls WHERE created_at > ? GROUP BY licence_id ORDER BY nano DESC LIMIT 10")
      .bind(now - 7 * 86_400_000)
      .all<{ licence_id: string; nano: number; calls: number }>(),
    db.prepare("SELECT type, reference, received_at FROM webhook_events WHERE outcome = 'review' ORDER BY received_at DESC LIMIT 20").all<{ type: string; reference: string | null; received_at: number }>(),
    db.prepare("SELECT licence_id, attempts FROM mails WHERE state = 'waiting' LIMIT 20").all<{ licence_id: string; attempts: number }>(),
    db.prepare("SELECT code, licence_id FROM subscriptions WHERE status = 'payment failed' LIMIT 20").all<{ code: string; licence_id: string | null }>(),
  ]);
  return json({
    ai: { on: await aiSwitchedOn(db, config), allowedBySettings: config.aiEnabled, hasProviderKey: Boolean(config.providerKey) },
    spending: { today: usd(day!.nano), todayLimit: usd(config.limits.serviceDay), month: usd(month!.nano), monthLimit: usd(config.limits.serviceMonth), callsToday: day!.calls },
    licences: { total: people?.total ?? 0, active: people?.active ?? 0, inGrace: people?.grace ?? 0, switchedOff: people?.off ?? 0 },
    mostUsedIn7Days: top.results.map((row) => ({ licence: row.licence_id, usd: usd(row.nano), calls: row.calls })),
    paymentsToLookAt: events.results.map((row) => ({ type: row.type, reference: row.reference, at: new Date(row.received_at).toISOString() })),
    failedRenewals: failed.results,
    keysNotSent: mails.results,
    sale: config.sale ? { open: true, amount: config.sale.amount, currency: config.sale.currency, test: true } : { open: false },
  });
}

const Switch = z.strictObject({ on: z.boolean() });
const Create = z.strictObject({ email: z.string().refine(isEmail), days: z.number().int().min(1).max(366) });
const Change = z.strictObject({ action: z.enum(['switch-off', 'switch-on', 'replace-key', 'show-key', 'send-key']) });

/** Answers only to the owner's token. Anyone else sees a page that does not exist. */
export async function owner(request: Request, path: string, options: { db: Database; config: Config; now: number }): Promise<Response> {
  const { db, config, now } = options;
  const missing = () => json({ error: 'Not found' }, 404);
  if (!(await sameSecret(config.ownerToken, bearer(request)))) return missing();
  if (request.method === 'GET' && path === '/owner/summary') return summary(db, config, now);
  if (request.method !== 'POST') return missing();
  const wrong = () => json({ error: 'The request is not valid.' }, 400);
  const body = parseJson(await readBody(request, 4_000));
  if (path === '/owner/ai') {
    const { success, data } = Switch.safeParse(body);
    if (!success) return wrong();
    await db.prepare("INSERT INTO settings (name, value) VALUES ('ai', ?) ON CONFLICT (name) DO UPDATE SET value = excluded.value").bind(data.on ? 'on' : 'off').run();
    return json({ on: await aiSwitchedOn(db, config) });
  }
  if (path === '/owner/licences') {
    const { success, data } = Create.safeParse(body);
    if (!success) return wrong();
    const id = crypto.randomUUID();
    const { statement, key } = await insertLicence(db, config, { id, email: data.email.toLowerCase(), source: 'owner', customerCode: null, from: now, until: now + data.days * 86_400_000, now });
    await statement.run();
    return json({ licence: id, key });
  }
  const id = /^\/owner\/licences\/([0-9a-f-]{36})$/.exec(path)?.[1];
  const licence = id ? await db.prepare('SELECT * FROM licences WHERE id = ?').bind(id).first<Licence>() : null;
  if (!licence) return missing();
  const { success, data } = Change.safeParse(body);
  if (!success) return wrong();
  switch (data.action) {
    case 'switch-off':
    case 'switch-on':
      await db.prepare('UPDATE licences SET disabled = ? WHERE id = ?').bind(data.action === 'switch-off' ? 1 : 0, licence.id).run();
      return json({ licence: licence.id, on: data.action === 'switch-on' });
    case 'replace-key': {
      const version = licence.key_version + 1;
      const key = await licenceKey(config.licenceSecret, licence.id, version);
      await db.prepare('UPDATE licences SET key_version = ?, key_hash = ? WHERE id = ? AND key_version = ?').bind(version, await hashKey(normaliseKey(key)!), licence.id, licence.key_version).run();
      return json({ licence: licence.id, key });
    }
    case 'show-key':
      return json({ licence: licence.id, key: await licenceKey(config.licenceSecret, licence.id, licence.key_version) });
    case 'send-key':
      await db.prepare("INSERT INTO mails (id, licence_id, state, created_at) VALUES (?, ?, 'waiting', ?)").bind(crypto.randomUUID(), licence.id, now).run();
      return json({ licence: licence.id, mail: config.mail ? 'waiting' : 'no mail account is set up' });
  }
}
