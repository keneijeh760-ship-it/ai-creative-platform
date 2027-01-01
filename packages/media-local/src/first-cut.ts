import { type CaptionLine, toClipCaptions, type TranscriptWord } from './caption-lines';
import { retimePart } from './frame-layout';
import { MUSIC, musicLift, type MusicTrack } from './music';
import { isFiller, type Span, spokenClips } from './speech-edit';
import { findSaid, wordsOnTimeline } from './spoken-moments';

/**
 * A first cut of somebody talking, by fixed rules and not by AI: pauses out, captions, a few small zooms and quiet music.
 * Used by the editor and by the tools of the agent, on both hosts. The numbers follow `editing-taste.ts` and STYLE_RULES.md.
 */

export interface FirstCutChoices {
  pauses: boolean;
  captions: boolean;
  zooms: boolean;
  music: boolean;
  /** For TikTok, Reels and Shorts: 9:16, also when the video is wide. Its sides are cut off then. */
  upright?: boolean;
  /** One of `MUSIC_MOODS`. Left out, the music is calm. */
  mood?: string;
  /** Words that are said. The music gets fuller on them. */
  liftOn?: string;
}

interface Range {
  startSeconds: number;
  endSeconds: number;
}
interface Time {
  numerator: number;
  denominator: number;
}
interface CutClip {
  id: string;
  assetId: string;
  start: Time;
  duration: Time;
  inPoint: Time;
  effects: { speed?: number; audio?: { gainDb?: number }; retimed?: { backwards?: boolean }; captions?: unknown; transform?: unknown; layout?: unknown; keyframes?: unknown } | null;
}
interface CutTrack {
  id: string;
  name: string;
  kind: string;
  role?: string | null;
  muted: boolean;
  locked: boolean;
  sortIndex: number;
  clips: CutClip[];
}
export interface CutAsset {
  id: string;
  kind: string;
  fileName: string;
  durationSeconds: number | null;
  width?: number | null;
  height?: number | null;
}
export interface CutTimeline {
  frameRate: Time;
  width?: number;
  height?: number;
  tracks: CutTrack[];
}

const seconds = (time: Time) => time.numerator / time.denominator;
const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;
const shown = (value: number) => `${Math.round(value * 10) / 10} s`;

/** Quiet that stays on each side of a cut, the same as for "Remove the silences". */
const AIR = 0.1;
/** Taking out less than this is not worth a cut. */
const LEAST_CUT = 0.2;
/** A shorter piece is a flash. A long pause next to it goes anyway. */
const SHORTEST_PIECE = 0.35;
const LONG_PAUSE = 1;
/** Studied talking videos use 1.1 to 1.25, on every second or third piece. */
const ZOOM = { scale: 1.15, x: 0.5, y: 0.4 };
const SHORTEST_ZOOM = 1;
/** The word that is being said. */
const SPOKEN = '#ffd60a';

export interface SpeechPiece {
  id: string;
  assetId: string;
  start: number;
  duration: number;
  inPoint: number;
  speed: number;
  /** A picture that somebody placed or zoomed already stays as it is. */
  framed: boolean;
  captioned: boolean;
}

export interface PlannedPiece {
  /** The middle of the piece, when the pauses are gone. */
  at: number;
  zoom: typeof ZOOM | null;
  cues: CaptionLine[];
}

export interface CutPlan {
  spans: Span[];
  splits: { clipId: string; times: number[] }[];
  pieces: PlannedPiece[];
  /** Of the pictures, when the pauses are gone. */
  seconds: number;
}

/** Sound of a word that is this short can be the end of its neighbor. */
const LEAST_VOICE = 0.12;
/** A word may end softer than the level that counts as quiet. */
const SOFT_EDGE = 0.15;

/**
 * Speech recognition often stretches the last word before a pause over the pause. What was measured as quiet is not part
 * of such a word. A word that is quiet from start to end stays as it is, because it can be a whisper.
 */
