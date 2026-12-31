import type { PostChoices, PostingApi, PostingView, PostJobView } from '@acp/ui';
import { parsePlatform, parsePostingId, parsePostingPage, parsePostRequest, POSTING_IPC } from '../shared/posting-ipc';

/** Checked here and again in the main process. */
export function createPostingBridge(invoke: (channel: string, ...args: unknown[]) => Promise<unknown>): PostingApi {
  return {
    get: () => invoke(POSTING_IPC.get) as Promise<PostingView>,
    connect: async (platform) => invoke(POSTING_IPC.connect, parsePlatform(platform)) as Promise<PostingView>,
    cancelConnect: () => invoke(POSTING_IPC.cancelConnect) as Promise<void>,
    disconnect: async (platform) => invoke(POSTING_IPC.disconnect, parsePlatform(platform)) as Promise<PostingView>,
    choices: async (platform, renderId) => invoke(POSTING_IPC.choices, parsePlatform(platform), parsePostingId(renderId)) as Promise<PostChoices>,
    post: async (renderId, request) => invoke(POSTING_IPC.post, parsePostingId(renderId), parsePostRequest(request)) as Promise<PostJobView>,
    job: async (id) => invoke(POSTING_IPC.job, parsePostingId(id)) as Promise<PostJobView | null>,
    cancel: async (id) => invoke(POSTING_IPC.cancel, parsePostingId(id)) as Promise<void>,
    openPost: async (id) => invoke(POSTING_IPC.openPost, parsePostingId(id)) as Promise<void>,
    openPage: async (page) => invoke(POSTING_IPC.openPage, parsePostingPage(page)) as Promise<void>,
  };
}
