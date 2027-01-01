import type { SpeechPhase, SpeechStatus } from '@acp/ui';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, promises as fs } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';

export interface SpeechFile {
  name: string;
  purpose: string;
  license: string;
  url: string;
  sizeBytes: number;
  sha256: string;
}

/** Both addresses name one exact version. The checksum decides whether a file is used, not the website. */
export const SPEECH_PROGRAM: SpeechFile = {
  name: 'whisper-bin-x64.zip',
  purpose: 'whisper.cpp b5130, the program that turns speech into text',
  license: 'MIT',
  url: 'https://github.com/ggml-org/whisper.cpp/releases/download/b5130/whisper-bin-x64.zip',
  sizeBytes: 8_573_270,
  sha256: 'f9ec6c52a2e949b62ab51fa21d0d497958f9e41c3010c157c4e42932d5316f3c',
};
export const SPEECH_MODEL: SpeechFile = {
  name: 'ggml-small.en-q5_1.bin',
  purpose: 'Whisper small model for English, by OpenAI',
  license: 'MIT',
  url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-small.en-q5_1.bin',
  sizeBytes: 190_098_681,
  sha256: 'bfdff4894dcb76bbf647d56263ea2a96645423f1669176f4844a1bf8e478ad30',
};

/** STATUS_DLL_NOT_FOUND: the program needs a library that Windows does not have. */
const DLL_NOT_FOUND = 0xc0000135;
const STALL_MS = 45_000;
const REPORT_MS = 200;
const PROGRAM_PARTS = ['Release/whisper-cli.exe', 'Release/whisper.dll', 'Release/ggml*.dll'];

class SpeechSetupError extends Error {}
class RuntimeMissingError extends Error {}

export interface SpeechSetupOptions {
  folder: string;
  fetch: (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<Response>;
  onChange?: (status: SpeechStatus) => void;
  files?: { program: SpeechFile; model: SpeechFile };
  stallMs?: number;
}

/**
 * Downloads the speech program and its model after the user agrees. Unfinished files stay in `download`, so a later
 * start goes on from there. The final names appear only after the checksum matched and the program has run once.
 */
export class SpeechSetup {
  readonly program: string;
  readonly model: string;
  private readonly files: { program: SpeechFile; model: SpeechFile };
  private readonly partFolder: string;
  private readonly programFolder: string;
  private running: { controller: AbortController; done: Promise<void> } | null = null;
  private phase: SpeechPhase = 'missing';
  private error: string | null = null;
  private received = new Map<string, number>();
  private lastReport = 0;

  constructor(private readonly options: SpeechSetupOptions) {
    this.files = options.files ?? { program: SPEECH_PROGRAM, model: SPEECH_MODEL };
    this.partFolder = join(options.folder, 'download');
    this.programFolder = join(options.folder, 'whisper-b5130');
    this.program = join(this.programFolder, 'whisper-cli.exe');
    this.model = join(options.folder, this.files.model.name);
  }

  async status(): Promise<SpeechStatus> {
    if (!this.running) await this.look();
    return this.snapshot();
  }

  start(): void {
    if (this.running) return;
    const controller = new AbortController();
    this.phase = 'downloading';
    this.error = null;
    const done = this.run(controller.signal).finally(async () => {
      this.running = null;
      await this.look();
      this.report();
    });
    this.running = { controller, done };
  }

  async cancel(): Promise<void> {
    this.running?.controller.abort();
    await this.running?.done;
  }

  async discard(): Promise<void> {
    await this.cancel();
    this.error = null;
    this.phase = 'missing';
    await fs.rm(this.partFolder, { recursive: true, force: true });
    await this.look();
    this.report();
  }

  /** For tests and for quitting: resolves when no work is left. */
  async settled(): Promise<void> {
    await this.running?.done;
  }