export function heardWords<T extends TranscriptWord>(words: readonly T[], pauses: readonly Range[]): T[] {
  return words.map((word) => {
    let voiced: Range[] = [{ startSeconds: word.startSeconds, endSeconds: word.endSeconds }];
    for (const pause of pauses)
      if (pause.startSeconds < word.endSeconds && pause.endSeconds > word.startSeconds)
        voiced = voiced.flatMap((part) =>
          [
            { startSeconds: part.startSeconds, endSeconds: Math.min(part.endSeconds, pause.startSeconds) },
            { startSeconds: Math.max(part.startSeconds, pause.endSeconds), endSeconds: part.endSeconds },
          ].filter((item) => item.endSeconds > item.startSeconds),
        );
    const most = voiced.reduce<Range | null>((best, part) => (best && best.endSeconds - best.startSeconds >= part.endSeconds - part.startSeconds ? best : part), null);
    if (!most || most.endSeconds - most.startSeconds < LEAST_VOICE) return word;
    return { ...word, startSeconds: Math.max(word.startSeconds, most.startSeconds - SOFT_EDGE), endSeconds: Math.min(word.endSeconds, most.endSeconds + SOFT_EDGE) };
  });
}

/** What is left of a quiet part when nothing is taken from a word. */
function without(pause: Range, words: readonly TranscriptWord[]): Range[] {
  let left = [pause];
  for (const word of words) {
    if (word.endSeconds <= pause.startSeconds || word.startSeconds >= pause.endSeconds) continue;
    left = left.flatMap((part) =>
      [
        { startSeconds: part.startSeconds, endSeconds: Math.min(part.endSeconds, word.startSeconds) },
        { startSeconds: Math.max(part.startSeconds, word.endSeconds), endSeconds: part.endSeconds },
      ].filter((item) => item.endSeconds - item.startSeconds > 1e-6),
    );
  }
  return left;
}

/** Works out the whole cut from times alone. `pauses` and `words` are in seconds of each file. */
export function planFirstCut(input: {
  clips: readonly SpeechPiece[];
  pauses: ReadonlyMap<string, readonly Range[]>;
  words: ReadonlyMap<string, readonly TranscriptWord[]>;
  fps: number;
  choices: Pick<FirstCutChoices, 'pauses' | 'captions' | 'zooms'>;
}): CutPlan {
  const { pauses, words, fps, choices } = input;
  const clips = [...input.clips].sort((a, b) => a.start - b.start);
  const spans: Span[] = [];
  const splits: CutPlan['splits'] = [];
  const pieces: PlannedPiece[] = [];
  let gone = 0;
  let zoomed = false;
  let before: SpeechPiece | undefined;

  for (const clip of clips) {
    const clipEnd = clip.start + clip.duration;
    const sourceEnd = clip.inPoint + clip.duration * clip.speed;
    const spoken = heardWords(words.get(clip.assetId) ?? [], pauses.get(clip.assetId) ?? []);
    const quiet: Span[] = [];
    // A cut that is there already hides a zoom as well as a new one.
    const jumps = before?.assetId === clip.assetId && Math.abs(before.start + before.duration - clip.start) < 0.02;
    before = clip;
    let last = clip.start;
    const found = clip.speed > 0 ? (pauses.get(clip.assetId) ?? []).flatMap((pause) => without(pause, spoken)) : [];
    for (const pause of found) {
      if (pause.endSeconds <= clip.inPoint || pause.startSeconds >= sourceEnd) continue;
      const at = (source: number) => clip.start + (source - clip.inPoint) / clip.speed;
      const first = pause.startSeconds <= clip.inPoint + 0.01;
      const final = pause.endSeconds >= sourceEnd - 0.01;
      const start = first ? clip.start : Math.ceil(at(pause.startSeconds + AIR) * fps - 1e-6) / fps;
      const end = final ? clipEnd : Math.floor(at(pause.endSeconds - AIR) * fps + 1e-6) / fps;
      if (end - start < LEAST_CUT - 1e-6) continue;
      if (!first && start - last < SHORTEST_PIECE && end - start < LONG_PAUSE) continue;
      quiet.push({ start, end });
      last = end;
    }
    // All quiet means that nobody speaks here, and then it is there for its picture.
    const silent = quiet.reduce((sum, span) => sum + span.end - span.start, 0) > clip.duration - SHORTEST_PIECE;
    const cuts = silent ? [] : quiet;

    let parts: Span[] = [];
    if (choices.pauses) {
      let from = clip.start;
      for (const cut of cuts) {
        if (cut.start - from > 0.5 / fps) parts.push({ start: from, end: cut.start });
        from = cut.end;
      }
      if (clipEnd - from > 0.5 / fps) parts.push({ start: from, end: clipEnd });
    } else if (choices.zooms && !clip.framed) {
      // The zoom comes in where the speaker takes a breath.
      const times = cuts.filter((cut) => cut.start > clip.start && cut.end < clipEnd).map((cut) => Math.round(((cut.start + cut.end) / 2) * fps) / fps);
      if (times.length > 0) splits.push({ clipId: clip.id, times });
      parts = [clip.start, ...times].map((start, i) => ({ start, end: times[i] ?? clipEnd }));
    } else parts = [{ start: clip.start, end: clipEnd }];

    let cursor = clip.start;
    parts.forEach((part, i) => {
      gone += part.start - cursor;
      cursor = part.end;
      const length = part.end - part.start;
      const zoom = choices.zooms && !clip.framed && (i > 0 || jumps) && !zoomed && length >= SHORTEST_ZOOM;
      zoomed = zoom;
      const cues =
        choices.captions && !clip.captioned && clip.speed > 0
          ? toClipCaptions(
              spoken.filter((word) => !isFiller(word.text)),
              { inPointSeconds: clip.inPoint + (part.start - clip.start) * clip.speed, durationSeconds: length * clip.speed },
            )
              .map((cue) => retimePart(cue, 1 / clip.speed))
              .filter((cue) => cue.endSeconds > cue.startSeconds)
          : [];
      pieces.push({ at: part.start - gone + length / 2, zoom: zoom ? ZOOM : null, cues });
    });
    if (choices.pauses) {
      gone += clipEnd - cursor;
      spans.push(...cuts);
    }
  }
  const end = clips.reduce((most, clip) => Math.max(most, clip.start + clip.duration), 0);
  return { spans, splits, pieces, seconds: end - gone };
}

