/** From heard words to captions. Pure logic, used by the desktop and in the browser. */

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

/** What whisper writes at a time: a word, or a part of one, with the space before it. */
export interface HeardPiece {
  text: string;
  startSeconds: number;
  endSeconds: number;
  /** The times are measured, and not a guess of whisper. */
  aligned: boolean;
}

/** After a comma or a full stop the next word follows at once in fluent speech. Only a longer gap is a pause. */
const PAUSE_SECONDS = 0.6;

/** Pieces that start without a space belong to the word before them. Sounds such as [BLANK_AUDIO] are left out. */
export function joinPieces(pieces: readonly HeardPiece[]): TranscriptWord[] {
  const words: TranscriptWord[] = [];
  let inNote = false;
  for (const { text, aligned, ...times } of pieces) {
    const plain = text.trim();
    if (/^[[(]/.test(plain)) inNote = true;
    if (inNote) {
      if (/[\])][.,]?$/.test(plain)) inNote = false;
      continue;
    }
    const last = words.at(-1);
    const startSeconds = Math.max(last?.startSeconds ?? 0, times.startSeconds);
    const endSeconds = Math.max(startSeconds, times.endSeconds);
    if (last && aligned && /^\p{P}+$/u.test(text) && endSeconds - startSeconds >= PAUSE_SECONDS) Object.assign(last, { text: last.text + plain, endSeconds: Math.max(last.startSeconds, startSeconds) });
    else if (last && !/^\s/.test(text)) Object.assign(last, { text: last.text + plain, endSeconds });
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
