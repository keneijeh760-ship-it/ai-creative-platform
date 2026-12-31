import type {
  ClipColorEffects,
  ClipEffects,
  ClipTransform,
  ClipView,
  CompositionView,
  RationalTime,
  TrackView,
} from '@acp/contracts';
import { clipSpeed, rationalToSeconds } from '@acp/contracts';
import { cutoutOf } from '../../../media-local/src/cutout';
import { backgroundFile, isCropped } from '../../../media-local/src/crop';
import { captionLayout, fontsFor, titleLayout } from '../../../media-local/src/frame-layout';
import { toneTables } from '../../../media-local/src/tone';
import { dipAt, fadeAt, lookMatrix, type Placement, placeAt, type Transition, transitionOf } from '../../../media-local/src/visual-effects';
import { hasShape, shapeGain, type Stretch, speechWindows, type VolumeShape } from '../../../media-local/src/volume-shape';
import type { LocalMediaAsset, LocalMediaKind } from '../platform';

/** The pauses in the sound of files, by media id. */
export type Pauses = ReadonlyMap<string, { startSeconds: number; endSeconds: number }[]>;

/** Pure timeline logic shared by the monitor, timeline, inspector and assistant. No React, no DOM. */

export const DEFAULT_TRANSFORM: ClipTransform = { scale: 1, x: 0.5, y: 0.5 };
export const DEFAULT_COLOR: ClipColorEffects = { brightness: 0, contrast: 1, saturation: 1 };
export const MIN_CLIP_SECONDS = 0.1;

export function framesPerSecond(composition: Pick<CompositionView, 'frameRate'>): number {
  return composition.frameRate.numerator / composition.frameRate.denominator || 30;
}

/** Fine enough to hold both whole milliseconds and whole frames exactly at the sequence rate. */
export function toTime(seconds: number, fps: number): RationalTime {
  const denominator = 1000 * Math.max(1, Math.round(fps));
  return { numerator: Math.round(Math.max(0, seconds) * denominator), denominator };
}

export function toFrame(seconds: number, fps: number): number {
  return Math.max(0, Math.round(seconds * fps) / fps);
}

export interface PlanEntry {
  clip: ClipView;
  track: TrackView;
  asset: LocalMediaAsset | null;
  media: 'video' | 'audio' | 'image' | 'offline';
  start: number;
  end: number;
  inPoint: number;
  /** Seconds of the source in one second of the timeline. 0 for a held frame. */
  speed: number;
  /** Higher layers cover lower ones. -1 for audio tracks. */
  layer: number;
  hasPicture: boolean;
  hasSound: boolean;
  /** The picture around the clip, when it has one and the file is there. */
  behind?: LocalMediaAsset;
  /** The clip whose sound this is, when a copy without noise plays instead of its own. */
  soundOf?: string;
  /** The mask, for a clip that shows only the person. */
  person?: LocalMediaAsset;
  /** How the clip comes in. */
  arrives: { transition: Transition; seconds: number } | null;
  /** How the next clip comes in over it. The picture goes on for that long after its end. */
  leaves: { transition: Transition; seconds: number } | null;
}

export interface PlaybackPlan {
  entries: PlanEntry[];
  duration: number;
  brollWindows: { start: number; end: number }[];
  /** When somebody speaks. Empty while no clip gets quieter for it. */
  spoken?: Stretch[];
}

export function clipStart(clip: ClipView): number {
  return rationalToSeconds(clip.start);
}

export function clipEnd(clip: ClipView): number {
  return rationalToSeconds(clip.start) + rationalToSeconds(clip.duration);
}

/** Highest video track first, then audio tracks in order: the order an editor expects to read them in. */
export function displayTracks(composition: CompositionView): TrackView[] {
  const video = composition.tracks
    .filter((track) => track.kind === 'VIDEO')
    .sort((a, b) => b.sortIndex - a.sortIndex);
  const audio = composition.tracks
    .filter((track) => track.kind === 'AUDIO')
    .sort((a, b) => a.sortIndex - b.sortIndex);
  return [...video, ...audio];
}

