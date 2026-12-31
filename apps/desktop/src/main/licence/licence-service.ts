import type { AiUnavailableError, LicenceStatus, ReachedLimit, ServerError } from '@acp/agent-runtime';
import type { LicenceView } from '@acp/ui';
import type { LicenceFile, SavedLicence } from './licence-file';

const DAY = 86_400_000;
/** How long the last answer of the server is trusted without a connection. */
export const OFFLINE_GRACE_MS = 14 * DAY;
/** The server's own days of grace after the paid time. */
const PAID_GRACE_MS = 3 * DAY;

export interface LicenceServiceOptions {
  file: LicenceFile;
  /** Null when this build has no AI server. */
  serverUrl: string | null;
  fetch?: typeof fetch;
  now?: () => number;
  openExternal(url: string): Promise<void>;
}

/** What the last answer means today. With no connection the paid time still runs out, but nothing is taken away early. */
export function stateNow(status: LicenceStatus | null, checkedAt: number | null, now: number): Exclude<LicenceView['state'], 'none'> {
  if (!status || checkedAt === null) return 'unchecked';
  if (status.state === 'off' || status.state === 'ended') return status.state;
  if (now < status.paidUntil) return now - checkedAt > OFFLINE_GRACE_MS ? 'unchecked' : 'active';
  // A renewal may have gone through while the computer was offline.
  if (status.renews && now - checkedAt > DAY) return 'unchecked';
  return now < status.paidUntil + PAID_GRACE_MS ? 'grace' : 'ended';
}

/**
 * Knows the licence and nothing else. Projects, editing and export never ask it, so no answer from here, and no missing
 * one, can lock them. Only the AI model client reads the key.
 */
export class LicenceService {
  private saved: SavedLicence | null = null;
  /** The server refused a request. It does so a little before the allowance is quite used up. */
  private refused: (ReachedLimit & { creditsLeft: number }) | null = null;

  constructor(private readonly options: LicenceServiceOptions) {}

  private now(): number {
    return this.options.now?.() ?? Date.now();
  }

  async load(): Promise<void> {
    this.saved = await this.options.file.load();
  }

  /** The key for AI calls, or null when there is none or the user switched AI off. */
  keyForAi(): string | null {
    return this.options.serverUrl && this.saved?.aiWanted ? this.saved.key : null;
  }

  /** The key for direct posting, which works with AI switched off. */
  keyForPosting(): string | null {
    return this.options.serverUrl ? (this.saved?.key ?? null) : null;
  }

  /** Called when even the cheapest request no longer fits. */
  noteRefusal(code: AiUnavailableError['code']): void {
    const kind = ({ month_used: 'month', day_used: 'day', service_used: 'service' } as const)[code as 'month_used' | 'day_used' | 'service_used'];
    if (!kind) return;
    const midnight = (Math.floor(this.now() / DAY) + 1) * DAY;
    const month = this.saved?.status?.usage.month.resetsAt ?? 0;
    this.refused = { kind, resetsAt: kind === 'month' && month > this.now() ? month : midnight, creditsLeft: this.saved?.status?.credits?.left ?? 0 };
  }

  private limit(): ReachedLimit | null {
    if (this.refused && this.now() >= this.refused.resetsAt) this.refused = null;
    if (this.refused) return { kind: this.refused.kind, resetsAt: this.refused.resetsAt };
    const known = this.usageIsCurrent() ? (this.saved?.status?.limit ?? null) : null;
    return known && this.now() < known.resetsAt ? known : null;
  }

  view(): LicenceView {
    const { saved } = this;
    const { serverUrl, file } = this.options;
    const status = saved?.status ?? null;
    const state = saved ? stateNow(status, saved.checkedAt, this.now()) : 'none';
    let problem: string | null = null;
    if (!serverUrl) problem = 'This version of the app has no AI service.';
    else if (!saved) problem = 'AI needs a plan. Add your licence key under "AI and licence" on the start page.';
    else if (!saved.aiWanted) problem = 'You switched AI off. You can switch it on under "AI and licence" on the start page.';
    else if (state === 'ended') problem = 'Your plan has ended, so AI is not available. Your projects, editing and export still work.';
    else if (state !== 'unchecked') problem = this.usageIsCurrent() ? status!.ai.problem : null;
    const limit = saved?.aiWanted && (state === 'active' || state === 'grace' || state === 'unchecked') ? this.limit() : null;
    if (limit) problem ??= 'You have used all the AI in your plan for now.';
    return {
      offered: Boolean(serverUrl),
      keyEnding: saved?.key.slice(-4) ?? null,
      onlyUntilClosed: Boolean(saved) && !file.persists,
      aiWanted: saved?.aiWanted ?? true,
      state,
      aiReady: Boolean(serverUrl && saved?.aiWanted) && problem === null,
      problem,
      paidUntil: status?.paidUntil ?? null,
      renews: status?.renews ?? false,
      canManage: status?.canManage ?? false,
      limit,
      credits: limit?.kind === 'service' ? null : (status?.credits?.pack ?? null),
      checkedAt: saved?.checkedAt ?? null,
    };
  }

