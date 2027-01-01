import type { FileHandle } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import type { PostChoices, PostPlatform, PostRequest } from '@acp/ui';

/** Made for people: what it says is shown. */
export class PostError extends Error {
  constructor(
    message: string,
    /** The sign-in no longer works. */
    readonly signedOut = false,
  ) {
    super(message);
  }
}

export interface VideoFile {
  handle: FileHandle;
  size: number;
  seconds: number;
  width: number;
  height: number;
}
export interface Sending {
  token: string;
  accountId: string;
  file: VideoFile;
  request: PostRequest;
  signal: AbortSignal;
  /** Share of the file that has arrived. */
  sent(share: number): void;
  /** The file is there and the platform works on it. From here on nothing can be taken back. */
  processing(): void;
}
export interface Posted {
  /** Page of the post, when the platform gives one. */
  page: string | null;
  message: string | null;
}
export interface Platform {
  account(token: string): Promise<{ id: string; name: string }>;
  choices(token: string, account: { id: string; name: string }, file: Omit<VideoFile, 'handle'>): Promise<PostChoices>;
  send(sending: Sending): Promise<Posted>;
}

/** Real addresses of the platforms, or one test server on this computer in their place. */
export interface Network {
  fetch: typeof fetch;
  testServer: string | null;
  /** Between two looks at how far the platform is. */
  pollMs: number;
}

// Answers of the platforms. Every value that is used is checked or turned into text or a number first.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;
const MB = 1024 * 1024;
const busy = 'could not be reached or has a problem at the moment. Try again in a few minutes.';

function calls({ fetch, testServer }: Network, name: string, hosts: RegExp) {
  /** The platform names the address for the file itself, so it is checked before a video or a sign-in goes there. */
  const address = (value: string): string => {
    const url = new URL(value);
    if (testServer && url.origin === testServer) return url.href;
    if (url.protocol !== 'https:' || !hosts.test(url.hostname)) throw new PostError(`${name} gave an address that is not its own, so nothing was sent there.`);
    return testServer ? `${testServer}/${url.hostname}${url.pathname}${url.search}` : url.href;
  };
  const call = async (url: string, init: RequestInit & { duplex?: 'half' } = {}): Promise<Response> => {
    const target = address(url);
    try {
      return await fetch(target, { redirect: 'manual', ...init });
    } catch {
      init.signal?.throwIfAborted();
      throw new PostError(`${name} ${busy}`);
    }
  };
  return { call };
}
const read = async (response: Response): Promise<Json> => ((await response.json().catch(() => ({}))) ?? {}) as Json;

async function part(file: VideoFile, from: number, length: number): Promise<Buffer> {
  const data = Buffer.alloc(length);
  let at = 0;
  while (at < length) {
    const { bytesRead } = await file.handle.read(data, at, length - at, from + at);
    if (bytesRead === 0) throw new PostError('The finished video could not be read. Export it again.');
    at += bytesRead;
  }
  return data;
}

/** Tries again after a lost connection or a problem on their side. Nothing is published by these steps. */
async function patiently<T>(signal: AbortSignal, pauseMs: number, step: (attempt: number) => Promise<T | null>, failed: string): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted();
    try {
      const done = await step(attempt);
      if (done !== null) return done;
    } catch (error) {
      if (!(error instanceof PostError) || !error.message.endsWith(busy)) throw error;
    }
    if (attempt >= 4) throw new PostError(failed);
    await wait(pauseMs * 2 ** attempt, undefined, { signal });
  }
}

const length = (seconds: number) => (seconds % 60 === 0 ? `${seconds / 60} minutes` : `${seconds} seconds`);

// TikTok

