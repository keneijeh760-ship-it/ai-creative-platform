/**
 * Compares the cost-saving director with the approach it replaced: the whole project as JSON and up to 24 frames, always
 * sent to one strong model. Everything is simulated. No model is called, so this says nothing about answer quality.
 * Token counts are estimates (2.5 bytes per token, which leans high) and prices are the published ones in agent-runtime.
 */
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BudgetedModel,
  BudgetLedger,
  costOfUsage,
  DEFAULT_MODELS,
  estimateInputTokens,
  estimateTextTokens,
  imageTokens,
  MemoryLedgerStore,
  type ModelClient,
  PriceTable,
  ResultCache,
} from '@acp/agent-runtime';
import { AiSdkVisionDirector, type CachedAnswer, type MediaIndex, type ProjectMediaMap, runDirector, type TimelineTrack } from '@acp/media-local';

const OLD_MODEL = 'anthropic/claude-opus-5.5';
/** Measured on 2026-12-25 from the real request of the old director: instructions and schema, in characters. */
const OLD_FIXED_CHARACTERS = 1_440 + 3_629;
const OLD_FRAMES = 24;
/** Hidden reasoning is billed as output. This allowance is an assumption, the same for both sides. */
const REASONING_TOKENS = 400;

/** What a user might type. `needs` is the simulated outcome, chosen by hand and not measured. */
const REQUESTS: { text: string; needs: 'one answer' | 'a second try' | 'the strong model' }[] = [
  { text: 'remove the silences', needs: 'one answer' },
  { text: 'split at the playhead', needs: 'one answer' },
  { text: 'keep from 10s to 40s', needs: 'one answer' },
  { text: 'delete the last clip', needs: 'one answer' },
  { text: 'give this shot a bit more energy', needs: 'one answer' },
  { text: 'make the interview feel warmer', needs: 'one answer' },
  { text: 'use the best part of take 3 near the start', needs: 'a second try' },
  { text: 'pick up the pace in the middle section', needs: 'one answer' },
  { text: 'show the product shot while he talks about it', needs: 'one answer' },
  { text: 'the ending drags, fix it', needs: 'one answer' },
  { text: 'give this shot a bit more energy', needs: 'one answer' },
  { text: 'reframe on the speaker', needs: 'one answer' },
  { text: 'open with something that grabs people', needs: 'a second try' },
  { text: 'calm the colours in the first half', needs: 'one answer' },
  { text: 'cut the part where she repeats herself', needs: 'one answer' },
  { text: 'open on the wide shot, tighten the first answer, warm up the second take, put the product over the third answer, then end on the logo', needs: 'the strong model' },
  { text: 'make it punchier for social media', needs: 'one answer' },
  { text: 'let the music breathe before the last line', needs: 'one answer' },
  { text: 'hide the jump cut here', needs: 'one answer' },
  { text: 'something about this section feels slow', needs: 'one answer' },
];

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function jpeg(seed: number): Uint8Array {
  // Just enough header to carry a size of 640 by 360.
  return Uint8Array.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 360 >> 8, 360 & 255, 640 >> 8, 640 & 255, 3, seed & 255, seed >> 8, 0, 0]);
}

async function sampleProject(folder: string): Promise<ProjectMediaMap> {
  const assets = await Promise.all(
    Array.from({ length: 6 }, async (_, i) => {
      const frames = await Promise.all(
        Array.from({ length: 120 }, async (_, second) => {
          const absolutePath = join(folder, `${i}-${second}.jpg`);
          await fs.writeFile(absolutePath, jpeg(i * 200 + second));
          return { timeSeconds: second, absolutePath };
        }),
      );
      const keepRanges = Array.from({ length: 40 }, (_, k) => ({ startSeconds: k * 7.123, endSeconds: k * 7.123 + 5.417 }));
      const index: MediaIndex = { version: 1, assetId: uuid(i), absolutePath: '', durationSeconds: 300, width: 1920, height: 1080, frameRate: '30', codec: 'h264', silenceRanges: [], keepRanges, frames, indexedAt: '', isMockTranscript: true };
      return { id: uuid(i), fileName: `interview-take-${i + 1}.mp4`, kind: 'VIDEO' as const, durationSeconds: 300, index };
    }),
  );
  let next = 100;
  const track = (kind: 'VIDEO' | 'AUDIO', role: TimelineTrack['role'], count: number, sortIndex: number): TimelineTrack => ({
    id: uuid(next++), kind, role, name: role, sortIndex, muted: false, locked: false,
    clips: Array.from({ length: count }, (_, i) => ({ id: uuid(next++), assetId: uuid(i % 6), linkedClipId: null, startSeconds: i * 4.5, durationSeconds: 4.5, inPointSeconds: 12.345 + i, label: `interview-take-${(i % 6) + 1}.mp4`, transform: null, color: null })),
  });
  return { compositionSummary: '46 clips', assets, timeline: { frameRate: 30, tracks: [track('VIDEO', 'PRIMARY_VIDEO', 20, 0), track('VIDEO', 'BROLL', 5, 1), track('AUDIO', 'PRIMARY_AUDIO', 20, 2), track('AUDIO', 'MUSIC', 1, 3)] } };
}

const ANSWER = { rationaleSummary: 'Zooms in slightly and warms the picture on the clip you are looking at.', actions: [{ type: 'PunchIn', clipId: 'c5', scale: 1.15, x: 0.5, y: 0.45 }, { type: 'Color', clipId: 'c5', brightness: 0.03, contrast: 1.05, saturation: 1.1 }] };
const WRONG = { rationaleSummary: 'Zooms in.', actions: [{ type: 'PunchIn', clipId: 'c999', scale: 1.15, x: 0.5, y: 0.45 }] };

