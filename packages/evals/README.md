# Media / agent evals (engineering loops)

Each ADR-026 spike process has a **scorecard**. The loop is:

1. **Build** a slice (index, agent tools, compile, UX).
2. **Measure** with `pnpm --filter @acp/evals eval` (or `test`).
3. **Improve** until the scorecard passes; never merge a regression that drops a gate.
4. **Record** the run in `docs/research/SPIKE_LOCAL_MEDIA_AGENT.md` results.

## Scorecards

| Process | Gate | Metrics |
|---|---|---|
| S1 import/probe | probe succeeds | duration/codec present for synthetic video |
| S2 index | silence + frames | ≥1 silence range on fixture with gaps; ≥5 frames on ≥6s clip; index &lt; 60s |
| S3 agent | tool loop | calls `get_project_map` + `inspect_clip_frames` + ≥1 action; mock labelled |
| S4 compile | preview file | output mp4 exists and size &gt; 1KB; segment count ≥ 1 |
| S5 authoritative render | composition snapshot | output exists; duration mapping and progress complete |
| M14 director privacy/budget | optional vision egress | no local paths; frame count and bytes remain within hard limits |
| M14 fallback/regression | provider failure | deterministic mock fallback; private errors redacted |

## Commands

```bash
pnpm --filter @acp/evals test
pnpm --filter @acp/evals eval
```

Fixtures are **generated** with FFmpeg at runtime (no large binaries in git).
