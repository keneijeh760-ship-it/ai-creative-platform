import type { SpeechStatus } from '@acp/ui';
import { setBundledFfmpegFolder, setInstalledTranscriber } from '@acp/media-local';
import { app, type BrowserWindow, ipcMain, type IpcMainInvokeEvent, net, shell } from 'electron';
import { join } from 'node:path';
import { SETUP_IPC } from '../../shared/setup-ipc';
import { crashReportFile, crashReportStatus, deleteCrashReports, setCrashReports } from '../crash-log';
import { userFacingError } from '../ipc-validation';
import { SPLIT_MODELS, SplitSetup } from './split-setup';
import { SPEECH_MODEL, SPEECH_PROGRAM, type SpeechFile, SpeechSetup } from './speech-setup';

const RUNTIME_PAGE = 'https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist';

/** The installer puts FFmpeg next to the app. In development the copy on this computer is used. */
export function useBundledFfmpeg(): void {
  if (app.isPackaged && process.platform === 'win32') setBundledFfmpegFolder(join(process.resourcesPath, 'ffmpeg', 'bin'));
}

/** Tests can serve the files from this computer. The checksums stay the same, so nothing else can be installed this way. */
function source(file: SpeechFile): SpeechFile {
  const base = process.env.ACP_SPEECH_TEST_SOURCE;
  return base && /^http:\/\/127\.0\.0\.1:\d+$/.test(base) ? { ...file, url: `${base}/${file.name}` } : file;
}

export function createSpeechSetup(userData: string, window: () => BrowserWindow | null): SpeechSetup {
  const setup = new SpeechSetup({
    folder: join(userData, 'speech'),
    fetch: (url, init) => net.fetch(url, init),
    files: { program: source(SPEECH_PROGRAM), model: source(SPEECH_MODEL) },
    onChange: (status: SpeechStatus) => {
      const target = window();
      if (target && !target.isDestroyed()) target.webContents.send(SETUP_IPC.speechChanged, status);
    },
  });
  setInstalledTranscriber({ program: setup.program, model: setup.model });
  return setup;
}

export function createSplitSetup(userData: string): SplitSetup {
  const base = process.env.ACP_SPEECH_TEST_SOURCE;
  const local = base && /^http:\/\/127\.0\.0\.1:\d+$/.test(base) ? base : null;
  return new SplitSetup({
    folder: join(userData, 'separate'),
    program: join(__dirname, '../separate'),
    worker: join(__dirname, 'split-worker.js'),
    fetch: (url, init) => net.fetch(url, init),
    models: SPLIT_MODELS.map((model) => (local ? { ...model, url: `${local}/${model.name}` } : model)),
  });
}

export function registerSetupIpc(speech: SpeechSetup, split: SplitSetup, assertTrustedSender: (event: IpcMainInvokeEvent) => void): void {
  const handle = (channel: string, listener: (...args: unknown[]) => unknown) =>
    ipcMain.handle(channel, async (event, ...args: unknown[]) => {
      try {
        assertTrustedSender(event);
        return await listener(...args);
      } catch (error) {
        throw userFacingError(error);
      }
    });
  handle(SETUP_IPC.speechStatus, () => speech.status());
  handle(SETUP_IPC.speechStart, () => speech.start());
  handle(SETUP_IPC.speechCancel, () => speech.cancel());
  handle(SETUP_IPC.speechDiscard, () => speech.discard());
  handle(SETUP_IPC.speechRuntimePage, () => shell.openExternal(RUNTIME_PAGE));
  handle(SETUP_IPC.splitStatus, () => split.status());
  handle(SETUP_IPC.splitStart, () => split.start());
  handle(SETUP_IPC.splitCancel, () => split.cancel());
  handle(SETUP_IPC.crashStatus, () => crashReportStatus());
  handle(SETUP_IPC.crashSet, (enabled) => setCrashReports(enabled === true));
  handle(SETUP_IPC.crashShow, () => {
    if (crashReportStatus().sizeBytes === 0) throw new Error('There is no crash report on this computer.');
    shell.showItemInFolder(crashReportFile());
  });
  handle(SETUP_IPC.crashDelete, () => deleteCrashReports());
  handle(SETUP_IPC.openNotices, async () => {
    if (!app.isPackaged) throw new Error('The notices are made when the installer is built.');
    if (await shell.openPath(join(process.resourcesPath, 'THIRD_PARTY_NOTICES.txt'))) throw new Error('The notices could not be opened.');
  });
}
