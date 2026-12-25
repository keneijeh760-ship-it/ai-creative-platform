# Final product review — M15 → private-alpha slice

Generated after autonomous execution of the local-first editor roadmap. Smoke and media evals were green at review time.

## What you can do now

1. **Import local media** (desktop) — stays on device (`LOCAL_ONLY`).
2. **Chat / Agent tab** — local director (mock by default) with playhead + selected-clip range; phrases like `from 2s to 5s`.
3. **Timeline primitives** — ripple delete, V2 B-roll overlays, J/L-cuts (**J**/**L**), punch-in (**P**), captions (**C**), duck (**D**), reframe (**R**), color (**G**).
4. **Render** — authoritative composition compile (overlays, ASS captions, ducking, HW encode opt-in via `ACP_HW_ENCODE=1`).
5. **Ops** — `pnpm diagnostics`, `pnpm db:backup` / `pnpm db:restore`, packaging scaffold, hardening runbook.

## Verification evidence

| Gate | Result |
|---|---|
| API smoke | Passed (register → brief → directions → generate) |
| Projects integration | 16 tests passed (ripple, J/L, punch-in, captions, duck, reframe/color) |
| Media eval pipeline | S1–S5 + M14 + M15 primitive/overlay scorecards passed |
| Live director harness | Mock gates pass; live skipped without Gateway key (by design) |
| M16 engine tests | Desktop FFmpeg engine + mobile contract stubs passed |
| Desktop local-first E2E | Passed: import → timeline → local proposal → apply → compile → export |
| Alpha ops | `pnpm diagnostics`, `pnpm db:backup`, crash JSONL sink, index quotas, electron-builder scaffold |

## Hotkeys (editor focus)

| Key | Action |
|---|---|
| ← / → | Nudge playhead |
| S | Split |
| Del | Remove clip |
| J / L | J-cut / L-cut (0.4s) |
| P | Punch-in |
| C | Captions (`hormozi_pop`) |
| D | Duck under B-roll (−18 dB) |
| R | Face-aware reframe (mock box) |
| G | Color grade |

## Intentionally deferred

- Signed/notarized installers and auto-update channel
- Crash telemetry sink (diagnostics bundle is local-only today)
- Real MediaIndex face/transcript inputs (mocks power reframe/captions)
- Full iOS/Android apps (contracts + vertical-slice docs only)
- Live Gateway creative acceptance until you set `ACP_RUN_LIVE_DIRECTOR=1` + `AI_GATEWAY_API_KEY`

## Suggested joint UX review

1. Open desktop → import a talking-head + B-roll clip.
2. Ask agent: `tighten silence from 1s to 6s and add b-roll`.
3. Select a clip → **J**, **P**, **C**, **D**, **R**, **G**.
4. Export / local render and confirm overlays + captions.
5. Run `pnpm diagnostics` and confirm no absolute paths leak.
