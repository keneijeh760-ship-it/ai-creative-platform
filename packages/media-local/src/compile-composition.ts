import { type Background, backgroundFile, type Crop, cropBox } from './crop';
import { cutoutOf, MASK_VALUES } from './cutout';
import { type Hide, hideSecond } from './hide';
import { hideChains, hideSettings } from './hide-ffmpeg';
import { hasShape, type Stretch, shapeSamples, speechWindows, type VolumePoint } from './volume-shape';
import { floatWavHeader } from './wav';
import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { type AssCaptionTrack, buildAssDocument, captionFamilies } from './captions-ass';
import type { Graphic } from './graphics';
import { captionMeasure, copyCaptionFonts } from './caption-fonts';
import type { ExportQuality } from './export-options';
import { FfmpegCancelledError, runFfmpeg } from './ffmpeg';
import { shownParts, type TextLook, type TextPart, type WordMark } from './frame-layout';
import { toneFile, toneTables } from './tone';
import { getMediaEngine } from './native-engine';
import { probeMedia } from './probe';
import {
  BACKDROP_DETAIL,
  BACKDROP_SIZE,
  backdropBlur,
  barHeight,
  blendOf,
  blurRadius,
  cubeFile,
  effectAmount,
  flashesAt,
  KEY_DOUBLINGS,
  type Keyframe,
  keyframeAt,
  type LookSettings,
  lookMatrix,
  CARD_ENDS,
  focusAt,
  FRAME_DETAIL,
  framePicture,
  GLITCH,
  glitchAt,
  glitchNumbers,
  GLOW,
  glowLight,
  GRAIN,
  grainPicture,
  lightPicture,
  LIGHTS,
  maskPicture,
  placeAt,
  smearAt,
  motionOf,
  type Motion,
  type Move,
  PULSE,
  type Range,
  screenKey,
  SHARPEN,
  spillCube,
  splitShift,
  type Transition,
  transitionOf,
} from './visual-effects';
import { type ClipMovesLike, shownKeys } from './moves';

export interface CompositionClipTransform {
  scale: number;
  x: number;
  y: number;
}

export interface CompositionClipCaptions {
  preset: 'hormozi_pop' | 'clean_lower';
  cues: TextPart[];
  style?: TextLook;
}

export interface CompositionClipAudio {
  /** A file that plays instead of the sound of the clip, with the same times. */
  cleanAssetId?: string;
  duckUnderBrollDb?: number;
  duckUnderVoiceDb?: number;
  points?: VolumePoint[];
  gainDb?: number;
  fadeInSeconds?: number;
  fadeOutSeconds?: number;
}

export interface CompositionClipColor {
  brightness: number;
  contrast: number;
  saturation: number;
}

export interface CompositionClipLayout {
  x: number;
  y: number;
  scale: number;
  rotation?: number;
  opacity?: number;
  flipX?: boolean;
  flipY?: boolean;
}

export interface CompositionTitle {
  startSeconds: number;
  durationSeconds: number;
  text: string;
  style?: TextLook;
  marks?: WordMark[];
  /** Makes a mark or a card of it. */
  graphic?: Graphic;
  /** Under the people that are cut out. */
  behind?: boolean;
}

export interface CompositionClipSnapshot {
  id: string;
  assetId: string;
  /** The clip this one is linked to, if any. */
  linkedClipId?: string | null;
  sourceKind: 'VIDEO' | 'AUDIO' | 'IMAGE';
  startSeconds: number;
  durationSeconds: number;
  inPointSeconds: number;
  transform?: CompositionClipTransform | null;
  captions?: CompositionClipCaptions | null;
  audio?: CompositionClipAudio | null;
  color?: CompositionClipColor | null;
  look?: LookSettings | null;
  /** From the clip that ends where this one starts, or from what lies below. */
  transitionIn?: { id: string; seconds: number } | null;
  fadeInSeconds?: number;
  fadeOutSeconds?: number;
  motion?: string;
  videoEffects?: { id: string; amount: number }[];
  /** Draws the clip as a picture over the tracks below it. */
  layout?: CompositionClipLayout | null;
  /** These three are for a picture on top. */
  keyframes?: Keyframe[] | null;
  /** How a picture on top comes in, goes out and keeps moving. */
  moves?: ClipMovesLike | null;
  blend?: string | null;
  mask?: { id: string; x: number; y: number; size: number; feather?: number; invert?: boolean } | null;
  /** Seconds of the source in one second of the timeline. 1 when left out, and 0 for a held frame. */
  speed?: number;
  /** Whether the source file has an audio stream. Probed when omitted. */
  hasAudio?: boolean;
  /** Channel count of that stream. Probed when omitted, so mono sources keep their level in the stereo mix. */
  audioChannels?: number | null;
  /** Covers over faces and areas of the source. */
  hide?: Hide | null;
  /** Cut off the source before anything else is done with it, but after its covers. */
  crop?: Crop | null;
  /** What shows around the clip. Not for a picture on top. */
  background?: Background | null;
  /** Shows only the person, by a grey video of the mask. */
  cutout?: { maskAssetId: string; startSeconds: number; seconds: number } | null;
  /** Around a picture on top. */
  frame?: { corners?: number; border?: { color: string; width: number }; shadow?: number } | null;
  /** Of the source, as it is shown. Probed when a mask or frame needs it. */
  pictureSize?: { width: number; height: number };
}

export interface CompositionTrackSnapshot {
  kind: 'VIDEO' | 'AUDIO';
  role?: 'PRIMARY_VIDEO' | 'BROLL' | 'PRIMARY_AUDIO' | 'MUSIC' | 'SFX';
  /** Stacking order: a higher index is drawn on top. Array order is used when omitted. */
  sortIndex?: number;
  /** A muted track is neither drawn nor heard. */
  muted?: boolean;
  clips: CompositionClipSnapshot[];
}

export interface CompositionRenderSnapshot {
  revision: number;
  width: number;
  height: number;
  frameRate: number;
  tracks: CompositionTrackSnapshot[];
  titles?: CompositionTitle[];
  /** The pauses in the sound of each file, for clips that get quieter while somebody speaks. */
  pauses?: Record<string, { startSeconds: number; endSeconds: number }[]>;
}

const SAMPLE_RATE = 48_000;
/**
 * FFmpeg opens every input of a run at once, each with its own decoder. Longer timelines are rendered in sections of at
 * most this many sources and joined without re-encoding, which bounds memory and the Windows command length.
 */
const MAX_SOURCES_PER_PASS = 24;

interface FrameRate {
  numerator: number;
  denominator: number;
}

interface FrameWindow {
  startFrame: number;
  endFrame: number;
}

interface PlannedSource extends FrameWindow {
  clip: CompositionClipSnapshot;
  path: string;
  /** False when only the sound of this source is used. */
  drawn: boolean;
  audible: boolean;
  /** Later than `endFrame` while the next clip still comes in over this one. */
  pictureEnd: number;
  arrives?: { transition: Transition; frames: number };
  leaves?: { transition: Transition; startFrame: number; frames: number };
}

/** 29.97 and friends arrive as decimals; FFmpeg needs the exact NTSC fraction to stay on the frame grid. */
function toFrameRate(value: number): FrameRate {
  if (!Number.isFinite(value) || value <= 0) throw new Error('The composition frame rate is invalid');
  const nominal = Math.round(value);
  if (Math.abs(value - nominal) < 0.0005) return { numerator: nominal, denominator: 1 };
  const ntsc = Math.round((value * 1001) / 1000);
  if (Math.abs((ntsc * 1000) / 1001 - value) < 0.005) return { numerator: ntsc * 1000, denominator: 1001 };
  return { numerator: Math.round(value * 1000), denominator: 1000 };
}

function toFrames(seconds: number, rate: FrameRate): number {
  return Math.round((seconds * rate.numerator) / rate.denominator);
}

function toSeconds(frames: number, rate: FrameRate): number {
  return (frames * rate.denominator) / rate.numerator;
}

function toSamples(frames: number, rate: FrameRate): number {
  return Math.round(toSeconds(frames, rate) * SAMPLE_RATE);
}

/** H.264 with 4:2:0 chroma needs even dimensions. */
function evenSize(value: number): number {
  if (!Number.isFinite(value) || value < 2) throw new Error('The composition size is invalid');
  return Math.round(value / 2) * 2;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
}

function stackedTracks(snapshot: CompositionRenderSnapshot): CompositionTrackSnapshot[] {
  return snapshot.tracks
    .map((track, index) => ({ track, index }))
    .sort((a, b) => (a.track.sortIndex ?? a.index) - (b.track.sortIndex ?? b.index) || a.index - b.index)
    .map(({ track }) => track);
}

/**
 * True when an audio-track clip from the same source already plays this video clip's sound: it is linked to the clip, at
 * any offset, or it is unlinked but overlaps in the same sync. This covers linked pairs and J/L cuts. The audio track wins
 * even while muted, otherwise muting it would do nothing.
 */
function soundIsDetached(clip: CompositionClipSnapshot, audioClips: CompositionClipSnapshot[], frameSeconds: number): boolean {
  const speed = clip.speed ?? 1;
  return audioClips.some((audio) => {
    if (audio.assetId !== clip.assetId) return false;
    if (audio.linkedClipId === clip.id || clip.linkedClipId === audio.id) return true;
    return (
      (audio.speed ?? 1) === speed &&
      Math.abs(audio.startSeconds - clip.startSeconds - (audio.inPointSeconds - clip.inPointSeconds) / speed) <= frameSeconds &&
      audio.startSeconds < clip.startSeconds + clip.durationSeconds &&
      clip.startSeconds < audio.startSeconds + audio.durationSeconds
    );
  });
}

/** A mask is round in the picture, so it has to know the shape of the picture. */
async function fillPictureSizes(clips: CompositionClipSnapshot[], paths: Record<string, string>, signal?: AbortSignal): Promise<void> {
  for (const clip of clips) {
    if ((!clip.hide && !clip.crop && (!clip.layout || (!clip.mask && !clip.frame))) || clip.pictureSize) continue;
    const { width, height } = await probeMedia(paths[clip.assetId]!, { signal });
    if (width && height) clip.pictureSize = { width, height };
  }
}

