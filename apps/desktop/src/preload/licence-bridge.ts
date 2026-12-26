import type { LicenceApi, LicenceView } from '@acp/ui';
import { LICENCE_IPC, parseLicenceKey, parsePage } from '../shared/licence-ipc';

/** Checked here and again in the main process. */
export function createLicenceBridge(invoke: (channel: string, ...args: unknown[]) => Promise<unknown>): LicenceApi {
  const ask = (channel: string, value?: unknown) => invoke(channel, value) as Promise<LicenceView>;
  return {
    get: (check) => ask(LICENCE_IPC.get, check === true),
    setKey: async (key) => ask(LICENCE_IPC.setKey, parseLicenceKey(key)),
    removeKey: () => ask(LICENCE_IPC.removeKey),
    setAiWanted: (wanted) => ask(LICENCE_IPC.setAiWanted, wanted),
    open: async (page) => void (await invoke(LICENCE_IPC.open, parsePage(page))),
  };
}
