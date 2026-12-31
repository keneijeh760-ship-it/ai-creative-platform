import { basename, extname } from 'node:path';
import { runFfprobeJson } from './ffmpeg';
import type { LocalMediaKind } from './types';

export interface ProbeResult {
  kind: LocalMediaKind;
  mimeType: string;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
  frameRate: string | null;
  codec: string | null;
  /** The matrix a video names, such as `bt709`. */
  colorSpace?: string | null;
  /** True when the file has a decodable audio stream. */
  hasAudio: boolean;
  audioChannels: number | null;
}

const VIDEO_EXT = new Set(['.mp4', '.mov', '.mkv', '.webm', '.m4v']);
const AUDIO_EXT = new Set(['.mp3', '.wav', '.aac', '.m4a', '.flac']);
const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);

export function guessKind(path: string): LocalMediaKind | null {
  const ext = extname(path).toLowerCase();
  if (VIDEO_EXT.has(ext)) return 'VIDEO';
  if (AUDIO_EXT.has(ext)) return 'AUDIO';
  if (IMAGE_EXT.has(ext)) return 'IMAGE';
  return null;
}

interface Rotation {
  side_data_list?: Array<{ rotation?: number }>;
  tags?: { rotate?: string };
}

/** Phones store upright video sideways with a rotation. Players and FFmpeg turn it, so the shown size is swapped. */
function isTurned(stream: Rotation): boolean {
  const degrees = stream.side_data_list?.find((item) => item.rotation !== undefined)?.rotation ?? Number(stream.tags?.rotate ?? 0);
  return Math.abs(Math.round(degrees)) % 180 === 90;
}

function mimeFor(kind: LocalMediaKind, path: string): string {
  const ext = extname(path).toLowerCase();
  if (kind === 'IMAGE') {
    if (ext === '.png') return 'image/png';
    if (ext === '.webp') return 'image/webp';
    if (ext === '.gif') return 'image/gif';
    return 'image/jpeg';
  }
  if (kind === 'AUDIO') {
    if (ext === '.wav') return 'audio/wav';
    if (ext === '.flac') return 'audio/flac';
    if (ext === '.aac' || ext === '.m4a') return 'audio/mp4';
    return 'audio/mpeg';
  }
  if (ext === '.webm') return 'video/webm';
  if (ext === '.mov') return 'video/quicktime';
  return 'video/mp4';
}

function parseFrameRate(raw: string | undefined): string | null {
  if (!raw || raw === '0/0') return null;
  const [n, d] = raw.split('/').map(Number);
  if (!n || !d) return raw;
  return (n / d).toFixed(3).replace(/\.?0+$/, '');
}

export async function probeMedia(
  absolutePath: string,
  opts: { signal?: AbortSignal } = {},
): Promise<ProbeResult> {
  const kindGuess = guessKind(absolutePath);
  if (!kindGuess) throw new Error(`Unsupported media type: ${basename(absolutePath)}`);

  const parsed = (await runFfprobeJson(absolutePath, opts)) as {
    format?: { duration?: string };
    streams?: Array<Rotation & {
      codec_type?: string;
      codec_name?: string;
      width?: number;
      height?: number;
      avg_frame_rate?: string;
      r_frame_rate?: string;
      channels?: number;
      color_space?: string;
    }>;
  };
  const streams = parsed.streams ?? [];
  const video = streams.find((s) => s.codec_type === 'video');
  const audio = streams.find((s) => s.codec_type === 'audio');
  const duration = parsed.format?.duration ? Number(parsed.format.duration) : null;

  // Stills must be decided first: ffprobe reports a one frame duration (0.04 s) for a JPEG.
  if (video && kindGuess === 'IMAGE') {
    return {
      kind: 'IMAGE',
      mimeType: mimeFor('IMAGE', absolutePath),
      width: video.width ?? null,
      height: video.height ?? null,
      durationSeconds: null,
      frameRate: null,
      codec: video.codec_name ?? null,
      hasAudio: false,
      audioChannels: null,
    };
  }
  if (video && kindGuess !== 'AUDIO') {
    return {
      kind: 'VIDEO',
      mimeType: mimeFor('VIDEO', absolutePath),
      width: (isTurned(video) ? video.height : video.width) ?? null,
      height: (isTurned(video) ? video.width : video.height) ?? null,
      durationSeconds: Number.isFinite(duration) ? duration : null,
      frameRate: parseFrameRate(video.avg_frame_rate ?? video.r_frame_rate),
      codec: video.codec_name ?? null,
      colorSpace: video.color_space ?? null,
      hasAudio: Boolean(audio),
      audioChannels: audio?.channels ?? null,
    };
  }
  if (audio) {
    return {
      kind: 'AUDIO',
      mimeType: mimeFor('AUDIO', absolutePath),
      width: null,
      height: null,
      durationSeconds: Number.isFinite(duration) ? duration : null,
      frameRate: null,
      codec: audio.codec_name ?? null,
      hasAudio: true,
      audioChannels: audio.channels ?? null,
    };
  }
  throw new Error(`Could not probe ${basename(absolutePath)}`);
}
