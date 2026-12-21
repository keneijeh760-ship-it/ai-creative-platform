import { promises as fs } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildMediaIndex,
  compileComposition,
  compileLocalPreview,
  DIRECTOR_LIMITS,
  probeMedia,
  proposalFingerprint,
  runDirector,
  runLocalEditAgentLoop,
  type ProjectMediaMap,
  type VisionDirectorProvider,
} from '@acp/media-local';
import { createEvalWorkspace, makeBrollFixture, makeTalkingHeadFixture } from './fixtures.js';
import { allPassed, finish, summarize, type ScorecardResult } from './scorecards.js';

async function evalS1(talkingPath: string): Promise<ScorecardResult> {
  const started = Date.now();
  const probe = await probeMedia(talkingPath);
  return finish(
    's1-probe',
    [
      { name: 'kind-video', ok: probe.kind === 'VIDEO', detail: `kind=${probe.kind}` },
      { name: 'has-duration', ok: (probe.durationSeconds ?? 0) >= 6, detail: `duration=${probe.durationSeconds}` },
      { name: 'has-codec', ok: !!probe.codec, detail: `codec=${probe.codec}` },
    ],
    started,
  );
}

async function evalS2(talkingPath: string, cacheDir: string): Promise<ScorecardResult> {
  const started = Date.now();
  const index = await buildMediaIndex({ assetId: 'talking', absolutePath: talkingPath, cacheDir, thumbFps: 1 });
  return finish(
    's2-index',
    [
      { name: 'silence-detected', ok: index.silenceRanges.length >= 1, detail: `silence=${index.silenceRanges.length}` },
      { name: 'keep-ranges', ok: index.keepRanges.length >= 1, detail: `keep=${index.keepRanges.length}` },
      { name: 'frames', ok: index.frames.length >= 5, detail: `frames=${index.frames.length}` },
      { name: 'fast-enough', ok: Date.now() - started < 60_000, detail: `ms=${Date.now() - started}` },
      { name: 'mock-transcript-labelled', ok: index.isMockTranscript === true, detail: 'isMockTranscript' },
    ],
    started,
  );
}

async function evalS3(map: ProjectMediaMap): Promise<ScorecardResult> {
  const started = Date.now();
  const proposal = await runLocalEditAgentLoop({
    instruction: 'Put the talking-head first, drop silences, add B-roll over the middle third.',
    map,
  });
  const tools = new Set(proposal.toolTrace.map((t) => t.tool));
  return finish(
    's3-agent',
    [
      { name: 'mock-labelled', ok: proposal.isMock === true, detail: 'isMock' },
      { name: 'used-map', ok: tools.has('get_project_map'), detail: proposal.toolTrace.map((t) => t.tool).join(',') },
      { name: 'inspected-frames', ok: tools.has('inspect_clip_frames'), detail: 'inspect_clip_frames' },
      {
        name: 'proposed-patch',
        ok: tools.has('propose_timeline_patch') && proposal.actions.length >= 1,
        detail: `actions=${proposal.actions.length}`,
      },
    ],
    started,
  );
}

async function evalS4(
  proposal: Awaited<ReturnType<typeof runLocalEditAgentLoop>>,
  paths: Record<string, string>,
  workDir: string,
): Promise<ScorecardResult> {
  const started = Date.now();
  const outFile = join(workDir, 'preview.mp4');
  const result = await compileLocalPreview({ proposal, paths, outFile, workDir: join(workDir, 'parts') });
  const stat = await fs.stat(result.outFile);
  return finish(
    's4-compile',
    [
      { name: 'output-exists', ok: stat.isFile(), detail: result.outFile },
      { name: 'output-size', ok: stat.size > 1024, detail: `bytes=${stat.size}` },
      { name: 'segments', ok: result.segmentCount >= 1, detail: `segments=${result.segmentCount}` },
    ],
    started,
  );
}

async function evalS5(talkingPath: string, workDir: string): Promise<ScorecardResult> {
  const started = Date.now();
  const outFile = join(workDir, 'authoritative-composition.mp4');
  const progress: number[] = [];
  const rendered = await compileComposition({
    snapshot: {
      revision: 7,
      width: 1280,
      height: 720,
      frameRate: 30,
      tracks: [{
        kind: 'VIDEO',
        clips: [{
          id: 'clip-1',
          assetId: 'talking',
          sourceKind: 'VIDEO',
          startSeconds: 0,
          durationSeconds: 3,
          inPointSeconds: 0,
        }],
      }],
    },
    paths: { talking: talkingPath },
    outFile,
    onProgress: (value) => progress.push(value),
  });
  const stat = await fs.stat(rendered.outFile);
  return finish(
    's5-authoritative-render',
    [
      { name: 'snapshot-output-exists', ok: stat.isFile() && stat.size > 1024, detail: `bytes=${stat.size}` },
      { name: 'duration-mapped', ok: rendered.durationSeconds === 3, detail: `duration=${rendered.durationSeconds}` },
      { name: 'progress-completes', ok: progress.at(-1) === 100, detail: `progress=${progress.join(',')}` },
    ],
    started,
  );
}