  private async run(signal: AbortSignal): Promise<void> {
    try {
      await fs.mkdir(this.partFolder, { recursive: true });
      await this.look();
      this.phase = 'downloading';
      await this.checkSpace();
      this.report();
      const { program, model } = this.files;
      if (!(await sizeOf(this.program))) await this.fetchFile(program, signal);
      if ((await sizeOf(this.model)) !== model.sizeBytes) {
        await this.fetchFile(model, signal);
        await fs.rename(this.part(model), this.model);
      }
      if (!(await sizeOf(this.program))) await this.installProgram(signal);
      await fs.rm(this.partFolder, { recursive: true, force: true });
      this.phase = 'ready';
    } catch (error) {
      if (error instanceof RuntimeMissingError) this.phase = 'needs-runtime';
      else {
        this.phase = 'paused';
        this.error = signal.aborted ? null : describe(error);
      }
    }
  }

  /** Reads the real state from the disk, because files can go away between two calls. */
  private async look(): Promise<void> {
    const { program, model } = this.files;
    const programReady = Boolean(await sizeOf(this.program));
    const modelReady = (await sizeOf(this.model)) === model.sizeBytes;
    this.received.set(program.name, programReady ? program.sizeBytes : await sizeOf(this.part(program)));
    this.received.set(model.name, modelReady ? model.sizeBytes : await sizeOf(this.part(model)));
    if (this.running) return;
    if (programReady && modelReady) this.phase = 'ready';
    else if (this.phase !== 'needs-runtime' || this.total() < program.sizeBytes + model.sizeBytes)
      this.phase = this.total() > 0 ? 'paused' : 'missing';
  }

  private async checkSpace(): Promise<void> {
    const { program, model } = this.files;
    const missing = program.sizeBytes + model.sizeBytes - this.total();
    const disk = await fs.statfs(this.options.folder).catch(() => null);
    // Room for the unpacked program as well.
    if (disk && missing > 0 && disk.bavail * disk.bsize < missing + 50_000_000)
      throw new SpeechSetupError(`The disk needs ${Math.ceil((missing + 50_000_000) / 1_000_000)} MB of free space for this.`);
  }

  private async fetchFile(file: SpeechFile, signal: AbortSignal): Promise<void> {
    const part = this.part(file);
    let have = await sizeOf(part);
    if (have > file.sizeBytes) {
      await fs.rm(part, { force: true });
      have = 0;
    }
    this.setPhase('downloading');
    if (have < file.sizeBytes) await this.download(file, part, have, signal);
    this.setPhase('checking');
    const sha256 = await hashFile(part, signal);
    if (sha256 === file.sha256) return;
    await fs.rm(part, { force: true });
    this.received.set(file.name, 0);
    throw new SpeechSetupError(`${file.name} did not match its checksum, so it was deleted and not used. Try again.`);
  }

