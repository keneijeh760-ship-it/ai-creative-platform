import { RECORDING_NAMES } from '@acp/media-local';
import { BrowserWindow, desktopCapturer, ipcMain, type IpcMainInvokeEvent } from 'electron';
import type { LocalMediaAsset } from '../shared/bridge';
import { parseLocalProjectId } from '../shared/local-project-view';
import { RECORDING_IPC } from '../shared/recording-ipc';
import { userFacingError } from './ipc-validation';
import type { LocalTakes } from './local-takes';
import type { ScreenChoiceKeeper } from './screen-choice';
import { hasOrigin } from './session-permissions';

/** Answers `getDisplayMedia`. Without a choice made in the app just before, nothing is given. */
export function answerScreenRequests(ses: Electron.Session, screens: ScreenChoiceKeeper, rendererOrigin: string): void {
  ses.setDisplayMediaRequestHandler((request, callback) => {
    const { frame } = request;
    const choice = screens.take();
    if (!choice || !frame || frame.parent !== null || !hasOrigin(frame.url, rendererOrigin)) return callback(null);
    // Only Windows can give the sound of the computer.
    const sound = choice.sound && request.audioRequested && process.platform === 'win32';
    callback({ video: choice.source, ...(sound ? { audio: 'loopback' as const } : {}) });
  });
}

export function registerRecordingIpc(
  { takes, screens, keep }: { takes: LocalTakes; screens: ScreenChoiceKeeper; keep: (projectId: string, files: string[]) => Promise<LocalMediaAsset[]> },
  assertTrusted: (event: IpcMainInvokeEvent) => void,
): void {
  const handle = (channel: string, listener: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown): void =>
    ipcMain.handle(channel, async (event, ...args: unknown[]) => {
      try {
        assertTrusted(event);
        return await listener(event, ...args);
      } catch (error) {
        throw userFacingError(error);
      }
    });

  handle(RECORDING_IPC.screens, async (event) => {
    // The app itself would only show its own recording window.
    const own = BrowserWindow.fromWebContents(event.sender)?.getMediaSourceId();
    const found = (await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 320, height: 200 } })).filter((source) => source.id !== own);
    screens.offer(found);
    return found.map((source) => ({
      id: source.id,
      name: source.name.slice(0, 200),
      kind: source.id.startsWith('screen:') ? 'screen' : 'window',
      picture: source.thumbnail.isEmpty() ? '' : source.thumbnail.toDataURL(),
    }));
  });
  handle(RECORDING_IPC.chooseScreen, (_event, id, sound) => screens.choose(id, sound));
  handle(RECORDING_IPC.begin, (_event, projectId, takeId, parts) => takes.begin(parseLocalProjectId(projectId), takeId, parts));
  handle(RECORDING_IPC.append, (_event, projectId, takeId, role, data) => takes.append(parseLocalProjectId(projectId), takeId, role, data));
  handle(RECORDING_IPC.finish, (_event, projectId, takeId) => {
    const id = parseLocalProjectId(projectId);
    return takes.finish(id, takeId, async (files) => {
      const assets = await keep(id, files);
      if (assets.length !== files.length) throw new Error(`The ${Object.values(RECORDING_NAMES).join(' or ').toLowerCase()} recording could not be added to the project.`);
      return assets;
    });
  });
  handle(RECORDING_IPC.progress, (_event, takeId) => takes.progress(takeId));
  handle(RECORDING_IPC.discard, (_event, projectId, takeId) => takes.discard(parseLocalProjectId(projectId), takeId));
  handle(RECORDING_IPC.unfinished, (_event, projectId) => takes.unfinished(parseLocalProjectId(projectId)));
}
