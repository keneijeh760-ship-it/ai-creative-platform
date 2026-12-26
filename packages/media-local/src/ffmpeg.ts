import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { basename, delimiter, isAbsolute, join } from 'node:path';
import { redactPrivatePaths } from './redact';

export type FfmpegBinary = 'ffmpeg' | 'ffprobe';

export interface RunFfmpegOptions {
  /** Upper bound for captured output. The newest output is kept. */
  maxBuffer?: number;
  signal?: AbortSignal;
  cwd?: string;
  /** Seconds of output written so far, from FFmpeg's own progress report. */
  onProgress?: (outSeconds: number) => void;
  /** Receives raw output as it arrives instead of buffering it. */
  onStdout?: (chunk: Buffer) => void;
}

export class FfmpegCancelledError extends Error {
  constructor() {
    super('FFmpeg operation cancelled');
    this.name = 'FfmpegCancelledError';
  }
}

export class FfmpegMissingError extends Error {
  constructor(binary: FfmpegBinary) {
    const variable = binary === 'ffmpeg' ? 'FFMPEG_PATH' : 'FFPROBE_PATH';
    super(
      bundledFolder
        ? `${binary} is missing from the app. An antivirus program may have removed it. Install Creative Studio again.`
        : `${binary} is not available. Install FFmpeg and ensure it is on PATH, or set ${variable} to the program file.`,
    );
    this.name = 'FfmpegMissingError';
  }
}

const DEFAULT_MAX_BUFFER = 4 * 1024 * 1024;
const GENERIC_LINE =
  /^(?:did you mean file:.*|conversion failed!?|error (?:opening|initializing|closing) (?:input|output|filters)\b.*(?:files?|streams?)\.?|error opening (?:input|output) files?:.*|error opening (?:input|output) file .*\.|exiting normally.*|\[q\].*|press \[q\].*|frame=.*|size=.*|video:.*muxing overhead.*|last message repeated.*|terminating thread with return code.*|task finished with error code.*|nothing was written into output file.*)$/i;

const WINDOWS_ENCODER_FAILED = /could not find any MFT|MFPlat|mfplat\.dll|could not create MFT|Media ?Foundation/i;
const WINDOWS_ENCODER_MESSAGE =
  'Windows could not start its H.264 video encoder. On an N edition of Windows, install the Media Feature Pack in Settings, Optional features, then restart.';

const discovered = new Map<string, string>();
let bundledFolder: string | null = null;

/** The folder with the FFmpeg that comes with the installed app. Once set, copies elsewhere on the computer are not used. */
export function setBundledFfmpegFolder(folder: string | null): void {
  bundledFolder = folder;
}

async function isFile(path: string): Promise<boolean> {
  return fs.stat(path).then(
    (stat) => stat.isFile(),
    () => false,
  );
}

function searchDirectories(): string[] {
  const env = process.env;
  const onPath = (env.PATH ?? env.Path ?? '').split(delimiter).map((dir) => dir.replace(/^"|"$/g, ''));
  if (process.platform !== 'win32') return [...onPath, '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/snap/bin'];
  return [
    ...onPath,
    env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links'),
    env.USERPROFILE && join(env.USERPROFILE, 'scoop', 'shims'),
    join(env.ProgramData ?? 'C:\\ProgramData', 'chocolatey', 'bin'),
    join(env.ProgramFiles ?? 'C:\\Program Files', 'ffmpeg', 'bin'),
  ].filter((dir): dir is string => Boolean(dir));
}

/** Manual unzips usually land in <drive>\ffmpeg or <drive>\Tools\ffmpeg, often inside a versioned folder. */
async function unzippedDirectories(): Promise<string[]> {
  if (process.platform !== 'win32') return [];
  const found: string[] = [];
  for (const root of ['C:\\ffmpeg', 'D:\\ffmpeg', 'C:\\Tools\\ffmpeg', 'D:\\Tools\\ffmpeg']) {
    const children = await fs.readdir(root).catch(() => [] as string[]);
    if (children.length === 0) continue;
    found.push(join(root, 'bin'));
    for (const child of children.filter((name) => /^ffmpeg/i.test(name)).sort().reverse()) found.push(join(root, child, 'bin'));
  }
  return found;
}

/** Explicit override first, then the app's own copy. Without one: PATH, then the usual install folders. Falls back to the bare name so spawn reports ENOENT. */
export async function resolveFfmpegBinary(binary: FfmpegBinary): Promise<string> {
  const override = (binary === 'ffmpeg' ? process.env.FFMPEG_PATH : process.env.FFPROBE_PATH)?.trim();
  if (override) return override;
  if (bundledFolder) return join(bundledFolder, process.platform === 'win32' ? `${binary}.exe` : binary);
  const cacheKey = `${binary}|${process.env.PATH ?? ''}`;
  const known = discovered.get(cacheKey);
  if (known) return known;
  const fileName = process.platform === 'win32' ? `${binary}.exe` : binary;
  for (const list of [searchDirectories, unzippedDirectories]) {
    for (const dir of await list()) {
      if (!dir) continue;
      const candidate = join(dir, fileName);
      if (await isFile(candidate)) {
        discovered.set(cacheKey, candidate);
        return candidate;
      }
    }
  }
  return binary;
}

