import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { readSound } from './clean-sound';
import { FfmpegCancelledError, resolveFfmpegBinary, runBinary, runFfmpeg, summarizeFfmpegError } from './ffmpeg';
import { softwareH264Args } from './native-engine';
import { probeMedia } from './probe';
import { recordingSize } from './recording';
import { OUTPUT_RATE, type Stereo, TimeStretch } from './resample';
import { type Retiming, retimedFrames, stretched, timeMap, type TimeMap } from './speed-curve';
import { toPcm16, wavHeader } from './wav';

interface Rate {
  numerator: number;
  denominator: number;
}

/** Room before the first moment, so that the frame that is still showing then is found. */
const LEAD = 0.5;
/** Decoded frames that wait in memory to be turned round. */
const HELD_BYTES = 100 * 1024 * 1024;

/**
 * Shows at frame `i` the newest frame of the source at `times[i]`. The times have to go up, and are counted from where
 * the input starts. Where they lie on a smooth curve a few of them are enough.
 */
function pickFrames(times: readonly { frame: number; time: number }[], frames: number, { numerator, denominator }: Rate): string {
  const fps = numerator / denominator;
  const early = Math.ceil(times[0]!.time * fps) + 1;
  const first = times[0]!;
  const last = times[times.length - 1]!;
  const line = (from: number, to: number): string => {
    if (to - from === 1) {
      const [a, b] = [times[from]!, times[to]!];
      return `${a.frame}+(T-${a.time.toFixed(6)})*${((b.frame - a.frame) / (b.time - a.time)).toFixed(6)}`;
    }
    const middle = (from + to) >> 1;
    return `if(lt(T,${times[middle]!.time.toFixed(6)}),${line(from, middle)},${line(middle, to)})`;
  };
  const inside = times.length > 1 ? line(0, times.length - 1) : '0';
  const index = `if(lt(T,${first.time.toFixed(6)}),(T-${first.time.toFixed(6)})*${fps},if(gt(T,${last.time.toFixed(6)}),${last.frame}+(T-${last.time.toFixed(6)})*${fps},${inside}))`;
  // A little early, so that a frame that starts exactly then is on time.
  return [
    `setpts='(${index}+${early}-0.02)*${denominator}/${numerator}/TB'`,
    `fps=${numerator}/${denominator}:start_time=0:round=up`,
    'tpad=stop_mode=clone:stop=-1',
    `trim=start_frame=${early}:end_frame=${early + frames}`,
    'setpts=PTS-STARTPTS',
  ].join(',');
}

/** The sound at its new speed, with its pitch kept. The same steps as in the browser. */
async function writeSound(source: string, target: string, retiming: Retiming, map: TimeMap, seconds: number, signal?: AbortSignal): Promise<void> {
  const parts: Float32Array[][] = [];
  await readSound(source, { channels: 2, rate: OUTPUT_RATE, part: { from: retiming.fromSeconds, seconds: retiming.seconds }, signal }, (sound) => void parts.push(sound));
  const length = parts.reduce((sum, part) => sum + part[0]!.length, 0);
  const sound = [0, 1].map((side) => {
    const all = new Float32Array(length);
    let at = 0;
    for (const part of parts) {
      all.set(part[side]!, at);
      at += part[side]!.length;
    }
    return all;
  }) as Stereo;
  const whole = Math.round(retiming.seconds * OUTPUT_RATE);
  const total = Math.round(seconds * OUTPUT_RATE);
  const file = await fs.open(target, 'w');
  try {
    await file.write(wavHeader(2, OUTPUT_RATE, total));
    const stretch = new TimeStretch(...stretched(sound, whole, retiming, map));
    for (let done = 0; done < total; ) {
      if (signal?.aborted) throw new FfmpegCancelledError();
      // Lets everything else the app does come in between.
      await new Promise((next) => setImmediate(next));
      const count = Math.min(OUTPUT_RATE / 4, total - done);
      await file.write(toPcm16(await stretch.next(count)));
      done += count;
    }
  } finally {
    await file.close();
  }
}

const send = (encoder: ChildProcessWithoutNullStreams, data: Buffer) =>
  new Promise<void>((resolve, reject) => encoder.stdin.write(data, (error) => (error ? reject(error) : resolve())));

