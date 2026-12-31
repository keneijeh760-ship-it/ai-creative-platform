import {
  ClipEffects,
  RationalTime,
  TrackKind,
  TextTitles,
  TrackRole,
  type ClipView,
  type CompositionView,
  type TrackView,
} from '@acp/contracts';
import { parseRetiming, parseSoundSettings, type SoundPart, type SoundSettings } from '@acp/media-local';
import type { RetimeInput } from '@acp/ui';
import { LocalProjectError } from './local-projects';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_INSTRUCTION = 2000;
const MAX_TIMELINE_SECONDS = 24 * 60 * 60;

export interface EditRangeInput {
  playheadSeconds: number;
  selectionStartSeconds?: number;
  selectionEndSeconds?: number;
  selectedClipId?: string | null;
}

/** Ids from the renderer become file names in the media store, so anything but a UUID is refused. */
export function assertIpcUuid(value: unknown, message: string): string {
  if (typeof value !== 'string' || !UUID.test(value)) throw new Error(message);
  return value;
}

export function assertSoundSettings(value: unknown): SoundSettings {
  const settings = parseSoundSettings(value);
  if (!settings) throw new Error('Those sound settings are not known.');
  return settings;
}

export function parseRetimeInput(value: unknown): RetimeInput {
  const { assetId, soundAssetId, retiming, frameRate } = (value ?? {}) as Record<string, unknown>;
  const rate = RationalTime.safeParse(frameRate);
  if (!rate.success || !(rate.data.numerator / rate.data.denominator >= 1 && rate.data.numerator / rate.data.denominator <= 240)) throw new Error('Invalid frame rate');
  return { assetId: assertIpcUuid(assetId, 'Invalid media id'), ...(soundAssetId === undefined ? {} : { soundAssetId: assertIpcUuid(soundAssetId, 'Invalid media id') }), retiming: parseRetiming(retiming), frameRate: rate.data };
}

export function assertSeconds(value: unknown): number {
  if (typeof value !== 'number' || !(value >= 0 && value <= MAX_TIMELINE_SECONDS)) throw new Error('Invalid moment');
  return value;
}

export function parseSoundParts(value: unknown): SoundPart[] {
  if (!Array.isArray(value) || value.length > 5000) throw new Error('Invalid part of a sound');
  return value.map((item) => {
    const { assetId, from, seconds } = (item ?? {}) as Record<string, unknown>;
    if (typeof from !== 'number' || !(from >= 0 && from <= MAX_TIMELINE_SECONDS) || typeof seconds !== 'number' || !(seconds > 0 && seconds <= MAX_TIMELINE_SECONDS))
      throw new Error('Invalid part of a sound');
    return { assetId: assertIpcUuid(assetId, 'Invalid part of a sound'), from, seconds };
  });
}

export function parseInstruction(value: unknown): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) throw new Error('Describe the edit you want.');
  if (text.length > MAX_INSTRUCTION) throw new Error(`Keep the request under ${MAX_INSTRUCTION} characters.`);
  return text;
}

export function parseEditRange(value: unknown): EditRangeInput | null {
  if (value == null) return null;
  if (typeof value !== 'object') throw new Error('Invalid edit range');
  const record = value as Record<string, unknown>;
  const seconds = (key: string): number => {
    const item = record[key];
    if (typeof item !== 'number' || !Number.isFinite(item) || item < 0 || item > MAX_TIMELINE_SECONDS)
      throw new Error('Invalid edit range');
    return item;
  };
  const range: EditRangeInput = { playheadSeconds: seconds('playheadSeconds') };
  if (record.selectionStartSeconds !== undefined)
    range.selectionStartSeconds = seconds('selectionStartSeconds');
  if (record.selectionEndSeconds !== undefined) range.selectionEndSeconds = seconds('selectionEndSeconds');
  if (
    range.selectionStartSeconds !== undefined &&
    range.selectionEndSeconds !== undefined &&
    range.selectionEndSeconds < range.selectionStartSeconds
  ) {
    throw new Error('Invalid edit range');
  }
  if (record.selectedClipId != null)
    range.selectedClipId = assertIpcUuid(record.selectedClipId, 'Invalid edit range');
  return range;
}