/** Resolves what the program monitor must show and play. Mirrors the rules the export uses. */
export function planPlayback(composition: CompositionView, assets: LocalMediaAsset[], pauses?: Pauses): PlaybackPlan {
  const byId = new Map(assets.map((asset) => [asset.id, asset]));
  const tracks = [...composition.tracks].sort((a, b) => a.sortIndex - b.sortIndex);
  const frame = 1 / framesPerSecond(composition);
  const separateSound = tracks
    .filter((track) => track.kind === 'AUDIO')
    .flatMap((track) => track.clips)
    .map((clip) => ({
      id: clip.id,
      linkedClipId: clip.linkedClipId,
      assetId: clip.assetId,
      start: clipStart(clip),
      end: clipEnd(clip),
      inPoint: rationalToSeconds(clip.inPoint),
      speed: clipSpeed(clip),
    }));
  const entries: PlanEntry[] = [];
  const brollWindows: PlaybackPlan['brollWindows'] = [];
  let duration = 0;
  tracks.forEach((track, layer) => {
    for (const clip of track.clips) {
      const start = clipStart(clip);
      const end = clipEnd(clip);
      duration = Math.max(duration, end);
      if (track.muted) continue;
      const asset = byId.get(clip.assetId) ?? null;
      // A sticker is not B-roll: nothing has to go quiet for it.
      if (track.role === 'BROLL' && !(asset?.kind === 'IMAGE' && clip.effects?.layout)) brollWindows.push({ start, end });
      const online = asset?.bindingStatus === 'available';
      const inPoint = rationalToSeconds(clip.inPoint);
      const speed = clipSpeed(clip);
      const onVideo = track.kind === 'VIDEO';
      // A sound clip from the same source replaces the picture clip's own sound when the two are linked, or in sync.
      const detached =
        onVideo &&
        separateSound.some(
          (sound) =>
            sound.assetId === clip.assetId &&
            (sound.linkedClipId === clip.id ||
              clip.linkedClipId === sound.id ||
              (sound.start < end &&
                start < sound.end &&
                sound.speed === speed &&
                Math.abs(sound.start - start - (sound.inPoint - inPoint) / speed) <= frame + 1e-6)),
        );
      const entry: PlanEntry = {
        clip,
        track,
        asset,
        media: !online ? 'offline' : !onVideo ? 'audio' : asset.kind === 'IMAGE' ? 'image' : 'video',
        start,
        end,
        inPoint,
        speed,
        layer: onVideo ? layer : -1,
        hasPicture: onVideo,
        hasSound: online && asset.kind !== 'IMAGE' && speed !== 0 && !detached,
        arrives: null,
        leaves: null,
      };
      const around = onVideo && !clip.effects?.layout ? byId.get(backgroundFile(clip.effects) ?? '') : undefined;
      if (around?.kind === 'IMAGE' && around.bindingStatus === 'available') entry.behind = around;
      const mask = asset?.kind === 'VIDEO' && onVideo ? byId.get(cutoutOf(clip.effects)?.maskAssetId ?? '') : undefined;
      if (mask?.bindingStatus === 'available') entry.person = mask;
      entries.push(entry);
      const cleanId = asset?.kind !== 'IMAGE' && speed !== 0 && !detached ? clip.effects?.audio?.cleanAssetId : undefined;
      if (!cleanId) continue;
      const clean = byId.get(cleanId) ?? null;
      const usable = clean?.bindingStatus === 'available';
      entry.hasSound = false;
      const sound: PlanEntry = {
        ...entry,
        clip: { ...clip, id: `${clip.id}:clean`, assetId: cleanId },
        asset: clean,
        media: usable ? 'audio' : 'offline',
        layer: -1,
        hasPicture: false,
        hasSound: usable,
        soundOf: clip.id,
      };
      if (onVideo) entries.push(sound);
      else entries[entries.length - 1] = sound;
    }
  });
  for (const entry of entries) {
    const stored = entry.hasPicture ? entry.clip.effects?.transitionIn : undefined;
    const transition = transitionOf(stored?.id);
    if (!transition) continue;
    const seconds = Math.min(stored!.seconds, entry.end - entry.start);
    entry.arrives = { transition, seconds };
    const before = entries.find((other) => other !== entry && other.track.id === entry.track.id && Math.abs(other.end - entry.start) <= frame);
    if (before) before.leaves = { transition, seconds };
  }
  const spoken = speechWindows(
    entries.flatMap(({ hasSound, track, clip, start, end, inPoint, speed }) => {
      const quiet = pauses?.get(clip.assetId);
      return hasSound && track.role !== 'SFX' && clip.effects?.audio?.duckUnderVoiceDb === undefined && quiet ? [{ start, end, inPoint, speed, pauses: quiet }] : [];
    }),
  );
  return { entries, duration, brollWindows, spoken };
}

