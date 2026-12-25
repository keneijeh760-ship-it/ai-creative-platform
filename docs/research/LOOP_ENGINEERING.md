# Loop engineering (media / agent quality)

We do not “ship then hope.” Each ADR-026 process has an **eval gate** in `@acp/evals`.

## Loop

```
build slice → pnpm eval:media (or vitest) → fix until green → only then UX polish / next slice
```

Regressions that drop a scorecard check are blocked. Improve prompts, heuristics, or FFmpeg flags; re-run until pass.

## Commands

```bash
pnpm --filter @acp/evals test   # CI-friendly gates
pnpm eval:media                 # printable scorecard
```

## Processes

| ID | Code | Eval |
|---|---|---|
| S1 probe | `@acp/media-local` `probeMedia` | duration/codec on synthetic video |
| S2 index | `buildMediaIndex` | silence + frames + labelled mock transcript |
| S3 agent | `runLocalEditAgentLoop` | map + inspect + patch tools |
| S4 compile | `compileLocalPreview` | non-empty MP4 |
| S5 render | `compileComposition` | authoritative snapshot output + duration + progress |
| M14 privacy/budget | `runDirector` | portable egress only; bounded frames and bytes |
| M14 fallback/regression | `runDirector` | provider failure is redacted, mock-labelled and deterministic |

See [`packages/evals/README.md`](../../packages/evals/README.md).
