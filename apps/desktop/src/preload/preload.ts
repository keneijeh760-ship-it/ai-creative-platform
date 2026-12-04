import { contextBridge, ipcRenderer } from 'electron';
import { type DesktopBridge, type DesktopConfig, IPC } from '../shared/bridge';

const config = ipcRenderer.sendSync(IPC.getConfig) as DesktopConfig | null;
if (!config) throw new Error('This page is not allowed to use the desktop bridge');

const bridge: DesktopBridge = {
  config,
  getRefreshToken: () => ipcRenderer.invoke(IPC.sessionGet) as Promise<string | null>,
  setRefreshToken: (token) => ipcRenderer.invoke(IPC.sessionSet, token) as Promise<void>,
  clearRefreshToken: () => ipcRenderer.invoke(IPC.sessionClear) as Promise<void>,
  saveFile: (url, suggestedName) => ipcRenderer.invoke(IPC.saveFile, url, suggestedName) as Promise<{ saved: boolean; path: string | null }>,
};

contextBridge.exposeInMainWorld('acp', bridge);