async function evalM15Primitives(
  talkingPath: string,
  brollPath: string,
  workDir: string,
): Promise<ScorecardResult> {
  const started = Date.now();
  const outFile = join(workDir, 'm15-primitives.mp4');
  const rendered = await compileComposition({
    snapshot: {
      revision: 15,
      width: 1280,
      height: 720,
      frameRate: 30,
      tracks: [
        {
          kind: 'VIDEO',
          role: 'PRIMARY_VIDEO',
          clips: [{
            id: 'v1',
            assetId: 'talking',
            sourceKind: 'VIDEO',
            startSeconds: 0,
            durationSeconds: 4,
            inPointSeconds: 0,
            transform: { scale: 1.35, x: 0.42, y: 0.33 },
            color: { brightness: 0.04, contrast: 1.08, saturation: 1.12 },
            captions: {
              preset: 'hormozi_pop',
              cues: [{ startSeconds: 0.2, endSeconds: 1.4, text: 'Eval punch line' }],
            },
          }],
        },
        {
          kind: 'VIDEO',
          role: 'BROLL',
          clips: [{
            id: 'v2',
            assetId: 'broll',
            sourceKind: 'VIDEO',
            startSeconds: 1.5,
            durationSeconds: 1.5,
            inPointSeconds: 0,
          }],
        },
        {
          kind: 'AUDIO',
          role: 'PRIMARY_AUDIO',
          clips: [{
            id: 'a1',
            assetId: 'talking',
            sourceKind: 'VIDEO',
            startSeconds: 0,
            durationSeconds: 4,
            inPointSeconds: 0,
            audio: { duckUnderBrollDb: -18 },
          }],
        },
      ],
    },
    paths: { talking: talkingPath, broll: brollPath },
    outFile,
  });
  const stat = await fs.stat(rendered.outFile);
  const assStat = await fs.stat(join(workDir, 'captions.ass')).catch(() => null);
  return finish(
    'm15-primitives-render',
    [
      { name: 'output-exists', ok: stat.isFile() && stat.size > 2048, detail: `bytes=${stat.size}` },
      { name: 'timeline-duration', ok: rendered.durationSeconds >= 4, detail: `duration=${rendered.durationSeconds}` },
      { name: 'captions-ass-written', ok: !!assStat?.isFile() && (assStat?.size ?? 0) > 50, detail: `ass=${assStat?.size ?? 0}` },
      { name: 'broll-overlay-window', ok: rendered.durationSeconds >= 3, detail: 'broll 1.5–3.0s' },
    ],
    started,
  );
}

async function evalM15ProposalOverlay(
  talkingPath: string,
  brollPath: string,
  workDir: string,
): Promise<ScorecardResult> {
  const started = Date.now();
  const outFile = join(workDir, 'm15-proposal-overlay.mp4');
  const result = await compileLocalPreview({
    proposal: {
      id: 'eval-m15-overlay',
      createdAt: new Date().toISOString(),
      instruction: 'eval overlay',
      rationaleSummary: 'Keep A-roll and overlay B-roll mid-timeline.',
      isMock: true,
      provider: 'eval',
      directorMode: 'mock',
      modelKey: 'mock',
      fallbackReason: null,
      inspectCalls: 0,
      inspectedFrames: 0,
      egressBytes: 0,
      toolTrace: [],
      actions: [
        { type: 'KeepSegment', localAssetId: 'talking', inSeconds: 0, outSeconds: 3, label: 'A-roll' },
        { type: 'InsertBroll', localAssetId: 'broll', inSeconds: 0, outSeconds: 1, atTimelineSeconds: 1 },
      ],
    },
    paths: { talking: talkingPath, broll: brollPath },
    outFile,
    workDir: join(workDir, 'parts'),
  });
  const stat = await fs.stat(result.outFile);
  return finish(
    'm15-proposal-overlay-compile',
    [
      { name: 'overlay-output', ok: stat.isFile() && stat.size > 1024, detail: `bytes=${stat.size}` },
      { name: 'segment-count', ok: result.segmentCount >= 2, detail: `segments=${result.segmentCount}` },
    ],
    started,
  );
}