/** A picture that is shorter belongs to a fast opening: it keeps its timing and gets no captions. */
const SHORTEST_CAPTIONED = 0.6;

/**
 * The same for a voice that is a recording of its own, with silent pictures over it. The pauses of the voice go out of
 * the pictures too, and its words are written on the pictures.
 */
export function planVoiceOver(input: {
  voice: readonly SpeechPiece[];
  pictures: readonly SpeechPiece[];
  pauses: ReadonlyMap<string, readonly Range[]>;
  words: ReadonlyMap<string, readonly TranscriptWord[]>;
  fps: number;
  choices: Pick<FirstCutChoices, 'pauses' | 'captions'>;
}): CutPlan {
  const { voice, pauses, fps, choices } = input;
  const pictures = [...input.pictures].sort((a, b) => a.start - b.start);
  const edges = pictures.flatMap((clip) => [clip.start, clip.start + clip.duration]);
  const spans = planFirstCut({ ...input, clips: voice, choices: { pauses: choices.pauses, captions: false, zooms: false } }).spans.flatMap((span) => {
    if (pictures.some((clip) => clip.duration < SHORTEST_CAPTIONED && clip.start < span.end && clip.start + clip.duration > span.start)) return [];
    // What is left of a picture beside the cut must be long enough to see.
    const before = Math.max(...edges.filter((edge) => edge < span.start - 1e-6), -SHORTEST_PIECE);
    const after = Math.min(...edges.filter((edge) => edge > span.end + 1e-6), Infinity);
    const start = Math.ceil(Math.max(span.start, before + SHORTEST_PIECE) * fps - 1e-6) / fps;
    const end = Number.isFinite(after) ? Math.floor(Math.min(span.end, after - SHORTEST_PIECE) * fps + 1e-6) / fps : span.end;
    return end - start < LEAST_CUT - 1e-6 ? [] : [{ start, end }];
  });
  const moved = (at: number) => at - spans.reduce((sum, span) => sum + Math.max(0, Math.min(span.end, at) - span.start), 0);
  const heard = new Map([...input.words].map(([id, list]) => [id, heardWords(list, pauses.get(id) ?? []).filter((word) => !isFiller(word.text))]));
  const said = wordsOnTimeline(voice, heard).map((word) => ({ ...word, startSeconds: moved(word.startSeconds), endSeconds: moved(word.endSeconds) }));
  const pieces = pictures.flatMap((clip): PlannedPiece[] => {
    let from = clip.start;
    const parts: Span[] = [];
    for (const span of [...spans, { start: clip.start + clip.duration, end: Infinity }]) {
      const end = Math.min(span.start, clip.start + clip.duration);
      if (end - from > 0.5 / fps) parts.push({ start: from, end });
      from = Math.max(from, span.end);
    }
    return parts.map(({ start, end }) => {
      const length = end - start;
      const cues = choices.captions && !clip.captioned && clip.duration >= SHORTEST_CAPTIONED ? toClipCaptions(said, { inPointSeconds: moved(start), durationSeconds: length }) : [];
      return { at: moved(start) + length / 2, zoom: null, cues };
    });
  });
  return { spans, splits: [], pieces, seconds: moved(Math.max(0, ...edges, ...voice.map((clip) => clip.start + clip.duration))) };
}

