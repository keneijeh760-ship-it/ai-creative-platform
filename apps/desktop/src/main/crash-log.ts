import type { CrashReportStatus } from '@acp/ui';
import { app } from 'electron';
import { homedir, release } from 'node:os';
import { CrashLog } from './crash-store';

let log: CrashLog | null = null;

/** Created on first use, because the data folder can still change while the app starts. */
function crashLog(): CrashLog {
  log ??= new CrashLog(app.getPath('userData'), homedir(), { app: app.getVersion(), windows: release(), electron: process.versions.electron ?? '' });
  return log;
}

export function recordCrash(kind: string, reason: unknown): void {
  if (reason instanceof Error) crashLog().append(kind, reason.message, reason.stack);
  else crashLog().append(kind, String(reason));
}

export const crashReportStatus = (): CrashReportStatus => crashLog().status();
export const setCrashReports = (enabled: boolean): CrashReportStatus => crashLog().setEnabled(enabled);
export const deleteCrashReports = (): CrashReportStatus => crashLog().remove();
export const crashReportFile = (): string => crashLog().file;

/** Notes crashes in a local file, only after the user turned that on. Nothing is sent anywhere. */
export function installCrashLogging(): void {
  process.on('uncaughtException', (error) => recordCrash('uncaughtException', error));
  process.on('unhandledRejection', (reason) => recordCrash('unhandledRejection', reason));
  app.on('render-process-gone', (_event, _webContents, details) => {
    crashLog().append('render-process-gone', details.reason, JSON.stringify(details));
  });
  app.on('child-process-gone', (_event, details) => {
    crashLog().append('child-process-gone', details.type, JSON.stringify(details));
  });
}
