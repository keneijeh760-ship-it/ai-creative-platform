import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { BrowserWindow, ipcMain, type IpcMainInvokeEvent } from 'electron';
import { parseLocalProjectContentView } from '../shared/local-content-view';
import { parseLocalProjectId, parseLocalProjectView } from '../shared/local-project-view';
import { parseFrameRequest, PROJECT_IPC } from '../shared/project-ipc';
import { parseRenderComposition, userFacingError } from './ipc-validation';
import { type LocalMediaStore, writeAtomic } from './local-media';
import type { LocalContentAsset, LocalProjectContentStore } from './local-project-content';
import { copyProject } from './local-project-copy';
import type { LocalProjectStore } from './local-projects';
import { LocalStyleStore, type StyleFiles } from './local-style';

/** The kit as a small file, and the logo next to it as a picture that the exporter can read. */
export function styleFiles(folder: string): StyleFiles {
  const kit = join(folder, 'my-style.json');
  return {
    read: () =>
      readFile(kit, 'utf8').catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return null;
        throw error;
      }),
    async write(data) {
      await mkdir(folder, { recursive: true });
      await writeAtomic(kit, data);
    },
    setAside: () => rename(kit, join(folder, `my-style.damaged-${Date.now()}.json`)),
    async writeLogo(key, data) {
      await mkdir(folder, { recursive: true });
      await writeFile(join(folder, key), data, { flag: 'wx' });
    },
    readLogo: async (key) => new Uint8Array(await readFile(join(folder, key))),
  };
}

/** Copies and versions of projects, pictures of a moment, and what the user keeps for all projects. */
export function registerProjectIpc(
  { media, content, projects, userData }: { media: LocalMediaStore; content: LocalProjectContentStore; projects: LocalProjectStore; userData: string },
  assertTrusted: (event: IpcMainInvokeEvent) => void,
): void {
  const folder = join(userData, 'style');
  const style = new LocalStyleStore(styleFiles(folder));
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
  handle(PROJECT_IPC.logo, async () => (await style.logo())?.data ?? null);
  handle(PROJECT_IPC.addLogo, async (_event, projectId) => {
    const id = parseLocalProjectId(projectId);
    const { logo } = await style.get();
    if (!logo) throw new Error('Choose a logo first.');
    await content.open(id);
    const [asset] = await media.importPaths(id, [join(folder, logo.key)]);
    const { kind, fileName, mimeType, sha256, durationSeconds, width, height } = asset!;
    await content.recordImportedAssets(id, [{ id: asset!.id, kind, fileName, mimeType, sha256, durationSeconds, width, height } satisfies LocalContentAsset]);
    return asset;
  });
}
