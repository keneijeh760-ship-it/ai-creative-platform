import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { CUTOUT_FRAME_BYTES, CUTOUT_GROUP, CUTOUT_SIZE, maskFrames } from './cutout';
import { FfmpegCancelledError, resolveFfmpegBinary, summarizeFfmpegError } from './ffmpeg';
import { softwareH264Args } from './native-engine';

/** Room before the first moment, so that the frame that is still showing then is found. */
const LEAD = 0.5;

function run(binary: string, args: string[]): { child: ChildProcessWithoutNullStreams; over: Promise<void> } {
  const child = spawn(binary, args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  let said = '';
  child.stderr.on('data', (chunk: Buffer) => (said = (said + chunk.toString('utf8')).slice(-20_000)));
  const over = new Promise<void>((resolve, reject) => {
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(summarizeFfmpegError(said, args)))));
  });
  over.catch(() => undefined);
  child.stdin.on('error', () => undefined);
  return { child, over };
}

/** Hands out the pictures of a stretch of video in small groups, and writes the masks that come back as a grey video. */
export class CutoutJob {
  readonly frames: number;
  private read = 0;
  private written = 0;
  private stopped = false;
  /** What was read after the last group. */
  private rest: Buffer = Buffer.alloc(0);
  private readonly pictures: AsyncIterator<Buffer>;

  private constructor(
    private readonly target: string,
    seconds: number,
    fps: number,
    private readonly source: ReturnType<typeof run>,
    private readonly encoder: ReturnType<typeof run>,
  ) {
    this.frames = maskFrames(seconds, fps);
    encoder.child.stdout.resume();
    this.pictures = source.child.stdout[Symbol.asyncIterator]() as AsyncIterator<Buffer>;
  }

  static async open(path: string, target: string, { startSeconds, seconds, fps }: { startSeconds: number; seconds: number; fps: number }): Promise<CutoutJob> {
    const binary = await resolveFfmpegBinary('ffmpeg');
    const start = Math.max(0, startSeconds - LEAD);
    // Every mask is of the newest source frame at its moment, a little early so that a frame that starts then is on time.
    const early = Math.ceil((startSeconds - start) * fps);
    const shift = early / fps - (startSeconds - start);
    const pick = `setpts=PTS+${(shift - 0.002).toFixed(6)}/TB,fps=${fps}:start_time=0:round=up,tpad=stop_mode=clone:stop=-1,trim=start_frame=${early}:end_frame=${early + maskFrames(seconds, fps)}`;
    const quiet = ['-hide_banner', '-nostats', '-v', 'error', '-y'];
    const source = run(binary, [
      ...[...quiet, '-nostdin', '-ss', start.toFixed(6), '-t', (startSeconds - start + seconds + 0.5).toFixed(6), '-i', path, '-map', '0:v:0'],
      ...['-vf', `${pick},scale=${CUTOUT_SIZE}:${CUTOUT_SIZE}:flags=area,format=rgba`, '-f', 'rawvideo', 'pipe:1'],
    ]);
    const encoder = run(binary, [
      ...[...quiet, '-f', 'rawvideo', '-pix_fmt', 'gray', '-color_range', 'pc', '-s', `${CUTOUT_SIZE}x${CUTOUT_SIZE}`, '-framerate', String(fps), '-i', 'pipe:0'],
      ...['-vf', 'scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p', ...(await softwareH264Args('export', 'high')), '-g', String(Math.round(fps))],
      ...['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', '-f', 'mp4', `${target}.part`],
    ]);
    return new CutoutJob(target, seconds, fps, source, encoder);
  }

  /** The next pictures as RGBA squares in a row. Null after the last. */
  async next(): Promise<Uint8Array | null> {
    const count = Math.min(CUTOUT_GROUP, this.frames - this.read);
    if (count <= 0) return null;
    const bytes = count * CUTOUT_FRAME_BYTES * 4;
    const parts: Buffer[] = [this.rest];
    let size = this.rest.length;
    while (size < bytes) {
      // Stopping closes the stream in the middle, which is reported as an error.
      const part = await this.pictures.next().catch(() => null);
      if (!part || part.done) break;
      parts.push(part.value);
      size += part.value.length;
    }
    if (this.stopped) throw new FfmpegCancelledError();
    if (size < bytes) {
      await this.source.over;
      throw new Error('A part of this video could not be read.');
    }
    const all = Buffer.concat(parts);
    this.rest = all.subarray(bytes);
    const data = all.subarray(0, bytes);
    this.read += count;
    return data;
  }

  /** One byte for each point, in the order the pictures were given out. */
  async write(masks: Uint8Array): Promise<void> {
    const count = masks.byteLength / CUTOUT_FRAME_BYTES;
    if (!Number.isInteger(count) || count < 1 || this.written + count > this.read) throw new Error('These masks do not belong to the pictures that were given out.');
    this.written += count;
    await new Promise<void>((resolve, reject) => this.encoder.child.stdin.write(masks, (error) => (error ? reject(this.stopped ? new FfmpegCancelledError() : error) : resolve())));
  }

  async finish(): Promise<string> {
    if (this.written !== this.frames) throw new Error('The cut-out is not complete.');
    this.encoder.child.stdin.end();
    try {
      await this.encoder.over;
    } catch (error) {
      await this.stop();
      throw error;
    }
    if (this.stopped) throw new FfmpegCancelledError();
    this.source.child.kill('SIGKILL');
    this.source.child.stdout.destroy();
    await fs.rename(`${this.target}.part`, this.target);
    return this.target;
  }

  async stop(): Promise<void> {
    this.stopped = true;
    for (const { child } of [this.source, this.encoder]) {
      child.kill('SIGKILL');
      // Pictures that nobody reads any more would keep the program from being reported as closed.
      child.stdout.destroy();
    }
    await Promise.allSettled([this.source.over, this.encoder.over]);
    await fs.rm(`${this.target}.part`, { force: true }).catch(() => undefined);
  }
}
