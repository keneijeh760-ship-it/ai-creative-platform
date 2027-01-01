import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { ensureProxy, proxyExists, proxyWorkDir } from './proxy';

const execFileAsync = promisify(execFile);

async function generateTestFixture(dir: string): Promise<string> {
  const out = join(dir, 'test-with-audio.mp4');
  await execFileAsync('ffmpeg', [
    '-y', '-f', 'lavfi', '-i', 'testsrc=duration=5:size=320x240:rate=30',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=5',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '128k',
    '-shortest', out,
  ], { windowsHide: true });
  return out;
}

describe('M9 proxy lifecycle', { timeout: 30000 }, () => {
  it('ensureProxy creates a new proxy when none exists', async () => {
    const root = await fs.mkdtemp(join(tmpdir(), 'acp-proxy-'));
    try {
      const fixture = await generateTestFixture(root);
      const result = await ensureProxy({ absolutePath: fixture, cacheDir: root, assetId: 'asset-1', maxEdge: 320 });
      expect(result.created).toBe(true);
      expect(result.proxyPath).toBe(join(root, 'asset-1', 'proxy', 'copy-320.mp4'));
      expect(result.width).toBe(320);
      expect(result.height).toBe(180);
      await expect(fs.access(result.proxyPath)).resolves.toBeUndefined();
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('ensureProxy reuses an existing proxy without re-encoding', async () => {
    const root = await fs.mkdtemp(join(tmpdir(), 'acp-proxy-'));
    try {
      const fixture = await generateTestFixture(root);
      const first = await ensureProxy({ absolutePath: fixture, cacheDir: root, assetId: 'asset-1', maxEdge: 320 });
      expect(first.created).toBe(true);
      const firstMtime = (await fs.stat(first.proxyPath)).mtimeMs;
      const second = await ensureProxy({ absolutePath: fixture, cacheDir: root, assetId: 'asset-1', maxEdge: 320 });
      expect(second.created).toBe(false);
      expect(second.proxyPath).toBe(first.proxyPath);
      expect((await fs.stat(second.proxyPath)).mtimeMs).toBe(firstMtime);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('proxyExists returns true after proxy creation', async () => {
    const root = await fs.mkdtemp(join(tmpdir(), 'acp-proxy-'));
    try {
      const fixture = await generateTestFixture(root);
      expect(await proxyExists(root, 'asset-1', 320)).toBe(false);
      await ensureProxy({ absolutePath: fixture, cacheDir: root, assetId: 'asset-1', maxEdge: 320 });
      expect(await proxyExists(root, 'asset-1', 320)).toBe(true);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('proxyExists returns false for a missing asset or maxEdge', async () => {
    const root = await fs.mkdtemp(join(tmpdir(), 'acp-proxy-'));
    try {
      expect(await proxyExists(root, 'nonexistent', 960)).toBe(false);
      expect(await proxyExists(root, 'asset-1', 9999)).toBe(false);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('proxyWorkDir returns the containing directory', async () => {
    expect(proxyWorkDir('/cache/asset-1/proxy/proxy-320.mp4')).toBe('/cache/asset-1/proxy');
    // Drive-letter paths only occur, and only parse, on Windows.
    if (process.platform === 'win32') {
      expect(proxyWorkDir('C:\\temp\\out.mp4')).toBe('C:\\temp');
    }
  });
});

describe('the picture of a copy', { timeout: 60000 }, () => {
  it('keeps its shape and colors, also upright and without a named color standard', async () => {
    const root = await fs.mkdtemp(join(tmpdir(), 'acp-proxy-'));
    try {
      const pixel = async (path: string, matrix: string) => {
        const { stdout } = await execFileAsync('ffmpeg', ['-v', 'error', '-i', path, '-vf', `scale=1:1:flags=area:in_color_matrix=${matrix},format=rgb24`, '-frames:v', '1', '-f', 'rawvideo', '-'], { encoding: 'buffer', windowsHide: true });
        return [...(stdout as Buffer)];
      };
      for (const [size, matrix, small] of [['1080x1920', 'bt709', '540,960'], ['1280x640', 'bt601', '960,480']] as const) {
        const source = join(root, `${size}.mp4`);
        await execFileAsync('ffmpeg', ['-y', '-f', 'lavfi', '-i', `color=c=0x5cf08a:size=${size}:rate=30:duration=1`, '-vf', `scale=out_color_matrix=${matrix}`, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', source], { windowsHide: true });
        const { proxyPath } = await ensureProxy({ absolutePath: source, cacheDir: root, assetId: size });
        const { stdout } = await execFileAsync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height,color_space', '-of', 'csv=p=0', proxyPath], { windowsHide: true });
        expect(stdout.trim()).toBe(`${small},bt709`);
        const [before, after] = [await pixel(source, matrix), await pixel(proxyPath, 'bt709')];
        // FFmpeg versions round a little differently. A wrong color standard is off by far more.
        before.forEach((value, i) => expect(Math.abs(value - after[i]!), `${size} ${before.join()} ${after.join()}`).toBeLessThanOrEqual(6));
      }
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});