/** Plays a piece of a file along a speed curve, or backwards, and writes that as a file of its own. */
export async function writeRetimedCopy(
  source: string,
  target: string,
  retiming: Retiming,
  opts: { rate: Rate; /** Plays this instead of the sound of the source. */ soundFrom?: string; signal?: AbortSignal; onProgress?: (fraction: number) => void },
): Promise<void> {
  const { rate, signal, onProgress } = opts;
  const probe = await probeMedia(source, { signal });
  const map = timeMap(retiming);
  const fps = rate.numerator / rate.denominator;
  const frames = retimedFrames(map.seconds, fps);
  const length = frames / fps;
  const heard = opts.soundFrom ?? (probe.hasAudio ? source : null);
  const wav = `${target}.sound.wav`;
  const partial = `${target}.part.${probe.kind === 'AUDIO' ? 'wav' : 'mp4'}`;
  try {
    if (probe.kind === 'AUDIO') {
      await writeSound(heard ?? source, partial, retiming, map, length, signal);
      await fs.rename(partial, target);
      return;
    }
    if (!probe.width || !probe.height) throw new Error('This file has no picture.');
    if (heard) await writeSound(heard, wav, retiming, map, length, signal);
    const { width, height } = recordingSize({ width: probe.width, height: probe.height }, null);
    const size = `scale=${width}:${height}:out_color_matrix=bt709:out_range=tv,setsar=1,format=yuv420p`;
    const sound = heard ? ['-map', '1:a:0', '-c:a', 'aac', '-aac_coder', 'fast', '-b:a', '192k'] : [];
    const encode = [
      ...[...sound, ...(await softwareH264Args('export', 'high')), '-g', String(Math.round(fps))],
      ...['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', partial],
    ];
    const seek = (from: number, to: number) => {
      const start = Math.max(0, from - LEAD);
      return { start, input: ['-ss', start.toFixed(6), '-t', (to - start + 0.1).toFixed(6), '-i', source] };
    };
    const last = retiming.fromSeconds + retiming.seconds;
    if (!retiming.backwards) {
      const { start, input } = seek(retiming.fromSeconds, last);
      const every = Math.max(1, Math.ceil(frames / 200));
      const times = Array.from({ length: Math.floor((frames - 1) / every) + 1 }, (_, i) => ({ frame: i * every, time: map.sourceAt((i * every) / fps) - start }));
      await runFfmpeg(['-y', ...input, ...(heard ? ['-i', wav] : []), '-map', '0:v:0', '-vf', `${pickFrames(times, frames, rate)},${size}`, ...encode], {
        signal,
        onProgress: (seconds) => onProgress?.(Math.min(1, seconds / length)),
      });
    } else await writeBackwards({ width, height });
    await fs.rename(partial, target);

    async function writeBackwards(shape: { width: number; height: number }): Promise<void> {
      const bytes = (shape.width * shape.height * 3) / 2;
      const held = Math.min(60, Math.max(8, Math.floor(HELD_BYTES / bytes)));
      const args = [
        ...['-hide_banner', '-nostdin', '-nostats', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_range', 'tv'],
        ...['-s', `${shape.width}x${shape.height}`, '-framerate', `${rate.numerator}/${rate.denominator}`, '-i', 'pipe:0'],
        ...[...(heard ? ['-i', wav] : []), '-map', '0:v:0', ...encode],
      ];
      // `-nostdin` is about keys that are pressed, not about the pictures that come in this way.
      const encoder = spawn(await resolveFfmpegBinary('ffmpeg'), args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
      const kill = () => void encoder.kill('SIGKILL');
      signal?.addEventListener('abort', kill, { once: true });
      let said = '';
      encoder.stdout.resume();
      encoder.stderr.on('data', (chunk: Buffer) => (said = (said + chunk.toString('utf8')).slice(-20_000)));
      const over = new Promise<number | null>((resolve, reject) => {
        encoder.on('error', reject);
        encoder.on('close', resolve);
      });
      encoder.stdin.on('error', () => undefined);
      over.catch(() => undefined);
      try {
        for (let done = 0; done < frames; done += held) {
          const count = Math.min(held, frames - done);
          // The moments of this group from the earliest to the latest in the source. They are turned round after that.
          const moments = Array.from({ length: count }, (_, i) => Math.max(0, map.sourceAt((done + count - 1 - i) / fps) - 1 / fps));
          const { start, input } = seek(moments[0]!, moments[count - 1]!);
          const times = moments.map((time, frame) => ({ frame, time: time - start })).filter((moment, i, all) => i === 0 || moment.time > all[i - 1]!.time + 1e-6);
          const picked = `${pickFrames(times, count, rate)},${size},reverse`;
          const { stdout } = await runBinary('ffmpeg', ['-hide_banner', '-nostdin', '-v', 'error', ...input, '-map', '0:v:0', '-vf', picked, '-f', 'rawvideo', 'pipe:1'], {
            signal,
            maxBuffer: count * bytes + 1024,
          });
          if (stdout.length !== count * bytes) throw new Error('A part of this video could not be read.');
          await send(encoder, stdout);
          onProgress?.((done + count) / frames);
        }
        encoder.stdin.end();
        if ((await over) !== 0) throw new Error(summarizeFfmpegError(said, args));
      } catch (error) {
        kill();
        await over.catch(() => undefined);
        if (signal?.aborted) throw new FfmpegCancelledError();
        throw error;
      } finally {
        signal?.removeEventListener('abort', kill);
      }
    }
  } catch (error) {
    if (error instanceof Error && /no space left/i.test(error.message)) throw Object.assign(new Error('No space left'), { code: 'ENOSPC' });
    throw error;
  } finally {
    await fs.rm(partial, { force: true }).catch(() => undefined);
    await fs.rm(wav, { force: true }).catch(() => undefined);
  }
}