/** The moment of the source that an entry shows or plays. */
/** Text behind people goes under the lowest track with a cut-out, the whole video through. Infinity when there is none. */
export function textLayer(plan: PlaybackPlan): number {
  return Math.min(Infinity, ...plan.entries.filter((entry) => entry.hasPicture && entry.asset?.kind === 'VIDEO' && cutoutOf(entry.clip.effects)).map((entry) => entry.layer));
}

export function sourceTime(entry: Pick<PlanEntry, 'start' | 'inPoint' | 'speed'>, seconds: number): number {
  return entry.inPoint + Math.max(0, seconds - entry.start) * entry.speed;
}

export function covers(entry: { start: number; end: number }, seconds: number): boolean {
  return seconds >= entry.start && seconds < entry.end;
}

/** The single picture on screen: the highest unmuted track wins, and a later clip wins on the same track. */
export function visibleEntry(plan: PlaybackPlan, seconds: number): PlanEntry | null {
  let best: PlanEntry | null = null;
  for (const entry of plan.entries) {
    if (entry.hasPicture && covers(entry, seconds) && (!best || entry.layer >= best.layer)) best = entry;
  }
  return best;
}

/** When the picture of an entry is gone, which is later than its end while the next clip comes in. */
export function pictureEnd(entry: PlanEntry): number {
  return entry.end + (entry.leaves?.seconds ?? 0);
}

export interface Layer {
  entry: PlanEntry;
  /** False in the first half of a dip, when only the colour is drawn. */
  shown: boolean;
  /** Applied one after the other. */
  moves: Placement[];
  /** A colour over this picture and everything below it. */
  shade: { color: string; opacity: number } | null;
}

/** Everything on screen, from the back to the front. What a full picture hides is left out. */
export function visibleLayers(plan: PlaybackPlan, seconds: number, effectsOf: (entry: PlanEntry) => ClipEffects | null = (entry) => entry.clip.effects): Layer[] {
  const present = plan.entries
    .filter((entry) => entry.hasPicture && seconds >= entry.start && seconds < pictureEnd(entry))
    .sort((a, b) => a.layer - b.layer || a.start - b.start);
  const layers: Layer[] = [];
  for (const entry of present.reverse()) {
    const layer: Layer = { entry, shown: true, moves: [], shade: null };
    let full = !effectsOf(entry)?.layout;
    const { arrives, leaves } = entry;
    if (arrives && seconds < entry.start + arrives.seconds - 1e-6) {
      const progress = (seconds - entry.start) / arrives.seconds;
      full = false;
      if (arrives.transition.dip) {
        const dip = dipAt(progress + 1e-9);
        layer.shown = dip.switched;
        layer.shade = { color: arrives.transition.dip, opacity: dip.opacity };
      } else layer.moves.push(placeAt(arrives.transition.incoming, progress));
    }
    if (leaves?.transition.outgoing && seconds >= entry.end) {
      full = false;
      layer.moves.push(placeAt(leaves.transition.outgoing, (seconds - entry.end) / leaves.seconds));
    }
    layers.unshift(layer);
    if (full) break;
  }
  return layers;
}

/** The fonts that the text of a project is drawn with. */
export function textFamilies(composition: CompositionView): string[] {
  const captions = composition.tracks.flatMap((track) => track.clips).flatMap((clip) => clip.effects?.captions ?? []);
  return [
    ...new Set([
      ...captions.flatMap((item) => {
        const { font } = captionLayout(item.preset, composition, item.style);
        return item.cues.flatMap((cue) => fontsFor(cue.text, item.style, font, cue.marks));
      }),
      ...(composition.titles ?? []).flatMap((title) => fontsFor(title.text, title.style, titleLayout(composition, title.style).font, title.marks)),
    ].map((font) => font.family)),
  ];
}

