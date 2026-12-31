import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AiSdkVisionDirector,
  DIRECTOR_LIMITS,
  FrameInspectionBudget,
  proposalFingerprint,
  redactPrivatePaths,
  runDirector,
  toLocalEditAction,
  VisionProposalSchema,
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

  describe('on a timeline', () => {
    async function timelineMap(): Promise<ProjectMediaMap> {
      const map = await fixtureMap();
      const clip = {
        id: 'clip-1',
        assetId: 'asset-1',
        linkedClipId: null,
        startSeconds: 0,
        durationSeconds: 8,
        inPointSeconds: 1,
        label: null,
      };
      const track = {
        id: 'v1',
        kind: 'VIDEO' as const,
        role: 'PRIMARY_VIDEO' as const,
        name: 'V1',
        sortIndex: 0,
        muted: false,
        locked: false,
      };
      return { ...map, timeline: { frameRate: 30, tracks: [{ ...track, clips: [clip] }] } };
    }
    const provider = (propose: VisionDirectorProvider['propose']): VisionDirectorProvider => ({
      provider: 'test',
      modelKey: 'test/vision',
      propose,
    });
    const split = { type: 'SplitClip', clipId: 'clip-1', atSeconds: 4 } as const;

    it('gives the model the timeline and asks once more after an invalid answer', async () => {
      const calls: Parameters<VisionDirectorProvider['propose']>[0][] = [];
      const model = provider(async (input) => {
        calls.push(input);
        const actions = input.rejection ? [split] : [{ type: 'RemoveClip' as const, clipId: 'made-up' }];
        return { rationaleSummary: 'Splits the clip.', actions };
      });
      const map = await timelineMap();
      const proposal = await runDirector(
        { instruction: 'split it', map },
        { mode: 'vision', provider: model },
      );
      expect(calls).toHaveLength(2);
      expect(calls[0]!.timeline?.tracks[0]!.clips[0]!.id).toBe('clip-1');
      expect(calls[1]!.rejection).toMatch(/made-up is not on the timeline/);
      expect(proposal).toMatchObject({ isMock: false, fallbackReason: null, actions: [split] });
      expect(proposal.inspectedFrames).toBeGreaterThan(0);
    });

    it('falls back loudly after a second invalid answer, and never after a refusal or a cancel', async () => {
      const map = await timelineMap();
      const range = { playheadSeconds: 4 };
      let calls = 0;
      const wrong = provider(async () => {
        calls += 1;
        return { rationaleSummary: 'x', actions: [{ ...split, atSeconds: 99 }] };
      });
      const fallback = await runDirector(
        { instruction: 'split here', map, range },
        { mode: 'vision', provider: wrong },
      );
      expect(calls).toBe(2);
      expect(fallback).toMatchObject({ isMock: true, directorMode: 'vision', actions: [split] });
      expect(fallback.fallbackReason).toMatch(/not inside the clip/);
      expect(fallback.rationaleSummary).toMatch(/no AI model/);
      await expect(
        runDirector({ instruction: 'make it pop', map, range }, { mode: 'vision', provider: wrong }),
      ).rejects.toThrow(/AI model request failed .*did not understand/);

      const declines = provider(async () => ({
        rationaleSummary: 'Captions are not available.',
        actions: [],
      }));
      await expect(
        runDirector({ instruction: 'split here', map, range }, { mode: 'vision', provider: declines }),
      ).rejects.toThrow('Captions are not available.');

      const controller = new AbortController();
      const slow = provider(async () => {
        controller.abort();
        throw new Error('aborted');
      });
      const cancelled = runDirector(
        { instruction: 'split here', map, range },
        { mode: 'vision', provider: slow, signal: controller.signal },
      );
      await expect(cancelled).rejects.toThrow('Edit request cancelled');
    });

    it('reports missing credentials without contacting the provider', async () => {
      const saved = { key: process.env.AI_GATEWAY_API_KEY, token: process.env.VERCEL_OIDC_TOKEN, router: process.env.OPENROUTER_API_KEY };
      delete process.env.OPENROUTER_API_KEY;
      delete process.env.AI_GATEWAY_API_KEY;
      delete process.env.VERCEL_OIDC_TOKEN;
      try {
        const map = await timelineMap();
        const model = new AiSdkVisionDirector('anthropic/claude-opus-5.5');
        const proposal = await runDirector(
          { instruction: 'split here', map, range: { playheadSeconds: 4 } },
          { mode: 'vision', provider: model },
        );
        expect(proposal).toMatchObject({
          isMock: true,
          fallbackReason: 'OPENROUTER_API_KEY is not set in the app environment',
        });
      } finally {
        if (saved.router !== undefined) process.env.OPENROUTER_API_KEY = saved.router;
        if (saved.key !== undefined) process.env.AI_GATEWAY_API_KEY = saved.key;
        if (saved.token !== undefined) process.env.VERCEL_OIDC_TOKEN = saved.token;
      }
    });

    it('takes effects, text and sounds from a model', () => {
      const parsed = VisionProposalSchema.parse({
        rationaleSummary: 'ok',
        actions: [
          { type: 'Filter', clipId: 'clip-1', filter: 'sepia', strength: null },
          { type: 'Transition', clipId: 'clip-1', transition: null, seconds: null },
          { type: 'AddText', text: ' Hi ', startSeconds: 0, durationSeconds: 2, x: 0.5, y: 0.2, size: 2, color: '#ffe14d', font: null, animation: 'rise' },
          { type: 'AddSound', soundId: 'crowdlaugh', startSeconds: 1 },
        ],
      });
      expect(parsed.actions.map(toLocalEditAction)).toEqual([
        { type: 'SetEffects', clipId: 'clip-1', effects: { look: { id: 'sepia' } } },
        { type: 'SetEffects', clipId: 'clip-1', effects: { transitionIn: null } },
        { type: 'AddText', text: 'Hi', startSeconds: 0, durationSeconds: 2, style: { size: 2, position: { x: 0.5, y: 0.2 }, color: '#ffe14d', animation: 'rise' } },
        { type: 'AddSound', soundId: 'crowdlaugh', startSeconds: 1 },
      ]);
    });

    it('accepts model output in the published schema', () => {
      const parsed = VisionProposalSchema.parse({
        rationaleSummary: 'ok',
        actions: [
          { type: 'TrimClip', clipId: 'clip-1', inSeconds: null, durationSeconds: 3 },
          { type: 'PunchIn', clipId: 'clip-1', scale: 1.2, x: 0.5, y: 0.5 },
        ],
      });
      expect(parsed.actions.map(toLocalEditAction)).toEqual([
        { type: 'TrimClip', clipId: 'clip-1', inSeconds: undefined, durationSeconds: 3 },
        {
          type: 'ApplyPrimitive',
          name: 'punch_in',
          clipId: 'clip-1',
          params: { scale: 1.2, x: 0.5, y: 0.5 },
        },
      ]);
    });
  });
});