/** One readable line for the user: the most specific trailing message, without device paths. */
export function summarizeFfmpegError(stderr: string, args: string[] = []): string {
  let text = stderr;
  for (const arg of args) {
    if (isAbsolute(arg)) text = text.split(arg).join(basename(arg));
  }
  const lines = text
    .split(/\r\n|\r|\n/)
    .map((line) => line.replace(/^(?:\[[^\]]*\]\s*)+/, '').trim())
    .filter((line) => line.length > 0);
  const line = lines.filter((item) => !GENERIC_LINE.test(item)).at(-1) ?? lines.at(-1);
  return line ? redactPrivatePaths(line).slice(0, 300) : 'FFmpeg stopped without an error message.';
}

class TailBuffer {
  private chunks: Buffer[] = [];
  private size = 0;
  constructor(private readonly limit: number) {}

  push(chunk: Buffer): void {
    this.chunks.push(chunk);
    this.size += chunk.length;
    while (this.chunks.length > 1 && this.size - this.chunks[0]!.length >= this.limit) this.size -= this.chunks.shift()!.length;
  }

  buffer(): Buffer {
    const all = Buffer.concat(this.chunks);
    return all.length > this.limit ? all.subarray(all.length - this.limit) : all;
  }
}

/** Runs FFmpeg or ffprobe. An aborted run kills the process and settles only after it has exited, so its files can be removed. */
export async function runBinary(binary: FfmpegBinary, args: string[], opts: RunFfmpegOptions = {}): Promise<{ stdout: Buffer; stderr: string }> {
  if (opts.signal?.aborted) throw new FfmpegCancelledError();
  const command = await resolveFfmpegBinary(binary);
  if (opts.signal?.aborted) throw new FfmpegCancelledError();
  const limit = opts.maxBuffer ?? DEFAULT_MAX_BUFFER;
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true, cwd: opts.cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    const stdout = new TailBuffer(limit);
    const stderr = new TailBuffer(limit);
    let progressLine = '';
    let settled = false;
    const kill = () => void child.kill('SIGKILL');
    const settle = (finish: () => void) => {
      if (settled) return;
      settled = true;
      opts.signal?.removeEventListener('abort', kill);
      finish();
    };
    opts.signal?.addEventListener('abort', kill, { once: true });
    child.stdout.on('data', (chunk: Buffer) => {
      if (opts.onStdout) {
        opts.onStdout(chunk);
        return;
      }
      if (!opts.onProgress) {
        stdout.push(chunk);
        return;
      }
      progressLine += chunk.toString('latin1');
      const lines = progressLine.split('\n');
      progressLine = lines.pop() ?? '';
      for (const line of lines) {
        const match = /^out_time_us=(\d+)/.exec(line.trim());
        if (match && !opts.signal?.aborted) opts.onProgress(Number(match[1]) / 1_000_000);
      }
    });
    child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk));
    child.on('error', (error: NodeJS.ErrnoException) => {
      settle(() => {
        if (opts.signal?.aborted) reject(new FfmpegCancelledError());
        else if (error.code === 'ENOENT') reject(new FfmpegMissingError(binary));
        else reject(new Error(`Could not start ${binary} (${error.code ?? 'unknown error'}).`));
      });
    });
    child.on('close', (code) => {
      settle(() => {
        const text = stderr.buffer().toString('utf8');
        if (opts.signal?.aborted) reject(new FfmpegCancelledError());
        else if (code === 0) resolve({ stdout: stdout.buffer(), stderr: text });
        else if (args.includes('h264_mf') && WINDOWS_ENCODER_FAILED.test(text)) reject(new Error(WINDOWS_ENCODER_MESSAGE));
        else reject(new Error(summarizeFfmpegError(text, args)));
      });
    });
  });
}

export async function runFfmpeg(args: string[], opts: RunFfmpegOptions = {}): Promise<{ stdout: string; stderr: string }> {
  const reporting = opts.onProgress ? ['-progress', 'pipe:1', '-nostats', '-stats_period', '0.25'] : ['-nostats'];
  const { stdout, stderr } = await runBinary('ffmpeg', ['-hide_banner', '-nostdin', ...reporting, ...args], opts);
  return { stdout: stdout.toString('utf8'), stderr };
}

export async function runFfprobeJson(absolutePath: string, opts: { signal?: AbortSignal } = {}): Promise<unknown> {
  const { stdout } = await runBinary(
    'ffprobe',
    ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', absolutePath],
    opts,
  );
  return JSON.parse(stdout.toString('utf8'));
}
