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

interface WhisperPiece {
  text?: string;
  offsets?: { from?: number; to?: number };
  tokens?: { t_dtw?: number }[];
}

/** How late the times come that whisper reads from its attention, measured against speech with known word times. */
const ALIGNED_LATE_SECONDS = 0.14;
/** After a comma or a full stop the next word follows at once in fluent speech. Only a longer gap is a pause. */
const PAUSE_SECONDS = 0.6;

/** When a piece starts, in seconds: from the alignment in hundredths of a second where there is one, else from the guess of whisper. */
function pieceStart({ offsets, tokens }: WhisperPiece): number {
  const aligned = tokens?.find((token) => (token.t_dtw ?? -1) >= 0)?.t_dtw;
  return aligned === undefined ? offsets!.from! / 1000 : Math.max(0, aligned / 100 - ALIGNED_LATE_SECONDS);
}

/** Pieces that start without a space belong to the word before them. Sounds such as [BLANK_AUDIO] are left out. */
export function parseWhisperWords(json: unknown): TranscriptWord[] {
  const pieces = ((json as { transcription?: WhisperPiece[] } | null)?.transcription ?? []).filter(
    ({ text, offsets }) => text?.trim() && Number.isFinite(offsets?.from) && Number.isFinite(offsets?.to),
  );
  const words: TranscriptWord[] = [];
  let inNote = false;
  for (const [i, piece] of pieces.entries()) {
    const text = piece.text!;
    const plain = text.trim();
    if (/^[[(]/.test(plain)) inNote = true;
    if (inNote) {
      if (/[\])][.,]?$/.test(plain)) inNote = false;
      continue;
    }
    const last = words.at(-1);
    const aligned = piece.tokens?.some((token) => (token.t_dtw ?? -1) >= 0) === true;
    const startSeconds = Math.max(last?.startSeconds ?? 0, pieceStart(piece));
    const next = pieces[i + 1];
    const endSeconds = Math.max(startSeconds, aligned && next ? pieceStart(next) : piece.offsets!.to! / 1000);
    if (last && aligned && /^\p{P}+$/u.test(text) && endSeconds - startSeconds >= PAUSE_SECONDS) Object.assign(last, { text: last.text + plain, endSeconds: Math.max(last.startSeconds, startSeconds) });
    else if (last && !/^\s/.test(text)) Object.assign(last, { text: last.text + plain, endSeconds });
    else words.push({ text: plain, startSeconds, endSeconds });
  }
  return words;
}

/** Whisper always listens to 30 seconds, which are 1500 steps. Skipping the empty rest makes a short request about twice as fast. */
export function audioContext(seconds: number): number {
  return Math.min(1500, Math.max(512, Math.ceil(seconds * 50) + 200));
}

/** Without it whisper leaves these sounds out: of 135 in test speech it wrote none, and with it 110. */
const FILLER_WORDS = 'Um, so, uh, I was, um, thinking, uh, you know. Er, hmm.';

/** Measures when each word is said. Whisper needs to know its own size for that, which only the name of the file tells. */
export function wordTimeOptions(model: string): string[] {
  const size = /ggml-((?:tiny|base|small|medium)(?:\.en)?)(?:-q\w+)?\.bin$/.exec(model)?.[1];
  return size ? ['-dtw', size, '-nfa', '-ojf'] : [];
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
    const request = opts.prompt ? ['--prompt', opts.prompt, '-ac', String(audioContext((await fs.stat(wav)).size / 32_000))] : ['--prompt', FILLER_WORDS, '--carry-initial-prompt', ...wordTimeOptions(found.model)];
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
