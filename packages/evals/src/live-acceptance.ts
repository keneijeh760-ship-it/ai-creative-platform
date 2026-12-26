/**
 * Live-provider acceptance for the local multimodal director.
 *
 * Default / CI: mock privacy + fallback regressions only (no network).
 * Live path: requires OPENROUTER_API_KEY or AI_GATEWAY_API_KEY, and ACP_RUN_LIVE_DIRECTOR=1.
 * Never weakens mock defaults — live is opt-in and skipped otherwise.
 */
import { providerKeyPresent } from '@acp/agent-runtime';
import { promises as fs } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AiSdkVisionDirector,
  buildMediaIndex,
  DIRECTOR_LIMITS,
  proposalFingerprint,
  runDirector,
  type ProjectMediaMap,
} from '@acp/media-local';
import { createEvalWorkspace, makeTalkingHeadFixture } from './fixtures.js';
import { allPassed, finish, summarize, type ScorecardResult } from './scorecards.js';

function liveEnabled(): boolean {
  return process.env.ACP_RUN_LIVE_DIRECTOR === '1' && providerKeyPresent();
}

async function mockGates(map: ProjectMediaMap): Promise<ScorecardResult> {
  const started = Date.now();
  const first = await runDirector({ instruction: 'Tighten silence around the playhead', map }, { mode: 'mock' });
  const second = await runDirector({ instruction: 'Tighten silence around the playhead', map }, { mode: 'mock' });
  return finish(
    'm14-director-fallback-regression',
    [
      { name: 'mock-default', ok: first.isMock === true, detail: first.directorMode },
      { name: 'no-egress', ok: first.egressBytes === 0, detail: `bytes=${first.egressBytes}` },
      {
        name: 'deterministic',
        ok: proposalFingerprint(first) === proposalFingerprint(second),
        detail: proposalFingerprint(first),
      },
      {
        name: 'budget-constants',
        ok: DIRECTOR_LIMITS.maxPackBytes >= DIRECTOR_LIMITS.maxFrameBytes,
        detail: `pack=${DIRECTOR_LIMITS.maxPackBytes}`,
      },
    ],
    started,
  );
}

async function liveGate(map: ProjectMediaMap): Promise<ScorecardResult> {
  const started = Date.now();
  const modelKey = process.env.ACP_LOCAL_DIRECTOR_MODEL ?? 'anthropic/claude-opus-5.5';
  const provider = new AiSdkVisionDirector(modelKey);
  const proposal = await runDirector(
    { instruction: 'Propose a concise KeepSegment opening under 3 seconds.', map },
    { mode: 'vision', provider, fallbackToMock: false },
  );
  return finish(
    'm14-director-privacy-budget',
    [
      { name: 'live-not-mock', ok: proposal.isMock === false && proposal.directorMode === 'vision', detail: proposal.modelKey },
      { name: 'has-actions', ok: proposal.actions.length >= 1, detail: `actions=${proposal.actions.length}` },
      {
        name: 'bounded-egress',
        ok: proposal.egressBytes <= DIRECTOR_LIMITS.maxPackBytes,
        detail: `bytes=${proposal.egressBytes}`,
      },
      {
        name: 'no-path-leak-in-rationale',
        ok: !/[A-Za-z]:\\|\/Users\/|\\\\/.test(proposal.rationaleSummary),
        detail: proposal.rationaleSummary.slice(0, 120),
      },
    ],
    started,
  );
}

export async function runLiveAcceptance(): Promise<{
  results: ScorecardResult[];
  liveSkipped: boolean;
  skipReason: string | null;
}> {
  const root = await createEvalWorkspace();
  const talkingPath = await makeTalkingHeadFixture(root);
  const cacheDir = join(root, 'cache');
  const index = await buildMediaIndex({ assetId: 'talking', absolutePath: talkingPath, cacheDir, thumbFps: 1 });
  const map: ProjectMediaMap = {
    compositionSummary: 'live-acceptance fixture',
    assets: [{ id: 'talking', fileName: 'talking-head.mp4', kind: 'VIDEO', index }],
  };

  const results: ScorecardResult[] = [await mockGates(map)];
  if (!liveEnabled()) {
    return {
      results,
      liveSkipped: true,
      skipReason: 'Set ACP_RUN_LIVE_DIRECTOR=1 and OPENROUTER_API_KEY to exercise the live Gateway director',
    };
  }
  results.push(await liveGate(map));
  return { results, liveSkipped: false, skipReason: null };
}

async function main() {
  const { results, liveSkipped, skipReason } = await runLiveAcceptance();
  const summary = summarize(results);
  for (const r of results) {
    console.log(`\n[${r.status.toUpperCase()}] ${r.process} (${r.durationMs}ms)`);
    for (const c of r.checks) console.log(`  ${c.ok ? 'OK' : 'FAIL'} ${c.name}: ${c.detail}`);
  }
  if (liveSkipped) console.log(`\nLIVE SKIPPED: ${skipReason}`);
  console.log(`\n${summary.passed}/${results.length} processes passed`);
  if (!allPassed(results)) process.exitCode = 1;
}

const entry = process.argv[1] ? resolve(process.argv[1]) : '';
if (entry && fileURLToPath(import.meta.url) === entry) {
  void main();
}
