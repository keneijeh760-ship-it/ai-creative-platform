import { app } from 'electron';
import { appendFileSync, mkdirSync, statSync, renameSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const MAX_LOG_BYTES = 2_000_000;

export function redact(text: string, home = homedir()): string {
  // The home folder goes first: account names may contain spaces, which the general path pattern stops at.
  return [home, home.replace(/\\/g, '/')]
    .filter((path) => path.length > 3)
    .reduce((result, path) => result.split(path).join('[HOME]'), text)
    .replace(/[A-Za-z]:[\\/][^\s"']+/g, '[REDACTED_PATH]')
    .replace(/\/(?:Users|home)\/[^\s"']+/g, '[REDACTED_PATH]')
    .replace(/(API_KEY|TOKEN|PASSWORD|SECRET|DATABASE_URL)=([^\s]+)/gi, '$1=[REDACTED]');
}

/** Synchronous on purpose: the process may be about to exit. */
function appendCrash(kind: string, message: string, stack?: string): void {
  try {
    const dir = join(app.getPath('userData'), 'diagnostics');
    const file = join(dir, 'crashes.jsonl');
    mkdirSync(dir, { recursive: true });
    if ((statSync(file, { throwIfNoEntry: false })?.size ?? 0) > MAX_LOG_BYTES)
      renameSync(file, join(dir, 'crashes.previous.jsonl'));
    const line = JSON.stringify({
      at: new Date().toISOString(),
      kind,
      message: redact(message),
      stack: stack ? redact(stack) : null,
    });
    appendFileSync(file, `${line}\n`, 'utf8');
  } catch {
    // Never let crash logging take down the process.
  }
}

export function recordCrash(kind: string, reason: unknown): void {
  if (reason instanceof Error) appendCrash(kind, reason.message, reason.stack);
  else appendCrash(kind, String(reason));
}

/** Local crash/metrics sink with path + secret redaction (private-alpha). */
export function installCrashLogging(): void {
  process.on('uncaughtException', (error) => recordCrash('uncaughtException', error));
  process.on('unhandledRejection', (reason) => recordCrash('unhandledRejection', reason));
  app.on('render-process-gone', (_event, _webContents, details) => {
    appendCrash('render-process-gone', details.reason, JSON.stringify(details));
  });
  app.on('child-process-gone', (_event, details) => {
    appendCrash('child-process-gone', details.type, JSON.stringify(details));
  });
}