export function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

/** How the volume of an entry changes over time. */
export function shapeOf(entry: PlanEntry, effects: ClipEffects | null, plan: PlaybackPlan): VolumeShape {
  return { points: effects?.audio?.points, duckDb: effects?.audio?.duckUnderVoiceDb, windows: plan.spoken ?? [], start: entry.start };
}

/** Linear gain for an entry at a moment, including ducking under B-roll. */
export function entryGain(
  entry: PlanEntry,
  effects: ClipEffects | null,
  plan: PlaybackPlan,
  seconds: number,
): number {
  if (!entry.hasSound || !covers(entry, seconds)) return 0;
  let gain = dbToGain(effects?.audio?.gainDb ?? 0);
  const duck = effects?.audio?.duckUnderBrollDb;
  if (
    duck != null &&
    entry.track.kind === 'AUDIO' &&
    plan.brollWindows.some((window) => covers(window, seconds))
  )
    gain *= dbToGain(duck);
  const shape = shapeOf(entry, effects, plan);
  if (hasShape(shape)) gain *= shapeGain(shape, seconds);
  return gain * fadeAt(seconds - entry.start, entry.end - entry.start, effects?.audio?.fadeInSeconds, effects?.audio?.fadeOutSeconds);
}

/** Same framing as the export's scale-then-crop: position chooses which part of the enlarged picture stays in frame. */
export function transformStyle(
  transform: ClipTransform | null | undefined,
): { transform: string; transformOrigin: string } | null {
  if (!transform || transform.scale <= 1) return null;
  return {
    transform: `scale(${transform.scale})`,
    transformOrigin: `${transform.x * 100}% ${transform.y * 100}%`,
  };
}

const LUMA = [0.2126, 0.7152, 0.0722] as const;

/**
 * An SVG colour matrix equivalent to FFmpeg's `eq`: contrast and brightness act on limited-range luma,
 * saturation on chroma. CSS brightness() multiplies instead of adding, so it cannot be used here.
 */
export function colorMatrix(color: ClipColorEffects): number[] {
  const { brightness, contrast, saturation } = color;
  const offset = (112 * (1 - contrast) + 255 * brightness) / 219;
  const spread = contrast - saturation;
  const row = (channel: number) => [
    ...LUMA.map((weight, index) => weight * spread + (index === channel ? saturation : 0)),
    0,
    offset,
  ];
  return [...row(0), ...row(1), ...row(2), 0, 0, 0, 1, 0];
}

export function isNeutralColor(color: ClipColorEffects | null | undefined): boolean {
  return !color || (color.brightness === 0 && color.contrast === 1 && color.saturation === 1);
}