/** Calm tracks without a strong beat, so that nothing pulls against the voice. One that is long enough comes first. */
export function musicFor(length: number, mood?: string, liftAt: number | null = null): MusicTrack {
  const fits = MUSIC.filter((track) => track.mood === mood);
  const choice = fits.length > 0 ? fits : MUSIC.filter((track) => track.mood === 'Lo-fi' || track.mood === 'Calm');
  const lifts = liftAt === null ? [] : choice.filter((track) => (musicLift(track) ?? -1) >= liftAt);
  const from = lifts.length > 0 ? lifts : choice;
  return from.find((track) => track.seconds >= length) ?? from.reduce((a, b) => (b.seconds > a.seconds ? b : a));
}

/** Under speech, this much quieter than the voice. Between sentences the music may come up a little. */
const UNDER_VOICE_DB = 14;
const DUCK_DB = -4;
/** Of music on its own, in LUFS. */
const ALONE_LUFS = -24;

export function musicLevel(voiceLufs: number | null, musicLufs: number | null): { gainDb: number; duckUnderVoiceDb: number } {
  const gain = musicLufs === null ? -14 : (voiceLufs === null ? ALONE_LUFS : voiceLufs - UNDER_VOICE_DB - DUCK_DB) - musicLufs;
  return { gainDb: Math.round(Math.max(-40, Math.min(0, gain)) * 10) / 10, duckUnderVoiceDb: DUCK_DB };
}

export interface FirstCutReport {
  placed: string | null;
  /** Null when it was not asked for. */
  shape?: string;
  /** The sides of the picture were cut off for it. */
  sides?: boolean;
  pauses: { count: number; seconds: number; why?: 'no-sound' | 'other-voice' } | null;
  captions: { count: number; why?: 'no-speech' | 'kept' } | null;
  zooms: { count: number; why?: 'framed' } | null;
  /** `lift` is true when the music gets fuller on the chosen words, and false when that was not possible. */
  music: { name: string | null; voice: boolean; lift?: boolean } | null;
}

/** One true line for each thing that was asked for. */
export function describeFirstCut({ placed, shape, sides, pauses, captions, zooms, music }: FirstCutReport): string[] {
  const lines: string[] = [];
  if (placed) lines.push(`Put ${placed} on the timeline`);
  if (shape) lines.push(`Made the frame upright, ${shape}${sides ? '. The sides of the picture are cut off, so check that you are in the middle' : ', like your video'}`);
  if (pauses)
    lines.push(
      pauses.count > 0
        ? `Removed ${plural(pauses.count, 'pause')}, ${shown(pauses.seconds)}`
        : pauses.why === 'no-sound'
          ? 'No pauses removed, because the video has no sound'
          : pauses.why === 'other-voice'
            ? 'No pauses removed, because another voice or video plays at the same time'
            : 'No pauses removed, because none are long enough',
    );
  if (captions) lines.push(captions.count > 0 ? `Added ${plural(captions.count, 'caption')}. Check the words before you share the video` : captions.why === 'kept' ? 'Kept the captions that were there' : 'No captions, because no speech was found');
  if (zooms) lines.push(zooms.count > 0 ? `Zoomed in a little on ${plural(zooms.count, 'piece')}` : zooms.why === 'framed' ? 'No zooms, because the picture was placed by hand' : 'No zooms, because there was no cut to start one at');
  if (music) lines.push(music.name ? `Added "${music.name}" quietly${music.voice ? ' under the voice' : ''}${music.lift ? ', and it gets fuller on the words you chose' : ''}` : 'No music added, because there is music already');
  return lines;
}

