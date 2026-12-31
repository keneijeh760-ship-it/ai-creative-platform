import { join } from 'node:path';
import { app, ipcMain, type IpcMainInvokeEvent, safeStorage, shell } from 'electron';
import { parsePlatform, parsePostingId, parsePostingPage, parsePostRequest, POSTING_IPC, POSTING_PAGES } from '../../shared/posting-ipc';
import { userFacingError } from '../ipc-validation';
import type { LicenceService } from '../licence/licence-service';
import type { LocalMediaStore } from '../local-media';
import { AccountsFile } from './accounts-file';
import { PostingService } from './posting-service';

/** Direct posting. Sign-ins and the addresses of files stay in this process. */
export async function setUpPosting(
  { userData, media, licence, serverUrl }: { userData: string; media: LocalMediaStore; licence: LicenceService; serverUrl: string | null },
  assertTrusted: (event: IpcMainInvokeEvent) => void,
): Promise<void> {
  // Made-up platforms on this computer, for tests. An installed app never looks at this.
  const testServer = app.isPackaged ? null : (/^http:\/\/127\.0\.0\.1:\d+$/.exec(process.env.ACP_POSTING_TEST_SERVER ?? '')?.[0] ?? null);
  const service = new PostingService({
    file: new AccountsFile(join(userData, 'posting.bin'), safeStorage),
    serverUrl,
    licenceKey: () => licence.keyForPosting(),
    video: (id) => media.finishedVideo(id),
    openExternal: (url) => shell.openExternal(url),
    network: { fetch, testServer, pollMs: testServer ? 200 : 5_000 },
  });
  await service.load();
  const handle = (channel: string, listener: (...args: unknown[]) => unknown): void =>
    ipcMain.handle(channel, async (event, ...args: unknown[]) => {
      try {
        assertTrusted(event);
        return await listener(...args);
      } catch (error) {
        throw userFacingError(error);
      }
    });
  handle(POSTING_IPC.get, () => service.view());
  handle(POSTING_IPC.connect, (platform) => service.connect(parsePlatform(platform)));
  handle(POSTING_IPC.cancelConnect, () => service.cancelConnect());
  handle(POSTING_IPC.disconnect, (platform) => service.disconnect(parsePlatform(platform)));
  handle(POSTING_IPC.choices, (platform, renderId) => service.choices(parsePlatform(platform), parsePostingId(renderId)));
  handle(POSTING_IPC.post, (renderId, request) => service.post(parsePostingId(renderId), parsePostRequest(request)));
  handle(POSTING_IPC.job, (id) => service.job(parsePostingId(id)));
  handle(POSTING_IPC.cancel, (id) => service.cancel(parsePostingId(id)));
  handle(POSTING_IPC.openPost, (id) => service.openPost(parsePostingId(id)));
  handle(POSTING_IPC.openPage, (page) => shell.openExternal(POSTING_PAGES[parsePostingPage(page)]));
}
