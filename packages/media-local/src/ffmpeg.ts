import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export async function runFfmpeg(args: string[], opts?: { maxBuffer?: number; signal?: AbortSignal }): Promise<{ stdout: string; stderr: string }> {
  try {
    return await execFileAsync('ffmpeg', args, {
      windowsHide: true,
      maxBuffer: opts?.maxBuffer ?? 16 * 1024 * 1024,
      encoding: 'utf8',
      signal: opts?.signal,
    });
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string; message?: string };
    if (/ENOENT|ffmpeg/i.test(e.message ?? '')) {
      throw new Error('ffmpeg is not available. Install FFmpeg and ensure it is on PATH.');
    }
    if (opts?.signal?.aborted) throw new Error('FFmpeg operation cancelled');
    throw new Error(e.stderr ?? e.message ?? 'FFmpeg failed');
  }
}

export async function runFfprobeJson(absolutePath: string): Promise<unknown> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', absolutePath],
      { windowsHide: true, maxBuffer: 4 * 1024 * 1024, encoding: 'utf8' },
    );
    return JSON.parse(stdout);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/ENOENT|ffprobe/i.test(message)) {
      throw new Error('ffprobe is not available. Install FFmpeg and ensure ffprobe is on PATH.');
    }
    throw err;
  }
}