  /** A limit that was full an hour ago may be free now, so an old answer must not keep AI off. */
  private usageIsCurrent(): boolean {
    const checkedAt = this.saved?.checkedAt ?? 0;
    return this.now() - checkedAt < 3_600_000 && new Date(checkedAt).toISOString().slice(0, 10) === new Date(this.now()).toISOString().slice(0, 10);
  }

  private async ask<T>(path: string, key: string, method: 'GET' | 'POST' = 'GET'): Promise<{ ok: true; body: T } | { ok: false; error: ServerError | null }> {
    const { serverUrl } = this.options;
    if (!serverUrl) throw new Error('This version of the app has no AI service.');
    let response: Response;
    try {
      response = await (this.options.fetch ?? fetch)(new URL(path, serverUrl), { method, redirect: 'error', signal: AbortSignal.timeout(15_000), headers: { authorization: `Bearer ${key}` } });
    } catch {
      return { ok: false, error: null };
    }
    const body = (await response.json().catch(() => null)) as (T & { error?: ServerError }) | null;
    if (response.ok && body) return { ok: true, body };
    return { ok: false, error: typeof body?.error?.message === 'string' ? body.error : null };
  }

  /** Quiet when there is no connection: what was known stays. */
  async refresh(): Promise<LicenceView> {
    const { saved } = this;
    if (!saved || !this.options.serverUrl) return this.view();
    const answer = await this.ask<LicenceStatus>('/v1/status', saved.key);
    // The key may have been removed or replaced while the server was asked.
    if (this.saved?.key !== saved.key) return this.view();
    if (answer.ok) {
      // Only new credits open the way before the reset. A small rest of the allowance does not.
      if (this.refused && (answer.body.credits?.left ?? 0) > this.refused.creditsLeft) this.refused = null;
      await this.keep({ ...this.saved, status: answer.body, checkedAt: this.now() });
    }
    else if (answer.error?.code === 'licence_unknown' && this.saved.status) await this.keep({ ...this.saved, status: { ...this.saved.status, state: 'off', ai: { on: false, problem: answer.error.message } }, checkedAt: this.now() });
    return this.view();
  }

  async setKey(key: string): Promise<LicenceView> {
    const answer = await this.ask<LicenceStatus>('/v1/status', key);
    if (!answer.ok) throw new Error(answer.error?.message ?? 'The licence key could not be checked, because the server was not reached. Check the internet connection and try again.');
    this.refused = null;
    await this.keep({ key, aiWanted: true, status: answer.body, checkedAt: this.now() });
    return this.view();
  }

  async removeKey(): Promise<LicenceView> {
    await this.keep(null);
    return this.view();
  }

  async setAiWanted(aiWanted: boolean): Promise<LicenceView> {
    if (this.saved) await this.keep({ ...this.saved, aiWanted });
    return this.view();
  }

  async open(page: 'buy' | 'manage' | 'credits'): Promise<void> {
    const { serverUrl, openExternal } = this.options;
    if (!serverUrl) throw new Error('This version of the app has no AI service.');
    if (page === 'buy') return openExternal(new URL('/buy', serverUrl).href);
    if (!this.saved) throw new Error('Add a licence key first.');
    const answer = await this.ask<{ url: string }>(page === 'manage' ? '/v1/manage' : '/v1/credits', this.saved.key, 'POST');
    if (!answer.ok) throw new Error(answer.error?.message ?? 'The server could not be reached. Try again later.');
    const { protocol, origin } = new URL(answer.body.url);
    // The test server on this computer has no https.
    if (protocol !== 'https:' && origin !== new URL(serverUrl).origin) throw new Error('That page could not be opened.');
    return openExternal(answer.body.url);
  }

  private async keep(saved: SavedLicence | null): Promise<void> {
    this.saved = saved;
    await this.options.file.save(saved);
  }
}
