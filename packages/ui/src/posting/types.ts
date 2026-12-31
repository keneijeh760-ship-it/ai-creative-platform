import type { PostChoices, PostPlatform, PostRequest } from '../../../media-local/src/post-rules';

export type { PostChoices, PostPlatform, PostRequest };

export interface PostingAccount {
  platform: PostPlatform;
  /** The service offers this platform at the moment. */
  offered: boolean;
  /** The connected account, or null. */
  name: string | null;
  /** The sign-in ran out or was taken back. */
  reconnect: boolean;
}

export interface PostingView {
  /** The service has direct posting at all. Otherwise the app does not mention it. */
  offered: boolean;
  allowed: boolean;
  /** Why it is not possible, in words for the user. */
  problem: string | null;
  accounts: PostingAccount[];
}

export interface PostJobView {
  id: string;
  platform: PostPlatform;
  accountName: string;
  state: 'sending' | 'processing' | 'done' | 'failed' | 'cancelled';
  /** Of the file, from 0 to 100. */
  progress: number;
  message: string | null;
  /** There is a page of the post that can be opened. */
  hasPage: boolean;
}

/** Only in the Windows app. Sign-ins and addresses of files never come to the window. */
export interface PostingApi {
  get(): Promise<PostingView>;
  /** Opens the page of the platform in the browser, and answers when the user is back or gave up. */
  connect(platform: PostPlatform): Promise<PostingView>;
  cancelConnect(): Promise<void>;
  disconnect(platform: PostPlatform): Promise<PostingView>;
  choices(platform: PostPlatform, renderId: string): Promise<PostChoices>;
  /** Called only by the button with which the user confirms. */
  post(renderId: string, request: PostRequest): Promise<PostJobView>;
  job(id: string): Promise<PostJobView | null>;
  cancel(id: string): Promise<void>;
  openPost(id: string): Promise<void>;
  openPage(page: PostingPage): Promise<void>;
}
export type PostingPage = 'tiktok-music' | 'tiktok-brands' | 'youtube-terms' | 'google-privacy' | 'instagram-terms';
