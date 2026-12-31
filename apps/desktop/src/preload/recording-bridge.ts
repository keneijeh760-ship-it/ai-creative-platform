import type { RecordingApi } from '@acp/ui';
import { RECORDING_IPC } from '../shared/recording-ipc';

/** Everything is checked in the main process. */
export function createRecordingBridge(invoke: (channel: string, ...args: unknown[]) => Promise<unknown>): RecordingApi {
  return {
    problem: () => Promise.resolve(null),
    systemSound: process.platform === 'win32' ? 'yes' : 'no',
    screens: () => invoke(RECORDING_IPC.screens) as ReturnType<NonNullable<RecordingApi['screens']>>,
    chooseScreen: async (id, withSound) => void (await invoke(RECORDING_IPC.chooseScreen, id, withSound)),
    begin: async (projectId, takeId, parts) => void (await invoke(RECORDING_IPC.begin, projectId, takeId, parts)),
    append: async (projectId, takeId, role, data) => void (await invoke(RECORDING_IPC.append, projectId, takeId, role, data)),
    preview: (projectId, takeId, role) => Promise.resolve(`acplocal://take/${projectId}/${takeId}/${role}`),
    finish: (projectId, takeId) => invoke(RECORDING_IPC.finish, projectId, takeId) as ReturnType<RecordingApi['finish']>,
    progress: (takeId) => invoke(RECORDING_IPC.progress, takeId) as Promise<number>,
    discard: async (projectId, takeId) => void (await invoke(RECORDING_IPC.discard, projectId, takeId)),
    unfinished: (projectId) => invoke(RECORDING_IPC.unfinished, projectId) as ReturnType<RecordingApi['unfinished']>,
  };
}
