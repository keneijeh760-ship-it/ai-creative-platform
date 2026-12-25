import { promises as fs } from 'node:fs';
import { dirname, join } from 'node:path';
import { buildAssDocument, type AssCaptionTrack } from './captions-ass';
import { runFfmpeg } from './ffmpeg';
import { getMediaEngine } from './native-engine';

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
  sourceKind: 'VIDEO' | 'AUDIO' | 'IMAGE';
  startSeconds: number;
  durationSeconds: number;
  inPointSeconds: number;
  transform?: CompositionClipTransform | null;
  captions?: CompositionClipCaptions | null;
  audio?: CompositionClipAudio | null;
  color?: CompositionClipColor | null;
}

export interface CompositionTrackSnapshot {
  kind: 'VIDEO' | 'AUDIO';
  role?: 'PRIMARY_VIDEO' | 'BROLL' | 'PRIMARY_AUDIO' | 'MUSIC' | 'SFX';
  clips: CompositionClipSnapshot[];
}

export interface CompositionRenderSnapshot {
  revision: number;
  width: number;
  height: number;
  frameRate: number;
  tracks: CompositionTrackSnapshot[];
}

function videoFilterChain(
  index: number,
  clip: CompositionClipSnapshot,
  width: number,
  height: number,
): string {
  const steps = [
    `scale=${width}:${height}:force_original_aspect_ratio=decrease`,
    `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2`,
  ];
  const transform = clip.transform && clip.transform.scale > 1 ? clip.transform : null;
  if (transform) {
    const scale = Math.min(4, Math.max(1, transform.scale));
    const x = Math.min(1, Math.max(0, transform.x));
    const y = Math.min(1, Math.max(0, transform.y));
    const zoomedW = Math.round(width * scale);
    const zoomedH = Math.round(height * scale);
    const cropX = Math.round((zoomedW - width) * x);
    const cropY = Math.round((zoomedH - height) * y);
    steps.push(`scale=${zoomedW}:${zoomedH}`, `crop=${width}:${height}:${cropX}:${cropY}`);
  }
  if (clip.color) {
    steps.push(
      `eq=brightness=${clip.color.brightness}:contrast=${clip.color.contrast}:saturation=${clip.color.saturation}`,
    );
  }
  steps.push(`setpts=PTS-STARTPTS+${clip.startSeconds}/TB`);
  return `[${index}:v]${steps.join(',')}[v${index}]`;
}

function collectCaptionTracks(snapshot: CompositionRenderSnapshot): AssCaptionTrack[] {
  const tracks: AssCaptionTrack[] = [];
  for (const track of snapshot.tracks) {
    if (track.kind !== 'VIDEO') continue;
    for (const clip of track.clips) {
      if (!clip.captions?.cues.length) continue;
      tracks.push({
        preset: clip.captions.preset,
        cues: clip.captions.cues.map((cue) => ({
          startSeconds: clip.startSeconds + cue.startSeconds,
          endSeconds: clip.startSeconds + cue.endSeconds,
          text: cue.text,
        })),
      });
    }
  }
  return tracks;
}

function brollWindows(snapshot: CompositionRenderSnapshot): Array<{ start: number; end: number }> {
  const windows: Array<{ start: number; end: number }> = [];
  for (const track of snapshot.tracks) {
    if (track.kind !== 'VIDEO' || track.role !== 'BROLL') continue;
    for (const clip of track.clips) {
      windows.push({ start: clip.startSeconds, end: clip.startSeconds + clip.durationSeconds });
    }
  }
  return windows;
}

function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
}

