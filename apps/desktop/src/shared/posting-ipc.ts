import type { PostingPage, PostPlatform, PostRequest } from '@acp/ui';

export const POSTING_IPC = {
  get: 'acp:posting:get',
  connect: 'acp:posting:connect',
  cancelConnect: 'acp:posting:cancel-connect',
  disconnect: 'acp:posting:disconnect',
  choices: 'acp:posting:choices',
  post: 'acp:posting:post',
  job: 'acp:posting:job',
  cancel: 'acp:posting:cancel',
  openPost: 'acp:posting:open-post',
  openPage: 'acp:posting:open-page',
} as const;

/** The only pages of the platforms the window can ask for. */
export const POSTING_PAGES: Record<PostingPage, string> = {
  'tiktok-music': 'https://www.tiktok.com/legal/page/global/music-usage-confirmation/en',
  'tiktok-brands': 'https://www.tiktok.com/legal/page/global/bc-policy/en',
  'youtube-terms': 'https://www.youtube.com/t/terms',
  'google-privacy': 'https://policies.google.com/privacy',
  'instagram-terms': 'https://help.instagram.com/581066165581870',
};

const invalid = () => new Error('Invalid posting request');

export function parsePlatform(value: unknown): PostPlatform {
  if (value !== 'tiktok' && value !== 'youtube' && value !== 'instagram') throw invalid();
  return value;
}

export function parsePostingId(value: unknown): string {
  if (typeof value !== 'string' || !/^[\w-]{1,100}$/.test(value)) throw invalid();
  return value;
}

export function parsePostingPage(value: unknown): PostingPage {
  if (typeof value !== 'string' || !Object.hasOwn(POSTING_PAGES, value)) throw invalid();
  return value as PostingPage;
}

export function parsePostRequest(value: unknown): PostRequest {
  const given = (value ?? {}) as Record<string, unknown>;
  const text = (name: string, most: number) => {
    const found = given[name];
    if (typeof found !== 'string' || found.length > most) throw invalid();
    return found;
  };
  const yes = (name: string) => {
    if (typeof given[name] !== 'boolean') throw invalid();
    return given[name];
  };
  return {
    platform: parsePlatform(given.platform),
    accountId: text('accountId', 200),
    title: text('title', 500),
    text: text('text', 10_000),
    privacy: text('privacy', 50),
    comments: yes('comments'),
    duet: yes('duet'),
    stitch: yes('stitch'),
    yourBrand: yes('yourBrand'),
    paidPartnership: yes('paidPartnership'),
    madeForKids: given.madeForKids === null ? null : yes('madeForKids'),
    madeWithAi: yes('madeWithAi'),
  };
}