/** Drops sections that are back at their defaults so an untouched clip stores no effects at all. */
export function normaliseEffects(effects: ClipEffects): ClipEffects | null {
  const next: ClipEffects = {};
  if (effects.speed !== undefined) next.speed = effects.speed;
  if (effects.retimed) next.retimed = effects.retimed;
  if (effects.hide?.covers.length) next.hide = effects.hide;
  const { transform, color, audio, captions, look, videoEffects, layout } = effects;
  if (transform && transform.scale > 1) next.transform = transform;
  if (isCropped(effects.crop)) next.crop = effects.crop;
  if (effects.background && !layout) next.background = effects.background;
  if (!isNeutralColor(color)) next.color = color;
  const sound: NonNullable<ClipEffects['audio']> = {};
  if (audio?.gainDb) sound.gainDb = audio.gainDb;
  if (audio?.cleanAssetId) {
    sound.cleanAssetId = audio.cleanAssetId;
    if (audio.cleanWith) sound.cleanWith = audio.cleanWith;
  }
  if (audio?.duckUnderVoiceDb != null) sound.duckUnderVoiceDb = audio.duckUnderVoiceDb;
  if (audio?.points?.length) sound.points = audio.points;
  if (audio?.duckUnderBrollDb != null) sound.duckUnderBrollDb = audio.duckUnderBrollDb;
  if (audio?.fadeInSeconds) sound.fadeInSeconds = audio.fadeInSeconds;
  if (audio?.fadeOutSeconds) sound.fadeOutSeconds = audio.fadeOutSeconds;
  if (Object.keys(sound).length > 0) next.audio = sound;
  if (captions) next.captions = captions;
  // A filter of a newer version changes nothing here, but it must not be lost.
  if (look && (lookMatrix(look) || toneTables(look) || (look.id && look.strength !== 0))) next.look = look;
  if (effects.transitionIn) next.transitionIn = effects.transitionIn;
  if (effects.fadeInSeconds) next.fadeInSeconds = effects.fadeInSeconds;
  if (effects.fadeOutSeconds) next.fadeOutSeconds = effects.fadeOutSeconds;
  if (effects.motion) next.motion = effects.motion;
  const used = videoEffects?.filter((item) => item.amount > 0) ?? [];
  if (used.length > 0) next.videoEffects = used;
  if (layout) {
    next.layout = layout;
    if (effects.cutout) next.cutout = effects.cutout;
    if (effects.keyframes?.length) next.keyframes = effects.keyframes;
    if (effects.blend) next.blend = effects.blend;
    if (effects.moves?.in || effects.moves?.out || effects.moves?.loop) next.moves = effects.moves;
    if (effects.mask) next.mask = effects.mask;
    const { corners, border, shadow } = effects.frame ?? {};
    const frame = { ...(corners ? { corners } : {}), ...(border && border.width > 0 ? { border } : {}), ...(shadow ? { shadow } : {}) };
    if (Object.keys(frame).length > 0) next.frame = frame;
  }
  return Object.keys(next).length > 0 ? next : null;
}

export interface Span {
  start: number;
  end: number;
}

export function trackSpans(track: TrackView, ignore: ReadonlySet<string>): Span[] {
  return track.clips
    .filter((clip) => !ignore.has(clip.id))
    .map((clip) => ({ start: clipStart(clip), end: clipEnd(clip) }))
    .sort((a, b) => a.start - b.start);
}

const TOUCH = 1e-4;

/** Nearest start at which `duration` fits without covering another clip on the track. */
export function nearestFreeStart(spans: Span[], wanted: number, duration: number): number {
  const target = Math.max(0, wanted);
  const collides = (start: number) =>
    spans.some((span) => start < span.end - TOUCH && start + duration > span.start + TOUCH);
  if (!collides(target)) return target;
  let best = spans.reduce((end, span) => Math.max(end, span.end), 0);
  for (const candidate of [
    0,
    ...spans.map((span) => span.end),
    ...spans.map((span) => span.start - duration),
  ]) {
    if (candidate < 0 || collides(candidate)) continue;
    if (Math.abs(candidate - target) < Math.abs(best - target)) best = candidate;
  }
  return best;
}

/**
 * Moving several clips together: the closest shift to `wanted` at which none of them lands on a stationary clip
 * and none starts before zero.
 */
export function nearestFreeShift(
  moving: { start: number; end: number; obstacles: Span[] }[],
  wanted: number,
): number {
  const lowest = -moving.reduce((min, clip) => Math.min(min, clip.start), Number.POSITIVE_INFINITY);
  // In shift space every obstacle is an interval that must be avoided.
  const blocked = moving.flatMap((clip) =>
    clip.obstacles.map((span) => ({ from: span.start - clip.end, to: span.end - clip.start })),
  );
  const free = (shift: number) =>
    shift >= lowest - TOUCH &&
    !blocked.some((range) => shift > range.from + TOUCH && shift < range.to - TOUCH);
  const target = Math.max(lowest, wanted);
  if (free(target)) return target || 0;
  let best = 0;
  let distance = Number.POSITIVE_INFINITY;
  for (const edge of [lowest, ...blocked.flatMap((range) => [range.from, range.to])]) {
    if (free(edge) && Math.abs(edge - target) < distance) {
      best = edge || 0;
      distance = Math.abs(edge - target);
    }
  }
  return best;
}

