import {
  BudgetedModel,
  BudgetLedger,
  DEFAULT_CAPS,
  estimateTextTokens,
  maxInputTokens,
  MemoryLedgerStore,
  ModelCallError,
  type ModelClient,
  type ModelReply,
  type ModelRequest,
  PriceTable,
  ResultCache,
  usdToNano,
  worstCaseCost,
} from '@acp/agent-runtime';
import { describe, expect, it } from 'vitest';
import { AiSdkVisionDirector, type CachedAnswer, EDITING_TASTE, looksHard, relevantWindow, runDirector } from './index';
import type { ProjectMediaMap } from './types';

const SMALL = 'openai/gpt-6-luna';
const STRONG = 'anthropic/claude-sonnet-5.6';
const STAND_IN = 'anthropic/claude-haiku-5.5';
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function longMap(clips = 60): ProjectMediaMap {
  return {
    compositionSummary: `${clips} clips`,
    assets: [{ id: uuid(1), fileName: 'talk.mp4', kind: 'VIDEO', index: null, durationSeconds: clips * 5 }],
    timeline: {
      frameRate: 30,
      tracks: [
        {
          id: uuid(2), kind: 'VIDEO', role: 'PRIMARY_VIDEO', name: 'Video 1', sortIndex: 0, muted: false, locked: false,
          clips: Array.from({ length: clips }, (_, i) => ({ id: uuid(100 + i), assetId: uuid(1), linkedClipId: null, startSeconds: i * 5, durationSeconds: 5, inPointSeconds: i * 5, label: null })),
        },
      ],
    },
  };
}

async function setup(answer: (request: ModelRequest) => unknown, caps = DEFAULT_CAPS) {
  const requests: ModelRequest[] = [];
  const client: ModelClient = {
    provider: 'fake', scripted: true, configured: () => true,
    generate: async (request): Promise<ModelReply> => {
      requests.push(request);
      return { text: '', object: answer(request), toolCalls: [], usage: { inputTokens: 1_000, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 100 } };
    },
  };
  const model = new BudgetedModel(client, new PriceTable(), await BudgetLedger.open(new MemoryLedgerStore(), caps), { retryDelayMs: 1 });
  const director = (key: string) => new AiSdkVisionDirector(key, { model });
  return { requests, options: { mode: 'vision' as const, provider: director(SMALL), standIn: director(STAND_IN), escalateTo: director(STRONG), rulesFirst: true } };
}
const punch = (clipId: string) => ({ rationaleSummary: 'Zooms in.', actions: [{ type: 'PunchIn', clipId, scale: 1.2, x: 0.5, y: 0.5 }] });
const textOf = (request: ModelRequest) => (request.messages[0]!.role === 'user' ? request.messages[0]!.text : '');
const vague = 'give the clip at 12s some life';