/** Without any video there is nothing to go by, and players take a video of this height for bt709. */
async function colourMatrix(clips: CompositionClipSnapshot[], paths: Record<string, string>, height: number, signal?: AbortSignal): Promise<'bt709' | null> {
  const videos = new Set(clips.filter((clip) => clip.sourceKind === 'VIDEO').map((clip) => clip.assetId));
  if (videos.size === 0) return height >= 720 ? 'bt709' : null;
  for (const id of videos) if ((await probeMedia(paths[id]!, { signal })).colorSpace === 'bt709') return 'bt709';
  return null;
}

async function fillAudioInfo(clips: CompositionClipSnapshot[], paths: Record<string, string>, signal?: AbortSignal): Promise<void> {
  const known = new Map<string, { hasAudio: boolean; audioChannels: number | null }>();
  for (const clip of clips) {
    if (clip.sourceKind === 'IMAGE' || (clip.hasAudio !== undefined && clip.audioChannels !== undefined)) continue;
    let info = known.get(clip.assetId);
    if (!info) {
      const probe = await probeMedia(paths[clip.assetId]!, { signal });
      info = { hasAudio: probe.hasAudio, audioChannels: probe.audioChannels };
      known.set(clip.assetId, info);
    }
    clip.hasAudio ??= info.hasAudio;
    clip.audioChannels ??= info.audioChannels;
  }
}

/** Splits the timeline so that no section needs more than `limit` sources, cutting only where clips start or end. */
export function planRenderSections(
  sources: FrameWindow[],
  totalFrames: number,
  limit = MAX_SOURCES_PER_PASS,
  /** Fades and transitions, which must be whole. */
  whole: FrameWindow[] = [],
): FrameWindow[] {
  if (sources.length <= limit) return [{ startFrame: 0, endFrame: totalFrames }];
  const edges = [...new Set([0, totalFrames, ...sources.flatMap((source) => [source.startFrame, source.endFrame])])]
    .filter((frame) => frame >= 0 && frame <= totalFrames)
    .filter((frame) => frame === 0 || frame === totalFrames || !whole.some((item) => frame >= item.startFrame && frame < item.endFrame))
    .sort((a, b) => a - b);
  const count = (startFrame: number, endFrame: number) =>
    sources.filter((source) => source.startFrame < endFrame && source.endFrame > startFrame).length;
  const sections: FrameWindow[] = [];
  let startFrame = 0;
  for (let i = 1; i < edges.length; i++) {
    if (i + 1 < edges.length && count(startFrame, edges[i + 1]!) <= limit) continue;
    sections.push({ startFrame, endFrame: edges[i]! });
    startFrame = edges[i]!;
  }
  return sections;
}

function visibleRange(source: FrameWindow, window: FrameWindow): FrameWindow {
  return { startFrame: Math.max(source.startFrame, window.startFrame), endFrame: Math.min(source.endFrame, window.endFrame) };
}

/** Nearly the same result as FFmpeg's `eq` filter. That one is GPL and is missing from the FFmpeg in the installer. */
export function colorFilter({ brightness, contrast, saturation }: { brightness: number; contrast: number; saturation: number }): string {
  const chroma = `'(val-128)*${saturation}+128.5'`;
  return `lutyuv=y='(val-128)*${contrast}+128.5+${brightness}*255':u=${chroma}:v=${chroma}`;
}

interface Canvas {
  width: number;
  height: number;
  rate: FrameRate;
  /** How the numbers of the video stand for colours. Null keeps FFmpeg's own choice, for sources that do not say. */
  matrix: 'bt709' | null;
}

/** `from` to `to` while `progress` goes from 0 to 1. */
const along = ([from, to]: Range, progress: string) => (from === to ? `${from}` : `(${from}+${to - from}*${progress})`);
/** The number of a frame. FFmpeg's own `n` is already 1 for the first frame here, which would show everything one frame early. */
const frameNow = (rate: FrameRate) => `t*${rate.numerator}/${rate.denominator}`;
const easedProgress = (offset: number, frames: number, rate: FrameRate) => {
  const p = `clip((${frameNow(rate)}+${offset})/${frames},0,1)`;
  return `(${p}*${p}*(3-2*${p}))`;
};

/**
 * Back from red, green and blue. FFmpeg settles the matrix for each connected part of a graph, and a step in RGB is where a
 * part ends, so without this the colours of a mask or a mixed picture shift.
 */
const toYuv = (format: string, { matrix }: Canvas) => `${matrix ? `scale=out_color_matrix=${matrix},` : ''}format=${format}`;

/** An empty picture. Full colour resolution, so a slow movement goes in steps of one pixel and not of two. */
function emptyPicture(name: string, { width, height, rate }: Canvas, frames: number, opacity: 0 | 1): string {
  const size = `s=${width}x${height}:r=${rate.numerator}/${rate.denominator}`;
  return `color=c=black@${opacity}:${size},format=${opacity ? 'yuv444p' : 'yuva444p'},trim=end_frame=${frames}[${name}]`;
}

/** Moves a full picture with FFmpeg expressions. Lengths are shares of the frame. */
function shifted(from: string, to: string, canvas: Canvas, frames: number, solid: boolean, { x = '0', y = '0', scale, turn }: { x?: string; y?: string; scale?: string; /** In degrees. */ turn?: string }): string[] {
  const size = scale ? `,scale=w='max(2,round(${canvas.width}*${scale}))':h='max(2,round(${canvas.height}*${scale}))':eval=frame` : '';
  return [
    // The colours first: with a format after a changing size, FFmpeg adds a scaler that keeps the size of the first frame.
    `[${from}]format=${solid ? 'yuv444p' : 'yuva444p'}${turn ? `,rotate=a='${turn}*PI/180':c=black@0` : ''}${size}[${to}s]`,
    emptyPicture(`${to}c`, canvas, frames, solid ? 1 : 0),
    `[${to}c][${to}s]overlay=x='round((W-w)/2+W*(${x}))':y='round((H-h)/2+H*(${y}))':eval=frame:format=yuv444:eof_action=pass[${to}]`,
  ];
}

/** `offset` is the number of the first frame here, counted from the start of the move. */
function moveChains(from: string, to: string, move: Move, offset: number, length: number, canvas: Canvas, frames: number): string[] {
  const share = `clip((${frameNow(canvas.rate)}+${offset})/${length},0,1)`;
  const card = move.card && `clip(min(${share},1-${share})/${CARD_ENDS},0,1)`;
  const slide = `clip((${share}-${CARD_ENDS})/${1 - 2 * CARD_ENDS},0,1)`;
  const e = move.card ? `(${slide}*${slide}*(3-2*${slide}))` : easedProgress(offset, length, canvas.rate);
  const chains: string[] = [];
  let at = from;
  const next = (made: (name: string) => string[]) => {
    const name = `${to}${chains.length}`;
    chains.push(...made(name));
    at = name;
  };
  if (move.wipe) {
    // Pushing the picture out of the frame and back again leaves only the part that stayed inside.
    const away = `(1-${e})`;
    const sign = move.wipe === 'left' || move.wipe === 'top' ? '' : '-';
    const back = sign ? '' : '-';
    const axis = move.wipe === 'left' || move.wipe === 'right' ? 'x' : 'y';
    const source = at;
    next((name) => shifted(source, name, canvas, frames, false, { [axis]: `${sign}${away}` }));
    const pushed = at;
    next((name) => shifted(pushed, name, canvas, frames, false, { [axis]: `${back}${away}` }));
  }
  const scale = card ? `(1-${1 - move.card!.scale}*${card}*${card}*(3-2*${card}))` : move.scale && along(move.scale, e);
  if (move.x || move.y || scale || move.turn) {
    const source = at;
    next((name) =>
      shifted(source, name, canvas, frames, false, {
        ...(move.x ? { x: along(move.x, e) } : {}),
        ...(move.y ? { y: along(move.y, e) } : {}),
        ...(scale ? { scale } : {}),
        ...(move.turn ? { turn: along(move.turn, e) } : {}),
      }),
    );
  }
  const fade = move.opacity ? `format=yuva444p,fade=t=in:start_frame=${-offset}:nb_frames=${length}:alpha=1` : 'null';
  return [...chains, `[${at}]${fade}[${to}]`];
}

/** The same as `pulseAt`. */
function pulse(seconds: string, every?: number): string {
  const at = every ? `mod(${seconds}+0.000001,${every})` : seconds;
  return `if(lt(${at},${PULSE.rise}),${at}/${PULSE.rise},pow(clip(1-(${at}-${PULSE.rise})/${PULSE.fall},0,1),2))`;
}

function motionChains(from: string, to: string, motion: Motion, offset: number, length: number, canvas: Canvas, frames: number): string[] {
  const now = `(${frameNow(canvas.rate)}+${offset})`;
  const seconds = `(${now}*${canvas.rate.denominator}/${canvas.rate.numerator})`;
  const p = `(${now}/${length})`;
  const part = (range: Range | undefined, wave: Range | undefined, neutral: number) =>
    `(${range ? along(range, p) : neutral}${wave ? `+${wave[0]}*sin(2*PI*${wave[1]}*${seconds})` : ''})`;
  return shifted(from, to, canvas, frames, true, {
    x: part(motion.move.x, motion.wave?.x, 0),
    y: part(motion.move.y, motion.wave?.y, 0),
    scale: motion.punch ? `(${part(motion.move.scale, motion.wave?.scale, 1)}+${motion.punch.scale}*${pulse(seconds, motion.punch.every)})` : part(motion.move.scale, motion.wave?.scale, 1),
  });
}

const spillFile = (channel: 1 | 2) => `spill-${channel}.cube`;

/** The same calculation as `vignetteAt`, for one picture that is then repeated. */
function vignettePicture(name: string, amount: number, { width, height, rate }: Canvas, frames: number): string {
  const k = `clip((hypot((X+0.5)*2/W-1,(Y+0.5)*2/H-1)/sqrt(2)-0.35)/0.65,0,1)`;
  const size = `s=${width}x${height}:r=${rate.numerator}/${rate.denominator}`;
  return `color=c=black:${size},format=yuva420p,trim=end_frame=1,geq=lum=16:cb=128:cr=128:a='st(0,${k});255*${amount}*ld(0)*ld(0)*(3-2*ld(0))',loop=loop=-1:size=1:start=0,setpts=N,trim=end_frame=${frames}[${name}]`;
}

/** A held frame is found by reading from a few frames before it, because a seek only lands on the frame after a moment. */
function heldLead(clip: CompositionClipSnapshot, rate: FrameRate): number {
  return Math.floor((Math.min(clip.inPointSeconds, 0.25) * rate.numerator) / rate.denominator + 1e-6);
}