/** The upright frame that suits these pictures, or null when one of them is not upright. */
export function uprightShape(pictures: readonly ({ width?: number | null; height?: number | null } | undefined)[]): '9:16' | '4:5' | null {
  const ratios = pictures.map((item) => (item?.width && item.height ? item.height / item.width : 0));
  if (ratios.length === 0 || ratios.some((ratio) => ratio <= 1.1)) return null;
  return ratios.every((ratio) => ratio > 1.5) ? '9:16' : '4:5';
}

/** Nothing on the timeline is different after this. */
export const changedNothing = (report: FirstCutReport): boolean => !report.placed && !report.shape && !report.pauses?.count && !report.captions?.count && !report.zooms?.count && !report.music?.name;

export interface FirstCutHost {
  /** False when the file has no sound at all. */
  hasSound(assetId: string): Promise<boolean>;
  pauses(assetId: string): Promise<readonly Range[]>;
  /** Writes down what is said in these files. Only called when captions are wanted. */
  words(assetIds: string[]): Promise<ReadonlyMap<string, readonly TranscriptWord[]>>;
  loudness(parts: { assetId: string; from: number; seconds: number }[]): Promise<({ lufs: number | null } | null)[]>;
  newId(): string;
  signal: AbortSignal;
}

const frameTime = (at: number, fps: number): Time => ({ numerator: Math.max(0, Math.round(at * fps * 1000)), denominator: Math.round(fps * 1000) });
/** Loudness of the start says enough, and a long file takes long to read. */
const HEARD_SECONDS = 60;

const toPiece = (clip: CutClip): SpeechPiece => ({
  id: clip.id,
  assetId: clip.assetId,
  start: seconds(clip.start),
  duration: seconds(clip.duration),
  inPoint: seconds(clip.inPoint),
  speed: clip.effects?.retimed?.backwards ? 0 : (clip.effects?.speed ?? 1),
  framed: Boolean(clip.effects?.transform || clip.effects?.layout || clip.effects?.keyframes),
  captioned: Boolean(clip.effects?.captions),
});