/** Rebuilds the snapshot from checked fields only: its numbers and caption text end up in an FFmpeg command. */
export function parseRenderComposition(value: unknown): CompositionView {
  try {
    const record = value as CompositionView;
    const frameRate = RationalTime.parse(record.frameRate);
    const fps = frameRate.numerator / frameRate.denominator;
    if (!(fps >= 1 && fps <= 240) || !isFrameSize(record.width) || !isFrameSize(record.height))
      throw new Error('frame');
    return {
      id: assertIpcUuid(record.id, 'id'),
      name: String(record.name),
      frameRate,
      width: record.width,
      height: record.height,
      tracks: record.tracks.map(parseTrack),
      ...(record.titles === undefined ? {} : { titles: TextTitles.parse(record.titles) }),
    };
  } catch {
    throw new Error('Invalid composition snapshot');
  }
}

function parseTrack(track: TrackView): TrackView {
  return {
    id: assertIpcUuid(track.id, 'track'),
    kind: TrackKind.parse(track.kind),
    role: TrackRole.parse(track.role),
    name: String(track.name),
    sortIndex: finite(track.sortIndex),
    muted: Boolean(track.muted),
    locked: Boolean(track.locked),
    clips: track.clips.map(parseClip),
  };
}

function parseClip(clip: ClipView): ClipView {
  const start = RationalTime.parse(clip.start);
  const duration = RationalTime.parse(clip.duration);
  const inPoint = RationalTime.parse(clip.inPoint);
  if (start.numerator < 0 || inPoint.numerator < 0 || duration.numerator <= 0) throw new Error('time');
  return {
    id: assertIpcUuid(clip.id, 'clip'),
    trackId: assertIpcUuid(clip.trackId, 'track'),
    assetId: assertIpcUuid(clip.assetId, 'asset'),
    linkedClipId: clip.linkedClipId == null ? null : assertIpcUuid(clip.linkedClipId, 'clip'),
    sortIndex: finite(clip.sortIndex),
    start,
    duration,
    inPoint,
    outPoint: clip.outPoint == null ? null : RationalTime.parse(clip.outPoint),
    label: typeof clip.label === 'string' ? clip.label : null,
    effects: clip.effects == null ? null : ClipEffects.parse(clip.effects),
  };
}

function finite(value: number): number {
  if (!Number.isFinite(value)) throw new Error('number');
  return value;
}

function isFrameSize(value: number): boolean {
  return Number.isInteger(value) && value >= 16 && value <= 8192;
}

const SYSTEM_ERRORS: Record<string, string> = {
  ENOSPC: 'The disk is full. Free some space and try again.',
  EACCES: 'Windows or another app is blocking access to that file.',
  EPERM: 'Windows or another app is blocking access to that file.',
  EBUSY: 'That file is in use by another app. Close it and try again.',
  ENOENT: 'A file this project needs could not be found.',
  EROFS: 'That location is read-only.',
};

/** What the renderer may show. System errors carry absolute paths, so they are replaced instead of forwarded. */
export function userFacingError(error: unknown): Error {
  if (error instanceof LocalProjectError) return new Error(error.message);
  if (!(error instanceof Error)) return new Error('That request failed. Try again.');
  const code = (error as NodeJS.ErrnoException).code;
  if (typeof code === 'string' && SYSTEM_ERRORS[code]) return new Error(SYSTEM_ERRORS[code]);
  if (/[A-Za-z]:[\\/]|\\\\[^\\]|(?:^|[\s"'(])\/(?:Users|home|tmp|var|private)\//.test(error.message))
    return new Error('That request failed. Try again.');
  return new Error(error.message);
}