const TIKTOK_PRIVACY: Record<string, string> = { PUBLIC_TO_EVERYONE: 'Everyone', MUTUAL_FOLLOW_FRIENDS: 'Friends', FOLLOWER_OF_CREATOR: 'Followers', SELF_ONLY: 'Only you' };
const TIKTOK_PROBLEMS: Record<string, string> = {
  spam_risk_too_many_posts: 'TikTok allows no more posts from this account today. Try again tomorrow, or post from the TikTok app.',
  spam_risk_user_banned_from_posting: 'TikTok does not allow this account to post at the moment.',
  reached_active_user_cap: 'Too many people have posted to TikTok through ClipAide today. Try again tomorrow.',
  unaudited_client_can_only_post_to_private_accounts: 'Until TikTok has checked ClipAide, it accepts posts only from private accounts. Make your TikTok account private first, or save the video and post it yourself.',
  privacy_level_option_mismatch: 'TikTok no longer allows that choice of who can see it. Open this window again.',
  rate_limit_exceeded: 'TikTok asks for a short break. Try again in a minute.',
  duration_check_failed: 'TikTok did not accept the length of the video.',
  file_format_check_failed: 'TikTok did not accept the format of the video.',
  frame_rate_check_failed: 'TikTok did not accept the frame rate of the video.',
  auth_removed: 'The connection to TikTok was taken back. Connect the account again.',
  spam_risk: 'TikTok refused the video.',
  spam_risk_text: 'TikTok refused the text of the post.',
};
const TIKTOK_PART = 10 * MB;

