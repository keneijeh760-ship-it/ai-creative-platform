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
  /** When each word is said, on the clock of the clip. */
  wordStarts: number[];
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

/** Whisper stretches words over the silence around them. The measured silences give the true edges back. */
export function fitWordsToSound(words: readonly TranscriptWord[], silences: readonly { startSeconds: number; endSeconds: number }[]): TranscriptWord[] {
  const fitted: TranscriptWord[] = [];
  const fit = (word: TranscriptWord, i: number): TranscriptWord => {
    let { startSeconds, endSeconds } = word;
    const around = silences.find((silence) => silence.startSeconds <= startSeconds && silence.endSeconds >= endSeconds);
    if (around) {
      // Words stay in order: when the word before was moved past this silence, this one follows it.
      const opens = i === 0 || /[.!?,]["')]?$/.test(words[i - 1]!.text) || fitted[i - 1]!.startSeconds >= around.endSeconds;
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
  };
  words.forEach((word, i) => fitted.push(fit(word, i)));
  return fitted;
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
      last.endSeconds = Math.max(last.endSeconds, endSeconds);
      last.wordStarts.push(startSeconds);
      count += 1;
    } else {
      cues.push({ startSeconds, endSeconds, text: word.text, wordStarts: [startSeconds] });
      count = 1;
    }
  }
  // Each caption stays until the next one when the gap is short, so the text does not flicker.
  return cues.map((cue, i) => {
    const next = cues[i + 1]?.startSeconds ?? clip.durationSeconds;
    return { ...cue, endSeconds: Math.max(cue.startSeconds, Math.min(clip.durationSeconds, next - cue.endSeconds < 0.6 ? next : cue.endSeconds + 0.2)) };
  });
}

const MAX_CUES = 500;
const MAX_CUE_CHARACTERS = 200;

const FLASH_SECONDS = 0.3;

/** A word such as "First," can be over before anyone has read it, so it is shown with the words after it. No word is left out. */
function joinFlashes(cues: readonly CaptionLine[]): CaptionLine[] {
  const joined: CaptionLine[] = [];
  for (const cue of cues) {
    const last = joined.at(-1);
    if (last && last.endSeconds - last.startSeconds < FLASH_SECONDS && cue.startSeconds - last.endSeconds < 0.05)
      Object.assign(last, { text: `${last.text} ${cue.text}`, endSeconds: cue.endSeconds, wordStarts: [...last.wordStarts, ...cue.wordStarts] });
    else joined.push({ ...cue });
  }
  // Nothing comes after the last one, so without any length it goes with the words before it.
  const last = joined.at(-1);
  if (last && last.endSeconds <= last.startSeconds) {
    const before = joined.at(-2);
    if (before) {
      joined.pop();
      Object.assign(before, { text: `${before.text} ${last.text}`, endSeconds: last.endSeconds, wordStarts: [...before.wordStarts, ...last.wordStarts] });
    } else last.startSeconds = Math.max(0, last.endSeconds - FLASH_SECONDS);
  }
  return joined;
}

/** Captions that a clip can store. A long clip gets longer captions, so that they stay under the limit of one clip. */
export function toClipCaptions(words: readonly TranscriptWord[], clip: { inPointSeconds: number; durationSeconds: number }): CaptionLine[] {
  for (const [maxWords, maxCharacters] of [[4, 26], [8, 48], [14, 84], [28, 168]] as const) {
    const cues = joinFlashes(toCaptions(words, clip, maxWords, maxCharacters));
    if (cues.length <= MAX_CUES) return cues.map((cue) => ({ ...cue, text: cue.text.slice(0, MAX_CUE_CHARACTERS) }));
  }
  throw new Error('A clip has too much speech for its captions. Split it into shorter clips first.');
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