  private async download(file: SpeechFile, part: string, have: number, signal: AbortSignal): Promise<void> {
    // A connection that stays open without sending anything would otherwise wait for ever.
    const stalled = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    const alive = () => {
      clearTimeout(timer);
      timer = setTimeout(() => stalled.abort(), this.options.stallMs ?? STALL_MS);
    };
    alive();
    try {
      const response = await this.options.fetch(file.url, {
        headers: { 'accept-encoding': 'identity', ...(have > 0 ? { range: `bytes=${have}-` } : {}) },
        signal: AbortSignal.any([signal, stalled.signal]),
      });
      if (!response.ok || !response.body) throw new SpeechSetupError(`The download site answered with error ${response.status}. Try again later.`);
      const resumed = have > 0 && response.status === 206 && response.headers.get('content-range')?.startsWith(`bytes ${have}-`);
      let written = resumed ? have : 0;
      this.received.set(file.name, written);
      const body = Readable.fromWeb(response.body as WebReadableStream);
      body.on('data', (chunk: Buffer) => {
        alive();
        written += chunk.length;
        // The size is known, so a server that sends more is wrong.
        if (written > file.sizeBytes) body.destroy(new SpeechSetupError(`${file.name} is larger than expected. Try again later.`));
        this.received.set(file.name, Math.min(written, file.sizeBytes));
        this.report(REPORT_MS);
      });
      await pipeline(body, createWriteStream(part, { flags: resumed ? 'a' : 'w' }));
      if (written < file.sizeBytes) throw new SpeechSetupError('The connection closed before the file was complete. Continue the download to get the rest.');
    } catch (error) {
      if (stalled.signal.aborted && !signal.aborted)
        throw new SpeechSetupError('Nothing has arrived for a while. Check the connection, then continue the download.');
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  private async installProgram(signal: AbortSignal): Promise<void> {
    this.setPhase('checking');
    const unpacked = join(this.partFolder, 'program');
    await fs.rm(unpacked, { recursive: true, force: true });
    await fs.mkdir(unpacked, { recursive: true });
    // Part of Windows since version 1803. The full path, so that no other tar on the computer is used.
    const tar = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
    const unpackedCode = await run(tar, ['-xf', this.part(this.files.program), '-C', unpacked, '--strip-components', '1', ...PROGRAM_PARTS], signal);
    if (unpackedCode !== 0) throw new SpeechSetupError('The speech program could not be unpacked. Try again.');
    const code = await run(join(unpacked, 'whisper-cli.exe'), ['--help'], signal);
    if (code === DLL_NOT_FOUND) throw new RuntimeMissingError();
    if (code !== 0) throw new SpeechSetupError('The speech program does not start on this computer.');
    await fs.rm(this.programFolder, { recursive: true, force: true });
    await fs.rename(unpacked, this.programFolder);
  }

  private part(file: SpeechFile): string {
    return join(this.partFolder, `${file.name}.part`);
  }

  private total(): number {
    return [...this.received.values()].reduce((sum, bytes) => sum + bytes, 0);
  }

  private setPhase(phase: SpeechPhase): void {
    this.phase = phase;
    this.report();
  }

  private report(minimumGapMs = 0): void {
    const now = Date.now();
    if (minimumGapMs > 0 && now - this.lastReport < minimumGapMs) return;
    this.lastReport = now;
    this.options.onChange?.(this.snapshot());
  }

  private snapshot(): SpeechStatus {
    const files = [this.files.program, this.files.model];
    return {
      phase: this.phase,
      receivedBytes: this.total(),
      totalBytes: files.reduce((sum, file) => sum + file.sizeBytes, 0),
      sources: files.map(({ name, purpose, license, sizeBytes, url }) => ({ name, purpose, license, sizeBytes, host: new URL(url).host })),
      error: this.error,
    };
  }
}

const sizeOf = (path: string): Promise<number> => fs.stat(path).then((stat) => (stat.isFile() ? stat.size : 0), () => 0);

async function hashFile(path: string, signal: AbortSignal): Promise<string> {
  const hash = createHash('sha256');
  await pipeline(createReadStream(path, { highWaterMark: 1 << 20 }), hash, { signal });
  return hash.digest('hex');
}

/** Resolves to the exit code. Rejects when Windows cannot start the program at all, or on a cancel. */
function run(program: string, args: string[], signal: AbortSignal): Promise<number> {
  return new Promise((resolve, reject) => {
    execFile(program, args, { windowsHide: true, signal, timeout: 60_000, maxBuffer: 4 * 1024 * 1024 }, (error) => {
      if (!error) resolve(0);
      else if (typeof error.code === 'number') resolve(error.code >>> 0);
      else reject(signal.aborted ? error : new SpeechSetupError('Windows or an antivirus program stopped the speech program. Try again.'));
    });
  });
}

function describe(error: unknown): string {
  if (error instanceof SpeechSetupError) return error.message;
  const code = (error as NodeJS.ErrnoException | null)?.code;
  if (code === 'ENOSPC') return 'The disk is full. Free some space, then continue the download.';
  if (code === 'EACCES' || code === 'EPERM' || code === 'EBUSY') return 'Windows or an antivirus program blocked one of the files. Try again.';
  return 'The download stopped. Check the connection, then continue.';
}
