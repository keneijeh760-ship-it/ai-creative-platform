import type { ClipAudioEffects, CompositionView } from '@acp/contracts';
import type { Loudness } from '../../../media-local/src/loudness';
import { PEAK_DB, settingsOf, type SoundPart, type SoundSettings, soundSettings, TARGET_LUFS } from '../../../media-local/src/voice';
import type { LocalMediaAsset } from '../platform';
import { type PlanEntry, planPlayback } from './composition';

/** The range of the volume slider. */
const MOST_DB = 12;
const LEAST_DB = -40;
/** Music has fewer pauses than this and speech has more. */
const SPEECH_PAUSES = 0.16;
/** One or two words say little about how loud somebody speaks, so shorter clips share the level of their recording. */
const SHORT_SECONDS = 3;

type Measure = (parts: SoundPart[]) => Promise<(Loudness | null)[]>;

export interface ClipLevel {
  clipId: string;
  /** What the clip was made from, not its better copy. */
  assetId: string;
  settings: SoundSettings | null;
  part: SoundPart;
  lufs: number;
  peakDb: number;
}

export interface LevelChange {
  clipId: string;
  audio: ClipAudioEffects;
  /** It could not be brought all the way up. */
  quiet: boolean;
}

const partOf = ({ clip, inPoint, start, end, speed }: PlanEntry): SoundPart => ({ assetId: clip.assetId, from: inPoint, seconds: Math.max(0.05, (end - start) * speed) });

/** Loudness of the chosen clips, or of everything with speech in it. Music and sound effects are not meant to be as loud as a voice. */
export async function levelsOf(clipIds: string[] | 'speech', composition: CompositionView, assets: LocalMediaAsset[], measure: Measure): Promise<ClipLevel[]> {
  const all = composition.tracks.flatMap((track) => track.clips);
  const filmed = new Set(composition.tracks.filter((track) => track.kind === 'VIDEO').flatMap((track) => track.clips.map((clip) => clip.assetId)));
  const speech = clipIds === 'speech';
  const entries = planPlayback(composition, assets).entries.filter(({ hasSound, track, clip, soundOf }) => {
    if (!hasSound || track.locked) return false;
    return speech ? track.role !== 'SFX' : clipIds.includes(soundOf ?? clip.id);
  });
  const measured = await measure(entries.map(partOf));
  return entries.flatMap((entry, i): ClipLevel[] => {
    const clipId = entry.soundOf ?? entry.clip.id;
    const source = all.find((clip) => clip.id === clipId)!;
    const found = measured[i];
    if (!found || found.lufs === null) return [];
    const voice = entry.track.kind === 'VIDEO' || filmed.has(source.assetId) || Boolean(entry.soundOf) || found.pauses >= SPEECH_PAUSES;
    if (speech && !voice) return [];
    return [{ clipId, assetId: source.assetId, settings: settingsOf(source.effects?.audio), part: partOf(entry), lufs: found.lufs, peakDb: found.peakDb }];
  });
}

function withSharedLevels<T extends ClipLevel>(levels: T[]): T[] {
  return levels.map((level) => {
    if (level.part.seconds >= SHORT_SECONDS) return level;
    const family = levels.filter((other) => other.part.assetId === level.part.assetId);
    const seconds = family.reduce((sum, item) => sum + item.part.seconds, 0);
    const power = family.reduce((sum, item) => sum + item.part.seconds * 10 ** (item.lufs / 10), 0) / seconds;
    return { ...level, lufs: 10 * Math.log10(power) };
  });
}

/** The volume of each clip, and a copy with held back peaks where the volume alone would make it clip. */
export async function planLevels(levels: ClipLevel[], copy: (assetId: string, settings: SoundSettings) => Promise<string | null>, measure: Measure): Promise<LevelChange[]> {
  const ceiling = PEAK_DB + 0.5;
  const shared = withSharedLevels(levels);
  const copies = new Map<string, string | null>();
  const now: (ClipLevel & { copy?: { id: string; settings: SoundSettings } })[] = [];
  for (const level of shared) {
    const wanted = TARGET_LUFS - level.lufs;
    const settings = level.settings ?? {};
    if ((wanted <= MOST_DB && level.peakDb + wanted <= ceiling) || settings.even || settings.clear) {
      now.push(level);
      continue;
    }
    const next = soundSettings({ ...settings, even: true })!;
    const key = JSON.stringify([level.assetId, next]);
    if (!copies.has(key)) copies.set(key, await copy(level.assetId, next));
    const id = copies.get(key);
    now.push(id ? { ...level, part: { ...level.part, assetId: id }, copy: { id, settings: next } } : level);
  }
  const again = now.filter((level) => level.copy);
  if (again.length > 0) {
    const measured = await measure(again.map((level) => level.part));
    again.forEach((level, i) => {
      const found = measured[i];
      if (found?.lufs != null) Object.assign(level, { lufs: found.lufs, peakDb: found.peakDb });
    });
  }
  return withSharedLevels(now).map(({ clipId, lufs, peakDb, copy: made }) => {
    const wanted = TARGET_LUFS - lufs;
    const gainDb = Math.round(Math.max(LEAST_DB, Math.min(MOST_DB, ceiling - peakDb, wanted)) * 10) / 10;
    return { clipId, audio: { gainDb, ...(made ? { cleanAssetId: made.id, cleanWith: made.settings } : {}) }, quiet: wanted - gainDb > 1 };
  });
}
