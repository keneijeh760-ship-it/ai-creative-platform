import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { runFfmpeg } from '@acp/media-local';

/** Synthetic talking-head-like clip: tone + silence + tone (~8s). */
export async function makeTalkingHeadFixture(dir: string): Promise<string> {
  await fs.mkdir(dir, { recursive: true });
  const out = join(dir, 'talking-head.mp4');
  // 2s tone, 2s silence, 2s tone, 2s silence ≈ detectable silence ranges
  await runFfmpeg([
    '-y',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=440:duration=2',
    '-f',
    'lavfi',
    '-i',
    'anullsrc=r=44100:cl=stereo',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=550:duration=2',
    '-f',
    'lavfi',
    '-i',
    'anullsrc=r=44100:cl=stereo',
    '-f',
    'lavfi',
    '-i',
    'color=c=blue:s=640x360:d=8',
    '-filter_complex',
    '[0:a][1:a][2:a][3:a]concat=n=4:v=0:a=1[a];[4:v]format=yuv420p[v]',
    '-map',
    '[v]',
    '-map',
    '[a]',
    '-t',
    '8',
    '-c:v',
    'libx264',
    '-c:a',
    'aac',
    '-shortest',
    out,
  ]);
  return out;
}

export async function makeBrollFixture(dir: string): Promise<string> {
  await fs.mkdir(dir, { recursive: true });
  const out = join(dir, 'broll.mp4');
  await runFfmpeg([
    '-y',
    '-f',
    'lavfi',
    '-i',
    'color=c=green:s=640x360:d=4',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=220:duration=4',
    '-c:v',
    'libx264',
    '-c:a',
    'aac',
    '-shortest',
    out,
  ]);
  return out;
}

export async function createEvalWorkspace(): Promise<string> {
  const dir = join(tmpdir(), `acp-evals-${Date.now()}`);
  await fs.mkdir(dir, { recursive: true });
  return dir;
}