/** Listens and plans. Nothing is changed yet, and the music is not in the project before `withMusic`. */
export async function prepareFirstCut(timeline: CutTimeline, assets: readonly CutAsset[], choices: FirstCutChoices, videoId: string | null, host: FirstCutHost) {
  const files = new Map(assets.map((asset) => [asset.id, asset]));
  const fps = seconds(timeline.frameRate);
  const video = (clip: CutClip) => files.get(clip.assetId)?.kind === 'VIDEO';
  const pictures = timeline.tracks.filter((track) => track.kind === 'VIDEO').sort((a, b) => a.sortIndex - b.sortIndex);
  const main = pictures.find((track) => track.role === 'PRIMARY_VIDEO' && track.clips.some(video)) ?? pictures.find((track) => track.clips.some(video));
  let place: { clipId: string; assetId: string } | null = null;
  let clips: SpeechPiece[];
  if (main) {
    if (main.locked) throw new Error('The track with the video is locked. Unlock it first.');
    clips = main.clips.filter(video).map(toPiece);
  } else {
    const file = videoId ? files.get(videoId) : assets.find((asset) => asset.kind === 'VIDEO');
    if (!file?.durationSeconds || file.kind !== 'VIDEO') throw new Error('Import a video first.');
    if (pictures.some((track) => track.clips.length > 0)) throw new Error('Put a video on the timeline first.');
    place = { clipId: host.newId(), assetId: file.id };
    clips = [{ id: place.clipId, assetId: file.id, start: 0, duration: file.durationSeconds, inPoint: 0, speed: 1, framed: false, captioned: false }];
  }

  const starts = new Set(clips.map((clip) => `${clip.assetId}:${Math.round((clip.start - clip.inPoint) * 20)}`));
  /** Recordings on other tracks. The sound of a clip itself, on its own track, is not one of them. */
  const others = main
    ? spokenClips({ tracks: timeline.tracks.filter((track) => track !== main) }, assets).filter(({ clip }) => !starts.has(`${clip.assetId}:${Math.round((seconds(clip.start) - seconds(clip.inPoint)) * 20)}`))
    : [];
  // Pictures without any sound of their own are there for a voice-over.
  const silent = main !== undefined && others.length > 0 && spokenClips({ tracks: [main] }, assets).length === 0;
  const voiceOver = silent ? others.map(({ clip }) => toPiece(clip)) : null;
  const talking = voiceOver ?? clips;
  const ids = [...new Set(talking.map((clip) => clip.assetId))];
  const loud: string[] = [];
  for (const id of ids) {
    host.signal.throwIfAborted();
    if (await host.hasSound(id)) loud.push(id);
  }
  // Another recording at the same time would no longer fit the picture.
  const otherVoice = others.length > 0 && !voiceOver;
  const pauses = new Map<string, readonly Range[]>();
  if (choices.pauses || choices.zooms) {
    for (const id of loud) {
      host.signal.throwIfAborted();
      pauses.set(id, await host.pauses(id));
    }
  }
  host.signal.throwIfAborted();
  const kept = clips.every((clip) => clip.captioned);
  const words = ((choices.captions && !kept) || (choices.music && choices.liftOn)) && loud.length > 0 ? await host.words(loud) : new Map<string, readonly TranscriptWord[]>();
  host.signal.throwIfAborted();
  const removes = choices.pauses && !otherVoice;
  const plan = voiceOver
    ? planVoiceOver({ voice: voiceOver, pictures: clips, pauses, words, fps, choices })
    : planFirstCut({ clips, pauses, words, fps, choices: { ...choices, pauses: removes } });

  // An upright video in a wide frame has black on both sides. Only when every picture is upright, so nothing else gets cut off.
  const shown = [...pictures.flatMap((item) => item.clips.map((clip) => clip.assetId)), ...(place ? [place.assetId] : [])].map((id) => files.get(id));
  const tall = shown.map((item) => (item?.width && item.height ? item.height / item.width : 0));
  const wide = (timeline.width ?? 0) > (timeline.height ?? 0);
  const own = wide && (choices.captions || choices.zooms || place) ? uprightShape(shown) : null;
  const shape = choices.upright && (timeline.height ?? 0) <= (timeline.width ?? 0) * 1.5 ? ('9:16' as const) : own;
  const fill = shape !== null && choices.upright === true && tall.some((ratio) => ratio < 1.5);

  const hasMusic = timeline.tracks.some((track) => track.kind === 'AUDIO' && track.role === 'MUSIC' && !/^voiceover\b/i.test(track.name) && track.clips.length > 0);
  const said = choices.music && !hasMusic && choices.liftOn ? findSaid(wordsOnTimeline(talking, words), choices.liftOn) : null;
  const liftAt = said && said.startSeconds - plan.spans.reduce((sum, span) => sum + Math.max(0, Math.min(span.end, said.startSeconds) - span.start), 0);
  const track = choices.music && !hasMusic ? musicFor(plan.seconds, choices.mood, liftAt) : null;
  const lift = track && musicLift(track);
  const from = lift !== null && liftAt !== null && lift >= liftAt ? lift - liftAt : null;
  const count = plan.pieces.reduce((sum, piece) => sum + piece.cues.length, 0);
  const zooms = plan.pieces.filter((piece) => piece.zoom).length;
  const report: FirstCutReport = {
    placed: place ? files.get(place.assetId)!.fileName : null,
    ...(shape ? { shape, sides: fill } : {}),
    pauses: choices.pauses ? { count: plan.spans.length, seconds: plan.spans.reduce((sum, span) => sum + span.end - span.start, 0), ...(loud.length === 0 ? { why: 'no-sound' as const } : otherVoice ? { why: 'other-voice' as const } : {}) } : null,
    captions: choices.captions ? { count, ...(count === 0 && clips.some((clip) => clip.captioned) ? { why: 'kept' as const } : count === 0 ? { why: 'no-speech' as const } : {}) } : null,
    zooms: choices.zooms ? { count: zooms, ...(clips.every((clip) => clip.framed) ? { why: 'framed' as const } : {}) } : null,
    music: choices.music ? { name: track?.label ?? null, voice: loud.length > 0, ...(track && choices.liftOn ? { lift: from !== null } : {}) } : null,
  };
  const cut = {
    type: 'FirstCut' as const,
    ...(place ? { place } : {}),
    ...(shape ? { shape, ...(fill ? { fill: true as const } : {}) } : {}),
    clipIds: [...clips, ...(voiceOver ?? [])].map((clip) => clip.id),
    splits: plan.splits.map(({ clipId, times }) => ({ clipId, times: times.map((at) => frameTime(at, fps)) })),
    spans: plan.spans.map((span) => ({ start: frameTime(span.start, fps), end: frameTime(span.end, fps) })),
    pieces: plan.pieces
      .filter((piece) => piece.zoom || piece.cues.length > 0)
      .map(({ at, zoom, cues }) => ({ at: frameTime(at, fps), ...(zoom ? { transform: zoom } : {}), ...(cues.length > 0 ? { captions: { preset: 'hormozi_pop' as const, style: { highlight: SPOKEN }, cues } } : {}) })),
  };
  return {
    report,
    cut,
    track,
    /** The same edit with the music, which is in the project by now. */
    async withMusic(assetId: string) {
      const voice = talking.filter((clip) => loud.includes(clip.assetId)).slice(0, 5);
      const heard = await host.loudness([...voice.map((clip) => ({ assetId: clip.assetId, from: clip.inPoint, seconds: Math.min(HEARD_SECONDS, clip.duration * (clip.speed || 1)) })), { assetId, from: 0, seconds: HEARD_SECONDS }]);
      const levels = heard.slice(0, -1).flatMap((item) => (item?.lufs == null ? [] : [item.lufs]));
      const level = musicLevel(levels.length > 0 ? Math.min(...levels) : null, heard.at(-1)?.lufs ?? null);
      return { ...cut, music: { assetId, ...(from ? { from: { numerator: Math.round(from * 1000), denominator: 1000 } } : {}), end: { numerator: Math.max(1, Math.floor(plan.seconds * fps + 1e-6) * 1000), denominator: Math.round(fps * 1000) }, ...level } };
    },
  };
}

