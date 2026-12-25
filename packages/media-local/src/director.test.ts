import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DIRECTOR_LIMITS,
  FrameInspectionBudget,
  proposalFingerprint,
  redactPrivatePaths,
  runDirector,
  type VisionDirectorProvider,
} from './index';
import type { MediaIndex, ProjectMediaMap } from './types';

const roots: string[] = [];

async function fixtureMap(frameCount = 10): Promise<ProjectMediaMap> {
  const root = await fs.mkdtemp(join(tmpdir(), 'acp-director-'));
  roots.push(root);
  const frames = [];
  for (let i = 0; i < frameCount; i++) {
    const absolutePath = join(root, `${i}.jpg`);
    await fs.writeFile(absolutePath, Buffer.alloc(100 + i));
    frames.push({ timeSeconds: i, absolutePath });
  }
  const index: MediaIndex = {
    version: 1,
    assetId: 'asset-1',
    absolutePath: join(root, 'master.mp4'),
    durationSeconds: frameCount,
    width: 640,
    height: 360,
    frameRate: '30/1',
    codec: 'h264',
    silenceRanges: [],
    keepRanges: [{ startSeconds: 0, endSeconds: frameCount }],
    frames,
    indexedAt: new Date(0).toISOString(),
    isMockTranscript: true,
  };
  return {
    compositionSummary: 'one local clip',
    assets: [{ id: 'asset-1', fileName: 'clip.mp4', kind: 'VIDEO', index }],
  };
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => fs.rm(root, { recursive: true, force: true })));
});

describe('M14 local director', () => {
  it('enforces frame and inspect-call budgets', async () => {
    const map = await fixtureMap(20);
    const budget = new FrameInspectionBudget();
    const index = map.assets[0]!.index!;
    const frames = await budget.inspect(index, 0, 60);
    expect(frames.length).toBeLessThanOrEqual(DIRECTOR_LIMITS.maxFramesPerInspect);
    for (let i = 1; i < DIRECTOR_LIMITS.maxInspectCalls; i++) await budget.inspect(index, 0, 1);
    await expect(budget.inspect(index, 0, 1)).rejects.toThrow('budget exceeded');
    expect(budget.egressBytes).toBeLessThanOrEqual(DIRECTOR_LIMITS.maxPackBytes);
  });

  it('uses a vision provider with portable context and schema-safe actions', async () => {
    const map = await fixtureMap();
    const captured: { value?: Parameters<VisionDirectorProvider['propose']>[0] } = {};
    const provider: VisionDirectorProvider = {
      provider: 'test',
      modelKey: 'test/vision',
      propose: async (input) => {
        captured.value = input;
        return {
          rationaleSummary: 'Keep the strongest opening.',
          actions: [{ type: 'KeepSegment', localAssetId: 'asset-1', inSeconds: 0, outSeconds: 3 }],
        };
      },
    };
    const proposal = await runDirector({ instruction: 'Tighten it', map }, { mode: 'vision', provider });
    expect(proposal).toMatchObject({ isMock: false, provider: 'test', modelKey: 'test/vision' });
    expect(captured.value?.frames.length).toBeGreaterThan(0);
    expect(JSON.stringify(captured.value?.assets)).not.toContain('absolutePath');
    expect(proposal.toolTrace.join(' ')).not.toContain(tmpdir());
  });

  it('falls back deterministically and redacts provider errors', async () => {
    const map = await fixtureMap();
    const provider: VisionDirectorProvider = {
      provider: 'test',
      modelKey: 'test/failing',
      propose: async () => {
        throw new Error('Failed while reading C:\\Users\\Kene\\secret\\frame.jpg');
      },
    };
    const first = await runDirector({ instruction: 'Tighten silence', map }, { mode: 'vision', provider });
    const second = await runDirector({ instruction: 'Tighten silence', map }, { mode: 'vision', provider });
    expect(first.isMock).toBe(true);
    expect(first.fallbackReason).toContain('[local-path]');
    expect(first.fallbackReason).not.toContain('Kene');
    expect(proposalFingerprint(first)).toBe(proposalFingerprint(second));
    expect(redactPrivatePaths('/Users/person/private/frame.jpg')).toBe('[local-path]');
  });
});
