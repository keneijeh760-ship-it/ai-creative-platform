export type PostPlatform = 'tiktok' | 'youtube' | 'instagram';

/** What the account may do at this moment. Asked from the platform each time the form opens. */
export interface PostChoices {
  platform: PostPlatform;
  accountId: string;
  accountName: string;
  privacy: { id: string; label: string }[];
  /** False when the account itself has it switched off. Null when the platform has no such choice. */
  comments: boolean | null;
  duet: boolean | null;
  stitch: boolean | null;
  /** Why this video cannot go there, for example because it is too long. */
  problem: string | null;
}

export interface PostRequest {
  platform: PostPlatform;
  /** The account the user saw while confirming. Another one is refused. */
  accountId: string;
  /** For YouTube only. */
  title: string;
  text: string;
  privacy: string;
  comments: boolean;
  duet: boolean;
  stitch: boolean;
  yourBrand: boolean;
  paidPartnership: boolean;
  /** For YouTube only, which demands an answer. */
  madeForKids: boolean | null;
  madeWithAi: boolean;
}

export const PLATFORM_NAMES: Record<PostPlatform, string> = { tiktok: 'TikTok', youtube: 'YouTube', instagram: 'Instagram' };

export const POST_LIMITS: Record<PostPlatform, { title: number; text: number }> = {
  tiktok: { title: 0, text: 2_200 },
  youtube: { title: 100, text: 5_000 },
  instagram: { title: 0, text: 2_200 },
};

/** What still has to be done before the video can be posted, or null. Checked in the window and again before sending. */
export function missingFrom(request: PostRequest, choices: PostChoices, brandAsked: boolean): string | null {
  const { platform, title, text } = request;
  const limit = POST_LIMITS[platform];
  if (choices.problem) return choices.problem;
  if (platform === 'youtube') {
    if (!title.trim()) return 'Write a title.';
    if (title.length > limit.title) return `The title can have ${limit.title} characters at most.`;
    if (/[<>]/.test(title + text)) return 'The title and description cannot contain < or >.';
    if (request.madeForKids === null) return 'Say whether the video is made for kids.';
  }
  if (new TextEncoder().encode(text).length > limit.text && (platform === 'youtube' || text.length > limit.text)) return `The text can have ${limit.text} characters at most.`;
  if (platform === 'instagram' && (text.match(/#[\p{L}\p{N}_]+/gu)?.length ?? 0) > 30) return 'Instagram allows 30 hashtags at most.';
  if (!choices.privacy.some((item) => item.id === request.privacy)) return 'Choose who can see it.';
  if (brandAsked && !request.yourBrand && !request.paidPartnership) return 'Say whether the video promotes yourself, somebody else, or both.';
  if (platform === 'tiktok' && request.paidPartnership && request.privacy === 'SELF_ONLY') return 'A paid partnership cannot be visible only to you.';
  return null;
}