/** "Make this good", "edit this for me", "make a first cut": the whole cut, and no single change. */
export function wantsFirstCut(text: string): boolean {
  const said = text.toLowerCase().replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim().replace(/^(?:hey |hi |please |can you |could you |would you |just |now )+/, '').replace(/ (?:please|now|thanks|thank you)$/, '');
  const it = "(?:this|it|that|my|the)(?: (?:video|clip|recording|footage|one))?";
  return [
    `make (?:me )?(?:a|my|the) (?:good |quick )?(?:first|rough) cut(?: (?:of|for|from) .*)?`,
    `(?:first|rough) cut`,
    `make ${it} (?:look |sound )?(?:good|great|better|nice|nicer|awesome|amazing|professional|ready)(?: for (?:me|tiktok|reels|instagram|youtube|shorts|youtube shorts))?`,
    `(?:auto ?)?edit ${it}(?: for (?:me|tiktok|reels|instagram|youtube|shorts|youtube shorts))?`,
    `edit (?:everything|all of it)(?: for me)?`,
    `(?:fix|improve|polish|clean up) ${it}(?: for me)?`,
    `do (?:it|the edit|the editing|everything)(?: for me)?`,
  ].some((pattern) => new RegExp(`^${pattern}$`).test(said));
}

/** "Add captions", "caption this", "put subtitles on the video". Not "make the captions bigger" or "remove captions". */
export function wantsCaptions(text: string): boolean {
  const said = text.toLowerCase().replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim();
  return /^(?:please |can you |could you |now )*(?:(?:add|make|create|generate|put|write|give me|i want|i need)(?: (?:the|some|me|auto|automatic|my))* (?:captions?|subtitles?|subs)(?: (?:to|on|for|from|in) .{1,40})?|(?:caption|subtitle) (?:this|it|that|my|the)(?: (?:video|clip|recording))?(?: for me)?)(?: please| now)?$/.test(said);
}
