import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { delimiter, join } from 'node:path';
import { runFfmpeg } from './ffmpeg';

export interface TranscriptWord {
  text: string;
  startSeconds: number;
  endSeconds: number;
}

export interface TranscriptLine {
  text: string;
  startSeconds: number;
  endSeconds: number;
}

export interface CaptionLine {
  startSeconds: number;
  endSeconds: number;
  text: string;
}

export class TranscriberMissingError extends Error {
  constructor() {
    super('Speech recognition is not set up on this computer.');
    this.name = 'TranscriberMissingError';
  }
}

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

/** Whisper stretches words over the silence around them. The measured silences give the true edges back. */
export function fitWordsToSound(words: readonly TranscriptWord[], silences: readonly { startSeconds: number; endSeconds: number }[]): TranscriptWord[] {
  return words.map((word, i) => {
    let { startSeconds, endSeconds } = word;
    const around = silences.find((silence) => silence.startSeconds <= startSeconds && silence.endSeconds >= endSeconds);
    if (around) {
      const opens = i === 0 || /[.!?,]["')]?$/.test(words[i - 1]!.text);
      const edge = opens ? around.endSeconds : around.startSeconds;
      return { ...word, startSeconds: edge, endSeconds: edge };
    }
    for (const silence of silences) {
      if (silence.startSeconds <= startSeconds && silence.endSeconds > startSeconds && silence.endSeconds < endSeconds) startSeconds = silence.endSeconds;
      if (silence.endSeconds >= endSeconds && silence.startSeconds < endSeconds && silence.startSeconds > startSeconds) endSeconds = silence.startSeconds;
      if (silence.startSeconds > startSeconds && silence.endSeconds < endSeconds) {
        if (silence.startSeconds - startSeconds >= endSeconds - silence.endSeconds) endSeconds = silence.startSeconds;
        else startSeconds = silence.endSeconds;
      }
    }
    return { ...word, startSeconds, endSeconds };
  });
}

/** One line per sentence. A long pause also ends a line, so a broken-off take stands alone. */
export function toLines(words: readonly TranscriptWord[], maxPause = 0.7): TranscriptLine[] {
  const lines: TranscriptLine[] = [];
  let open = false;
  for (const word of words) {
    const last = lines.at(-1);
    if (open && last && word.startSeconds - last.endSeconds <= maxPause) {
      last.text += ` ${word.text}`;
      last.endSeconds = word.endSeconds;
    } else lines.push({ ...word });
    open = !/[.!?]["')]?$/.test(word.text);
  }
  return lines;
}

/** Short captions for one clip, in times from the start of that clip. */
export function toCaptions(words: readonly TranscriptWord[], clip: { inPointSeconds: number; durationSeconds: number }, maxWords = 4, maxCharacters = 26): CaptionLine[] {
  const end = clip.inPointSeconds + clip.durationSeconds;
  const cues: CaptionLine[] = [];
  let count = 0;
  for (const word of words) {
    const middle = (word.startSeconds + word.endSeconds) / 2;
    if (middle < clip.inPointSeconds || middle > end) continue;
    const startSeconds = Math.max(0, word.startSeconds - clip.inPointSeconds);
    const endSeconds = Math.min(clip.durationSeconds, word.endSeconds - clip.inPointSeconds);
    const last = cues.at(-1);
    const joins = last && count < maxWords && last.text.length + word.text.length < maxCharacters && startSeconds - last.endSeconds < 0.5 && !/[.!?,]$/.test(last.text);
    if (joins) {
      last.text += ` ${word.text}`;
      last.endSeconds = endSeconds;
      count += 1;
    } else {
      cues.push({ startSeconds, endSeconds, text: word.text });
      count = 1;
    }
  }
  // Each caption stays until the next one when the gap is short, so the text does not flicker.
  return cues
    .map((cue, i) => {
      const next = cues[i + 1]?.startSeconds ?? clip.durationSeconds;
      return { ...cue, endSeconds: Math.min(clip.durationSeconds, next - cue.endSeconds < 0.6 ? next : cue.endSeconds + 0.2) };
    })
    .filter((cue) => cue.endSeconds > cue.startSeconds);
}

/** Writes down what is said, on this computer. Nothing is uploaded. */
export async function transcribe(absolutePath: string, workDir: string, opts: { signal?: AbortSignal } = {}): Promise<TranscriptWord[]> {
  const found = await findTranscriber();
  if (!found) throw new TranscriberMissingError();
  await fs.mkdir(workDir, { recursive: true });
  const dir = await fs.mkdtemp(join(workDir, 'speech-'));
  try {
    const wav = join(dir, 'sound.wav');
    await runFfmpeg(['-y', '-i', absolutePath, '-map', '0:a:0', '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav], { signal: opts.signal });
    const out = join(dir, 'words');
    await new Promise<void>((resolve, reject) => {
      execFile(found.program, ['-m', found.model, '-f', wav, '-oj', '-of', out, '-ml', '1', '-np', '-t', '4'], { windowsHide: true, signal: opts.signal, maxBuffer: 16 * 1024 * 1024 }, (error) =>
        error ? reject(opts.signal?.aborted ? new Error('Cancelled') : new Error('The speech in this file could not be written down.')) : resolve(),
      );
    });
    return parseWhisperWords(JSON.parse(await fs.readFile(`${out}.json`, 'utf8')));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}