/** A value of the keyframes as an FFmpeg expression, from `elapsed` frames into the clip. */
function keyedValue(keys: readonly Keyframe[], value: 'x' | 'y' | 'scale', elapsed: number, rate: FrameRate): string {
  const frame = (key: Keyframe) => (key.at * rate.numerator) / rate.denominator - elapsed;
  // Halved again and again, because FFmpeg refuses a sum of about a hundred parts.
  const between = (first: number, last: number): string => {
    const before = keys[first]!;
    const key = keys[last]!;
    if (keys.slice(first, last + 1).every((other) => other[value] === before[value])) return before[value].toFixed(6);
    if (last - first > 1) {
      const middle = (first + last) >> 1;
      return `if(lt(${frameNow(rate)},${frame(keys[middle]!).toFixed(4)}),${between(first, middle)},${between(middle, last)})`;
    }
    return `(${before[value].toFixed(6)}+${(key[value] - before[value]).toFixed(6)}*clip((${frameNow(rate)}-${frame(before).toFixed(4)})/${(frame(key) - frame(before)).toFixed(4)},0,1))`;
  };
  return between(0, keys.length - 1);
}

/** Files with a value for every frame, because the filter that sets opacity takes no expression. */
interface OpacityFiles {
  /** Of a picture on top. */
  keys: string | null;
  /** Of the colours of a flash. */
  flashes: { color: string; file: string; first: number }[];
  /** A grey picture of what a mask shows. */
  mask: string | null;
  /** Blur of transitions and of a changing focus, for every frame. */
  smear: string | null;
  blurred: [number, number][];
  glitch: string | null;
  grain: string | null;
  /** One for each of `LIGHTS`. */
  lights: (string | null)[];
  /** Grey pictures of round corners or a growing circle, one for every frame of a transition. */
  cards: { arrives: string | null; leaves: string | null };
  /** A picture of the border and shadow, with how far it goes beyond the clip. */
  rim: { file: string; margin: number } | null;
  /** Where the covers are in every frame. */
  hide: string | null;
  /** The picture around the clip, in the size of the frame. */
  behind: string | null;
}

const behindFile = (assetId: string) => `behind-${assetId.replace(/[^\w-]/g, '_')}.png`;

const opacityFilter = (name: string, first: number) => `colorchannelmixer@${name}=aa=${first.toFixed(4)}`;

/** Settings of a filter that change with the frames, for `sendcmd`. */
function commands(frames: number, rate: FrameRate, settingsAt: (frame: number) => string): string {
  let last = '';
  const lines: string[] = [];
  for (let n = 0; n < frames; n++) {
    const settings = settingsAt(n);
    if (settings !== last) lines.push(`${Math.max(0, toSeconds(n - 0.5, rate)).toFixed(6)} ${settings};`);
    last = settings;
  }
  return `${lines.join('\n')}\n`;
}

const opacityCommands = (name: string, frames: number, rate: FrameRate, valueAt: (frame: number) => number) =>
  commands(frames, rate, (n) => `colorchannelmixer@${name} aa ${clamp(valueAt(n), 0, 1).toFixed(4)}`);

/** A picture with opacity, which FFmpeg reads without any library. */
const pamFile = ({ width, height, rgba }: { width: number; height: number; rgba: Uint8ClampedArray<ArrayBuffer> }) =>
  Buffer.concat([Buffer.from(`P7\nWIDTH ${width}\nHEIGHT ${height}\nDEPTH 4\nMAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n`, 'latin1'), Buffer.from(rgba.buffer)]);
const pgmFile = ({ width, height, alpha }: { width: number; height: number; alpha: Uint8Array }) => Buffer.concat([Buffer.from(`P5\n${width} ${height}\n255\n`, 'latin1'), alpha]);

/** One still picture for every frame of a clip. */
const stillPicture = (file: string, format: string, rate: FrameRate, frames: number) =>
  `movie=${file},format=${format},settb=${rate.denominator}/${rate.numerator},loop=loop=-1:size=1:start=0,setpts=N,trim=end_frame=${frames}`;

/** The numbers of `glitchAt` as an expression, where `step` is the number of the step. */
const glitchNumber = (k: number, step: string) => {
  const [a, b, c] = glitchNumbers(k);
  return `mod(${step}*${step}*${a}+${step}*${b.toFixed(6)}+${c.toFixed(6)},1)`;
};

async function writeOpacityFiles(folder: string, prefix: string, input: number, source: PlannedSource, window: FrameWindow, { rate, width, height }: Canvas): Promise<OpacityFiles> {
  const { clip } = source;
  const range = visibleRange({ startFrame: source.startFrame, endFrame: source.pictureEnd }, window);
  const secondsAt = (frame: number) => toSeconds(frame + range.startFrame - source.startFrame, rate);
  const write = async (name: string, valueAt: (seconds: number) => number) => {
    const file = `${prefix}-${name}.cmd`;
    await fs.writeFile(join(folder, file), opacityCommands(name, range.endFrame - range.startFrame, rate, (frame) => valueAt(secondsAt(frame))), 'utf8');
    return file;
  };
  const keys = clip.layout ? clip.keyframes : null;
  const changing = keys?.some((key) => key.opacity !== keys[0]!.opacity);
  const flashes = clip.layout ? [] : flashesAt(clip.videoEffects, secondsAt(0));
  const { shape, rim } = clip.layout && clip.pictureSize ? framePicture(clip.mask, clip.frame, cropBox(clip.pictureSize, clip.crop), clip.layout, clip.frame ? FRAME_DETAIL : undefined) : { shape: null, rim: null };
  if (rim) await fs.writeFile(join(folder, `${prefix}-rim${input}.pam`), pamFile(rim));
  const frames = range.endFrame - range.startFrame;
  const keep = async (file: string, data: string | Buffer) => {
    await fs.writeFile(join(folder, file), data);
    return file;
  };
  const { arrives, leaves } = source;
  const [incoming, outgoing] = [arrives?.transition.incoming, leaves?.transition.outgoing];
  const length = toSeconds(source.endFrame - source.startFrame, rate);
  /** Blur in pixels at a frame, across and down. */
  const blurAt = (n: number) => {
    const frame = n + range.startFrame;
    const parts = [
      { smear: incoming?.smear, p: arrives ? (frame - source.startFrame) / arrives.frames : 0 },
      { smear: outgoing?.smear, p: leaves ? (frame - leaves.startFrame) / leaves.frames : 0 },
    ];
    const focus = focusAt(clip.videoEffects, secondsAt(n), length);
    return [0, 1].map((axis) => width * parts.reduce((sum, { smear, p }) => sum + (smear?.[axis] ?? 0) * (p > 0 && p < 1 ? smearAt(p) : 0), focus));
  };
  const refocused = effectAmount(clip.videoEffects, 'focus_in') + effectAmount(clip.videoEffects, 'focus_out') > 0;
  const smeared = !clip.layout && Boolean(incoming?.smear || outgoing?.smear || refocused);
  /** The first and last frame of each stretch with blur: FFmpeg needs as long for no blur as for a strong one. */
  const blurred: [number, number][] = [];
  for (let n = 0; smeared && n < frames; n++) {
    if (!blurAt(n).some((sigma) => sigma >= 0.005)) continue;
    const last = blurred.at(-1);
    if (last && last[1] === n - 1) last[1] = n;
    else blurred.push([n, n]);
  }
  const glitch = clip.layout ? 0 : effectAmount(clip.videoEffects, 'glitch');
  const grain = clip.layout ? 0 : effectAmount(clip.videoEffects, 'grain');
  /** The first and last picture show everything, and stand for all frames outside the move. */
  const cards = async (move: Move | undefined, length: number | undefined, side: string) => {
    if (!(move?.card || move?.reveal) || !length) return null;
    const pictures = Array.from({ length: length + 1 }, (_, i) =>
      move.reveal
        ? maskPicture({ id: 'circle', x: 0.5, y: 0.5, size: Math.max(1e-3, (placeAt(move, i / length).circle! * Math.hypot(width, height)) / Math.min(width, height)) }, { width, height }, {}, 960)!
        : framePicture(null, { corners: Math.max(1e-6, (2 * width * placeAt(move, i / length).corners!) / Math.min(width, height)) }, { width, height }, {}, 960).shape!,
    );
    return keep(`${prefix}-card${input}${side}.pgm`, Buffer.concat(pictures.map(pgmFile)));
  };
  if (shape) await fs.writeFile(join(folder, `${prefix}-mask${input}.pgm`), pgmFile(shape));
  return {
    behind: backgroundFile(clip) ? behindFile(backgroundFile(clip)!) : null,
    hide: clip.hide && clip.pictureSize && clip.sourceKind !== 'IMAGE'
      ? await keep(`${prefix}-hide${input}.cmd`, commands(frames, rate, (n) => hideSettings(clip.hide!, clip.assetId, clip.pictureSize!, `hide${input}x`, hideSecond(false, clip.inPointSeconds, secondsAt(n), clip.speed ?? 1))))
      : null,
    cards: { arrives: await cards(incoming, arrives?.frames, 'a'), leaves: await cards(outgoing, leaves?.frames, 'l') },
    blurred,
    smear: blurred.length > 0
      ? await keep(`${prefix}-smear${input}.cmd`, commands(frames, rate, (n) => {
          const [x, y] = blurAt(n);
          return `gblur@smear${input} sigma ${x!.toFixed(2)}, gblur@smear${input} sigmaV ${y!.toFixed(2)}`;
        }))
      : null,
    glitch: glitch > 0
      ? await keep(`${prefix}-glitch${input}.cmd`, commands(frames, rate, (n) => {
          const shift = Math.min(255, Math.round((glitchAt(glitch, secondsAt(n))?.split ?? 0) * width));
          return `rgbashift@glitch${input} rh ${-shift}, rgbashift@glitch${input} bh ${shift}`;
        }))
      : null,
    grain: grain > 0 ? await keep(`${prefix}-grain${input}.pam`, pamFile(grainPicture(grain, { width, height }))) : null,
    lights: await Promise.all(
      LIGHTS.map((light) => {
        const amount = clip.layout ? 0 : effectAmount(clip.videoEffects, light.id);
        return amount > 0 ? keep(`${prefix}-${light.id}${input}.pam`, pamFile(lightPicture(light, amount))) : null;
      }),
    ),
    mask: shape ? `${prefix}-mask${input}.pgm` : null,
    rim: rim ? { file: `${prefix}-rim${input}.pam`, margin: rim.margin } : null,
    keys: changing ? await write(`keys${input}`, (seconds) => keyframeAt(keys!, seconds).opacity) : null,
    flashes: await Promise.all(
      flashes.map(async ({ color, opacity }, i) => ({ color, first: opacity, file: await write(`flash${input}x${i}`, (seconds) => flashesAt(clip.videoEffects, seconds)[i]!.opacity) })),
    ),
  };
}

