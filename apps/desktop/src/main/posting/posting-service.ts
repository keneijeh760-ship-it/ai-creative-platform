import { randomUUID } from 'node:crypto';
import { open } from 'node:fs/promises';
import { missingFrom, PLATFORM_NAMES } from '@acp/media-local';
import type { PostChoices, PostingAccount, PostingView, PostJobView, PostPlatform, PostRequest } from '@acp/ui';
import type { AccountsFile, SavedAccount, SavedAccounts } from './accounts-file';
import { type Network, type Platform, platforms, PostError } from './platforms';
import { signIn } from './sign-in';

const PLATFORMS: PostPlatform[] = ['tiktok', 'youtube', 'instagram'];
const SIGN_IN_HOSTS = ['www.tiktok.com', 'accounts.google.com', 'www.facebook.com'];
/** A token has to last for the whole of an upload. */
const TOKEN_RESERVE_MS = 20 * 60_000;
const SIGN_IN_MS = 10 * 60_000;

export interface PostingOptions {
  file: AccountsFile;
  serverUrl: string | null;
  licenceKey(): string | null;
  video(renderId: string): Promise<{ path: string; size: number; seconds: number; width: number; height: number }>;
  openExternal(url: string): Promise<void>;
  network: Network;
}

interface Tokens {
  accessToken: string;
  refreshToken: string | null;
  lastsMs: number | null;
}
interface Job {
  view: PostJobView;
  page: string | null;
  controller: AbortController;
}

/** Posts a finished video to an account of the user, and only when the user has pressed the button for that one post. */
export class PostingService {
  private accounts: SavedAccounts = {};
  private readonly platforms: Record<PostPlatform, Platform>;
  private readonly jobs = new Map<string, Job>();
  private readonly renewing = new Map<PostPlatform, Promise<SavedAccount>>();
  private connecting: AbortController | null = null;

  constructor(private readonly options: PostingOptions) {
    this.platforms = platforms(options.network);
  }

  async load(): Promise<void> {
    this.accounts = await this.options.file.load();
  }

