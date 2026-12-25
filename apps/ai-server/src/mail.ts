import type { Config } from './config';
import { licenceKey } from './crypto';
import type { Database } from './db';

const MAX_ATTEMPTS = 8;

/** Sends the keys that are still waiting. Without a mail account they stay in the list, and the owner sees that. */
export async function sendWaitingMails(db: Database, config: Config, fetcher: typeof fetch): Promise<void> {
  const { mail } = config;
  if (!mail) return;
  const { results } = await db
    .prepare("SELECT mails.id, email, licence_id, key_version FROM mails JOIN licences ON licences.id = licence_id WHERE state = 'waiting' AND attempts < ? ORDER BY mails.created_at LIMIT 10")
    .bind(MAX_ATTEMPTS)
    .all<{ id: string; email: string; licence_id: string; key_version: number }>();
  for (const row of results) {
    const key = await licenceKey(config.licenceSecret, row.licence_id, row.key_version);
    let sent = false;
    try {
      const response = await fetcher('https://api.resend.com/emails', {
        method: 'POST',
        signal: AbortSignal.timeout(10_000),
        headers: { authorization: `Bearer ${mail.key}`, 'content-type': 'application/json', 'idempotency-key': row.id },
        body: JSON.stringify({
          from: mail.from,
          to: [row.email],
          subject: 'Your Creative Studio licence key',
          text: `Your licence key is:\n\n${key}\n\nOpen Creative Studio, choose "AI and licence" on the start page and paste the key.\n\nKeep this message. Anyone who has the key can use your AI allowance. If AI is ever off or used up, your projects, editing and export keep working.\n`,
        }),
      });
      sent = response.ok;
      if (!sent) console.error('A licence mail was refused', response.status);
    } catch (error) {
      console.error('A licence mail could not be sent', error instanceof Error ? error.name : 'unknown');
    }
    await db.prepare('UPDATE mails SET state = ?, attempts = attempts + 1 WHERE id = ?').bind(sent ? 'sent' : 'waiting', row.id).run();
  }
}