/** Ends in `[v<input>]`: full pictures of the frame size, see-through where the tracks below must show. */
function pictureChain(input: number, source: PlannedSource, window: FrameWindow, canvas: Canvas, { lut, tone }: { lut: string | null; tone: string | null }, opacity: OpacityFiles, mask: { input: number; source: PlannedSource; late: number } | null = null): string[] {
  const { clip } = source;
  const { width, height, rate } = canvas;
  const range = visibleRange({ startFrame: source.startFrame, endFrame: source.pictureEnd }, window);
  const frames = range.endFrame - range.startFrame;
  const elapsed = range.startFrame - source.startFrame;
  const { layout } = clip;
  const keys = layout && clip.keyframes?.length ? clip.keyframes : null;
  const speed = clip.speed ?? 1;
  const grid = `fps=${rate.numerator}/${rate.denominator}:start_time=0`;
  const lead = heldLead(clip, rate);
  const steps = [
    // At another speed a frame shows the newest source frame at that moment, which is what a player does.
    ...(speed === 1 ? [grid] : [`setpts=PTS/${speed || 1}-0.002/TB`, `${grid}:round=up`]),
    ...(speed === 0 ? ['tpad=stop_mode=clone:stop=-1', `trim=start_frame=${lead}:end_frame=${lead + 1}`, 'setpts=0'] : []),
    // A GIF cannot be opened partway, so a later section of the video skips what was shown before.
    ...(elapsed > 0 && isGif(source) ? ['tpad=stop_mode=clone:stop=-1', `trim=start_frame=${elapsed}`, 'setpts=PTS-STARTPTS'] : []),
    // Hold the last frame when the source is a still or ends early, then cut to the exact frame count.
    'tpad=stop_mode=clone:stop=-1',
    `trim=end_frame=${frames}`,
  ];
  // Transparent stills are flattened onto black, the same as the preview shows them. A picture on top keeps its shape.
  if (clip.sourceKind === 'IMAGE') steps.push(...(layout || clip.background ? ['format=gbrap'] : ['format=gbrap', 'premultiply=inplace=1']));
  steps.push("scale=w='if(eq(sar,1),iw,trunc(iw*sar/2)*2)':h=ih", 'setsar=1');
  const chains: string[] = [];
  let open = `[${input}:v:0]`;
  /** Ends the running chain in a name. */
  const close = (name: string) => {
    chains.push(`${open}${steps.splice(0).join(',') || 'null'}[${name}]`);
    open = `[${name}]`;
  };
  if (clip.hide?.covers.length) {
    // Leaving it out would show what somebody wanted hidden.
    if (!clip.pictureSize) throw new Error('The size of a clip with a cover could not be read, so it was not exported.');
    const still = clip.sourceKind === 'IMAGE';
    steps.push(`scale=${clip.pictureSize.width}:${clip.pictureSize.height}`, 'setsar=1');
    close(`hs${input}`);
    const first = hideSecond(still, clip.inPointSeconds, toSeconds(elapsed, rate), speed);
    chains.push(...hideChains(`hs${input}`, `hd${input}`, { hide: clip.hide, assetId: clip.assetId, size: clip.pictureSize, still, name: `hide${input}x`, first, file: opacity.hide ?? '' }));
    open = `[hd${input}]`;
  }
  if (clip.crop) {
    if (!clip.pictureSize) throw new Error('The size of a cropped clip could not be read, so it was not exported.');
    const { x, y, width: w, height: h } = cropBox(clip.pictureSize, clip.crop);
    steps.push(`scale=${clip.pictureSize.width}:${clip.pictureSize.height}`, 'setsar=1', `crop=${w}:${h}:${x}:${y}:exact=1`);
  }
  const colours = () => {
    if (clip.color) steps.push(colorFilter(clip.color));
    if (tone) steps.push(`format=${layout ? 'gbrap' : 'gbrp'}`, `lut1d=${tone}:interp=linear`);
    if (lut) steps.push(`format=${layout ? 'gbrap' : 'gbrp'}`, `lut3d=${lut}:interp=trilinear`);
    const split = effectAmount(clip.videoEffects, 'split');
    // The filter takes at most 255 pixels.
    const shift = Math.min(255, Math.round(splitShift(split) * width));
    if (shift > 0) steps.push(`format=${layout ? 'gbrap' : 'gbrp'}`, `rgbashift=rh=${-shift}:bh=${shift}:edge=smear`);
    if (!layout && (tone || lut || shift > 0)) steps.push(toYuv('yuv420p', canvas));
  };
  if (layout) {
    // With keyframes it is made as large as it gets, and smaller from there.
    const size = clamp(keys ? Math.max(...keys.map((key) => key.scale)) : layout.scale, 0.02, 4);
    steps.push(`scale=${Math.max(2, Math.round(width * size))}:${Math.max(2, Math.round(height * size))}:force_original_aspect_ratio=decrease`);
    if (layout.flipX) steps.push('hflip');
    if (layout.flipY) steps.push('vflip');
    const key = screenKey(clip.videoEffects);
    if (key) {
      const other = (channel: string, at: number) => `${channel}=${at === key.channel ? -2 : 1}`;
      steps.push('format=gbrap', `colorchannelmixer=${other('ar', 0)}:${other('ag', 1)}:${other('ab', 2)}:aa=${(2 * key.limit).toFixed(4)}`);
      for (let i = 0; i < KEY_DOUBLINGS; i++) steps.push('colorchannelmixer=aa=2');
      steps.push(`lut3d=${spillFile(key.channel)}:interp=trilinear`);
    } else steps.push(toYuv('yuva444p', canvas));
    colours();
    steps.push('format=gbrap');
    if (mask) {
      const [a, b, c, m] = ['a', 'b', 'c', 'm'].map((part) => `cut${input}${part}`);
      const held = heldLead(mask.source.clip, rate);
      const wait = (mask.late / (speed || 1)).toFixed(6);
      const moments = [
        ...(speed === 1 ? [`setpts=PTS+${wait}/TB`, grid] : [`setpts=PTS/${speed || 1}+(${wait}-0.002)/TB`, `${grid}:round=up`]),
        ...(speed === 0 ? ['tpad=stop_mode=clone:stop=-1', `trim=start_frame=${held}:end_frame=${held + 1}`, 'setpts=0'] : []),
        ...['tpad=stop_mode=clone:stop=-1', `trim=end_frame=${frames}`, MASK_VALUES],
      ];
      if (clip.crop && clip.pictureSize) {
        const { x, y, width: w, height: h } = cropBox(clip.pictureSize, clip.crop);
        moments.push(`scale=${clip.pictureSize.width}:${clip.pictureSize.height}:flags=bilinear`, `crop=${w}:${h}:${x}:${y}:exact=1`);
      }
      if (layout.flipX) moments.push('hflip');
      if (layout.flipY) moments.push('vflip');
      close(`cut${input}`);
      chains.push(
        `[cut${input}]split=3[${a}][${b}][${c}]`,
        `[${mask.input}:v:0]${moments.join(',')},setsar=1[${m}]`,
        `[${m}][${b}]scale=rw:rh:flags=bilinear,setsar=1,format=gray[${m}2]`,
        `[${c}]alphaextract,format=gray[${c}2]`,
        `[${c}2][${m}2]blend=all_mode=multiply,format=gray[${c}3]`,
      );
      steps.push(`[${a}][${c}3]alphamerge`, 'format=gbrap');
      open = '';
    }
    if (opacity.mask) {
      const [a, b, c, m] = ['a', 'b', 'c', 'm'].map((part) => `k${input}${part}`);
      close(`k${input}`);
      chains.push(
        `[k${input}]split=3[${a}][${b}][${c}]`,
        `${stillPicture(opacity.mask, 'gray', rate, frames)}[${m}]`,
        `[${m}][${b}]scale=rw:rh:flags=bilinear,format=gray[${m}2]`,
        `[${c}]alphaextract,format=gray[${c}2]`,
        `[${c}2][${m}2]blend=all_mode=multiply,format=gray[${c}3]`,
      );
      steps.push(`[${a}][${c}3]alphamerge`, 'format=gbrap');
      open = '';
    }
    if (opacity.rim) {
      const edge = `round(min(iw,ih)*${opacity.rim.margin})`;
      const [a, b, r] = ['a', 'b', 'r'].map((part) => `r${input}${part}`);
      if (opacity.rim.margin > 0) steps.push(`pad=w='iw+2*${edge}':h='ih+2*${edge}':x='${edge}':y='${edge}':color=black@0`);
      steps.push('format=gbrap');
      close(`r${input}`);
      chains.push(
        `[r${input}]split[${a}][${b}]`,
        `${stillPicture(opacity.rim.file, 'gbrap', rate, frames)}[${r}]`,
        `[${r}][${b}]scale=rw:rh:flags=bilinear,format=gbrap[${r}2]`,
      );
      steps.push(`[${a}][${r}2]overlay=0:0:format=gbrp`, 'format=gbrap');
      open = '';
    }
    if (layout.rotation) {
      const angle = `${layout.rotation}*PI/180`;
      steps.push(`rotate=${angle}:ow='rotw(${angle})':oh='roth(${angle})':c=black@0`);
    }
    const solid = keys ? keys[0]!.opacity : (layout.opacity ?? 1);
    if (opacity.keys) steps.push(`sendcmd=f=${opacity.keys}`, opacityFilter(`keys${input}`, solid));
    else if (solid < 1) steps.push(`colorchannelmixer=aa=${clamp(solid, 0, 1)}`);
    steps.push(toYuv('yuva444p', canvas));
    if (keys?.some((key) => key.scale !== keys[0]!.scale)) {
      const share = `${keyedValue(keys, 'scale', elapsed, rate)}/${size}`;
      steps.push(`scale=w='max(2,round(iw*${share}))':h='max(2,round(ih*${share}))':eval=frame`);
    }
    close(`p${input}`);
    chains.push(emptyPicture(`b${input}`, canvas, frames, 0));
    const [x, y] = keys ? [keyedValue(keys, 'x', elapsed, rate), keyedValue(keys, 'y', elapsed, rate)] : [layout.x, layout.y];
    steps.push(`[b${input}][p${input}]overlay=x='round(W*${x}-w/2)':y='round(H*${y}-h/2)':eval=${keys ? 'frame' : 'init'}:format=yuv444`);
    open = '';
  } else {
    const zoom = clip.transform && clip.transform.scale > 1 ? clamp(clip.transform.scale, 1, 4) : 1;
    const zoomedW = Math.round((width * zoom) / 2) * 2;
    const zoomedH = Math.round((height * zoom) / 2) * 2;
    const backdrop = effectAmount(clip.videoEffects, 'backdrop');
    if (backdrop > 0) {
      const small = (size: number) => Math.round((size * BACKDROP_SIZE) / BACKDROP_DETAIL / 2) * 2;
      const large = (size: number) => Math.round((size * BACKDROP_SIZE) / 2) * 2;
      close(`s${input}`);
      chains.push(
        `[s${input}]split[f${input}][h${input}]`,
        `[h${input}]scale=${small(width)}:${small(height)}:force_original_aspect_ratio=increase:flags=area,crop=${small(width)}:${small(height)},setsar=1,format=gbrp,` +
          `gblur=sigma=${((backdropBlur(backdrop) * width) / BACKDROP_DETAIL).toFixed(3)}:steps=3,scale=${large(width)}:${large(height)}:flags=bicubic,crop=${width}:${height},${toYuv('yuv420p', canvas)}[q${input}]`,
      );
      open = `[f${input}]`;
    }
    // Scaled once from the source, so a zoomed picture keeps the detail the source has.
    const { background } = clip;
    steps.push(`scale=${zoomedW}:${zoomedH}:force_original_aspect_ratio=decrease`, toYuv(background && clip.sourceKind === 'IMAGE' ? 'yuva420p' : 'yuv420p', canvas));
    if (zoom > 1 || backdrop > 0 || background) {
      // The picture sits in the middle of a frame that is `zoom` times larger, and the position picks which part of that
      // frame is shown. Overlay accepts a picture that is partly or completely outside.
      const left = Math.round((zoomedW - width) * clamp(clip.transform?.x ?? 0, 0, 1));
      const top = Math.round((zoomedH - height) * clamp(clip.transform?.y ?? 0, 0, 1));
      close(`p${input}`);
      const plain = background && 'color' in background ? `0x${background.color.slice(1)}` : 'black';
      if (backdrop <= 0)
        chains.push(
          opacity.behind
            ? `${stillPicture(opacity.behind, 'gbrp', rate, frames)},setsar=1,${toYuv('yuv420p', canvas)}[q${input}]`
            : `color=c=${plain}:s=${width}x${height}:r=${rate.numerator}/${rate.denominator},format=gbrp,${toYuv('yuv420p', canvas)},trim=end_frame=${frames}[q${input}]`,
        );
      steps.push(`[q${input}][p${input}]overlay=x=(${zoomedW}-w)/2-${left}:y=(${zoomedH}-h)/2-${top}:eval=init`);
      open = '';
    } else {
      steps.push(`pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=black`);
    }
    colours();
    const sharpen = effectAmount(clip.videoEffects, 'sharpen') * SHARPEN.most;
    if (sharpen > 0) {
      steps.push('format=gbrp');
      close(`e${input}`);
      chains.push(`[e${input}]split[e${input}a][e${input}b]`, `[e${input}b]gblur=sigma=${(SHARPEN.spread * width).toFixed(3)}:steps=3[e${input}c]`);
      steps.push(`[e${input}a][e${input}c]mix=inputs=2:weights='${(1 + sharpen).toFixed(4)} ${(-sharpen).toFixed(4)}':scale=1`, toYuv('yuv420p', canvas));
      open = '';
    }
    const glow = effectAmount(clip.videoEffects, 'glow');
    if (glow > 0) {
      const { slope, offset } = glowLight(glow);
      steps.push('format=gbrp');
      close(`w${input}`);
      const light = `'clip(val*${slope.toFixed(5)}+${(offset * 255).toFixed(4)},0,255)'`;
      chains.push(`[w${input}]split[w${input}a][w${input}b]`, `[w${input}b]lutrgb=r=${light}:g=${light}:b=${light},gblur=sigma=${(GLOW.spread * width).toFixed(3)}:steps=3[w${input}c]`);
      steps.push(`[w${input}a][w${input}c]blend=all_mode=screen`, toYuv('yuv420p', canvas));
      open = '';
    }
    const motion = motionOf(clip.motion);
    if (motion) {
      close(`l${input}`);
      chains.push(...motionChains(`l${input}`, `m${input}`, motion, elapsed, source.endFrame - source.startFrame, canvas, frames));
      open = `[m${input}]`;
    }
    const blur = blurRadius(effectAmount(clip.videoEffects, 'blur')) * width;
    if (blur > 0) steps.push(`gblur=sigma=${blur.toFixed(3)}:steps=3`);
    if (opacity.grain) {
      const step = `floor((${frameNow(rate)}+${elapsed})*${(GRAIN.rate * rate.denominator) / rate.numerator}+0.001)`;
      const [w, h] = [width, height].map((size) => Math.round((size * GRAIN.size) / 2) * 2);
      close(`y${input}`);
      chains.push(`${stillPicture(opacity.grain, 'gbrap', rate, frames)},scale=${w}:${h}:flags=bilinear,crop=${width}:${height}:x='(iw-ow)*mod(${step}*${GRAIN.x},1)':y='(ih-oh)*mod(${step}*${GRAIN.y},1)',format=yuva444p[y${input}g]`);
      steps.push(`[y${input}][y${input}g]overlay=0:0:eof_action=pass`);
      open = '';
    }
    for (const [i, light] of LIGHTS.entries()) {
      const file = opacity.lights[i];
      if (!file) continue;
      const name = `x${input}l${i}`;
      const now = `((${frameNow(rate)}+${elapsed})*${rate.denominator}/${rate.numerator})`;
      const [w, h] = [width, height].map((size) => Math.round((size * light.size) / 2) * 2);
      steps.push('format=gbrp');
      close(name);
      chains.push(`${stillPicture(file, 'gbrp', rate, frames)},scale=${w}:${h}:flags=bilinear,crop=${width}:${height}:x='(iw-ow)*(${light.ffmpeg.x.replace('T', now)})':y='(ih-oh)*(${light.ffmpeg.y.replace('T', now)})',setsar=1[${name}p]`);
      steps.push(`[${name}][${name}p]blend=all_mode=screen`, toYuv('yuv420p', canvas));
      open = '';
    }
    const vignette = effectAmount(clip.videoEffects, 'vignette');
    if (vignette > 0) {
      close(`g${input}`);
      chains.push(vignettePicture(`e${input}`, vignette, canvas, frames));
      steps.push(`[g${input}][e${input}]overlay=0:0:eof_action=pass`);
      open = '';
    }
    const bar = Math.round(barHeight(effectAmount(clip.videoEffects, 'bars')) * height);
    if (bar > 0) steps.push(`drawbox=0:0:iw:${bar}:black:fill`, `drawbox=0:ih-${bar}:iw:${bar}:black:fill`);
    for (const [i, flash] of opacity.flashes.entries()) {
      close(`c${input}x${i}`);
      const small = `color=c=0x${flash.color.slice(1)}:s=16x16:r=${rate.numerator}/${rate.denominator},format=gbrap,trim=end_frame=${frames}`;
      chains.push(`${small},sendcmd=f=${flash.file},${opacityFilter(`flash${input}x${i}`, flash.first)},scale=${width}:${height}:flags=neighbor,format=yuva420p[z${input}x${i}]`);
      steps.push(`[c${input}x${i}][z${input}x${i}]overlay=0:0:eof_action=pass`);
      open = '';
    }
  }
  const alpha = layout ? ':alpha=1' : '';
  const glitch = effectAmount(clip.videoEffects, 'glitch');
  if (opacity.glitch) {
    const step = `floor((${frameNow(rate)}+${elapsed})*${(GLITCH.rate * rate.denominator) / rate.numerator}+0.001)`;
    steps.push('format=gbrp');
    close(`j${input}`);
    const strips = GLITCH.heights.map((_, i) => `j${input}s${i}`);
    chains.push(`[j${input}]split=${strips.length + 1}[j${input}x][${strips.join('][')}]`);
    let below = `j${input}x`;
    for (const [i, share] of GLITCH.heights.entries()) {
      const y = `round(${height * (1 - share)}*${glitchNumber(2 + i, step)})`;
      chains.push(
        `[${strips[i]}]crop=${width}:${Math.round(share * height)}:0:'${y}':exact=1[${strips[i]}c]`,
        `[${below}][${strips[i]}c]overlay=x='round(${(width * GLITCH.reach * glitch).toFixed(4)}*(2*${glitchNumber(5 + i, step)}-1))':y='${y}':enable='lt(mod(${step},${GLITCH.every}),${GLITCH.lasts})':format=gbrp[j${input}t${i}]`,
      );
      below = `j${input}t${i}`;
    }
    open = `[${below}]`;
    steps.push(`sendcmd=f=${opacity.glitch}`, `rgbashift@glitch${input}=edge=smear`, toYuv('yuv420p', canvas));
  }
  const fadeIn = Math.round((clip.fadeInSeconds ?? 0) * (rate.numerator / rate.denominator));
  const fadeOut = Math.round((clip.fadeOutSeconds ?? 0) * (rate.numerator / rate.denominator));
  if (fadeIn > elapsed) steps.push(`fade=t=in:start_frame=0:nb_frames=${fadeIn}${alpha}`);
  if (fadeOut > 0) steps.push(`fade=t=out:start_frame=${Math.max(0, source.endFrame - fadeOut - range.startFrame)}:nb_frames=${fadeOut}${alpha}`);

  const { arrives, leaves } = source;
  // All colours at full size, or their blur would be twice as wide.
  if (opacity.smear) steps.push('format=yuv444p', `sendcmd=f=${opacity.smear}`, `gblur@smear${input}=sigma=0:sigmaV=0:steps=3:enable='${opacity.blurred.map(([first, last]) => `between(n,${first},${last})`).join('+')}'`);
  /** `first` is the frame here that the move starts on. */
  const rounded = (file: string | null, first: number) => {
    if (!file) return;
    steps.push('format=yuva444p');
    close(`q${input}c${first}`);
    const start = first < 0 ? `trim=start_frame=${-first},setpts=PTS-STARTPTS,` : first > 0 ? `tpad=start=${first}:start_mode=clone,` : '';
    chains.push(
      `movie=${file}:format_name=pgm_pipe,format=gray,settb=${rate.denominator}/${rate.numerator},setpts=N,fps=${rate.numerator}/${rate.denominator},${start}tpad=stop_mode=clone:stop=-1,trim=end_frame=${frames},scale=${width}:${height}:flags=bilinear,format=gray[q${input}m${first}]`,
    );
    // Together with the opacity that is there: the same clip can also be fading in.
    const name = `q${input}${first}`;
    chains.push(`[q${input}c${first}]split[${name}a][${name}b]`, `[${name}b]alphaextract,format=gray[${name}c]`, `[${name}c][q${input}m${first}]blend=all_mode=multiply,format=gray[${name}d]`);
    steps.push(`[${name}a][${name}d]alphamerge`);
    open = '';
  };
  if (elapsed < (arrives?.frames ?? 0)) rounded(opacity.cards.arrives, -elapsed);
  if (arrives && elapsed < arrives.frames && Object.keys(arrives.transition.incoming).length > 0) {
    close(`t${input}`);
    chains.push(...moveChains(`t${input}`, `i${input}`, arrives.transition.incoming, elapsed, arrives.frames, canvas, frames));
    open = `[i${input}]`;
  }
  if (leaves?.transition.outgoing && leaves.startFrame < range.endFrame) {
    rounded(opacity.cards.leaves, leaves.startFrame - range.startFrame);
    close(`u${input}`);
    chains.push(...moveChains(`u${input}`, `o${input}`, leaves.transition.outgoing, range.startFrame - leaves.startFrame, leaves.frames, canvas, frames));
    open = `[o${input}]`;
  }
  // The fps filter leaves a time base of one frame, so timestamps are frame numbers.
  steps.push('setsar=1', `setpts=N+${range.startFrame - window.startFrame}`);
  close(`v${input}`);
  return chains;
}

