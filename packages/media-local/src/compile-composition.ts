import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { buildAssDocument, type AssCaptionTrack } from './captions-ass';
import { copyCaptionFonts } from './caption-fonts';
import { FfmpegCancelledError, runFfmpeg } from './ffmpeg';
import { getMediaEngine } from './native-engine';
import { probeMedia } from './probe';

export interface CompositionClipTransform {
  scale: number;
  x: number;
  y: number;
}

export interface CompositionClipCaptions {
  preset: 'hormozi_pop' | 'clean_lower';
  cues: Array<{ startSeconds: number; endSeconds: number; text: string }>;
}

export interface CompositionClipAudio {
  duckUnderBrollDb?: number;
  gainDb?: number;
}

export interface CompositionClipColor {
  brightness: number;
  contrast: number;
  saturation: number;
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
  /** Whether the source file has an audio stream. Probed when omitted. */
  hasAudio?: boolean;
  /** Channel count of that stream. Probed when omitted, so mono sources keep their level in the stereo mix. */
  audioChannels?: number | null;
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
  return audioClips.some((audio) => {
    if (audio.assetId !== clip.assetId) return false;
    if (audio.linkedClipId === clip.id || clip.linkedClipId === audio.id) return true;
    return (
      Math.abs(audio.startSeconds - audio.inPointSeconds - (clip.startSeconds - clip.inPointSeconds)) <= frameSeconds &&
      audio.startSeconds < clip.startSeconds + clip.durationSeconds &&
      clip.startSeconds < audio.startSeconds + audio.durationSeconds
    );
  });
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
export function planRenderSections(sources: FrameWindow[], totalFrames: number, limit = MAX_SOURCES_PER_PASS): FrameWindow[] {
  if (sources.length <= limit) return [{ startFrame: 0, endFrame: totalFrames }];
  const edges = [...new Set([0, totalFrames, ...sources.flatMap((source) => [source.startFrame, source.endFrame])])]
    .filter((frame) => frame >= 0 && frame <= totalFrames)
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

function pictureChain(input: number, source: PlannedSource, window: FrameWindow, width: number, height: number, rate: FrameRate): string {
  const { clip } = source;
  const range = visibleRange(source, window);
  const steps = [
    // Hold the last frame when the source is a still or ends early, then cut to the exact frame count.
    `fps=${rate.numerator}/${rate.denominator}:start_time=0`,
    'tpad=stop_mode=clone:stop=-1',
    `trim=end_frame=${range.endFrame - range.startFrame}`,
  ];
  // Transparent stills are flattened onto black, the same as the preview shows them.
  if (clip.sourceKind === 'IMAGE') steps.push('format=gbrap', 'premultiply=inplace=1');
  steps.push("scale=w='if(eq(sar,1),iw,trunc(iw*sar/2)*2)':h=ih", 'setsar=1');
  const zoom = clip.transform && clip.transform.scale > 1 ? clamp(clip.transform.scale, 1, 4) : 1;
  const zoomedW = Math.round((width * zoom) / 2) * 2;
  const zoomedH = Math.round((height * zoom) / 2) * 2;
  // Scaled once from the source, so a zoomed picture keeps the detail the source has.
  steps.push(`scale=${zoomedW}:${zoomedH}:force_original_aspect_ratio=decrease`, 'format=yuv420p');
  const chains: string[] = [];
  if (zoom > 1) {
    // The picture sits in the middle of a frame that is `zoom` times larger, and the position picks which part of that
    // frame is shown. Overlay accepts a picture that is partly or completely outside.
    const left = Math.round((zoomedW - width) * clamp(clip.transform!.x, 0, 1));
    const top = Math.round((zoomedH - height) * clamp(clip.transform!.y, 0, 1));
    const frames = range.endFrame - range.startFrame;
    chains.push(
      `[${input}:v:0]${steps.splice(0).join(',')}[p${input}]`,
      `color=c=black:s=${width}x${height}:r=${rate.numerator}/${rate.denominator},format=yuv420p,trim=end_frame=${frames}[b${input}]`,
    );
    steps.push(`[b${input}][p${input}]overlay=x=(${zoomedW}-w)/2-${left}:y=(${zoomedH}-h)/2-${top}:eval=init`);
  } else {
    steps.push(`pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=black`);
  }
  if (clip.color) steps.push(colorFilter(clip.color));
  // The fps filter leaves a time base of one frame, so timestamps are frame numbers.
  steps.push('setsar=1', `setpts=N+${range.startFrame - window.startFrame}`);
  chains.push(`${zoom > 1 ? '' : `[${input}:v:0]`}${steps.join(',')}[v${input}]`);
  return chains.join(';\n');
}

function soundChain(input: number, source: PlannedSource, window: FrameWindow, duckWindows: FrameWindow[], rate: FrameRate): string {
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

function captionTracks(sources: PlannedSource[], window: FrameWindow, rate: FrameRate): AssCaptionTrack[] {
  const windowStart = toSeconds(window.startFrame, rate);
  return sources.flatMap((source) => {
    const captions = source.clip.captions;
    if (!source.drawn || !captions?.cues.length) return [];
    const range = visibleRange(source, window);
    const cues = captions.cues
      .map((cue) => ({
        startSeconds: Math.max(toSeconds(range.startFrame, rate), source.clip.startSeconds + cue.startSeconds) - windowStart,
        endSeconds: Math.min(toSeconds(range.endFrame, rate), source.clip.startSeconds + cue.endSeconds) - windowStart,
        text: cue.text,
      }))
      .filter((cue) => cue.endSeconds > cue.startSeconds);
    return cues.length > 0 ? [{ preset: captions.preset, cues }] : [];
  });
}

function sourceArgs(source: PlannedSource, window: FrameWindow, rate: FrameRate): string[] {
  const range = visibleRange(source, window);
  // A few frames of slack so rate conversion always has the frame it needs at the end. The filters cut exactly.
  const seconds = toSeconds(range.endFrame - range.startFrame + 3, rate) + 0.1;
  if (source.clip.sourceKind === 'IMAGE') {
    return extname(source.path).toLowerCase() === '.gif'
      ? ['-ignore_loop', '0', '-t', seconds.toFixed(6), '-i', source.path]
      : ['-i', source.path];
  }
  const seek = source.clip.inPointSeconds + toSeconds(range.startFrame - source.startFrame, rate);
  return [...(seek > 0 ? ['-ss', seek.toFixed(6)] : []), '-t', seconds.toFixed(6), '-i', source.path];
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
}

export async function compileComposition(input: CompileCompositionInput): Promise<{ outFile: string; durationSeconds: number }> {
  const { snapshot, signal } = input;
  const tracks = stackedTracks(snapshot).map((track) => ({ ...track, clips: track.clips.map((clip) => ({ ...clip })) }));
  const clips = tracks.flatMap((track) => track.clips);
  if (clips.length === 0) throw new Error('The composition has no clips to render');
  for (const clip of clips) {
    if (!input.paths[clip.assetId]) throw new Error(`Media is offline for asset ${clip.assetId}`);
  }
  const width = evenSize(snapshot.width);
  const height = evenSize(snapshot.height);
  const rate = toFrameRate(snapshot.frameRate);
  await fillAudioInfo(clips, input.paths, signal);

  const span = (clip: CompositionClipSnapshot): FrameWindow => {
    const startFrame = Math.max(0, toFrames(clip.startSeconds, rate));
    return { startFrame, endFrame: Math.max(startFrame + 1, toFrames(clip.startSeconds + clip.durationSeconds, rate)) };
  };
  const totalFrames = clips.reduce((max, clip) => Math.max(max, span(clip).endFrame), 1);
  const audioTrackClips = tracks.filter((track) => track.kind === 'AUDIO').flatMap((track) => track.clips);
  const sources: PlannedSource[] = [];
  for (const track of tracks) {
    if (track.muted) continue;
    for (const clip of [...track.clips].sort((a, b) => a.startSeconds - b.startSeconds)) {
      const drawn = track.kind === 'VIDEO' && clip.sourceKind !== 'AUDIO';
      const audible =
        clip.sourceKind !== 'IMAGE' &&
        clip.hasAudio === true &&
        (track.kind === 'AUDIO' || !soundIsDetached(clip, audioTrackClips, toSeconds(1, rate)));
      if (drawn || audible) sources.push({ clip, path: resolve(input.paths[clip.assetId]!), ...span(clip), drawn, audible });
    }
  }
  const duckWindows = tracks
    .filter((track) => track.kind === 'VIDEO' && track.role === 'BROLL' && !track.muted)
    .flatMap((track) => track.clips.map(span));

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
    const timelineCaptions = captionTracks(sources, { startFrame: 0, endFrame: totalFrames }, rate);
    if (timelineCaptions.length > 0) await fs.writeFile(join(outDir, 'captions.ass'), buildAssDocument(timelineCaptions, { width, height }), 'utf8');
    const graphFlag = await filterGraphOption();
    const encodeArgs = await getMediaEngine().encodeVideoArgs({ preferHardware: process.env.ACP_HW_ENCODE === '1', width, height });
    const sections = planRenderSections(sources, totalFrames, input.maxSourcesPerPass);
    const joined = sections.length > 1;
    const renderShare = joined ? 92 : 99;
    const fps = `${rate.numerator}/${rate.denominator}`;
    report(0);

    for (const [index, section] of sections.entries()) {
      const frames = section.endFrame - section.startFrame;
      const active = sources.filter((source) => source.startFrame < section.endFrame && source.endFrame > section.startFrame);
      const samples = toSamples(section.endFrame, rate) - toSamples(section.startFrame, rate);
      const filters = [
        `color=c=black:s=${width}x${height}:r=${fps},format=yuv420p,setsar=1,trim=end_frame=${frames}[base]`,
        // A silent bed keeps an audio stream in every export and fixes the length of the mix.
        `anullsrc=r=${SAMPLE_RATE}:cl=stereo,aformat=sample_fmts=fltp,atrim=end_sample=${samples}[bed]`,
      ];
      let picture = 'base';
      const sounds = ['[bed]'];
      active.forEach((source, i) => {
        if (source.drawn) {
          const range = visibleRange(source, section);
          const from = toSeconds(range.startFrame - section.startFrame - 0.5, rate).toFixed(6);
          const to = toSeconds(range.endFrame - section.startFrame - 0.5, rate).toFixed(6);
          filters.push(pictureChain(i, source, section, width, height, rate));
          filters.push(`[${picture}][v${i}]overlay=0:0:eof_action=pass:enable='between(t,${from},${to})'[vo${i}]`);
          picture = `vo${i}`;
        }
        if (source.audible) {
          filters.push(soundChain(i, source, section, duckWindows, rate));
          sounds.push(`[a${i}]`);
        }
      });
      const captions = captionTracks(active, section, rate);
      if (captions.length > 0) {
        // Relative name plus cwd: no drive colons or quotes from the user's folders to escape inside the graph.
        if (!fontsReady) {
          await copyCaptionFonts(join(workDir, 'fonts'));
          fontsReady = true;
        }
        await fs.writeFile(join(workDir, `captions-${index}.ass`), buildAssDocument(captions, { width, height }), 'utf8');
        filters.push(`[${picture}]ass=captions-${index}.ass:fontsdir=fonts[captioned]`);
        picture = 'captioned';
      }
      filters.push(`[${picture}]format=yuv420p[vout]`);
      const mix = `amix=inputs=${sounds.length}:duration=first:dropout_transition=0:normalize=0`;
      filters.push(`${sounds.join('')}${mix}${joined ? '' : `,${LIMITER}`}[aout]`);
      await fs.writeFile(join(workDir, `graph-${index}.txt`), filters.join(';\n'), 'utf8');

      const seconds = toSeconds(frames, rate);
      await runFfmpeg(
        [
          '-y',
          ...active.flatMap((source) => sourceArgs(source, section, rate)),
          graphFlag,
          `graph-${index}.txt`,
          '-map',
          '[vout]',
          '-map',
          '[aout]',
          ...encodeArgs,
          ...(joined ? ['-c:a', 'pcm_f32le', `section-${index}.mov`] : ['-c:a', 'aac', '-b:a', '192k', 'output.mp4']),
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
      const joinInput = ['-y', '-f', 'concat', '-safe', '0', '-i', 'sections.txt', '-map', '0:v:0', '-map', '0:a:0', '-c:v', 'copy'];
      const joinOutput = ['-af', LIMITER, '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', 'output.mp4'];
      await runFfmpeg([...joinInput, ...joinOutput], {
        signal,
        cwd: workDir,
        onProgress: (written) => report(renderShare + Math.min(1, written / total) * (99 - renderShare)),
      });
    }
    if (signal?.aborted) throw new FfmpegCancelledError();
    await fs.rename(join(workDir, 'output.mp4'), outFile);
    report(100);
    return { outFile: input.outFile, durationSeconds: toSeconds(totalFrames, rate) };
  } finally {
    await fs.rm(workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => undefined);
  }
}
