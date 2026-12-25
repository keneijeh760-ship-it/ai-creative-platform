# Implementation Plan

This plan supersedes the 21 Nov 2026 plan and the post-M6 “deferred editing” ordering. It follows the master prompt and `docs/specs/IMPLEMENTATION_ROADMAP.md`, with the Word **private-alpha definition** (basic edit + export) restored to the critical path after owner review on 4 Dec 2026. See [`docs/SPEC_RECONCILIATION.md`](SPEC_RECONCILIATION.md). Status in `docs/IMPLEMENTATION_STATUS.md`; decisions in `docs/ARCHITECTURE_DECISIONS.md`.

## Product shape (locked)

- **Cursor for professional NLE** means: Resolve-like desktop editor UX (Media / Edit / Deliver) + non-destructive graph control + Cursor-like inspectable AI — **inside our Electron app**. Owner pivot ADR-027 supersedes the earlier CapCut-chrome lock; Word PRD still says CapCut.
- CapCut/Adobe **interchange** (export/import packages) comes **after** in-app edit/export works — not a first-party plugin host first.
- Agent tab (Chat / Tools / History) is the persistent AI surface, docked on the Edit workspace; brief → directions → generate feed the media pool via Tools or chat/voice.

## Critical path completed (M0–M6)

1. Register and authenticate (email verification).
2. Enter the desktop application.
3. Create and manage a project (rename, archive).
4. Write a creative brief.
5. Creative Director interprets the brief into 2–3 distinct directions (mock LLM).
6. Review, edit and approve a direction.
7. Initiate image generation; credits reserve/settle; durable workflow; gallery inspect/download/delete.

## Critical path next (M7–M12) — Word alpha close + editor pivot

| # | Milestone | Exit criteria |
|---|---|---|
| M7 | Editor shell UX | Project opens as Creative Editor. **Now:** Resolve-like page bar (Media / Edit / Deliver), media pool, dual viewers, timeline, inspector, docked agent (ADR-027). Studio stays inside Agent → Tools. Simple/Guided/Advanced still progressive disclosure. E2E updated. |
| M8 | Uploads + media bin | Upload intent → presigned PUT → CompleteUpload command → Asset in media bin; drag to preview. |
| M9 | Timeline graph + edits | `Composition` / `Track` / `Clip` in Prisma (`graph_schema_version` bump); commands Add/Trim/Move/Split/Remove/Reorder clip via command bus; undo via compensating commands; timeline UI bound to projection. |
| M10 | Edit agent | Natural-language instruction → structured proposed edit plan (mock LLM, labelled) → inspect/confirm → ApplyEditProposal; same risk/lease/command patterns as Creative Director. |
| M11 | Preview + export stub | Playhead preview of timeline; ExportComposition produces a downloadable package (stills ZIP / stub render); media-worker scaffold as needed. |
| M12 | Interchange | CapCut-oriented JSON package and/or FCPXML / Premiere XML export; import only where structural fidelity is tested. |

## Milestones already done

| # | Milestone | Exit criteria |
|---|---|---|
| M0 | Docs reconciliation | Specs in `docs/specs`, ADRs, status and plan written |
| M1 | Tooling | `pnpm install`, lint, typecheck, test; Compose; CI; PowerShell scripts |
| M2 | API core | Migrations; auth; projects; permissions; command bus; leases; audit |
| M3 | Desktop shell | Electron auth, projects, brief, modes, lease |
| M4 | Creative Director v1 | Brief interpretation via Temporal + Python mock; approve directions |
| M5 | Image generation | Routing, credits, mock generation, gallery, download, delete |
| M6 | Hardening | Playwright Electron journey; idempotency/failure/cancellation tests |

## Research track — ADR-026 Accepted, M13 implemented

Zero-upload / multimodal edit direction is **not** assumed by M7–M12. Before investing heavily in cloud proxies-as-default or a thin “prompt → MP4” path, run the research + spike:

| Doc | Purpose |
|---|---|
| [`docs/research/ZERO_UPLOAD_MULTIMODAL_EDIT.md`](research/ZERO_UPLOAD_MULTIMODAL_EDIT.md) | Gap analysis: locality modes, agent tools, command→primitive map |
| [`docs/research/SPIKE_LOCAL_MEDIA_AGENT.md`](research/SPIKE_LOCAL_MEDIA_AGENT.md) | Desktop spike S0–S5: local import → index → inspect → patch → local preview |
| ADR-026 in [`ARCHITECTURE_DECISIONS.md`](ARCHITECTURE_DECISIONS.md) | Accepted local-first media decision and implementation constraints |

**Status:** S0–S5, M13 and the M14 desktop director core are implemented; evals green (`pnpm eval:media`). Next:

| # | Milestone | Exit criteria |
|---|---|---|
| M13 | Locality in product graph | **Done:** locality contracts/schema; private bindings; portable indexes; unified timeline/proposals; local render; undo |
| M14 | Real multimodal director | **Core done:** AI Gateway/Opus feature flag, bounded frame packs, portable egress, structured proposals, redacted fallback and CI-default mocks. Live-provider acceptance remains environment-gated |
| M15 | Rich edit DSL | J/L-cuts, caption presets, punch-in, ripple delete, audio and color primitives; keep eval gates |
| M16 | Native performance/mobile adapters | Hardware codecs and AVFoundation/Media3 implementations behind the M13 contracts |

Native mobile stays after M13–M14 prove the desktop loop in daily use.

## After M12 (dependency order)

0. **ADR-026 spike + Accept** — local-first imports + multimodal inspect loop (see research track). May reorder items 8.
1. **Storyboard** — scenes/shots, adaptive storyboard proposals, shot-level generation (Word alpha still lists storyboard approval; not closed by M7–M11 alone).
2. **Real providers** — fal.ai, Replicate, Claude (ADR-024); verify keys; credit weights; director vs indexer model split.
3. **Evaluation** — technical checks + creative assessment signals.
4. **Memory** — task/project/user memory with Approved/Provisional/Inferred.
5. **Organisations** — invitations, sharing UI, comments, member departure.
6. **Billing** — priced plans/entitlements after economics are known (incl. local-only vs cloud storage).
7. **Storage lifecycle** — active/warm/archive, quotas, portable project package; locality-aware quota rules.
8. **Video generation + full media pipeline** — local compile path first; proxies/cloud render where needed; richer codecs.
9. **Web client** — Next.js on `@acp/ui` (preview limits; same graph/commands).
10. **Native mobile** — same contracts; AVFoundation / Media3 runners (after desktop loop).
11. **Operations** — deployment, observability, signing, auto-update.

## Working agreements

- Every milestone ends with lint, typecheck, tests, build, migration verification, status update and a commit.
- Mocks are labelled as mocks everywhere.
- No prices, allowances or provider economics are invented.
- Word `docs/specs/*` + owner decisions beat local convenience shortcuts.