/** Writes how the volume of a clip moves in a section, as sound to multiply it with. Null when it does not move. */
async function writeShape(folder: string, name: string, source: PlannedSource, window: FrameWindow, spoken: Stretch[], rate: FrameRate): Promise<string | null> {
  const { audio, startSeconds } = source.clip;
  const shape = { points: audio?.points, duckDb: audio?.duckUnderVoiceDb, windows: spoken, start: startSeconds };
  if (!hasShape(shape)) return null;
  const range = visibleRange(source, window);
  const first = toSamples(range.startFrame, rate) - toSamples(source.startFrame, rate);
  const count = toSamples(range.endFrame, rate) - toSamples(range.startFrame, rate);
  const file = await fs.open(join(folder, name), 'w');
  try {
    await file.write(floatWavHeader(SAMPLE_RATE, count));
    const block = 10 * SAMPLE_RATE;
    for (let at = 0; at < count; at += block) await file.write(new Uint8Array(shapeSamples(shape, first + at, Math.min(block, count - at), SAMPLE_RATE).buffer));
  } finally {
    await file.close();
  }
  return name;
}

function soundChain(input: number, source: PlannedSource, window: FrameWindow, duckWindows: FrameWindow[], rate: FrameRate, shape: string | null): string {
  const { clip } = source;
  const range = visibleRange(source, window);
  const delay = toSamples(range.startFrame, rate) - toSamples(window.startFrame, rate);
  const steps = [
    `aresample=${SAMPLE_RATE}:async=1:first_pts=0`,
    // FFmpeg's own mono upmix loses 3 dB per channel; the preview plays mono at full level on both.
    clip.audioChannels === 1 ? 'pan=stereo|c0=c0|c1=c0' : 'aformat=channel_layouts=stereo',
    'aformat=sample_fmts=fltp',
    `atrim=end_sample=${toSamples(range.endFrame, rate) - toSamples(range.startFrame, rate)}`,
    'asetpts=PTS-STARTPTS',
  ];
  const gainDb = clip.audio?.gainDb;
  if (typeof gainDb === 'number' && gainDb !== 0) steps.push(`volume=${dbToLinear(gainDb).toFixed(6)}`);
  const { fadeInSeconds = 0, fadeOutSeconds = 0 } = clip.audio ?? {};
  const samples = (seconds: number) => Math.round(seconds * SAMPLE_RATE);
  if (toSeconds(range.startFrame - source.startFrame, rate) < fadeInSeconds) steps.push(`afade=t=in:ss=0:ns=${samples(fadeInSeconds)}`);
  if (fadeOutSeconds > 0) {
    const from = toSamples(source.endFrame, rate) - samples(fadeOutSeconds) - toSamples(range.startFrame, rate);
    steps.push(`afade=t=out:ss=${Math.max(0, from)}:ns=${samples(fadeOutSeconds)}`);
  }
  if (shape) steps.push(`anull[a${input}x];\namovie=${shape},aformat=sample_fmts=fltp,pan=stereo|c0=c0|c1=c0[a${input}y];\n[a${input}x][a${input}y]amultiply`);
  if (delay > 0) steps.push(`adelay=${delay}S:all=1`);
  const duckDb = clip.audio?.duckUnderBrollDb;
  if (typeof duckDb === 'number') {
    const ducked = duckWindows
      .filter((duck) => duck.startFrame < range.endFrame && duck.endFrame > range.startFrame)
      .map((duck) => {
        const start = toSeconds(duck.startFrame - window.startFrame, rate).toFixed(6);
        const end = toSeconds(duck.endFrame - window.startFrame, rate).toFixed(6);
        return `gte(t,${start})*lt(t,${end})`;
      });
    if (ducked.length > 0) steps.push(`volume=${dbToLinear(duckDb).toFixed(6)}:enable='${ducked.join('+')}'`);
  }
  return `[${input}:a:0]${steps.join(',')}[a${input}]`;
}

