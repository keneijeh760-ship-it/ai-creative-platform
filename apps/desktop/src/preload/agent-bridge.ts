import type { AgentApi, AgentOverview } from '@acp/ui';
import { ipcRenderer } from 'electron';
import { AGENT_IPC, parseDecision, parseId, parseKind, parseNote, parseOneOf, parseTaskInput } from '../shared/agent-ipc';

/** Checked here and again in the main process. */
export function createAgentBridge(invoke: (channel: string, ...args: unknown[]) => Promise<unknown>): AgentApi {
  const send = async (channel: string, ...args: unknown[]): Promise<void> => void (await invoke(channel, ...args));
  return {
    get: () => invoke(AGENT_IPC.get) as Promise<AgentOverview>,
    start: async (input) => send(AGENT_IPC.start, parseTaskInput(input)),
    control: async (taskId, action) => send(AGENT_IPC.control, parseId(taskId), parseOneOf(action, ['pause', 'cancel', 'resume', 'remove'])),
    decide: async (approvalId, decision) => send(AGENT_IPC.decide, parseId(approvalId), parseDecision(decision)),
    addFolder: () => send(AGENT_IPC.addFolder),
    setFolderAccess: async (folderId, access) => send(AGENT_IPC.setFolderAccess, parseId(folderId), parseOneOf(access, ['read', 'write'])),
    removeFolder: async (folderId) => send(AGENT_IPC.removeFolder, parseId(folderId)),
    removeNote: async (note) => send(AGENT_IPC.removeNote, parseNote(note)),
    learnStyle: async (folderId) => send(AGENT_IPC.learnStyle, parseId(folderId)),
    removeRule: async (folderId, kind) => send(AGENT_IPC.removeRule, parseId(folderId), parseKind(kind)),
    onChange: (listener) => {
      // The event object is not passed on, because it would give the page a way back to ipcRenderer.
      const forward = (_event: unknown, overview: AgentOverview) => listener(overview);
      ipcRenderer.on(AGENT_IPC.changed, forward);
      return () => void ipcRenderer.removeListener(AGENT_IPC.changed, forward);
    },
  };
}
