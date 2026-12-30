import type { CaptionPreset } from '@acp/contracts';
import type { CaptionJobInput, ShortPart } from '@acp/ui';

export const CAPTION_IPC = {
  speechStatus: 'acp:captions:speech-status',
  start: 'acp:captions:start',
  get: 'acp:captions:get',
  cancel: 'acp:captions:cancel',
  set: 'acp:captions:set',
  saveSrt: 'acp:captions:save-srt',
  hear: 'acp:captions:hear',
  words: 'acp:captions:words',
  listen: 'acp:captions:listen',
  makeShorts: 'acp:captions:make-shorts',
} as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Written out here: the schema in contracts would put its whole library in the preload script. */
const PRESETS: readonly CaptionPreset[] = ['hormozi_pop', 'clean_lower'];
/** Far more than a day of captions needs. */
const MAX_SRT_CHARACTERS = 5_000_000;

const invalid = (): never => {
  throw new Error('Invalid caption request');
};

export function parseCaptionId(value: unknown): string {
  return typeof value === 'string' && UUID.test(value) ? value : invalid();
}

export function parseCaptionJobInput(value: unknown): CaptionJobInput {
  const { clipIds, preset } = (value ?? {}) as Record<string, unknown>;
  const style = PRESETS.find((name) => name === preset) ?? invalid();
  if (clipIds === null) return { clipIds: null, preset: style };
  if (!Array.isArray(clipIds) || clipIds.length === 0 || clipIds.length > 200) return invalid();
  return { clipIds: clipIds.map(parseCaptionId), preset: style };
}

export function parseAssetIds(value: unknown): string[] {
  return Array.isArray(value) && value.length > 0 && value.length <= 1000 ? value.map(parseCaptionId) : invalid();
}

export function parseShorts(value: unknown): { parts: ShortPart[]; tall: boolean } {
  const { parts, tall } = (value ?? {}) as Record<string, unknown>;
  if (!Array.isArray(parts) || parts.length === 0 || parts.length > 5 || typeof tall !== 'boolean') return invalid();
  return {
    tall,
    parts: parts.map((part) => {
      const { name, start, end } = (part ?? {}) as Record<string, unknown>;
      if (typeof name !== 'string' || !name.trim() || name.length > 200 || typeof start !== 'number' || typeof end !== 'number') return invalid();
      // Written like this so that NaN fails too.
      return start >= 0 && end >= start + 1 && end <= 86_400 ? { name: name.trim(), start, end } : invalid();
    }),
  };
}

/** A minute of speech is about 1 MB at most. */
const MAX_RECORDING_BYTES = 4_000_000;

/** Only WebM, which is what the recorder in the window makes. */
export function parseRecording(value: unknown): Uint8Array {
  if (!(value instanceof Uint8Array) || value.length < 100 || value.length > MAX_RECORDING_BYTES) return invalid();
  return [0x1a, 0x45, 0xdf, 0xa3].every((byte, i) => value[i] === byte) ? value : invalid();
}

export function parseSrt(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > MAX_SRT_CHARACTERS) return invalid();
  return value;
}