function captionTracks(sources: PlannedSource[], titles: CompositionTitle[], window: FrameWindow, rate: FrameRate): AssCaptionTrack[] {
  const windowStart = toSeconds(window.startFrame, rate);
  /** The part of a text between two moments, in the time of this section. */
  const cut = ({ text, wordStarts, marks, startSeconds: start, endSeconds: end }: TextPart, from: number, to: number) => ({
    startSeconds: Math.max(from, start) - windowStart,
    endSeconds: Math.min(to, end) - windowStart,
    text,
    ...(wordStarts ? { wordStarts: wordStarts.map((at) => at - windowStart) } : {}),
    ...(marks ? { marks } : {}),
    whole: { startSeconds: start - windowStart, endSeconds: end - windowStart },
  });
  const captions = sources.flatMap((source): AssCaptionTrack[] => {
    const { captions: own, startSeconds: at } = source.clip;
    if (!source.drawn || !own?.cues.length) return [];
    const range = visibleRange(source, window);
    const cues = own.cues
      .flatMap((cue) => shownParts({ ...cue, startSeconds: at + cue.startSeconds, endSeconds: at + cue.endSeconds, ...(cue.wordStarts ? { wordStarts: cue.wordStarts.map((word) => at + word) } : {}) }, own.style))
      .map((cue) => cut(cue, toSeconds(range.startFrame, rate), toSeconds(range.endFrame, rate)))
      .filter((cue) => cue.endSeconds > cue.startSeconds);
    return cues.length > 0 ? [{ preset: own.preset, cues, ...(own.style ? { style: own.style } : {}) }] : [];
  });
  const texts = titles.flatMap((title): AssCaptionTrack[] => {
    const cue = cut({ ...title, endSeconds: title.startSeconds + title.durationSeconds }, windowStart, toSeconds(window.endFrame, rate));
    return cue.endSeconds > cue.startSeconds ? [{ preset: 'title', cues: [cue], ...(title.style ? { style: title.style } : {}), ...(title.graphic ? { graphic: title.graphic } : {}) }] : [];
  });
  return [...captions, ...texts];
}

const isGif = (source: PlannedSource) => extname(source.path).toLowerCase() === '.gif';

function sourceArgs(source: PlannedSource, window: FrameWindow, rate: FrameRate): string[] {
  const range = visibleRange({ startFrame: source.startFrame, endFrame: source.pictureEnd }, window);
  // A few frames of slack so rate conversion always has the frame it needs at the end. The filters cut exactly.
  const seconds = toSeconds(range.endFrame - range.startFrame + 3, rate) + 0.1;
  if (source.clip.sourceKind === 'IMAGE') {
    return isGif(source)
      ? ['-ignore_loop', '0', '-t', (seconds + toSeconds(range.startFrame - source.startFrame, rate)).toFixed(6), '-i', source.path]
      : ['-i', source.path];
  }
  const speed = source.clip.speed ?? 1;
  if (speed === 0) {
    const lead = toSeconds(heldLead(source.clip, rate), rate);
    return ['-ss', Math.max(0, source.clip.inPointSeconds - lead).toFixed(6), '-t', (lead + 0.5).toFixed(6), '-i', source.path];
  }
  const seek = source.clip.inPointSeconds + toSeconds(range.startFrame - source.startFrame, rate) * speed;
  return [...(seek > 0 ? ['-ss', seek.toFixed(6)] : []), '-t', (seconds * speed).toFixed(6), '-i', source.path];
}

/** The mask of a clip as a source of its own, read at the same moments. `late` is how long its first frame has to wait, in seconds of the source. */
function maskSource(source: PlannedSource, path: string): { mask: PlannedSource; late: number } {
  const { startSeconds, seconds } = source.clip.cutout!;
  const from = source.clip.inPointSeconds - startSeconds;
  return { mask: { ...source, path, clip: { ...source.clip, inPointSeconds: clamp(from, 0, Math.max(0, seconds - 0.05)) } }, late: (source.clip.speed ?? 1) === 0 ? 0 : Math.max(0, -from) };
}

/** The filter takes 0.5 to 2 without dropping samples, so larger changes go in steps. */
function tempoSteps(speed: number): string[] {
  const steps: string[] = [];
  let rest = speed;
  while (rest > 2 || rest < 0.5) {
    const step = rest > 2 ? 2 : 0.5;
    steps.push(`atempo=${step}`);
    rest /= step;
  }
  return [...steps, `atempo=${rest.toFixed(6)}`];
}

