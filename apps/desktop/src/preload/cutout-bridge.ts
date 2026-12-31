import type { CutoutApi } from '@acp/ui';
import { CUTOUT_IPC } from '../shared/cutout-ipc';

/** Everything is checked in the main process. */
export function createCutoutBridge(invoke: (channel: string, ...args: unknown[]) => Promise<unknown>): CutoutApi {
  return {
    begin: (projectId, piece) => invoke(CUTOUT_IPC.begin, projectId, piece) as ReturnType<CutoutApi['begin']>,
    next: (jobId) => invoke(CUTOUT_IPC.next, jobId) as ReturnType<CutoutApi['next']>,
    write: async (jobId, masks) => void (await invoke(CUTOUT_IPC.write, jobId, masks)),
    finish: (jobId) => invoke(CUTOUT_IPC.finish, jobId) as ReturnType<CutoutApi['finish']>,
    cancel: async (jobId) => void (await invoke(CUTOUT_IPC.cancel, jobId)),
  };
}
