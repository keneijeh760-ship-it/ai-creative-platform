import { app } from 'electron';
import { promises as fs } from 'node:fs';
import { join } from 'node:path';

function redact(text: string): string {
  return text
    .replace(/[A-Za-z]:\\[^\s"']+/g, '[REDACTED_PATH]')
    .replace(/\/(?:Users|home)\/[^\s"']+/g, '[REDACTED_PATH]')
    .replace(/(API_KEY|TOKEN|PASSWORD|SECRET|DATABASE_URL)=([^\s]+)/gi, '$1=[REDACTED]');
}

async function appendCrash(kind: string, message: string, stack?: string): Promise<void> {
  try {
    const dir = join(app.getPath('userData'), 'diagnostics');
    await fs.mkdir(dir, { recursive: true });
    const line = JSON.stringify({
      at: new Date().toISOString(),
      kind,
      message: redact(message),
      stack: stack ? redact(stack) : null,
    });
    await fs.appendFile(join(dir, 'crashes.jsonl'), `${line}\n`, 'utf8');
  } catch {
    // Never let crash logging take down the process.
  }
}

/** Local crash/metrics sink with path + secret redaction (private-alpha). */
export function installCrashLogging(): void {
  process.on('uncaughtException', (error) => {
    void appendCrash('uncaughtException', error.message, error.stack);
  });
  process.on('unhandledRejection', (reason) => {
    const message = reason instanceof Error ? reason.message : String(reason);
    const stack = reason instanceof Error ? reason.stack : undefined;
    void appendCrash('unhandledRejection', message, stack);
  });
  app.on('render-process-gone', (_event, _webContents, details) => {
    void appendCrash('render-process-gone', details.reason, JSON.stringify(details));
  });
  app.on('child-process-gone', (_event, details) => {
    void appendCrash('child-process-gone', details.type, JSON.stringify(details));
  });
}