/** The sound of a clip at its speed, as a file of its own, so that a long video made in sections has no seam in it. */
async function writeSpedSound(source: PlannedSource, outFile: string, seconds: number, signal?: AbortSignal): Promise<void> {
  const { clip } = source;
  const speed = clip.speed!;
  const filters = [
    `aresample=${SAMPLE_RATE}:async=1:first_pts=0`,
    clip.audioChannels === 1 ? 'pan=stereo|c0=c0|c1=c0' : 'aformat=channel_layouts=stereo',
    'aformat=sample_fmts=fltp',
    ...tempoSteps(speed),
  ];
  const seek = clip.inPointSeconds > 0 ? ['-ss', clip.inPointSeconds.toFixed(6)] : [];
  await runFfmpeg(['-y', ...seek, '-t', (seconds * speed).toFixed(6), '-i', source.path, '-map', '0:a:0', '-vn', '-af', filters.join(','), '-c:a', 'pcm_f32le', '-rf64', 'auto', outFile], { signal });
}

let graphOption: Promise<string> | null = null;

/** Reading the filter graph from a file keeps the command short. FFmpeg 7 introduced the new spelling. */
function filterGraphOption(): Promise<string> {
  graphOption ??= runFfmpeg(['-version']).then(
    ({ stdout }) => {
      const major = /^ffmpeg version n?(\d+)\./m.exec(stdout)?.[1];
      return major && Number(major) < 7 ? '-filter_complex_script' : '-/filter_complex';
    },
    (error: unknown) => {
      graphOption = null;
      throw error;
    },
  );
  return graphOption;
}

/** Limits only what would clip. `level=false` stops the filter from raising quiet mixes. */
const LIMITER = 'alimiter=limit=0.97:level=false:latency=true';

export interface CompileCompositionInput {
  snapshot: CompositionRenderSnapshot;
  paths: Record<string, string>;
  outFile: string;
  signal?: AbortSignal;
  onProgress?: (percent: number) => void;
  maxSourcesPerPass?: number;
  quality?: ExportQuality;
  /** Leaves the picture out and writes an M4A file. */
  soundOnly?: boolean;
  /** Writes one moment as a picture instead of a video. */
  still?: { seconds: number; format: 'png' | 'jpg' };
}

/** The frame of a moment, as a short section that starts where nothing needs an earlier frame. */
export function stillSection(seconds: number, totalFrames: number, framesPerSecond: number, whole: FrameWindow[]): FrameWindow {
  const frame = clamp(Math.floor(seconds * framesPerSecond + 0.001), 0, totalFrames - 1);
  // A second of room, so a source with another frame rate is read as it is in the video.
  let startFrame = Math.max(0, frame - Math.round(framesPerSecond));
  for (let inside; startFrame > 0 && (inside = whole.find((item) => startFrame >= item.startFrame && startFrame < item.endFrame)); ) startFrame = Math.max(0, inside.startFrame - 1);
  return { startFrame, endFrame: frame + 1 };
}

