import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { BrowserWindow, ipcMain, type IpcMainInvokeEvent, net } from 'electron';
import { parseLocalProjectContentView } from '../shared/local-content-view';
import { parseLocalProjectId, parseLocalProjectView } from '../shared/local-project-view';
import { parseFrameRequest, PROJECT_IPC } from '../shared/project-ipc';
import { FreeFontFiles } from './free-font';
import { parseRenderComposition, userFacingError } from './ipc-validation';
import type { LocalMediaStore } from './local-media';
import type { LocalContentAsset, LocalProjectContentStore } from './local-project-content';
import { copyProject } from './local-project-copy';
import type { LocalProjectStore } from './local-projects';
import { LocalStyleStore } from './local-style';
import { styleFiles } from './style-files';

/** Copies and versions of projects, pictures of a moment, and what the user keeps for all projects. */
export function registerProjectIpc(
  { media, content, projects, userData }: { media: LocalMediaStore; content: LocalProjectContentStore; projects: LocalProjectStore; userData: string },
  assertTrusted: (event: IpcMainInvokeEvent) => void,
): void {
  const folder = join(userData, 'style');
  const style = new LocalStyleStore(styleFiles(folder));
  // An export by the assistant needs the fonts of the user before any window asks for them.
  void style.get().catch(() => undefined);
  const handle = (channel: string, listener: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown): void =>
    ipcMain.handle(channel, async (event, ...args: unknown[]) => {
      try {
        assertTrusted(event);
        return await listener(event, ...args);
      } catch (error) {
        throw userFacingError(error);
      }
    });

  handle(PROJECT_IPC.copy, async (_event, projectId) =>
    parseLocalProjectView(await copyProject(parseLocalProjectId(projectId), { projects, contents: content, media, createId: randomUUID })),
  );
  handle(PROJECT_IPC.versions, (_event, projectId) => content.versions(projectId));
  handle(PROJECT_IPC.saveVersion, (_event, projectId, name) => content.saveVersion(projectId, name));
  handle(PROJECT_IPC.removeVersion, (_event, projectId, versionId) => content.removeVersion(projectId, versionId));
  handle(PROJECT_IPC.restoreVersion, async (_event, projectId, versionId) => parseLocalProjectContentView(await content.restoreVersion(projectId, versionId)));
  handle(PROJECT_IPC.saveFrame, (event, projectId, composition, request) =>
    media.saveFrame(parseLocalProjectId(projectId), parseRenderComposition(composition), parseFrameRequest(request), BrowserWindow.fromWebContents(event.sender)),
  );
  handle(PROJECT_IPC.style, () => style.get());
  handle(PROJECT_IPC.changeStyle, (_event, change) => style.change(change));
  const freeFonts = new FreeFontFiles(join(userData, 'free-fonts'), (url, init) => net.fetch(url, init));
  handle(PROJECT_IPC.freeFont, (_event, id, weight) => freeFonts.get(id, weight));
  handle(PROJECT_IPC.font, (_event, id) => style.font(id));
  handle(PROJECT_IPC.logo, async () => (await style.logo())?.data ?? null);
  handle(PROJECT_IPC.placeLogo, async (_event, projectId, corner) => {
    const id = parseLocalProjectId(projectId);
    const { logo } = await style.get();
    if (!logo) throw new Error('Choose a logo first.');
    await content.open(id);
    const [asset] = await media.importPaths(id, [join(folder, logo.key)], logo.fileName);
    const { kind, fileName, mimeType, sha256, durationSeconds, width, height } = asset!;
    await content.recordImportedAssets(id, [{ id: asset!.id, kind, fileName, mimeType, sha256, durationSeconds, width, height } satisfies LocalContentAsset]);
    return parseLocalProjectContentView(await content.placeLogo(id, asset!.id, corner));
  });
}
