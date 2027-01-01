import type { ProjectToolsApi, ProjectVersionView, StyleKit } from '@acp/ui';
import { parseLocalProjectContentView } from '../shared/local-content-view';
import { parseLocalProjectId, parseLocalProjectView } from '../shared/local-project-view';
import { parseFrameRequest, PROJECT_IPC } from '../shared/project-ipc';

/** Checked here and again in the main process. */
export function createProjectBridge(invoke: (channel: string, ...args: unknown[]) => Promise<unknown>): ProjectToolsApi {
  return {
    copy: async (projectId) => parseLocalProjectView(await invoke(PROJECT_IPC.copy, parseLocalProjectId(projectId))),
    versions: async (projectId) => invoke(PROJECT_IPC.versions, parseLocalProjectId(projectId)) as Promise<ProjectVersionView[]>,
    saveVersion: async (projectId, name) => invoke(PROJECT_IPC.saveVersion, parseLocalProjectId(projectId), name) as Promise<ProjectVersionView[]>,
    removeVersion: async (projectId, versionId) => invoke(PROJECT_IPC.removeVersion, parseLocalProjectId(projectId), parseLocalProjectId(versionId)) as Promise<ProjectVersionView[]>,
    restoreVersion: async (projectId, versionId) => parseLocalProjectContentView(await invoke(PROJECT_IPC.restoreVersion, parseLocalProjectId(projectId), parseLocalProjectId(versionId))),
    saveFrame: async (projectId, composition, request) => invoke(PROJECT_IPC.saveFrame, parseLocalProjectId(projectId), composition, parseFrameRequest(request)) as Promise<{ saved: boolean }>,
    style: () => invoke(PROJECT_IPC.style) as Promise<StyleKit>,
    changeStyle: (change) => invoke(PROJECT_IPC.changeStyle, change) as Promise<StyleKit>,
    logo: () => invoke(PROJECT_IPC.logo) as Promise<Uint8Array<ArrayBuffer> | null>,
    font: (id) => invoke(PROJECT_IPC.font, id) as Promise<Uint8Array<ArrayBuffer>>,
    freeFont: (id, weight) => invoke(PROJECT_IPC.freeFont, id, weight) as Promise<Uint8Array<ArrayBuffer>>,
    placeLogo: async (projectId, corner) => parseLocalProjectContentView(await invoke(PROJECT_IPC.placeLogo, parseLocalProjectId(projectId), corner)),
  };
}