  private async ask<T>(path: string, body?: object): Promise<T> {
    const { serverUrl, licenceKey, network } = this.options;
    const key = licenceKey();
    if (!serverUrl || !key) throw new Error('Direct posting is a paid extra. Add your licence key under "AI and licence" on the start page. You can always save the video and post it yourself.');
    let response: Response;
    try {
      response = await network.fetch(new URL(path, serverUrl), {
        method: body ? 'POST' : 'GET',
        redirect: 'error',
        signal: AbortSignal.timeout(30_000),
        headers: { authorization: `Bearer ${key}`, ...(body ? { 'content-type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    } catch {
      throw new Error('The ClipAide server could not be reached. Check the internet connection and try again.');
    }
    const answer = (await response.json().catch(() => null)) as (T & { error?: { code?: string; message?: string } }) | null;
    if (response.ok && answer) return answer;
    throw new PostError(typeof answer?.error?.message === 'string' ? answer.error.message : 'The ClipAide server could not help at the moment. Try again later.', answer?.error?.code === 'bad_request');
  }

  async view(): Promise<PostingView> {
    const list = (names: string[]): PostingAccount[] =>
      PLATFORMS.map((platform) => ({ platform, offered: names.includes(platform), name: this.accounts[platform]?.name ?? null, reconnect: this.accounts[platform]?.reconnect ?? false }));
    try {
      const { offered, allowed, problem, platforms: names } = await this.ask<{ offered: boolean; allowed: boolean; problem: string | null; platforms: string[] }>('/v1/posting');
      return { offered, allowed, problem, accounts: list(names) };
    } catch (error) {
      return { offered: false, allowed: false, problem: (error as Error).message, accounts: list([]) };
    }
  }

  async connect(platform: PostPlatform): Promise<PostingView> {
    this.connecting?.abort();
    const controller = new AbortController();
    this.connecting = controller;
    try {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(SIGN_IN_MS)]);
      const { code, verifier, port } = await signIn(
        platform,
        async (request) => {
          const { url } = await this.ask<{ url: string }>('/v1/posting/start', { platform, ...request });
          const page = new URL(url);
          if (page.protocol !== 'https:' || !SIGN_IN_HOSTS.includes(page.hostname)) throw new Error('The sign-in page could not be opened.');
          signal.throwIfAborted();
          await this.options.openExternal(page.href);
        },
        signal,
      );
      const tokens = await this.ask<Tokens>('/v1/posting/token', { platform, port, code, verifier });
      const account = await this.platforms[platform].account(tokens.accessToken);
      if (controller.signal.aborted) throw new Error('The sign-in was not finished.');
      await this.keep(platform, { ...account, ...this.timed(tokens) });
      return await this.view();
    } catch (error) {
      if (controller.signal.aborted) throw new Error('The sign-in was not finished.');
      throw error;
    } finally {
      if (this.connecting === controller) this.connecting = null;
    }
  }

  cancelConnect(): void {
    this.connecting?.abort();
  }

  /** The account is gone from this computer in every case. */
  async disconnect(platform: PostPlatform): Promise<PostingView> {
    const account = this.accounts[platform];
    if (account) {
      await this.keep(platform, null);
      try {
        await this.ask('/v1/posting/revoke', { platform, token: platform === 'youtube' ? (account.refreshToken ?? account.accessToken) : account.accessToken });
      } catch {
        if (!account.reconnect) throw new Error(`The account was removed from this computer, but ${PLATFORM_NAMES[platform]} could not be told. You can also take the access away in the settings of your ${PLATFORM_NAMES[platform]} account.`);
      }
    }
    return this.view();
  }

  async choices(platform: PostPlatform, renderId: string): Promise<PostChoices> {
    const video = await this.options.video(renderId);
    return this.withAccount(platform, (account) => this.platforms[platform].choices(account.accessToken, account, video));
  }

  async post(renderId: string, request: PostRequest): Promise<PostJobView> {
    const { platform } = request;
    if ([...this.jobs.values()].some((job) => job.view.state === 'sending' || job.view.state === 'processing')) throw new Error('Another post is still on its way. Wait until it is there.');
    const id = randomUUID();
    const job: Job = { view: { id, platform, accountName: this.accounts[platform]?.name ?? '', state: 'sending', progress: 0, message: null, hasPage: false }, page: null, controller: new AbortController() };
    this.jobs.set(id, job);
    try {
      // Asked again, because the account may allow something else by now.
      const { allowed, problem } = await this.view();
      if (!allowed) throw new Error(problem ?? 'Direct posting is not available.');
      const choices = await this.choices(platform, renderId);
      if (choices.accountId !== request.accountId) throw new Error('The connected account has changed. Look at the post again.');
      job.view.accountName = choices.accountName;
      const missing = missingFrom(request, choices, request.yourBrand || request.paidPartnership);
      if (missing) throw new Error(missing);
      const video = await this.options.video(renderId);
      // What the account has switched off stays off, whatever was asked.
      const allowedRequest = { ...request, comments: request.comments && choices.comments === true, duet: request.duet && choices.duet === true, stitch: request.stitch && choices.stitch === true };
      void this.send(job, allowedRequest, video);
      return { ...job.view };
    } catch (error) {
      this.jobs.delete(id);
      throw error;
    }
  }

  private async send(job: Job, request: PostRequest, { path, ...video }: Awaited<ReturnType<PostingOptions['video']>>): Promise<void> {
    const { view, controller } = job;
    try {
      const posted = await this.withAccount(request.platform, async (account) => {
        const handle = await open(path, 'r');
        try {
          return await this.platforms[request.platform].send({
            token: account.accessToken,
            accountId: account.id,
            file: { handle, ...video },
            request,
            signal: controller.signal,
            sent: (share) => (view.progress = Math.round(share * 100)),
            processing: () => (view.state = 'processing'),
          });
        } finally {
          await handle.close();
        }
      });
      job.page = posted.page;
      Object.assign(view, { state: 'done', progress: 100, message: posted.message, hasPage: posted.page !== null });
    } catch (error) {
      if (controller.signal.aborted) Object.assign(view, { state: 'cancelled', message: 'Nothing was posted.' });
      else Object.assign(view, { state: 'failed', message: error instanceof PostError ? error.message : 'The video could not be posted. Try again later.' });
    }
  }

  job(id: string): PostJobView | null {
    const job = this.jobs.get(id);
    return job ? { ...job.view } : null;
  }

  /** Only while the file is on its way. After that the platform publishes it, and only the user can take it down there. */
  cancel(id: string): void {
    const job = this.jobs.get(id);
    if (job?.view.state === 'sending') job.controller.abort();
  }

  async openPost(id: string): Promise<void> {
    const page = this.jobs.get(id)?.page;
    if (page) await this.options.openExternal(page);
  }

  private timed({ accessToken, refreshToken, lastsMs }: Tokens): Pick<SavedAccount, 'accessToken' | 'refreshToken' | 'endsAt'> {
    return { accessToken, refreshToken, endsAt: lastsMs === null ? null : Date.now() + lastsMs };
  }

  private async keep(platform: PostPlatform, account: SavedAccount | null): Promise<void> {
    const { [platform]: _old, ...others } = this.accounts;
    this.accounts = account ? { ...others, [platform]: account } : others;
    await this.options.file.save(this.accounts);
  }

  private async withAccount<T>(platform: PostPlatform, work: (account: SavedAccount) => Promise<T>): Promise<T> {
    const account = await this.current(platform);
    try {
      return await work(account);
    } catch (error) {
      if (error instanceof PostError && error.signedOut && this.accounts[platform]?.id === account.id) await this.keep(platform, { ...this.accounts[platform], reconnect: true });
      throw error;
    }
  }

  private current(platform: PostPlatform): Promise<SavedAccount> {
    // A sign-in can be renewed once only, so everybody who needs it waits for the same answer.
    const waiting = this.renewing.get(platform);
    if (waiting) return waiting;
    const work = this.renew(platform).finally(() => this.renewing.delete(platform));
    this.renewing.set(platform, work);
    return work;
  }

  private async renew(platform: PostPlatform): Promise<SavedAccount> {
    const account = this.accounts[platform];
    if (!account || account.reconnect) throw new Error(`Connect your ${PLATFORM_NAMES[platform]} account first.`);
    if (account.endsAt === null || account.endsAt - Date.now() > TOKEN_RESERVE_MS) return account;
    const again = async (): Promise<never> => {
      if (this.accounts[platform]?.accessToken === account.accessToken) await this.keep(platform, { ...account, reconnect: true });
      throw new Error(`The sign-in to ${PLATFORM_NAMES[platform]} has run out. Connect the account again.`);
    };
    if (!account.refreshToken) return again();
    let tokens: Tokens;
    try {
      tokens = await this.ask<Tokens>('/v1/posting/refresh', { platform, refreshToken: account.refreshToken });
    } catch (error) {
      if (error instanceof PostError && error.signedOut) return again();
      throw error;
    }
    // It may have been disconnected meanwhile.
    if (this.accounts[platform]?.accessToken !== account.accessToken) throw new Error(`Connect your ${PLATFORM_NAMES[platform]} account first.`);
    const next: SavedAccount = { ...account, ...this.timed(tokens), refreshToken: tokens.refreshToken ?? account.refreshToken };
    await this.keep(platform, next);
    return next;
  }
}
