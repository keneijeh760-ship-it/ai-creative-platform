import type { AppInfoApi, CrashReportStatus, SpeechSetupApi, SpeechStatus, SplitApi, SplitStatus } from '@acp/ui';
import { ipcRenderer } from 'electron';
import { SETUP_IPC } from '../shared/setup-ipc';

type Invoke = (channel: string, ...args: unknown[]) => Promise<unknown>;

export function createSpeechBridge(invoke: Invoke): SpeechSetupApi {
  return {
    status: () => invoke(SETUP_IPC.speechStatus) as Promise<SpeechStatus>,
    start: async () => void (await invoke(SETUP_IPC.speechStart)),
    cancel: async () => void (await invoke(SETUP_IPC.speechCancel)),
    discard: async () => void (await invoke(SETUP_IPC.speechDiscard)),
    openRuntimePage: async () => void (await invoke(SETUP_IPC.speechRuntimePage)),
    onChange: (listener) => {
      // The event object is not passed on, because it would give the page a way back to ipcRenderer.
      const forward = (_event: unknown, status: SpeechStatus) => listener(status);
      ipcRenderer.on(SETUP_IPC.speechChanged, forward);
      return () => void ipcRenderer.removeListener(SETUP_IPC.speechChanged, forward);
    },
  };
}

export function createSplitBridge(invoke: Invoke): SplitApi {
  return {
    status: () => invoke(SETUP_IPC.splitStatus) as Promise<SplitStatus>,
    start: async () => void (await invoke(SETUP_IPC.splitStart)),
    cancel: async () => void (await invoke(SETUP_IPC.splitCancel)),
  };
}

export function createAppInfoBridge(invoke: Invoke): AppInfoApi {
  return {
    crashReports: () => invoke(SETUP_IPC.crashStatus) as Promise<CrashReportStatus>,
    setCrashReports: (enabled) => invoke(SETUP_IPC.crashSet, enabled === true) as Promise<CrashReportStatus>,
    showCrashReport: async () => void (await invoke(SETUP_IPC.crashShow)),
    deleteCrashReport: () => invoke(SETUP_IPC.crashDelete) as Promise<CrashReportStatus>,
    openNotices: async () => void (await invoke(SETUP_IPC.openNotices)),
  };
}