function audioFilterChain(
  index: number,
  clip: CompositionClipSnapshot,
  duckWindows: Array<{ start: number; end: number }>,
): string {
  const delay = Math.max(0, Math.round(clip.startSeconds * 1000));
  const parts = [`[${index}:a]atrim=duration=${clip.durationSeconds},asetpts=PTS-STARTPTS,adelay=${delay}|${delay}`];
  const gainDb = clip.audio?.gainDb;
  if (typeof gainDb === 'number' && gainDb !== 0) {
    parts.push(`volume=${dbToLinear(gainDb).toFixed(6)}`);
  }
  const duckDb = clip.audio?.duckUnderBrollDb;
  if (typeof duckDb === 'number' && duckWindows.length > 0) {
    const enable = duckWindows.map((window) => `between(t\\,${window.start}\\,${window.end})`).join('+');
    parts.push(`volume=${dbToLinear(duckDb).toFixed(6)}:enable='${enable}'`);
  }
  return `${parts.join(',')}[a${index}]`;
}

export async function compileComposition(input: {
  snapshot: CompositionRenderSnapshot;
  paths: Record<string, string>;
  outFile: string;
  signal?: AbortSignal;
  onProgress?: (percent: number) => void;
}): Promise<{ outFile: string; durationSeconds: number }> {
  const clips = input.snapshot.tracks.flatMap((track) =>
    track.clips.map((clip) => ({ ...clip, kind: track.kind, role: track.role })),
  );
  if (clips.length === 0) throw new Error('The composition has no clips to render');
  for (const clip of clips) {
    if (!input.paths[clip.assetId]) throw new Error(`Media is offline for asset ${clip.assetId}`);
  }
  const duration = Math.max(...clips.map((clip) => clip.startSeconds + clip.durationSeconds));
  await fs.mkdir(dirname(input.outFile), { recursive: true });

  const captionTracks = collectCaptionTracks(input.snapshot);
  let assPath: string | null = null;
  if (captionTracks.length > 0) {
    assPath = join(dirname(input.outFile), 'captions.ass');
    await fs.writeFile(assPath, buildAssDocument(captionTracks), 'utf8');
  }
  const duckWindows = brollWindows(input.snapshot);

  const args = ['-y'];
  for (const clip of clips) {
    if (clip.sourceKind === 'IMAGE') args.push('-loop', '1');
    args.push('-ss', String(clip.inPointSeconds), '-t', String(clip.durationSeconds), '-i', input.paths[clip.assetId]!);
  }

  const filters: string[] = [
    `color=c=black:s=${input.snapshot.width}x${input.snapshot.height}:r=${input.snapshot.frameRate}:d=${duration}[base]`,
  ];
  let video = 'base';
  const audioLabels: string[] = [];
  clips.forEach((clip, index) => {
    const end = clip.startSeconds + clip.durationSeconds;
    if (clip.kind === 'VIDEO') {
      filters.push(videoFilterChain(index, clip, input.snapshot.width, input.snapshot.height));
      filters.push(`[${video}][v${index}]overlay=0:0:enable='between(t,${clip.startSeconds},${end})'[vo${index}]`);
      video = `vo${index}`;
    } else {
      filters.push(audioFilterChain(index, clip, duckWindows));
      audioLabels.push(`a${index}`);
    }
  });
  if (assPath) {
    const escaped = assPath.replace(/\\/g, '/').replace(/:/g, '\\:');
    filters.push(`[${video}]ass='${escaped}'[vcaptions]`);
    video = 'vcaptions';
  }
  if (audioLabels.length > 0) {
    filters.push(`${audioLabels.map((label) => `[${label}]`).join('')}amix=inputs=${audioLabels.length}:duration=longest[aout]`);
  }

  args.push('-filter_complex', filters.join(';'), '-map', `[${video}]`);
  if (audioLabels.length > 0) args.push('-map', '[aout]', '-c:a', 'aac');
  const encodeArgs = await getMediaEngine().encodeVideoArgs({
    preferHardware: process.env.ACP_HW_ENCODE === '1',
    width: input.snapshot.width,
    height: input.snapshot.height,
  });
  args.push(...encodeArgs, input.outFile);
  input.onProgress?.(10);
  await runFfmpeg(args, { signal: input.signal });
  input.onProgress?.(100);
  return { outFile: input.outFile, durationSeconds: duration };
}
