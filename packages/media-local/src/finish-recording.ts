import { promises as fs } from 'node:fs';
import { runBinary, runFfmpeg, runFfprobeJson } from './ffmpeg';
import { softwareH264Args } from './native-engine';
import { type RecordingPart, RECORDING_FPS, recordingSize } from './recording';

interface RawFacts {
  width: number;
  height: number;
  hasAudio: boolean;
  seconds: number;
}

/** A recording that is still being written, or was cut off, does not say how long it is. Its last packets do. */
async function readRaw(path: string, signal?: AbortSignal): Promise<RawFacts> {
  const info = (await runFfprobeJson(path, { signal })) as {
    format?: { start_time?: string };
    streams?: { codec_type?: string; width?: number; height?: number }[];
  };
  const video = info.streams?.find((stream) => stream.codec_type === 'video');
  if (!video?.width || !video.height) throw new Error('The recording has no picture.');
  const { stdout } = await runBinary('ffprobe', ['-v', 'error', '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', path], { signal, maxBuffer: 64 * 1024 });
  const times = stdout.toString('latin1').split(/\r?\n/).slice(1).map(Number.parseFloat).filter(Number.isFinite);
  const start = Number(info.format?.start_time) || 0;
  const seconds = Math.max(0, ...times) - start + 1 / RECORDING_FPS;
  return { width: video.width, height: video.height, hasAudio: info.streams!.some((stream) => stream.codec_type === 'audio'), seconds };
}

/**
 * Turns what the browser recorded into an ordinary file: a known length, every frame there, sound from the first moment
 * to the last, and the shape that was chosen. The raw file is left alone.
 */
export async function writeFinishedRecording(
  raw: string,
  target: string,
  part: Pick<RecordingPart, 'shape' | 'sound'>,
  opts: { signal?: AbortSignal; onProgress?: (fraction: number) => void } = {},
): Promise<void> {
  const facts = await readRaw(raw, opts.signal);
  const { width, height } = recordingSize(facts, part.shape);
  const size = `${width}:${height}`;
  // A window can change size while it is recorded, so every picture is fitted, not only the first one.
  const fit = part.shape
    ? `scale=${size}:force_original_aspect_ratio=increase:out_color_matrix=bt709:out_range=tv,crop=${size}`
    : `scale=${size}:force_original_aspect_ratio=decrease:out_color_matrix=bt709:out_range=tv,pad=${size}:(ow-iw)/2:(oh-ih)/2`;
  const sound = part.sound && facts.hasAudio;
  // The default coder of FFmpeg 9.1 never ends on some quiet mono sound at a high bit rate.
  const encode = ['-c:a', 'aac', '-aac_coder', 'fast', '-b:a', '192k'];
  const partial = `${target}.part.mp4`;
  const length = facts.seconds.toFixed(3);
  try {
    await runFfmpeg(
      [
        ...['-y', '-i', raw, '-map', '0:v:0', ...(sound ? ['-map', '0:a:0'] : [])],
        ...['-vf', `fps=${RECORDING_FPS}:start_time=0,${fit},setsar=1,format=yuv420p,tpad=stop_mode=clone:stop_duration=${length}`],
        ...(sound ? ['-af', `aresample=48000:async=1:first_pts=0,apad=whole_dur=${length}`, ...encode] : []),
        ...['-t', length, ...(await softwareH264Args('export', 'high')), '-g', String(RECORDING_FPS)],
        ...['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', partial],
      ],
      { signal: opts.signal, onProgress: (seconds) => opts.onProgress?.(Math.min(1, seconds / facts.seconds)) },
    );
    await fs.rename(partial, target);
  } catch (error) {
    await fs.rm(partial, { force: true }).catch(() => undefined);
    if (error instanceof Error && /no space left/i.test(error.message)) throw Object.assign(new Error('No space left'), { code: 'ENOSPC' });
    throw error;
  }
}
