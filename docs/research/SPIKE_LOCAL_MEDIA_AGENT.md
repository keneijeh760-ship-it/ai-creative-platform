# Spike plan: Desktop local media index + multimodal agent loop

**Status:** S0–S5 executed (8 Dec 2026)  
**Depends on:** ADR-026 (Proposed → recommend Accept), research note `ZERO_UPLOAD_MULTIMODAL_EDIT.md`  
**Out of scope for spike:** Production mobile apps, real Opus billing, full NLE effects suite, cloud GPU render  
**Evals:** `pnpm eval:media` / `@acp/evals` — see `LOOP_ENGINEERING.md`

---

## Objective

Prove end-to-end on **Windows/macOS Electron**:

1. User picks **local** video files (bytes never uploaded).  
2. Desktop builds a **media index** (ffprobe + sample frames + optional STT stub).  
3. Agent receives the **map**, can request **inspect frames**, returns an **inspectable timeline patch**.  
4. Patch applies via existing **command bus** (`ApplyEditProposal` / clip commands).  
5. User scrubs a **local preview** of the result.

Success is a demo video + notes — not a polished product feature.

---

## Spike slices (suggested calendar)

### S0 — Prep (0.5 day)

- [x] Confirm FFmpeg/ffprobe available on dir machines (or document bundling approach). *(ffprobe/ffmpeg 9.1 on PATH, 8 Dec 2026)*  
- [x] Fixture folder + README under `apps/desktop/fixtures/` (binaries stay local; do not commit huge files).  
- [x] Read current: `packages/contracts/src/timeline.ts`, `apps/desktop/src/main/*`, `ProposeTimelineEdits` worker path.

### S1 — Local file intake without S3 (1–2 days)

**Build**

- [x] Electron main: `LocalMediaStore` + IPC `acp:local-media:import` / `list` + `acplocal://` preview protocol.  
- [x] Renderer media bin: **Import local** + `Local` badge; properties show path/codec/duration.  
- [x] **Does not** call `CreateUploadIntent` / PUT for this path.

**Exit**

- Open project → import 2 local MP4s → see them in media bin → no new objects in RustFS for those files. *(manual verify after rebuild)*

### S2 — Media index artifact (2 days)

**Build**

- [x] `@acp/media-local` `buildMediaIndex`: silence via `silencedetect`, 1fps JPEG thumbs, keep-ranges, labelled `isMockTranscript`.  
- [x] Desktop IPC `acp:local-media:index` / `get-index`; auto-index on import; properties frame strip.  
- [x] Eval gate `s2-index` in `@acp/evals`.

**Exit**

- [x] Synthetic 8s fixture indexes with ≥1 silence, ≥5 frames, &lt;60s (eval green).

### S3 — Agent tools (mock-first, then one real vision call) (2–3 days)

**Build**

- [x] Local tool loop: `get_project_map` → `inspect_clip_frames` → `propose_timeline_patch` (`runLocalEditAgentLoop`).  
- [x] Desktop Agent chat prefers local path when local footage exists; diff card shows tool trace + actions.  
- [x] Eval gate `s3-agent`. Real multimodal model still deferred (feature flag later).

**Exit**

- [x] Prompt with silences/B-roll yields mock proposal with inspect in tool trace (eval + UI).

### S4 — Local preview compile (2 days)

**Build**

- [x] `compileLocalPreview` concat re-encode; IPC compile + export save dialog; in-chat `<video>` preview.  
- [x] Eval gate `s4-compile`.

**Exit**

- [x] Compiled MP4 &gt;1KB with ≥1 segment (eval green).

### S5 — Write-back & decisions (0.5–1 day)

**Build**

- [x] Results below; contract/M13 notes; loop engineering doc.  
- [x] ADR-026 recommend **Accept**.

**Exit**

- [x] Owner can Accept ADR-026; M13 listed in IMPLEMENTATION_PLAN.

---

## Engineering constraints (non-negotiable during spike)

1. **Command bus remains authoritative** for anything that changes project revision / timeline in Postgres. Local-only caches may exist, but Apply still goes through API when online.  
2. **Mocks labelled** if any AI output is fake.  
3. **No silent upload** of masters.  
4. Prefer **small PRs** per slice (S1…S5); do not merge a mega-branch.  
5. Keep `@acp/contracts` changes additive (new optional fields / new commands), avoid breaking M7–M12 e2e until behind flags.

---

## Suggested ownership of files (spike)

| Area | Likely touch |
|---|---|
| Electron IPC / FFmpeg | `apps/desktop/src/main/`, `apps/desktop/src/preload/`, `apps/desktop/src/shared/bridge.ts` |
| UI media bin / agent | `packages/ui/src/screens/project/editor/*` |
| Contracts | `packages/contracts/src/timeline.ts`, new `media-index.ts` (optional) |
| Agent activity | `services/ai-worker/…`, `apps/api/src/commands/definitions/edit-agent.commands.ts` |
| Docs | this file + ADR-026 status |

---

## Learning checkpoints (paired with building)

Do these **while** slicing — not as a separate academic track:

| When | Hands-on |
|---|---|
| Before S1 | `ffprobe -show_streams -of json` on a fixture; note codec, timebase, duration |
| During S2 | One Resolve/CapCut manual edit: J-cut + punch-in + ducking; write the params you’d expose as tools |
| During S3 | Hand-write a 20-line agent loop (`while tool_use`) against Anthropic docs — no framework |
| During S4 | One broken mid-GOP cut; re-encode vs stream-copy; document why preview glitched |

---

## Spike results

- Date: 8 Dec 2026  
- Machines tested: Windows 10, FFmpeg/ffprobe 9.1 on PATH  
- What worked: Local import (no S3); index (silence+frames); mock multimodal tool loop; local MP4 compile/export; Agent chips + diff cards; `@acp/evals` S1–S4 green  
- What broke / limits: B-roll is append-concat not true overlay; no Whisper yet; local clips not yet first-class Postgres `Asset` / cloud `AddClip`; mid-GOP stream-copy avoided via re-encode  
- Contract changes proposed: `AssetLocality` enum; local edit action schema in contracts; optional `MediaIndex` sync artifact; richer timeline actions (J/L-cut, captions) as M13+  
- ADR-026 recommendation: **Accept**  
- Next milestone IDs: **M13** local media runtime + locality in graph; **M14** real vision director behind flag; **M15** richer DSL / primitives  