/** One id per link group, because an edit to a linked clip already carries its partners along. */
export function onePerGroup(clipIds: string[], groups: { clipIds: string[] }[]): string[] {
  const covered = new Set<string>();
  return clipIds.filter((id) => {
    if (covered.has(id)) return false;
    for (const member of groups.find((group) => group.clipIds.includes(id))?.clipIds ?? [id])
      covered.add(member);
    return true;
  });
}

/** Free room around a clip on its own track: how far each edge may be dragged before it meets a neighbour. */
export function neighbourLimits(spans: Span[], start: number, end: number): { min: number; max: number } {
  let min = 0;
  let max = Number.POSITIVE_INFINITY;
  for (const span of spans) {
    if (span.end <= start + TOUCH) min = Math.max(min, span.end);
    else if (span.start >= end - TOUCH) max = Math.min(max, span.start);
  }
  return { min, max };
}

/** How much longer the timeline part of a clip can get before its source ends. */
export function longestFrom(asset: Parameters<typeof sourceLimit>[0], inPoint: number, speed: number): number {
  return speed === 0 ? Number.POSITIVE_INFINITY : (sourceLimit(asset) - inPoint) / speed;
}

/** Source length as the project store rounds it; trims are validated against this value. */
export function sourceLimit(
  asset: Pick<LocalMediaAsset, 'durationSeconds' | 'kind'> | null | undefined,
): number {
  if (!asset || asset.kind === 'IMAGE' || !asset.durationSeconds) return Number.POSITIVE_INFINITY;
  return Math.round(asset.durationSeconds * 1000) / 1000;
}

const STEP_SECONDS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600];

/** Ruler spacing that keeps labels at least `minLabelPx` apart, dropping to frames when zoomed right in. */
export function rulerSteps(pxPerSec: number, fps: number, minLabelPx = 84): { major: number; minor: number } {
  const frame = 1 / fps;
  for (const frames of [1, 2, 5, 10, 15]) {
    if (frames * frame < 1 && frames * frame * pxPerSec >= minLabelPx)
      return { major: frames * frame, minor: frame };
  }
  const major = STEP_SECONDS.find((step) => step * pxPerSec >= minLabelPx) ?? 3600;
  const divisions = [10, 5, 4, 2].find((count) => (major / count) * pxPerSec >= 7) ?? 1;
  return { major, minor: major / divisions };
}

export function timecode(seconds: number, fps: number): string {
  const rate = Math.max(1, Math.round(fps));
  const frames = Math.max(0, Math.round(seconds * rate));
  const whole = Math.floor(frames / rate);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(Math.floor(whole / 3600))}:${pad(Math.floor(whole / 60) % 60)}:${pad(whole % 60)}:${pad(frames % rate)}`;
}

/** Accepts 1:02:03:04, 3:04 (seconds and frames), or plain seconds such as 2.5. Null when it is not a time. */
export function parseTimecode(text: string, fps: number): number | null {
  const value = text.trim();
  if (/^\d+(\.\d+)?$/.test(value)) return Number(value);
  if (!/^\d+([:;]\d+){1,3}$/.test(value)) return null;
  const parts = value.split(/[:;]/).map(Number);
  const frames = parts.pop() ?? 0;
  if (frames >= Math.round(fps)) return null;
  const seconds = parts.reduce((total, part) => total * 60 + part, 0);
  return seconds + frames / fps;
}

export function shortDuration(seconds: number | null | undefined): string {
  if (seconds == null || !(seconds > 0)) return '0:00';
  if (seconds < 1) return `${seconds.toFixed(1)}s`;
  const total = Math.round(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  const rest = String(total % 60).padStart(2, '0');
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

export function kindLabel(kind: LocalMediaKind): string {
  return kind === 'VIDEO' ? 'Video' : kind === 'AUDIO' ? 'Audio' : 'Image';
}

export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}

/** "30000/1001" -> "29.97 fps" */
export function frameRateLabel(rate: string | null): string | null {
  if (!rate) return null;
  const [top, bottom] = rate.split('/').map(Number);
  const value = bottom ? (top ?? 0) / bottom : (top ?? 0);
  return Number.isFinite(value) && value > 0 ? `${Number(value.toFixed(2))} fps` : null;
}
