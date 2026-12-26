import type { CaptionPreset } from '@acp/contracts';
import type { CaptionJobInput } from '@acp/ui';

export const CAPTION_IPC = {
  speechStatus: 'acp:captions:speech-status',
  start: 'acp:captions:start',
  get: 'acp:captions:get',
  cancel: 'acp:captions:cancel',
  set: 'acp:captions:set',
  saveSrt: 'acp:captions:save-srt',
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

export function parseSrt(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > MAX_SRT_CHARACTERS) return invalid();
  return value;
}