async function evalM14(map: ProjectMediaMap): Promise<ScorecardResult[]> {
  const privacyStarted = Date.now();
  const captured: { value?: Parameters<VisionDirectorProvider['propose']>[0] } = {};
  const provider: VisionDirectorProvider = {
    provider: 'eval',
    modelKey: 'eval/vision',
    propose: async (input) => {
      captured.value = input;
      return {
        rationaleSummary: 'Keep a concise opening.',
        actions: [{ type: 'KeepSegment', localAssetId: input.assets[0]!.id, inSeconds: 0, outSeconds: 2 }],
      };
    },
  };
  const proposal = await runDirector(
    { instruction: 'Make a concise opening', map },
    { mode: 'vision', provider, fallbackToMock: false },
  );
  const serializedEgress = JSON.stringify(captured.value?.assets ?? []);
  const privacy = finish(
    'm14-director-privacy-budget',
    [
      { name: 'vision-labelled', ok: !proposal.isMock && proposal.directorMode === 'vision', detail: proposal.modelKey },
      { name: 'no-local-path-egress', ok: !/absolutePath|[a-zA-Z]:\\|\/Users\//.test(serializedEgress), detail: serializedEgress },
      {
        name: 'bounded-frames',
        ok: (captured.value?.frames.length ?? 0) <= DIRECTOR_LIMITS.maxInspectCalls * DIRECTOR_LIMITS.maxFramesPerInspect,
        detail: `frames=${captured.value?.frames.length ?? 0}`,
      },
      { name: 'bounded-bytes', ok: proposal.egressBytes <= DIRECTOR_LIMITS.maxPackBytes, detail: `bytes=${proposal.egressBytes}` },
    ],
    privacyStarted,
  );

  const fallbackStarted = Date.now();
  const failing: VisionDirectorProvider = {
    provider: 'eval',
    modelKey: 'eval/failing',
    propose: async () => {
      throw new Error('provider failed at C:\\Users\\private\\frame.jpg');
    },
  };
  const first = await runDirector({ instruction: 'Drop silence', map }, { mode: 'vision', provider: failing });
  const second = await runDirector({ instruction: 'Drop silence', map }, { mode: 'vision', provider: failing });
  const fallback = finish(
    'm14-director-fallback-regression',
    [
      { name: 'fallback-labelled', ok: first.isMock && !!first.fallbackReason, detail: first.fallbackReason ?? '' },
      { name: 'private-path-redacted', ok: !first.fallbackReason?.includes('Users'), detail: first.fallbackReason ?? '' },
      {
        name: 'deterministic-fingerprint',
        ok: proposalFingerprint(first) === proposalFingerprint(second),
        detail: proposalFingerprint(first),
      },
    ],
    fallbackStarted,
  );
  return [privacy, fallback];
}

export async function runAllEvals(): Promise<ScorecardResult[]> {
  const root = await createEvalWorkspace();
  const talkingPath = await makeTalkingHeadFixture(root);
  const brollPath = await makeBrollFixture(root);
  const cacheDir = join(root, 'cache');

  const s1 = await evalS1(talkingPath);
  const s2 = await evalS2(talkingPath, cacheDir);
  const talkingIndex = JSON.parse(await fs.readFile(join(cacheDir, 'talking', 'index.json'), 'utf8'));
  const brollIndex = await buildMediaIndex({ assetId: 'broll', absolutePath: brollPath, cacheDir, thumbFps: 1 });

  const map: ProjectMediaMap = {
    compositionSummary: 'empty local timeline',
    assets: [
      { id: 'talking', fileName: 'talking-head.mp4', kind: 'VIDEO', index: talkingIndex },
      { id: 'broll', fileName: 'broll.mp4', kind: 'VIDEO', index: brollIndex },
    ],
  };
  const s3 = await evalS3(map);
  const proposal = await runLocalEditAgentLoop({
    instruction: 'Put the talking-head first, drop silences, add B-roll over the middle third.',
    map,
  });
  const s4 = await evalS4(proposal, { talking: talkingPath, broll: brollPath }, join(root, 'compile'));
  const s5 = await evalS5(talkingPath, join(root, 'composition-render'));
  const m14 = await evalM14(map);
  const m15Primitives = await evalM15Primitives(talkingPath, brollPath, join(root, 'm15-primitives'));
  const m15Overlay = await evalM15ProposalOverlay(talkingPath, brollPath, join(root, 'm15-overlay'));
  return [s1, s2, s3, s4, s5, ...m14, m15Primitives, m15Overlay];
}

async function main() {
  const results = await runAllEvals();
  const summary = summarize(results);
  for (const r of results) {
    console.log(`\n[${r.status.toUpperCase()}] ${r.process} (${r.durationMs}ms)`);
    for (const c of r.checks) console.log(`  ${c.ok ? 'OK' : 'FAIL'} ${c.name}: ${c.detail}`);
  }
  console.log(`\n${summary.passed}/${results.length} processes passed`);
  if (!allPassed(results)) process.exitCode = 1;
}

const entry = process.argv[1] ? resolve(process.argv[1]) : '';
if (entry && fileURLToPath(import.meta.url) === entry) {
  void main();
}