export async function compileComposition(input: CompileCompositionInput): Promise<{ outFile: string; durationSeconds: number }> {
  const { snapshot, signal, soundOnly = false, still } = input;
  const tracks = stackedTracks(snapshot).map((track) => ({ ...track, clips: track.clips.map((clip) => ({ ...clip })) }));
  const clips = tracks.flatMap((track) => track.clips);
  if (clips.length === 0) throw new Error('The composition has no clips to render');
  for (const clip of clips) {
    clip.cutout = clip.sourceKind === 'VIDEO' ? cutoutOf({ cutout: clip.cutout ?? undefined, layout: clip.layout ?? undefined }) : null;
    // From here on the moves are keyframes like any other.
    clip.keyframes = [...(shownKeys(clip, clip.durationSeconds) ?? [])];
    // A border or shadow would show where the frame was, and not go round the person.
    if (clip.cutout) clip.frame = null;
    for (const id of [clip.assetId, clip.audio?.cleanAssetId, clip.cutout?.maskAssetId, backgroundFile(clip)]) if (id && !input.paths[id]) throw new Error(`Media is offline for asset ${id}`);
  }
  const width = evenSize(snapshot.width);
  const height = evenSize(snapshot.height);
  const rate = toFrameRate(snapshot.frameRate);
  await fillAudioInfo(clips, input.paths, signal);
  await fillPictureSizes(clips, input.paths, signal);

  const span = (clip: CompositionClipSnapshot): FrameWindow => {
    const startFrame = Math.max(0, toFrames(clip.startSeconds, rate));
    return { startFrame, endFrame: Math.max(startFrame + 1, toFrames(clip.startSeconds + clip.durationSeconds, rate)) };
  };
  const totalFrames = clips.reduce((max, clip) => Math.max(max, span(clip).endFrame), 1);
  const speaking: Parameters<typeof speechWindows>[0][number][] = [];
  const audioTrackClips = tracks.filter((track) => track.kind === 'AUDIO').flatMap((track) => track.clips);
  const sources: PlannedSource[] = [];
  for (const track of tracks) {
    if (track.muted) continue;
    for (const clip of [...track.clips].sort((a, b) => a.startSeconds - b.startSeconds)) {
      const drawn = !soundOnly && track.kind === 'VIDEO' && clip.sourceKind !== 'AUDIO';
      const audible =
        !still &&
        clip.sourceKind !== 'IMAGE' &&
        clip.hasAudio === true &&
        clip.speed !== 0 &&
        (track.kind === 'AUDIO' || !soundIsDetached(clip, audioTrackClips, toSeconds(1, rate)));
      const frames = span(clip);
      const clean = audible ? clip.audio?.cleanAssetId : undefined;
      if (audible && track.role !== 'SFX' && clip.audio?.duckUnderVoiceDb === undefined) {
        const { startSeconds: start, durationSeconds, inPointSeconds: inPoint, speed = 1 } = clip;
        const pauses = snapshot.pauses?.[clean ?? clip.assetId];
        if (pauses) speaking.push({ start, end: start + durationSeconds, inPoint, speed, pauses });
      }
      if (drawn || (audible && !clean)) sources.push({ clip, path: resolve(input.paths[clip.assetId]!), ...frames, pictureEnd: frames.endFrame, drawn, audible: audible && !clean });
      if (clean)
        sources.push({
          clip: { ...clip, sourceKind: 'AUDIO', audioChannels: clip.audioChannels === 1 ? 1 : 2 },
          path: resolve(input.paths[clean]!),
          ...frames,
          pictureEnd: frames.endFrame,
          drawn: false,
          audible: true,
        });
    }
    const own = sources.filter((source) => source.drawn && track.clips.includes(source.clip));
    for (const source of own) {
      const transition = transitionOf(source.clip.transitionIn?.id);
      if (!transition) continue;
      const frames = clamp(toFrames(source.clip.transitionIn!.seconds, rate), 1, source.endFrame - source.startFrame);
      source.arrives = { transition, frames };
      const before = own.find((other) => other !== source && Math.abs(other.endFrame - source.startFrame) <= 1);
      if (!before) continue;
      before.leaves = { transition, startFrame: source.startFrame, frames };
      before.pictureEnd = source.startFrame + frames;
    }
  }
  const fadeFrames = (seconds: number | undefined) => Math.ceil(((seconds ?? 0) * rate.numerator) / rate.denominator);
  const whole = sources.flatMap(({ clip, startFrame, endFrame, arrives }) => {
    const first = Math.max(arrives?.frames ?? 0, fadeFrames(clip.fadeInSeconds), fadeFrames(clip.audio?.fadeInSeconds));
    const last = Math.max(fadeFrames(clip.fadeOutSeconds), fadeFrames(clip.audio?.fadeOutSeconds));
    return [
      ...(first > 0 ? [{ startFrame: arrives ? startFrame : startFrame + 1, endFrame: startFrame + first }] : []),
      ...(last > 0 ? [{ startFrame: Math.max(startFrame + 1, endFrame - last), endFrame }] : []),
    ];
  });
  const canvas: Canvas = { width, height, rate, matrix: await colourMatrix(clips, input.paths, height, signal) };
  if (soundOnly && sources.length === 0) throw new Error('There is no sound in this timeline to export.');
  const titles = soundOnly ? [] : (snapshot.titles ?? []);
  const spoken = speechWindows(speaking);
  // Text behind people goes under the lowest track with a cut-out, the whole video through.
  const cutTrack = tracks.findIndex((track) => track.kind === 'VIDEO' && !track.muted && track.clips.some((clip) => clip.cutout));
  const overText = new Set(cutTrack < 0 ? [] : tracks.slice(cutTrack).flatMap((track) => track.clips));
  const duckWindows = tracks
    .filter((track) => track.kind === 'VIDEO' && track.role === 'BROLL' && !track.muted)
    // A sticker is not B-roll: nothing has to go quiet for it.
    .flatMap((track) => track.clips.filter((clip) => !(clip.sourceKind === 'IMAGE' && clip.layout)).map(span));

  const outFile = resolve(input.outFile);
  const outDir = dirname(outFile);
  await fs.mkdir(outDir, { recursive: true });
  // Everything is written here and moved into place at the end, so an interrupted render never looks finished.
  const workDir = join(outDir, `.render-${randomUUID()}`);
  await fs.mkdir(workDir);
  let fontsReady = false;
  let reported = -1;
  const report = (percent: number) => {
    const next = Math.floor(clamp(percent, 0, 100));
    if (next <= reported) return;
    reported = next;
    input.onProgress?.(next);
  };

  try {
    const timelineCaptions = captionTracks(sources, titles, { startFrame: 0, endFrame: totalFrames }, rate);
    const families = captionFamilies(timelineCaptions);
    const measure = await captionMeasure(families);
    if (timelineCaptions.length > 0) await fs.writeFile(join(outDir, 'captions.ass'), buildAssDocument(timelineCaptions, { width, height }, measure), 'utf8');
    const graphFlag = await filterGraphOption();
    for (const [index, source] of [...sources].entries()) {
      const { clip } = source;
      if (!source.audible || (clip.speed ?? 1) === 1) continue;
      const path = join(workDir, `sound-${index}.wav`);
      await writeSpedSound(source, path, toSeconds(source.endFrame - source.startFrame, rate), signal);
      const sound: PlannedSource = {
        clip: { ...clip, sourceKind: 'AUDIO', inPointSeconds: 0, speed: 1, audioChannels: 2 },
        path,
        startFrame: source.startFrame,
        endFrame: source.endFrame,
        pictureEnd: source.endFrame,
        drawn: false,
        audible: true,
      };
      if (source.drawn) {
        source.audible = false;
        sources.push(sound);
      } else sources[index] = sound;
    }
    const encodeArgs = await getMediaEngine().encodeVideoArgs({ preferHardware: process.env.ACP_HW_ENCODE === '1', width, height, quality: input.quality });
    const outputName = `output.${still?.format ?? (soundOnly ? 'm4a' : 'mp4')}`;
    // An animated picture always plays from its start.
    const moving = sources.filter(({ path }) => extname(path).toLowerCase() === '.gif').map(({ startFrame, pictureEnd }) => ({ startFrame: startFrame + 1, endFrame: pictureEnd }));
    const sections = still
      ? [stillSection(still.seconds, totalFrames, rate.numerator / rate.denominator, [...whole, ...moving])]
      : planRenderSections(
          sources.map(({ startFrame, pictureEnd }) => ({ startFrame, endFrame: pictureEnd })),
          totalFrames,
          input.maxSourcesPerPass,
          whole,
        );
    const joined = sections.length > 1;
    const renderShare = joined ? 92 : 99;
    const fps = `${rate.numerator}/${rate.denominator}`;
    report(0);

    for (const channel of new Set(sources.flatMap(({ clip }) => (clip.layout ? (screenKey(clip.videoEffects)?.channel ?? []) : []))))
      await fs.writeFile(join(workDir, spillFile(channel)), spillCube(channel), 'utf8');
    for (const id of new Set(sources.flatMap(({ clip, drawn }) => (drawn ? (backgroundFile(clip) ?? []) : []))))
      await runFfmpeg(['-y', '-i', input.paths[id]!, '-vf', `format=gbrap,premultiply=inplace=1,format=gbrp,scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1`, '-frames:v', '1', join(workDir, behindFile(id))], { signal });

    for (const [index, section] of sections.entries()) {
      const frames = section.endFrame - section.startFrame;
      const active = sources.filter((source) => source.startFrame < section.endFrame && source.pictureEnd > section.startFrame);
      const samples = toSamples(section.endFrame, rate) - toSamples(section.startFrame, rate);
      const filters = [
        `color=c=black:s=${width}x${height}:r=${fps},format=yuv420p,setsar=1${canvas.matrix ? `,setparams=colorspace=${canvas.matrix}` : ''},trim=end_frame=${frames}[base]`,
        // A silent bed keeps an audio stream in every export and fixes the length of the mix.
        ...(still ? [] : [`anullsrc=r=${SAMPLE_RATE}:cl=stereo,aformat=sample_fmts=fltp,atrim=end_sample=${samples}[bed]`]),
      ];
      let picture = 'base';
      const sounds = ['[bed]'];
      /** Read after the sources, so that those keep their numbers. */
      const masks: string[][] = [];
      const burn = async (name: string, texts: AssCaptionTrack[]) => {
        // Relative name plus cwd: no drive colons or quotes from the user's folders to escape inside the graph.
        if (!fontsReady) {
          await copyCaptionFonts(join(workDir, 'fonts'), families);
          fontsReady = true;
        }
        await fs.writeFile(join(workDir, `${name}-${index}.ass`), buildAssDocument(texts, { width, height }, measure), 'utf8');
        filters.push(`[${picture}]ass=${name}-${index}.ass:fontsdir=fonts[${name}]`);
        picture = name;
      };
      const behind = captionTracks([], titles.filter((title) => title.behind), section, rate);
      for (const [i, source] of active.entries()) {
        if (source.drawn) {
          const range = visibleRange({ startFrame: source.startFrame, endFrame: source.pictureEnd }, section);
          const { arrives } = source;
          const dip = arrives?.transition.dip;
          // In a dip, the new clip takes over behind the colour.
          const half = dip ? Math.ceil(arrives!.frames / 2) : 0;
          const enable = (from: number, to: number) =>
            `enable='between(t,${toSeconds(from - section.startFrame - 0.5, rate).toFixed(6)},${toSeconds(to - section.startFrame - 0.5, rate).toFixed(6)})'`;
          const matrix = lookMatrix(source.clip.look);
          const lut = matrix ? `look-${index}-${i}.cube` : null;
          if (lut) await fs.writeFile(join(workDir, lut), cubeFile(matrix!), 'utf8');
          const tones = toneTables(source.clip.look);
          const tone = tones ? `tone-${index}-${i}.cube` : null;
          if (tone) await fs.writeFile(join(workDir, tone), toneFile(tones!), 'utf8');
          let cut: Parameters<typeof pictureChain>[6] = null;
          if (source.clip.cutout) {
            const { mask, late } = maskSource(source, resolve(input.paths[source.clip.cutout.maskAssetId]!));
            cut = { input: active.length + masks.length, source: mask, late };
            masks.push(sourceArgs(mask, section, rate));
          }
          if (behind.length > 0 && overText.has(source.clip)) await burn('behind', behind.splice(0));
          filters.push(...pictureChain(i, source, section, canvas, { lut, tone }, await writeOpacityFiles(workDir, `opacity-${index}`, i, source, section, canvas), cut));
          const shown = enable(Math.max(range.startFrame, source.startFrame + half), range.endFrame);
          const blend = source.clip.layout ? blendOf(source.clip.blend) : undefined;
          if (blend) {
            filters.push(
              `color=c=0x${blend.neutral.slice(1)}:s=${width}x${height}:r=${fps},format=gbrp,setsar=1,trim=end_frame=${frames}[n${i}]`,
              `[v${i}]format=gbrap[r${i}]`,
              `[n${i}][r${i}]overlay=0:0:format=gbrp:eof_action=pass[f${i}x]`,
              // Every trip to RGB and back costs a little colour, so the picture keeps its own frames outside the mix.
              `[${picture}]split[k${i}x][u${i}x]`,
              `[u${i}x]format=gbrp[u${i}y]`,
              `[u${i}y][f${i}x]blend=all_mode=${blend.ffmpeg},${toYuv('yuv420p', canvas)}[m${i}x]`,
              `[k${i}x][m${i}x]overlay=0:0:eof_action=pass:${shown}[vo${i}]`,
            );
          } else filters.push(`[${picture}][v${i}]overlay=0:0:eof_action=pass:${shown}[vo${i}]`);
          picture = `vo${i}`;
          if (dip && source.startFrame >= section.startFrame) {
            const rest = arrives!.frames - half;
            const fades = `fade=t=in:start_frame=0:nb_frames=${Math.max(1, half)}:alpha=1,fade=t=out:start_frame=${half}:nb_frames=${Math.max(1, rest)}:alpha=1`;
            const start = source.startFrame - section.startFrame;
            filters.push(`color=c=0x${dip.slice(1)}:s=${width}x${height}:r=${fps},format=yuva420p,trim=end_frame=${arrives!.frames},${fades},setpts=N+${start}[w${i}]`);
            filters.push(`[${picture}][w${i}]overlay=0:0:eof_action=pass:${enable(source.startFrame, source.startFrame + arrives!.frames)}[vw${i}]`);
            picture = `vw${i}`;
          }
        }
        if (source.audible && source.endFrame > section.startFrame) {
          filters.push(soundChain(i, source, section, duckWindows, rate, await writeShape(workDir, `volume-${index}-${i}.wav`, source, section, spoken, rate)));
          sounds.push(`[a${i}]`);
        }
      }
      if (behind.length > 0) await burn('behind', behind);
      const captions = captionTracks(active, titles.filter((title) => !title.behind), section, rate);
      if (captions.length > 0) await burn('captions', captions);
      if (soundOnly) filters.shift();
      else if (still) {
        // Through the colours of the video, so the picture is what a player shows of it. JPG has numbers of its own.
        const colours = `scale=in_color_matrix=${canvas.matrix ?? (height >= 720 ? 'bt709' : 'bt601')}:in_range=tv:flags=accurate_rnd+full_chroma_int,format=rgb24`;
        const jpg = still.format === 'jpg' ? ',scale=out_color_matrix=bt601:out_range=pc,format=yuvj444p' : '';
        filters.push(`[${picture}]format=yuv420p,trim=start_frame=${frames - 1}:end_frame=${frames},setpts=0,${colours}${jpg}[vout]`);
      } else filters.push(`[${picture}]format=yuv420p[vout]`);
      const mix = `amix=inputs=${sounds.length}:duration=first:dropout_transition=0:normalize=0`;
      if (!still) filters.push(`${sounds.join('')}${mix}${joined ? '' : `,${LIMITER}`}[aout]`);
      await fs.writeFile(join(workDir, `graph-${index}.txt`), filters.join(';\n'), 'utf8');

      const seconds = toSeconds(frames, rate);
      await runFfmpeg(
        [
          '-y',
          ...active.flatMap((source) => sourceArgs(source, section, rate)),
          ...masks.flat(),
          graphFlag,
          `graph-${index}.txt`,
          ...(soundOnly ? [] : ['-map', '[vout]']),
          ...(still
            ? ['-frames:v', '1', '-update', '1', ...(still.format === 'jpg' ? ['-c:v', 'mjpeg', '-q:v', '2'] : ['-c:v', 'png']), outputName]
            : [
                '-map',
                '[aout]',
                ...(soundOnly ? ['-movflags', '+faststart'] : encodeArgs),
                ...(joined ? ['-c:a', 'pcm_f32le', `section-${index}.mov`] : ['-c:a', 'aac', '-b:a', '192k', outputName]),
              ]),
        ],
        {
          signal,
          cwd: workDir,
          onProgress: (written) => report(((section.startFrame + frames * Math.min(1, written / seconds)) / totalFrames) * renderShare),
        },
      );
    }

    if (joined) {
      const list = sections.flatMap((section, index) => [
        `file 'section-${index}.mov'`,
        `duration ${toSeconds(section.endFrame - section.startFrame, rate).toFixed(6)}`,
      ]);
      await fs.writeFile(join(workDir, 'sections.txt'), `ffconcat version 1.0\n${list.join('\n')}\n`, 'utf8');
      const total = toSeconds(totalFrames, rate);
      const joinInput = ['-y', '-f', 'concat', '-safe', '0', '-i', 'sections.txt', ...(soundOnly ? [] : ['-map', '0:v:0', '-c:v', 'copy']), '-map', '0:a:0'];
      const joinOutput = ['-af', LIMITER, '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', outputName];
      await runFfmpeg([...joinInput, ...joinOutput], {
        signal,
        cwd: workDir,
        onProgress: (written) => report(renderShare + Math.min(1, written / total) * (99 - renderShare)),
      });
    }
    if (signal?.aborted) throw new FfmpegCancelledError();
    await fs.rename(join(workDir, outputName), outFile);
    report(100);
    return { outFile: input.outFile, durationSeconds: toSeconds(totalFrames, rate) };
  } finally {
    await fs.rm(workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => undefined);
  }
}
