import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { delimiter, join } from 'node:path';
import { TranscriberMissingError, type TranscriptWord } from './caption-lines';
import { runFfmpeg } from './ffmpeg';

export * from './caption-lines';

const isFile = (path: string): Promise<boolean> => fs.stat(path).then((stat) => stat.isFile(), () => false);

let installed: { program: string; model: string } | null = null;

/** Files that the app downloaded itself. They are used only when no other ones are set in the environment. */
export function setInstalledTranscriber(files: { program: string; model: string } | null): void {
  installed = files;
}

/** whisper.cpp and its model. WHISPER_PATH and WHISPER_MODEL name the two files; the program can also be on PATH. */
export async function findTranscriber(env: NodeJS.ProcessEnv = process.env): Promise<{ program: string; model: string } | null> {
  const model = env.WHISPER_MODEL?.trim();
  if (!model || !(await isFile(model))) return findInstalled();
  const name = process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli';
  const candidates = [env.WHISPER_PATH?.trim(), ...(env.PATH ?? '').split(delimiter).filter(Boolean).map((dir) => join(dir, name))];
  for (const program of candidates) if (program && (await isFile(program))) return { program, model };
  return findInstalled();
}

async function findInstalled(): Promise<{ program: string; model: string } | null> {
  return installed && (await isFile(installed.program)) && (await isFile(installed.model)) ? installed : null;
}

/** Whether speech can be written down on this computer now. Asked again each time, because the files can arrive later. */
export async function speechStatus(env: NodeJS.ProcessEnv = process.env): Promise<{ ready: boolean }> {
  return { ready: (await findTranscriber(env)) !== null };
}

/** Pieces that start without a space belong to the word before them. Sounds such as [BLANK_AUDIO] are left out. */
export function parseWhisperWords(json: unknown): TranscriptWord[] {
  const pieces = (json as { transcription?: { text?: string; offsets?: { from?: number; to?: number } }[] } | null)?.transcription ?? [];
  const words: TranscriptWord[] = [];
  let inNote = false;
  for (const { text = '', offsets } of pieces) {
    const plain = text.trim();
    if (!plain || !Number.isFinite(offsets?.from) || !Number.isFinite(offsets?.to)) continue;
    if (/^[[(]/.test(plain)) inNote = true;
    if (inNote) {
      if (/[\])][.,]?$/.test(plain)) inNote = false;
      continue;
    }
    const startSeconds = offsets!.from! / 1000;
    const endSeconds = Math.max(startSeconds, offsets!.to! / 1000);
    const last = words.at(-1);
    if (last && !/^\s/.test(text)) Object.assign(last, { text: last.text + plain, endSeconds });
    else words.push({ text: plain, startSeconds, endSeconds });
  }
  return words;
}

/** Whisper always listens to 30 seconds, which are 1500 steps. Skipping the empty rest makes a short request about twice as fast. */
export function audioContext(seconds: number): number {
  return Math.min(1500, Math.max(512, Math.ceil(seconds * 50) + 200));
}

/** Writes down what is said, on this computer. Nothing is uploaded. */
export async function transcribe(absolutePath: string, workDir: string, opts: { signal?: AbortSignal; onProgress?: (fraction: number) => void; prompt?: string } = {}): Promise<TranscriptWord[]> {
  const found = await findTranscriber();
  if (!found) throw new TranscriberMissingError();
  await fs.mkdir(workDir, { recursive: true });
  const dir = await fs.mkdtemp(join(workDir, 'speech-'));
  try {
    const wav = join(dir, 'sound.wav');
    await runFfmpeg(['-y', '-i', absolutePath, '-map', '0:a:0', '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav], { signal: opts.signal });
    const out = join(dir, 'words');
    const request = opts.prompt ? ['--prompt', opts.prompt, '-ac', String(audioContext((await fs.stat(wav)).size / 32_000))] : [];
    await new Promise<void>((resolve, reject) => {
      const child = execFile(found.program, ['-m', found.model, '-f', wav, '-oj', '-of', out, '-ml', '1', '-np', '-pp', '-t', '4', ...request], { windowsHide: true, signal: opts.signal, maxBuffer: 16 * 1024 * 1024 }, (error) =>
        error ? reject(opts.signal?.aborted ? new Error('Cancelled') : new Error('The speech in this file could not be written down.')) : resolve(),
      );
      child.stderr?.on('data', (chunk: string | Buffer) => {
        const percent = [...String(chunk).matchAll(/progress\s*=\s*(\d+)%/g)].at(-1)?.[1];
        if (percent) opts.onProgress?.(Math.min(1, Number(percent) / 100));
      });
    });
    return parseWhisperWords(JSON.parse(await fs.readFile(`${out}.json`, 'utf8')));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

/** Words of the editor, so that a short request is understood better. */
const REQUEST_WORDS = 'Split the clip at the playhead. Trim it to five seconds. Remove the silences. Close the gaps. Zoom in. Add captions. Export the timeline. Apply. Undo.';

/** Writes down one spoken request. The recording is deleted when this ends. */
export async function transcribeRequest(recording: Uint8Array, workDir: string, opts: { signal?: AbortSignal } = {}): Promise<string> {
  await fs.mkdir(workDir, { recursive: true });
  const dir = await fs.mkdtemp(join(workDir, 'request-'));
  try {
    const file = join(dir, 'request.webm');
    await fs.writeFile(file, recording);
    const words = await transcribe(file, dir, { ...opts, prompt: REQUEST_WORDS });
    // Whisper can put a lone full stop in front of the first word.
    return words.map((word) => word.text).join(' ').replace(/^[\s.,!?-]+/, '').trim();
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}