describe('cost-saving director', () => {
  it('answers a request the rules understand without any model, and labels it as rules', async () => {
    const { requests, options } = await setup(() => punch('c1'));
    const proposal = await runDirector({ instruction: 'split here', map: longMap(3), range: { playheadSeconds: 7 } }, options);
    expect(requests).toHaveLength(0);
    expect(proposal).toMatchObject({ isMock: true, fallbackReason: null });
    expect(proposal.rationaleSummary).toMatch(/no AI model/);
  });

  it('sends short ids and turns them back into real ones', async () => {
    const { requests, options } = await setup(() => punch('c3'));
    const proposal = await runDirector({ instruction: vague, map: longMap(5) }, options);
    expect(textOf(requests[0]!)).not.toContain('00000000');
    expect(requests[0]!.model).toBe(SMALL);
    expect(proposal).toMatchObject({ isMock: false, modelKey: SMALL, actions: [{ clipId: uuid(102) }] });
    expect(proposal.toolTrace.find((step) => step.tool === 'model_call')?.detail).toMatch(/1000 tokens in, 100 out, \$0\.00015/);
  });

  it('asks the strong model only after the checks refused two cheap answers, and says so', async () => {
    const { requests, options } = await setup((request) => punch(request.model === STRONG ? 'c2' : 'c99'));
    const proposal = await runDirector({ instruction: vague, map: longMap(5) }, options);
    expect(requests.map((request) => request.model)).toEqual([SMALL, SMALL, STRONG]);
    expect(textOf(requests[1]!)).toContain('rejected');
    expect(proposal.modelKey).toBe(STRONG);
    expect(proposal.toolTrace.some((step) => step.tool === 'switch_model')).toBe(true);
  });

  it('skips the second cheap try for a long list of edits', async () => {
    const instruction = 'zoom the first face, warm up the second shot, cool the third one, calm the fourth, then brighten the fifth';
    expect(looksHard(instruction)).toBe(true);
    const { requests, options } = await setup((request) => punch(request.model === STRONG ? 'c2' : 'c99'));
    await runDirector({ instruction, map: longMap(5) }, options);
    expect(requests.map((request) => request.model)).toEqual([SMALL, STRONG]);
  });

  it('uses the stand-in, not the strong model, when the first provider is down', async () => {
    const { requests, options } = await setup((request) => {
      if (request.model === SMALL) throw new ModelCallError('The AI provider had a problem.', { retryable: false, billable: false });
      return punch('c1');
    });
    const proposal = await runDirector({ instruction: vague, map: longMap(5) }, options);
    expect(requests.map((request) => request.model)).toEqual([SMALL, STAND_IN]);
    expect(proposal.modelKey).toBe(STAND_IN);
  });

  it('reuses an answer for the same request on the same timeline, and says that nothing was sent', async () => {
    const { requests, options } = await setup(() => punch('c1'));
    const cache = new ResultCache<CachedAnswer>();
    const first = await runDirector({ instruction: vague, map: longMap(5) }, { ...options, cache });
    const second = await runDirector({ instruction: vague, map: longMap(5) }, { ...options, cache });
    expect(requests).toHaveLength(1);
    expect(second.actions).toEqual(first.actions);
    expect(second.toolTrace.some((step) => step.tool === 'reuse_answer')).toBe(true);
    await runDirector({ instruction: vague, map: longMap(6) }, { ...options, cache });
    expect(requests).toHaveLength(2);
  });

  it('sends only the clips near the place named, and everything on the second try', async () => {
    const { requests, options } = await setup((request) => punch(textOf(request).includes('rejected') ? 'c25' : 'c999'));
    await runDirector({ instruction: 'make this shot pop', map: longMap(), range: { playheadSeconds: 121 } }, options);
    expect(textOf(requests[0]!)).toMatch(/clips outside the shown range/);
    expect(textOf(requests[1]!)).not.toMatch(/clips outside the shown range/);
    expect(textOf(requests[0]!).length).toBeLessThan(textOf(requests[1]!).length / 2);
    expect(relevantWindow({ instruction: 'move this to the end', timeline: longMap().timeline, range: { playheadSeconds: 9 } })).toBeNull();
  });

  it('sends an open request to the model with the guide, and says what the assistant cannot know', async () => {
    for (const instruction of ['make this better', 'make it good', 'edit this for TikTok', 'make it look professional']) {
      const { requests, options } = await setup(() => punch('c2'));
      const proposal = await runDirector({ instruction, map: longMap(5), range: { playheadSeconds: 7 } }, options);
      expect(requests, instruction).toHaveLength(1);
      expect(requests[0]!.system).toContain(EDITING_TASTE);
      expect(requests[0]!.system).toMatch(/never hear the sound/);
      expect(requests[0]!.system).toMatch(/montage \(.*?\): filter sunset, transition zoom_through/);
      expect(proposal).toMatchObject({ isMock: false, actions: [{ clipId: uuid(101) }] });
    }
  });

  it('keeps an exact request exact: the rules answer it, with one edit and no model', async () => {
    const { requests, options } = await setup(() => punch('c1'));
    const proposal = await runDirector({ instruction: 'add the Sepia filter', map: longMap(3), range: { playheadSeconds: 7, selectedClipId: uuid(101) } }, options);
    expect(requests).toHaveLength(0);
    expect(proposal.actions).toEqual([{ type: 'SetEffects', clipId: uuid(101), effects: { look: { id: 'sepia' } } }]);
  });

  it('looks at the whole video for an open request, and near the clip when one is named', () => {
    const about = (instruction: string) => relevantWindow({ instruction, timeline: longMap().timeline, range: { playheadSeconds: 121 } });
    expect(about('make this better')).toBeNull();
    expect(about('make this clip better')).toEqual({ startSeconds: 101, endSeconds: 141 });
  });

  it('fits one quick edit with the guide inside the task limit, even on the strong model', () => {
    const { timeline, assets } = longMap(200);
    const input = { instruction: 'make this better', assets: assets.map((asset) => ({ id: asset.id, fileName: asset.fileName, kind: asset.kind, durationSeconds: asset.durationSeconds ?? null, keepRanges: [] })), frames: [], timeline, range: null };
    for (const key of [SMALL, STAND_IN, STRONG]) {
      const { request } = new AiSdkVisionDirector(key).request(input);
      expect(worstCaseCost(new PriceTable().get(key), maxInputTokens(request), request.maxOutputTokens), key).toBeLessThan(usdToNano(DEFAULT_CAPS.taskUsd));
    }
    expect(estimateTextTokens(EDITING_TASTE)).toBeLessThan(1_400);
  });

  it('stops at the budget with the reason, and never calls a dearer model instead', async () => {
    const { requests, options } = await setup(() => punch('c1'), { ...DEFAULT_CAPS, dailyUsd: 0.0001 });
    await expect(runDirector({ instruction: vague, map: longMap(5) }, options)).rejects.toThrow(/Today's AI limit/);
    expect(requests).toHaveLength(0);
  });
});