export interface BenchmarkResult {
  requests: number;
  old: { calls: number; inputTokens: number; outputTokens: number; usd: number };
  /** The old prompt on the small model, to separate the price of the model from the size of the prompt. */
  oldPromptSmallModelUsd: number;
  now: { calls: number; inputTokens: number; outputTokens: number; usd: number; rules: number; cached: number; escalated: number };
}

export async function runRouterBenchmark(): Promise<BenchmarkResult> {
  const folder = await fs.mkdtemp(join(tmpdir(), 'acp-router-'));
  try {
    const map = await sampleProject(folder);
    const prices = new PriceTable();
    const outputTokens = estimateTextTokens(JSON.stringify(ANSWER)) + REASONING_TOKENS;
    const now = { calls: 0, inputTokens: 0, outputTokens: 0, usd: 0, rules: 0, cached: 0, escalated: 0 };
    let current: (typeof REQUESTS)[number] = REQUESTS[0]!;
    let callsForRequest = 0;
    const client: ModelClient = {
      provider: 'simulation', scripted: true, configured: () => true,
      generate: async (request) => {
        const usage = { inputTokens: estimateInputTokens(request), cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens };
        callsForRequest += 1;
        now.calls += 1;
        now.inputTokens += usage.inputTokens;
        now.outputTokens += usage.outputTokens;
        const good = current.needs === 'one answer' || (current.needs === 'a second try' ? callsForRequest > 1 : request.model === DEFAULT_MODELS.strong);
        return { text: '', object: good ? ANSWER : WRONG, toolCalls: [], usage };
      },
    };
    const caps = { totalUsd: 100, dailyUsd: 100, userTotalUsd: 100, userDailyUsd: 100, taskUsd: 100 };
    const ledger = await BudgetLedger.open(new MemoryLedgerStore(), caps);
    const model = new BudgetedModel(client, prices, ledger);
    // The desktop app shrinks frames to 384 pixels wide. Every simulated frame counts as different, the dearer case.
    let frame = 0n;
    const director = (key: string) => new AiSdkVisionDirector(key, { model, prepareFrame: (bytes) => ({ bytes, width: 384, height: 216, hash: (0x9e3779b97f4a7c15n * ++frame) & 0xffffffffffffffffn }) });
    const cache = new ResultCache<CachedAnswer>();
    const old = { calls: 0, inputTokens: 0, outputTokens: 0, usd: 0 };
    let oldPromptSmallModelUsd = 0;

    for (const request of REQUESTS) {
      current = request;
      callsForRequest = 0;
      const range = { playheadSeconds: 20 };
      const proposal = await runDirector(
        { instruction: request.text, map, range },
        { mode: 'vision', provider: director(DEFAULT_MODELS.small), standIn: director(DEFAULT_MODELS.fallback), escalateTo: director(DEFAULT_MODELS.strong), rulesFirst: true, cache, fallbackToMock: false },
      );
      if (proposal.isMock) now.rules += 1;
      else if (proposal.toolTrace.some((step) => step.tool === 'reuse_answer')) now.cached += 1;
      else if (proposal.modelKey === DEFAULT_MODELS.strong) now.escalated += 1;

      const media = map.assets.map(({ id, fileName, kind, durationSeconds, index }) => ({ id, fileName, kind, durationSeconds, keepRanges: index!.keepRanges }));
      const context = JSON.stringify({ instruction: request.text, media, timeline: map.timeline, playheadSeconds: 20, selectedClipId: null });
      // The strong model is given the benefit of the doubt: it always answers well the first time.
      const usage = { inputTokens: Math.ceil(OLD_FIXED_CHARACTERS / 2.5) + estimateTextTokens(context) + OLD_FRAMES * imageTokens(640, 360), cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens };
      old.calls += 1;
      old.inputTokens += usage.inputTokens;
      old.outputTokens += usage.outputTokens;
      old.usd += costOfUsage(prices.get(OLD_MODEL), usage) / 1e9;
      oldPromptSmallModelUsd += costOfUsage(prices.get(DEFAULT_MODELS.small), usage) / 1e9;
    }
    now.usd = ledger.spent() / 1e9;
    return { requests: REQUESTS.length, old, oldPromptSmallModelUsd, now };
  } finally {
    await fs.rm(folder, { recursive: true, force: true });
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const { requests, old, oldPromptSmallModelUsd, now } = await runRouterBenchmark();
  const each = (usd: number) => `$${(usd / requests).toFixed(5)}`;
  console.log(`ESTIMATE FROM SIMULATED RUNS. No model was called. ${requests} requests on a project with 46 clips.`);
  console.log(`Before: ${old.calls} calls to ${OLD_MODEL}, ${old.inputTokens} tokens in, ${old.outputTokens} out, $${old.usd.toFixed(4)}, ${each(old.usd)} per request`);
  console.log(`Before, on ${DEFAULT_MODELS.small}: $${oldPromptSmallModelUsd.toFixed(4)}, ${each(oldPromptSmallModelUsd)} per request`);
  console.log(`Now: ${now.calls} calls, ${now.inputTokens} tokens in, ${now.outputTokens} out, $${now.usd.toFixed(4)}, ${each(now.usd)} per request`);
  console.log(`Answered by rules ${now.rules}, from an earlier answer ${now.cached}, by the strong model ${now.escalated}`);
}