export function tiktok(network: Network): Platform {
  const { call } = calls(network, 'TikTok', /(?:^|\.)tiktokapis\.com$/);
  const ask = async (token: string, path: string, body: object | null, signal?: AbortSignal): Promise<Json> => {
    const response = await call(`https://open.tiktokapis.com/v2/post/publish/${path}/`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json; charset=UTF-8' }, body: body && JSON.stringify(body), signal });
    // The number of a post is too long for JavaScript, so it is read as text.
    const answer = (await response.text().catch(() => '')).replace(/("publicaly_available_post_id"\s*:\s*\[\s*)(\d+)/, '$1"$2"');
    const { data, error } = await read(new Response(answer));
    const code = String(error?.code ?? '');
    if (code === 'access_token_invalid' || code === 'scope_not_authorized' || response.status === 401) throw new PostError('TikTok no longer accepts the sign-in. Connect the account again.', true);
    if (response.status >= 500) throw new PostError(`TikTok ${busy}`);
    if (!response.ok || code !== 'ok') throw new PostError(TIKTOK_PROBLEMS[code] ?? 'TikTok did not accept the request. Try again later.');
    return (data ?? {}) as Json;
  };
  const creator = (token: string) => ask(token, 'creator_info/query', null);
  return {
    async account(token) {
      const info = await creator(token);
      return { id: String(info.creator_username), name: `${info.creator_nickname} (@${info.creator_username})` };
    },
    async choices(token, account, { size, seconds, width, height }) {
      const info = await creator(token);
      if (String(info.creator_username) !== account.id) throw new PostError('Another TikTok account answered. Connect the account again.', true);
      const most = Number(info.max_video_post_duration_sec) || 180;
      return {
        platform: 'tiktok',
        accountId: account.id,
        accountName: `${info.creator_nickname} (@${info.creator_username})`,
        privacy: ((info.privacy_level_options ?? []) as string[]).map((id) => ({ id, label: TIKTOK_PRIVACY[id] ?? id })),
        comments: !info.comment_disabled,
        duet: !info.duet_disabled,
        stitch: !info.stitch_disabled,
        problem:
          seconds > most ? `This account can post videos of up to ${length(most)} to TikTok. Yours is longer.`
          : size > 4 * 1024 * MB ? 'TikTok takes files of up to 4 GB. Export the video in a smaller size.'
          : Math.min(width, height) < 360 || Math.max(width, height) > 4096 ? 'TikTok needs a video between 360 and 4096 pixels on each side. Export it in another size.'
          : null,
      };
    },
    async send({ token, accountId, file, request, signal, sent, processing }) {
      // Parts of one size, and what is left over goes with the last one.
      const count = Math.max(1, Math.floor(file.size / TIKTOK_PART));
      const chunk = count === 1 ? file.size : TIKTOK_PART;
      const started = await ask(
        token,
        'video/init',
        {
          post_info: {
            title: request.text,
            privacy_level: request.privacy,
            disable_comment: !request.comments,
            disable_duet: !request.duet,
            disable_stitch: !request.stitch,
            brand_organic_toggle: request.yourBrand,
            brand_content_toggle: request.paidPartnership,
            is_aigc: request.madeWithAi,
          },
          source_info: { source: 'FILE_UPLOAD', video_size: file.size, chunk_size: chunk, total_chunk_count: count },
        },
        signal,
      );
      for (let i = 0; i < count; i++) {
        const from = i * chunk;
        const to = i === count - 1 ? file.size : from + chunk;
        const data = await part(file, from, to - from);
        // TikTok posts the video by itself once the last part is there.
        if (i === count - 1) processing();
        await patiently(signal, network.pollMs, async () => {
          const response = await call(String(started.upload_url), { method: 'PUT', headers: { 'content-type': 'video/mp4', 'content-range': `bytes ${from}-${to - 1}/${file.size}` }, body: data as BodyInit, signal });
          // 416: this part had arrived although the answer was lost.
          if (response.ok || response.status === 416) return true;
          if (response.status < 500) throw new PostError('TikTok did not accept the file.');
          return null;
        }, i === count - 1 ? 'TikTok did not answer at the last step. Look at your profile before you try again, because the video may be there.' : 'The file did not reach TikTok. Check the internet connection and try again.');
        sent(to / file.size);
      }
      for (let i = 0; i < 100; i++) {
        await wait(network.pollMs, undefined, { signal });
        // The video is there already, so a question without an answer is no reason to call it failed.
        const status = await ask(token, 'status/fetch', { publish_id: started.publish_id }, signal).catch((error: unknown): Json => {
          if (error instanceof PostError) return {};
          throw error;
        });
        if (status.status === 'FAILED') throw new PostError(TIKTOK_PROBLEMS[String(status.fail_reason)] ?? 'TikTok could not publish the video.');
        if (status.status === 'PUBLISH_COMPLETE') {
          const post = String((status.publicaly_available_post_id as unknown[] | undefined)?.[0] ?? '');
          return { page: /^\d+$/.test(post) ? `https://www.tiktok.com/@${encodeURIComponent(accountId)}/video/${post}` : null, message: 'It can take a few minutes until the video is on your profile.' };
        }
      }
      return { page: null, message: 'TikTok has the video and is still working on it. Look at your profile in a few minutes.' };
    },
  };
}

// YouTube

/** YouTube takes parts in steps of 256 KB. */
const YOUTUBE_PART = 8 * MB;

export function youtube(network: Network): Platform {
  const { call } = calls(network, 'YouTube', /(?:^|\.)googleapis\.com$/);
  const refuse = async (response: Response): Promise<never> => {
    const { error } = await read(response);
    const reason = String(error?.errors?.[0]?.reason ?? '');
    if (response.status === 401) throw new PostError('YouTube no longer accepts the sign-in. Connect the account again.', true);
    if (response.status >= 500) throw new PostError(`YouTube ${busy}`);
    throw new PostError(
      { insufficientPermissions: 'YouTube needs both permissions for this. Connect the account again and allow both.', youtubeSignupRequired: 'This Google account has no YouTube channel yet. Make one on YouTube first.', uploadLimitExceeded: 'YouTube allows no more uploads from this channel today.', quotaExceeded: 'Too many videos have gone to YouTube through ClipAide today. Try again tomorrow.' }[reason] ??
        'YouTube did not accept the video. Check the title and description, and try again.',
    );
  };
  const channel = async (token: string) => {
    const response = await call('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', { headers: { authorization: `Bearer ${token}` } });
    if (!response.ok) return refuse(response);
    const found = (await read(response)).items?.[0] as Json | undefined;
    if (!found) throw new PostError('This Google account has no YouTube channel yet. Make one on YouTube first.');
    return { id: String(found.id), name: String(found.snippet?.title ?? 'Your channel') };
  };
  return {
    account: channel,
    async choices(token, account, { size, seconds }) {
      const now = await channel(token);
      if (now.id !== account.id) throw new PostError('Another YouTube channel answered. Connect the account again.', true);
      return {
        platform: 'youtube',
        accountId: now.id,
        accountName: now.name,
        privacy: [
          { id: 'public', label: 'Everyone' },
          { id: 'unlisted', label: 'People with the link' },
          { id: 'private', label: 'Only you' },
        ],
        comments: null,
        duet: null,
        stitch: null,
        problem: seconds > 12 * 3600 || size > 256 * 1024 * MB ? 'YouTube takes videos of up to 12 hours.' : null,
      };
    },
    async send({ token, file, request, signal, sent, processing }) {
      const authorization = `Bearer ${token}`;
      const started = await call('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status,paidProductPlacementDetails', {
        method: 'POST',
        headers: { authorization, 'content-type': 'application/json; charset=UTF-8', 'x-upload-content-length': String(file.size), 'x-upload-content-type': 'video/mp4' },
        body: JSON.stringify({
          snippet: { title: request.title.trim(), description: request.text },
          status: { privacyStatus: request.privacy, selfDeclaredMadeForKids: request.madeForKids, containsSyntheticMedia: request.madeWithAi },
          paidProductPlacementDetails: { hasPaidProductPlacement: request.paidPartnership },
        }),
        signal,
      });
      if (!started.ok) await refuse(started);
      const place = started.headers.get('location');
      if (!place) throw new PostError(`YouTube ${busy}`);
      /** How much has arrived, or the finished video. */
      const outcome = async (response: Response): Promise<{ next: number } | { id: string } | null> => {
        if (response.status === 308) return { next: Number(/-(\d+)$/.exec(response.headers.get('range') ?? '')?.[1] ?? -1) + 1 };
        if (response.ok) return { id: String((await read(response)).id) };
        if (response.status === 404) throw new PostError('YouTube stopped waiting for the file. Post it again.');
        if (response.status >= 500) return null;
        return refuse(response);
      };
      let next = 0;
      let stalled = 0;
      for (;;) {
        const from = next;
        const to = Math.min(file.size, from + YOUTUBE_PART);
        const data = await part(file, from, to - from);
        if (to === file.size) processing();
        const result = await patiently(signal, network.pollMs, async (attempt) => {
          // After a lost answer the first question is what has arrived, so that no part is sent twice.
          const init: RequestInit = attempt === 0 ? { headers: { authorization, 'content-type': 'video/mp4', 'content-range': `bytes ${from}-${to - 1}/${file.size}` }, body: data as BodyInit } : { headers: { authorization, 'content-range': `bytes */${file.size}` } };
          return outcome(await call(place, { method: 'PUT', ...init, signal }));
        }, to === file.size ? 'YouTube did not answer at the last step. Look at your channel before you try again, because the video may be there.' : 'The file did not reach YouTube. Check the internet connection and try again.');
        if ('id' in result) {
          sent(1);
          return { page: /^[\w-]{5,20}$/.test(result.id) ? `https://www.youtube.com/watch?v=${result.id}` : null, message: 'YouTube may need some minutes until the video can be watched in full quality.' };
        }
        stalled = result.next > next ? 0 : stalled + 1;
        if (stalled > 4) throw new PostError(`YouTube ${busy}`);
        next = result.next;
        sent(next / file.size);
      }
    },
  };
}

// Instagram

export function instagram(network: Network): Platform {
  const { call } = calls(network, 'Instagram', /(?:^|\.)facebook\.com$/);
  const GRAPH = 'https://graph.facebook.com/v27.0';
  const ask = async (token: string, path: string, form: Record<string, string> | null = null, signal?: AbortSignal): Promise<Json> => {
    const response = await call(`${GRAPH}/${path}`, { method: form ? 'POST' : 'GET', headers: { authorization: `Bearer ${token}` }, ...(form ? { body: new URLSearchParams(form) } : {}), signal });
    const answer = await read(response);
    const code = Number(answer.error?.code ?? 0);
    if (code === 190 || response.status === 401) throw new PostError('Instagram no longer accepts the sign-in. Connect the account again.', true);
    if (response.status >= 500) throw new PostError(`Instagram ${busy}`);
    if (code === 9 || code === 4) throw new PostError('Instagram allows no more posts from this account at the moment. Try again tomorrow.');
    if (!response.ok || answer.error) throw new PostError('Instagram did not accept the video. Try again later.');
    return answer;
  };
  const professional = async (token: string) => {
    const { data } = await ask(token, 'me/accounts?fields=instagram_business_account{id,username}&limit=100');
    const found = ((data ?? []) as Json[]).map((page) => page.instagram_business_account as Json | undefined).find(Boolean);
    if (!found) throw new PostError('No professional Instagram account was found. Instagram allows posting only from a business or creator account that is linked to a Facebook Page.');
    return { id: String(found.id), name: `@${found.username}` };
  };
  return {
    account: professional,
    async choices(token, account, { size, seconds, width }) {
      const now = await ask(token, `${account.id}?fields=username`);
      return {
        platform: 'instagram',
        accountId: account.id,
        accountName: `@${now.username}`,
        // Instagram has no other choice for reels that come from an app.
        privacy: [{ id: 'account', label: 'Everyone who can see your account' }],
        comments: null,
        duet: null,
        stitch: null,
        problem:
          seconds < 3 || seconds > 900 ? 'Instagram takes reels between 3 seconds and 15 minutes.'
          : size > 300 * MB ? 'Instagram takes files of up to 300 MB. Export the video in a smaller size or a lower quality.'
          : width > 1920 ? 'Instagram takes videos of up to 1920 pixels across. Export the video in 1080p.'
          : null,
      };
    },
    async send({ token, accountId, file, request, signal, sent, processing }) {
      const { id: container } = await ask(token, `${accountId}/media`, { media_type: 'REELS', upload_type: 'resumable', caption: request.text, ...(request.madeWithAi ? { is_ai_generated: 'true' } : {}) }, signal);
      if (!/^\d+$/.test(String(container))) throw new PostError(`Instagram ${busy}`);
      const arrived = async () => Number((await ask(token, `${container}?fields=status_code,video_status`, null, signal)).video_status?.uploading_phase?.bytes_transferred ?? 0);
      await patiently(signal, network.pollMs, async (attempt) => {
        const from = attempt === 0 ? 0 : await arrived();
        if (from >= file.size) return true;
        async function* rest() {
          for (let at = from; at < file.size; at += MB) {
            yield await part(file, at, Math.min(MB, file.size - at));
            sent(Math.min(1, (at + MB) / file.size));
          }
        }
        const response = await call(`https://rupload.facebook.com/ig-api-upload/v27.0/${container}`, { method: 'POST', headers: { authorization: `OAuth ${token}`, offset: String(from), file_size: String(file.size), 'content-length': String(file.size - from) }, body: rest() as unknown as BodyInit, duplex: 'half', signal });
        if (response.ok) return true;
        if (response.status < 500) throw new PostError('Instagram did not accept the file.');
        return null;
      }, 'The file did not reach Instagram. Check the internet connection and try again.');
      for (let i = 0; ; i++) {
        const { status_code: status } = await ask(token, `${container}?fields=status_code`, null, signal);
        if (status === 'FINISHED') break;
        if (status === 'ERROR' || status === 'EXPIRED') throw new PostError('Instagram could not use the video. Export it again, or try a smaller size.');
        if (i >= 100) throw new PostError('Instagram took too long with the video, so it was not posted. Try again later.');
        await wait(network.pollMs, undefined, { signal });
      }
      signal.throwIfAborted();
      processing();
      // Asked once only: a second time could post the video twice.
      const { id: post } = await ask(token, `${accountId}/media_publish`, { creation_id: String(container) }).catch((error: unknown) => {
        if (error instanceof PostError && error.message.endsWith(busy)) throw new PostError('Instagram did not answer at the last step. Look at your profile before you try again, because the video may be there.');
        throw error;
      });
      const page = await ask(token, `${post}?fields=permalink`).then(({ permalink }) => String(permalink), () => '');
      return { page: /^https:\/\/www\.instagram\.com\/[\w/-]+$/.test(page) ? page : null, message: null };
    },
  };
}

export const platforms = (network: Network): Record<PostPlatform, Platform> => ({ tiktok: tiktok(network), youtube: youtube(network), instagram: instagram(network) });
