import { ipcMain, type IpcMainInvokeEvent } from 'electron';
import { CUTOUT_IPC } from '../shared/cutout-ipc';
import { parseLocalProjectId } from '../shared/local-project-view';
import { userFacingError } from './ipc-validation';
import type { LocalCutouts } from './local-cutouts';

export function registerCutoutIpc(cutouts: LocalCutouts, assertTrusted: (event: IpcMainInvokeEvent) => void): void {
  const handle = (channel: string, listener: (...args: unknown[]) => unknown): void =>
    ipcMain.handle(channel, async (event, ...args: unknown[]) => {
      try {
        assertTrusted(event);
        return await listener(...args);
      } catch (error) {
        throw userFacingError(error);
      }
    });
  handle(CUTOUT_IPC.begin, (projectId, piece) => cutouts.begin(parseLocalProjectId(projectId), piece));
  handle(CUTOUT_IPC.next, (jobId) => cutouts.next(jobId));
  handle(CUTOUT_IPC.write, (jobId, masks) => cutouts.write(jobId, masks));
  handle(CUTOUT_IPC.finish, (jobId) => cutouts.finish(jobId));
  handle(CUTOUT_IPC.cancel, (jobId) => cutouts.cancel(jobId));
}
