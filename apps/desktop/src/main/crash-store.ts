import type { CrashReportStatus } from '@acp/ui';
import { appendFileSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const MAX_LOG_BYTES = 2_000_000;

export function redact(text: string, home: string): string {
  // The home folder goes first, so that the account name is gone even from text that the path rules do not match.
  return [home, home.replace(/\\/g, '/')]
    .filter((path) => path.length > 3)
    .reduce((result, path) => result.split(path).join('[HOME]'), text)
    .replace(/(API_KEY|TOKEN|PASSWORD|SECRET|DATABASE_URL)=([^\s]+)/gi, '$1=[REDACTED]')
    // Folder and file names can contain spaces, so everything up to a quote, bracket, line break or ": " goes.
    .replace(/(?:(?<![A-Za-z])[A-Za-z]:|\[HOME\])[\\/](?:(?!: )[^"'<>|()\r\n])*/g, redactedPath)
    .replace(/\/(?:Users|home)\/(?:(?!: )[^"'<>|()\r\n])*/g, redactedPath);
}

/** Keeps the line number at the end of a stack frame, which is what makes the report useful. */
function redactedPath(path: string): string {
  return `[REDACTED_PATH]${/:\d+:\d+$/.exec(path)?.[0] ?? ''}`;
}

/**
 * Off until the user turns it on. Everything here is synchronous on purpose: the process may be about to exit.
 */
export class CrashLog {
  readonly file: string;
  private readonly folder: string;
  private readonly previous: string;
  private readonly settings: string;

  constructor(
    userData: string,
    private readonly home: string,
    private readonly versions: Record<string, string>,
  ) {
    this.folder = join(userData, 'diagnostics');
    this.file = join(this.folder, 'crashes.jsonl');
    this.previous = join(this.folder, 'crashes.previous.jsonl');
    this.settings = join(this.folder, 'settings.json');
  }

  status(): CrashReportStatus {
    return { enabled: this.enabled(), sizeBytes: sizeOf(this.file) };
  }

  setEnabled(enabled: boolean): CrashReportStatus {
    mkdirSync(this.folder, { recursive: true });
    writeFileSync(this.settings, JSON.stringify({ crashReports: enabled }), 'utf8');
    return this.status();
  }

  remove(): CrashReportStatus {
    rmSync(this.file, { force: true });
    rmSync(this.previous, { force: true });
    return this.status();
  }

  append(kind: string, message: string, stack?: string): void {
    try {
      if (!this.enabled()) return;
      mkdirSync(this.folder, { recursive: true });
      if (sizeOf(this.file) > MAX_LOG_BYTES) renameSync(this.file, this.previous);
      const entry = {
        at: new Date().toISOString(),
        ...this.versions,
        kind,
        message: redact(message, this.home),
        stack: stack ? redact(stack, this.home) : null,
      };
      appendFileSync(this.file, `${JSON.stringify(entry)}\n`, 'utf8');
    } catch {
      // Never let crash logging take down the process.
    }
  }

  private enabled(): boolean {
    try {
      return (JSON.parse(readFileSync(this.settings, 'utf8')) as { crashReports?: unknown }).crashReports === true;
    } catch {
      return false;
    }
  }
}

const sizeOf = (path: string): number => statSync(path, { throwIfNoEntry: false })?.size ?? 0;
