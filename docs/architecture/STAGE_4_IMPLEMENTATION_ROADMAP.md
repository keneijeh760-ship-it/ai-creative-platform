# Stage 4 implementation roadmap and milestone specifications

**Repository:** `ai-creative-platform`  
**Branch:** `architecture/transition-dec-2026`  
**HEAD:** `647b391e65b57ac5c3b93c6f2e873641c57e2f89`  
**Document status:** Accepted Stage 4 planning roadmap. Approved basis for subsequent engineering planning, subject to the Stage 4 qualifications in the Owner Decision Register. Documentation only. Not implementation authorisation.  
**Authority:** Register and accepted Stage 2 blueprint control direction. Each later implementation milestone still requires separate explicit owner authorisation with bounded scope. Stage 4 planning acceptance did not authorise M1 verification or Stage 5 implementation. The owner later authorised M1 verification execution and accepted M1 as completed with qualifications. The owner later authorised M2 specification/planning only. The owner later accepted the M2 specification as written. Open M2 decisions remain open. The owner later authorised M3 specification/planning only, accepted the M3 specification as written, and authorised bounded M3 implementation. M2 implementation, M4, and Stage 5 remain unauthorised.

Evidence: [`STAGE_4_REPOSITORY_INVENTORY.md`](STAGE_4_REPOSITORY_INVENTORY.md), [`STAGE_4_GAP_AND_VALIDATION.md`](STAGE_4_GAP_AND_VALIDATION.md).

The nine product areas cannot be implemented independently. Cut, Fusion, Color, Fairlight, and Deliver depend on shared timeline, media identity, and later playback/render semantics. Project Management and AI Studio depend on identity and generation boundaries. Local-first authority cuts across all of them.

This roadmap follows the accepted blueprint migration order: specs and ADRs, baseline measurement, engine prototype, timeline/composition architecture, local SQLite, workspaces, optional sync, Tauri after parity, then production readiness. Forbidden early work remains forbidden: Tauri, SQLite authority before durability planning, sync, GStreamer, unconditional wgpu, NestJS split, AI-stack rewrite.

## 1. Product-area dependency map

| Area | Current state | Depends on | Earliest proposed milestone |
|---|---|---|---|
| Project Management | Cloud list/create/archive; working-tree local list/create/open | Local identity, store, later authority | M1–M3, then M6 |
| Media | Reference import, hash relink, 960 proxy | Host filesystem, later managed copies and proxies | M1, M9 |
| Cut | Disabled tab | Shared timeline, linked A/V, later playback | M8, M10 |
| Edit | Cloud Edit plus working-tree local Edit-like editor | Journal, domain rules, later engine | M1, M5, M8, M10 |
| Fusion | Disabled Composite tab | Timeline, schema, render semantics | M12 |
| Color | Brightness/contrast/saturation shell | Render/conformance semantics | M11 |
| Fairlight | Disabled Audio tab | Engine clock and monitoring | M11 |
| Deliver | Cloud FFmpeg Deliver; local editor has no export | Render semantics, local export path | M3, M10 |
| AI Studio | Generation docked in Agent Tools | Existing Temporal/Python stack, identity, D60 | M13 |

## 2. Dependency graph

```mermaid
flowchart TB
  S4["Stage 4 planning review"] --> M1["M1 Verify existing local path and harness"]
  M1 --> M2["M2 Specify local authority, identity, domain boundaries"]
  M2 --> M3["M3 Bound local Project Management and export gap"]
  M2 --> M4["M4 D07 baseline harness"]
  M2 --> M5["M5 Shared domain package extraction"]
  M5 --> M6["M6 SQLite local authority after D49 evidence plan"]
  M4 --> M7["M7 Native engine prototype"]
  M5 --> M8["M8 Timeline semantics: sequences, linked A/V, durable undo"]
  M7 --> M8
  M6 --> M9["M9 Media lifecycle and managed copies"]
  M8 --> M10["M10 Edit / Cut / Deliver playback-render alignment"]
  M10 --> M11["M11 Color and Fairlight"]
  M10 --> M12["M12 Fusion after schema"]
  M3 --> M13["M13 AI Studio surface over existing generation"]
  M6 --> M14["M14 Optional sync and collaboration"]
  M7 --> M15["M15 Tauri after parity"]
  M10 --> M16["M16 Release gates, licensing, packaging"]
  M11 --> M16
  M12 --> M16
  M13 --> M16
```

## 3. Proposed sequence

| Order | Milestone | Why this order |
|---|---|---|
| 1 | M1 Verify existing local path | Dirty local-editing work already exists and is unverified. Expanding it first would plan on untested behaviour. |
| 2 | M2 Specifications | SQLite, domain package, identity, media layout, and engine ABI remain open. Implementation before specs would invent decisions. |
| 3 | M3 Local PM / D58 export gap | Smallest user-visible local completeness after verification and specs. |
| 4 | M4 Benchmarks | D07 before replacement or performance claims. |
| 5 | M5 Domain package | Prevent a third apply path before SQLite or dual local/cloud apply. |
| 6 | M6 SQLite authority | After specs, verification, and domain boundary. |
| 7 | M7 Engine prototype | After baselines and semantics; independent of Tauri. |
| 8 | M8 Timeline foundations | Sequences, linked A/V, undo across retained paths. |
| 9 | M9 Media lifecycle | Managed copies after layout spec and local authority. |
| 10 | M10–M12 Workspaces | Depend on timeline, media, and engine/render semantics. |
| 11 | M13 AI Studio | Surface over existing generation; lease independence is separate. |
| 12 | M14–M15 Sync and Tauri | After local authority and engine parity evidence. |
| 13 | M16 Release gates | D30/D62 and packaging last. |

## 4. Milestone specifications

Each milestone below is a proposal. None is authorised by this Stage 4 package. M1 later received separate owner authorisation for verification execution and was accepted as completed with qualifications. That later status does not authorise implementation. The owner later authorised M2 specification/planning only. The owner later accepted the M2 specification as written. That acceptance is not implementation authorisation. The owner later authorised M3 specification/planning only, accepted the M3 specification as written, and authorised bounded M3 implementation.

### M1 — Verify existing local path and harness

- **Objective:** Establish whether the pre-existing dirty/untracked local-editing work behaves as its source and tests claim.
- **User-visible outcome:** None required. This is evidence gathering.
- **Existing code to retain or modify:** Retain all current dirty/untracked local-editing files. Do not rewrite them in this milestone.
- **Required dependencies:** Owner authorisation to run verification. Desktop build may be required for Playwright.
- **Proposed bounded scope:** Identify a working desktop `node:test` invocation; run local unit tests; run UI local tests; run `local-projects.spec.ts` if the owner allows desktop build and, where required, services. Record cloud isolation with one existing cloud spec if services are allowed.
- **Explicit exclusions:** Feature work, SQLite, engine, refactors, committing the dirty tree.
- **Data compatibility and migration implications:** Read-only with respect to product design. Tests may write temporary user-data if the harness does so today.
- **Security and reliability implications:** Confirm main-process filesystem ownership and fail-closed corrupt-file behaviour from executed tests.
- **Required automated tests:** desktop local `node:test` files; UI local Vitest; `local-projects.spec.ts`.
- **Manual verification:** signed-out launch, create/open local project, restart persistence.
- **Performance/recovery criteria:** observe restart and interrupted-write recovery only if tests cover them. No numerical targets.
- **Acceptance criteria:** executed commands and results recorded; failures distinguished from environmental failures; dirty tree preserved.
- **Rollback or recovery considerations:** verification writes no product source.
- **Owner decisions needed:** authorise verification execution; decide whether current local work is retained as interim implementation. Both decisions were later recorded in the Owner Decision Register: M1 accepted as completed with qualifications; JSON retained as interim implementation, not permanent architecture.

### M2 — Specify local authority, identity, and domain boundaries

- **Objective:** Close planning gaps required before store or package implementation.
- **User-visible outcome:** None. Documentation/specification only.
- **Existing code to retain or modify:** Inspect only.
- **Required dependencies:** M1 evidence preferred.
- **Proposed bounded scope:** specify local identity, local permissions, JSON compatibility, proposed SQLite transaction boundaries, D52 package boundary, managed-media folder layout options, and current command inventory.
- **Explicit exclusions:** schema changes, SQLite introduction, package extraction, ADR rewrites.
- **Data compatibility and migration implications:** identify JSON local files as a future compatibility input. Do not migrate.
- **Security and reliability implications:** specify fail-closed rules and path ownership.
- **Required automated tests:** none required beyond existing inspection.
- **Manual verification:** owner review of specifications.
- **Performance/recovery criteria:** none. Do not invent D49 or D51 values.
- **Acceptance criteria:** specifications exist; open owner choices remain marked open; no invented values.
- **Rollback or recovery considerations:** documentation only.
- **Owner decisions needed:** approve specifications or return them for correction.

### M3 — Bound local Project Management and export gap

- **Objective:** After M1/M2, complete the smallest local PM/export gaps that D58 requires, if the owner retains the current local path.
- **User-visible outcome:** local create/edit/save already present in working tree; export without an account if authorised.
- **Existing code to retain or modify:** extend `LocalEditorScreen.tsx` and the existing local media/render path rather than inventing a second exporter. Retain cloud `DeliverPage.tsx`.
- **Required dependencies:** M1 pass or recorded defects; M2 identity/layout constraints.
- **Proposed bounded scope:** local export of the current local timeline; optional rename if specified; keep cloud Deliver isolated.
- **Explicit exclusions:** Fusion, Fairlight, SQLite, native engine, cloud lease changes. AGENTS.md still does not authorise export redesign beyond a later bounded D58 gap-fill.
- **Data compatibility and migration implications:** local JSON schema versioning if export metadata is added.
- **Security and reliability implications:** export paths stay in main; originals untouched.
- **Required automated tests:** local export unit/e2e; cloud Deliver regression.
- **Manual verification:** signed-out export to a chosen file.
- **Performance/recovery criteria:** export must not mutate referenced originals. No invented timing targets.
- **Acceptance criteria:** signed-out local export works; cloud journeys still work; no SQLite.
- **Rollback or recovery considerations:** revert the bounded local export change; local projects remain readable.
- **Owner decisions needed:** authorise this implementation milestone; confirm D58 export is in scope.

### M4 — D07 baseline harness

- **Objective:** Measure current playback/export before replacement claims.
- **User-visible outcome:** none required.
- **Existing code to retain or modify:** retain current HTML preview and FFmpeg export as the measured baseline.
- **Required dependencies:** measurement plan; no invented thresholds.
- **Proposed bounded scope:** harness and baseline report on available Windows hardware.
- **Explicit exclusions:** engine replacement, wgpu adoption, published D33 targets.
- **Data compatibility and migration implications:** none.
- **Security and reliability implications:** harness must not write over user media.
- **Required automated tests:** repeatable harness runs; no invented pass thresholds.
- **Manual verification:** inspect that measurements correspond to current preview/export paths.
- **Performance/recovery criteria:** record repeatability. Do not invent numbers.
- **Acceptance criteria:** repeatable measurements recorded; D33 numbers still derived later.
- **Rollback or recovery considerations:** remove harness artifacts if later authorised; no product behaviour change required.
- **Owner decisions needed:** authorise harness work; later accept derived targets.

### M5 — Shared domain package extraction

- **Objective:** One TypeScript apply path for editing rules, after D52 boundary approval.
- **User-visible outcome:** none required initially.
- **Existing code to retain or modify:** `packages/contracts`; NestJS commands; local journal apply logic. NestJS and Electron remain adapters.
- **Required dependencies:** M2 boundary specification.
- **Proposed bounded scope:** extract shared apply/validation/inverses; keep adapters.
- **Explicit exclusions:** SQLite, engine, UI rewrite.
- **Data compatibility and migration implications:** command payload compatibility with existing cloud and local journals.
- **Security and reliability implications:** adapters continue to enforce host and server checks.
- **Required automated tests:** local and cloud conformance tests for extracted commands.
- **Manual verification:** one cloud edit journey and one local edit journey after extraction.
- **Performance/recovery criteria:** no semantic drift in undo/inverses.
- **Acceptance criteria:** local and cloud conformance tests pass; no third apply implementation.
- **Rollback or recovery considerations:** keep adapters calling previous apply paths until conformance is proven.
- **Owner decisions needed:** authorise extraction; confirm package boundary.

### M6 — SQLite local authority

- **Objective:** Move local authority from JSON journal to SQLite + filesystem after D49 evidence planning.
- **User-visible outcome:** local projects open from the new store without dual write.
- **Existing code to retain or modify:** working-tree JSON stores become migration input if retained. Main-process filesystem ownership stays.
- **Required dependencies:** M2, M5, durability plan.
- **Proposed bounded scope:** local store replacement and staged filesystem protocol for local projects only.
- **Explicit exclusions:** cloud Postgres replacement, sync, Tauri.
- **Data compatibility and migration implications:** explicit JSON-to-SQLite migration with fail-closed cutover. Not authorised now.
- **Security and reliability implications:** corruption fail-closed; originals protected; no dual write with Postgres.
- **Required automated tests:** offline edit, crash recovery, corruption, migration of retained JSON projects.
- **Manual verification:** reopen local projects after restart; confirm cloud projects unchanged.
- **Performance/recovery criteria:** D49 evidence required before claiming durability. No invented WAL settings.
- **Acceptance criteria:** offline edit; recovery; corruption fail-closed; cloud projects unchanged.
- **Rollback or recovery considerations:** retain JSON source until migration is accepted; fail closed on partial cutover.
- **Owner decisions needed:** authorise SQLite milestone; approve migration rules.

### M7 — Native engine prototype

- **Objective:** Prove decode/seek/sync that is not CLI-only.
- **User-visible outcome:** prototype evidence, not a product playback rewrite.
- **Existing code to retain or modify:** retain `packages/media-local` CLI path as oracle.
- **Required dependencies:** M4 baselines; rendering-semantics spec; D08/D09/D31 evidence collection.
- **Proposed bounded scope:** bounded prototype of decode, seek, and A/V sync.
- **Explicit exclusions:** Tauri, SQLite, UI rewrite, CLI-only acceptance, unconditional wgpu.
- **Data compatibility and migration implications:** none for project stores.
- **Security and reliability implications:** engine process boundary remains a D08 validation item.
- **Required automated tests:** decode/seek/sync evidence tests; CLI comparison.
- **Manual verification:** inspect that prototype is not a CLI wrapper only.
- **Performance/recovery criteria:** compare against M4 baselines. No invented targets.
- **Acceptance criteria:** decode/seek/sync evidence collected; CLI-only rejected.
- **Rollback or recovery considerations:** prototype remains isolated from product playback until later authorised integration.
- **Owner decisions needed:** authorise prototype; later accept process-model evidence.

### M8 — Timeline semantics

- **Objective:** Multiple sequences, linked A/V default, durable undo on the retained editing paths.
- **User-visible outcome:** shared timeline behaviour begins to match D24/D35/D42.
- **Existing code to retain or modify:** cloud timeline commands; local timeline ops; `packages/contracts`.
- **Required dependencies:** M5; preferably M7 for genuine playback, though command-model work can start after M5.
- **Proposed bounded scope:** sequence model, linked-A/V default, durable undo across retained paths.
- **Explicit exclusions:** Fusion schema implementation before M12 spec.
- **Data compatibility and migration implications:** existing one-composition projects must remain readable.
- **Security and reliability implications:** undo remains revision-safe and fail-closed.
- **Required automated tests:** golden timeline cases; linked A/V; multi-step undo.
- **Manual verification:** add clip, undo, redo, and sequence switching if implemented.
- **Performance/recovery criteria:** undo remains durable across restart on the local path.
- **Acceptance criteria:** D24/D35/D42 behaviour specified and tested on authorised paths.
- **Rollback or recovery considerations:** retain previous command versions or explicit migration of stored compositions.
- **Owner decisions needed:** sequence-model and linked-A/V UX specification approval.

### M9 — Media lifecycle and managed copies

- **Objective:** Optional managed copy into the project folder; cache/proxy layout; master-preserving export.
- **User-visible outcome:** users can keep referenced media or opt into a managed copy.
- **Existing code to retain or modify:** `local-media.ts`, `local-media-binding.ts`, `proxy.ts`.
- **Required dependencies:** M2 layout spec; M6 preferred for local authority.
- **Proposed bounded scope:** managed-copy option, binding/cache layout, master-preserving export checks.
- **Explicit exclusions:** deleting referenced originals; proxy-ladder defaults before D61 measurement.
- **Data compatibility and migration implications:** existing referenced media remains valid.
- **Security and reliability implications:** copies stay under host ownership; originals untouched.
- **Required automated tests:** relink, missing media, managed copy, export uses master.
- **Manual verification:** import referenced media; optional copy; relink after move.
- **Performance/recovery criteria:** proxy generation remains non-destructive.
- **Acceptance criteria:** reference default retained; managed copy optional; originals preserved.
- **Rollback or recovery considerations:** do not delete source files on failed copy.
- **Owner decisions needed:** approve folder layout and packaging.

### M10 — Edit, Cut, and Deliver alignment

- **Objective:** Genuine Edit playback; Cut as assembly on the shared composition; Deliver using shared render semantics.
- **User-visible outcome:** Edit/Cut/Deliver stop depending on HTML preview as the product clock.
- **Existing code to retain or modify:** Edit workspace, Deliver page, later Cut page. Do not enable Cut merely by flipping `ready`.
- **Required dependencies:** M7/M8/M9 as needed.
- **Proposed bounded scope:** playback/render alignment for Edit, Cut, and Deliver.
- **Explicit exclusions:** enabling disabled tabs without workflows; Color/Fairlight/Fusion completeness.
- **Data compatibility and migration implications:** existing timelines remain playable or fail closed with a clear error.
- **Security and reliability implications:** export remains host-owned.
- **Required automated tests:** playback clock, Cut assembly, Deliver conformance.
- **Manual verification:** play a timeline; assemble in Cut; export from Deliver.
- **Performance/recovery criteria:** use M4/M7 evidence. No invented targets.
- **Acceptance criteria:** meaningful Edit/Cut/Deliver workflows exist; disabled-tab release story remains forbidden.
- **Rollback or recovery considerations:** keep CLI export oracle until conformance is accepted.
- **Owner decisions needed:** authorise workspace milestone.

### M11 — Color and Fairlight

- **Objective:** Deterministic Color preview/export alignment; audible Fairlight monitoring on the engine clock.
- **User-visible outcome:** Color and Fairlight become usable workspaces rather than shells or disabled tabs.
- **Existing code to retain or modify:** `ColorPage.tsx`; later Fairlight surface. Current Color shell is a starting point, not the target.
- **Required dependencies:** M7 and M10.
- **Proposed bounded scope:** bounded Color grade preview/export alignment and Fairlight monitoring.
- **Explicit exclusions:** full finishing-suite claims; invented loudness targets.
- **Data compatibility and migration implications:** existing color effect fields remain readable.
- **Security and reliability implications:** audio device access stays host-owned.
- **Required automated tests:** Color preview/export conformance; Fairlight playback/monitor tests.
- **Manual verification:** grade a clip; hear timeline audio on the engine clock.
- **Performance/recovery criteria:** measure against M4 baselines. No invented tolerances until D55.
- **Acceptance criteria:** meaningful Color and Fairlight workflows; preview/export alignment evidence.
- **Rollback or recovery considerations:** retain current Color shell until replacement is accepted.
- **Owner decisions needed:** authorise after engine evidence.

### M12 — Fusion

- **Objective:** D56 composite capabilities after schema/units/serialization specification.
- **User-visible outcome:** first-class composites with nesting and cycle detection.
- **Existing code to retain or modify:** no current Fusion model. Do not reuse the disabled Composite tab as proof of capability.
- **Required dependencies:** M2/M8/M10; D56 spec approval.
- **Proposed bounded scope:** D56 selected capabilities only.
- **Explicit exclusions:** node graphs, tracking, keying.
- **Data compatibility and migration implications:** new composite records need versioned serialization.
- **Security and reliability implications:** cycle detection fail-closed.
- **Required automated tests:** schema, nesting, cycle detection, render of a composite.
- **Manual verification:** create a composite, nest once, reject a cycle.
- **Performance/recovery criteria:** composite render evidence after engine exists.
- **Acceptance criteria:** specified Fusion workflows exist and are tested.
- **Rollback or recovery considerations:** projects without composites remain openable.
- **Owner decisions needed:** approve Fusion schema; authorise implementation.

### M13 — AI Studio surface

- **Objective:** Dedicated AI Studio over existing Temporal/Python generation.
- **User-visible outcome:** generation is available as a separate product surface.
- **Existing code to retain or modify:** retain NestJS/Temporal/Python generation and Agent Tools. Add a surface; do not rewrite the stack.
- **Required dependencies:** generation stack retained; D60 lease independence can be a bounded related change if authorised.
- **Proposed bounded scope:** AI Studio surface and, if authorised, D60 lease decoupling.
- **Explicit exclusions:** generation-stack rewrite; invented commercial allowances.
- **Data compatibility and migration implications:** existing generation records remain readable.
- **Security and reliability implications:** cloud authentication, entitlement, credits, and permissions still apply.
- **Required automated tests:** generation journey from AI Studio; existing generation regression.
- **Manual verification:** start a generation without treating Agent Tools as the only surface.
- **Performance/recovery criteria:** D59 failure cases remain in scope for later billing correctness, not invented here.
- **Acceptance criteria:** separate AI Studio workflow exists; generation stack retained.
- **Rollback or recovery considerations:** Agent Tools generation path remains until the new surface is accepted.
- **Owner decisions needed:** authorise surface work; confirm D60 timing.

### M14 — Optional sync and collaboration

- **Objective:** Optional sync with D27 conflict copies; D28 handoff after protocol specification.
- **User-visible outcome:** optional multi-device/cloud collaboration after local authority exists.
- **Existing code to retain or modify:** cloud lease remains a collaboration primitive. Local editing stays independent.
- **Required dependencies:** local authority established; D27/D28 specifications.
- **Proposed bounded scope:** optional sync and later handoff.
- **Explicit exclusions:** making local editing depend on cloud sync.
- **Data compatibility and migration implications:** conflict copies must preserve both versions.
- **Security and reliability implications:** no silent authority promotion on reconnect.
- **Required automated tests:** offline edit, resume, conflict copy.
- **Manual verification:** edit offline, reconnect, confirm local files remain.
- **Performance/recovery criteria:** resume after interruption without dual write.
- **Acceptance criteria:** optional sync works; local authority remains.
- **Rollback or recovery considerations:** disable sync without locking local projects.
- **Owner decisions needed:** authorise only after local authority milestone.

### M15 — Tauri after parity

- **Objective:** Host migration after Windows then macOS parity evidence.
- **User-visible outcome:** later host swap with equivalent journeys.
- **Existing code to retain or modify:** Electron remains until parity. React UI and PlatformAdapter stay.
- **Required dependencies:** engine, local store, PlatformAdapter parity, D57 properties.
- **Proposed bounded scope:** host migration only after measured parity.
- **Explicit exclusions:** engine ABI churn mid-migration.
- **Data compatibility and migration implications:** local projects and session storage must remain readable.
- **Security and reliability implications:** preserve sandbox, narrow IPC, and host-only tokens.
- **Required automated tests:** parity E2E on the new host.
- **Manual verification:** signed-out local journeys and signed-in cloud journeys.
- **Performance/recovery criteria:** measured feature and performance parity. No invented thresholds.
- **Acceptance criteria:** parity evidence accepted by the owner.
- **Rollback or recovery considerations:** keep Electron build until migration is accepted.
- **Owner decisions needed:** authorise migration only after parity evidence.

### M16 — Release gates, licensing, packaging

- **Objective:** D30 clearance, D62 workflow gates, signed packaging.
- **User-visible outcome:** stable public release only after required workflows exist.
- **Existing code to retain or modify:** unsigned electron-builder scaffold is not a release package.
- **Required dependencies:** meaningful workspace workflows; licensing evidence.
- **Proposed bounded scope:** licensing review, packaging, release-gate tests.
- **Explicit exclusions:** inventing commercial prices or quotas.
- **Data compatibility and migration implications:** installer must preserve existing local projects.
- **Security and reliability implications:** signed builds; D30 legal review.
- **Required automated tests:** D62 workflow suite; packaging smoke tests.
- **Manual verification:** install, open, edit, export, and recover.
- **Performance/recovery criteria:** use accepted D07/D33 evidence.
- **Acceptance criteria:** D30 and D62 gates recorded as met or explicitly deferred by the owner.
- **Rollback or recovery considerations:** previous installer remains available until replacement is accepted.
- **Owner decisions needed:** commercial distribution and release.

## 5. Proposed first implementation milestone

**M1 should come first.**

Reasons:

1. The working tree already contains local-editing implementation that HEAD and Stage 3 did not verify.
2. Stage 4 inspection found source for signed-out local create/edit/save, JSON journals, and tests, but executed none of those tests.
3. Later store, domain, and workspace work depends on knowing whether that existing path is sound.
4. Starting SQLite, the native engine, or workspace rebuilds first would skip both unverified existing work and open specifications.

M1 is not authorised by Stage 4 planning-package acceptance. The owner later authorised M1 verification execution separately. M1 was later accepted as completed with qualifications. That later status is recorded in the Owner Decision Register. The owner later authorised M2 specification/planning only. The owner later accepted the M2 specification as written. Open M2 decisions remain open. The owner later authorised M3 specification/planning only, accepted the M3 specification as written, and authorised bounded M3 implementation. M2 implementation, M4, and Stage 5 remain unauthorised.

## 6. Risks, assumptions, and owner decisions

### Risks

- Planning against dirty local-editing code that later fails its own tests.
- Treating JSON local journals as the accepted SQLite architecture.
- Dual apply paths drifting further before D52 extraction.
- Cloud lease/generation coupling remaining while local-first work proceeds.
- Desktop tests remaining unrunnable in CI.
- Windows Prisma DLL locks if later verification runs generate/build while API/worker are running.
- Premature Tauri, sync, or workspace work.
- Register Section 10 HEAD statuses being misread as working-tree verification.

### Assumptions

- Pre-existing dirty and untracked work remains owner work until an explicit later decision.
- Cloud product remains the current signed-in editing path until a later cutover milestone.
- FFmpeg remains a PATH dependency until packaging is authorised.
- No numerical performance, price, quota, or tolerance values are invented.
- Stage 4 planning was authorised and completed. The owner accepted this planning package as the approved basis for subsequent engineering planning. The owner later accepted M1 verification as completed with qualifications, and retained the existing JSON local-editing path as the interim implementation. The owner later authorised M2 specification/planning only. The owner later accepted the M2 specification as written. Open M2 decisions remain open. The owner later authorised M3 specification/planning only, accepted the M3 specification as written, and authorised bounded M3 implementation. M2 implementation, M4, and Stage 5 remain unauthorised.

### Owner decisions required before implementation

1. Stage 4 planning package accepted on 21 December 2026, subject to the recorded qualifications. That acceptance does not authorise implementation.
2. M1 verification execution was later authorised separately. The owner accepted M1 as completed with qualifications. Verification applies to the current working tree, not necessarily the checked-out Git commit.
3. The current JSON local-editing work is retained as the interim implementation. This is not approval of JSON as the permanent architecture. Its status remains subject to M2 specifications and validation.
4. Approve M2 specifications before store/package/engine implementation. M2 planning was later authorised separately. The owner later accepted the M2 specification as written. Open M2 decisions remain open. M2 is not authorised by M1 acceptance or interim JSON retention. Specification acceptance does not authorise implementation.
5. Authorise each later milestone separately with bounded scope. M3 planning, specification acceptance, and bounded M3 implementation were later authorised separately. No SQLite migration is authorised. M4 remains unauthorised.
6. Keep `VALIDATE`, `TRACEABILITY REQUIRED`, deferred, and commercial-deferral items open until their own evidence and decisions.

## 7. Verification methodology

Use [`.agents/skills/project-verification/SKILL.md`](../../.agents/skills/project-verification/SKILL.md).

### Stage 4 methodology used here

- Inspect source, manifests, CI, and Git state.
- Distinguish HEAD from dirty/untracked working tree.
- Identify tests and scripts without executing product tests or builds.
- Do not claim a capability from documentation alone.
- Do not run commands that could overwrite generated artifacts or interfere with running services.

### Later milestone rules

- Prefer the smallest harness that can fail.
- Do not treat unrun tests as passed.
- Desktop `node:test` files have no package `test` script; a working invocation must be established before claiming a pass.
- Playwright requires `pnpm --filter @acp/desktop build`.
- Cloud isolation requires at least one existing cloud regression when local editing changes.
- Do not stop unrelated processes.
- On Windows, Prisma generate/build can fail if API/worker lock the query-engine DLL.
- If a harness cannot start, report an environmental or harness failure. Do not rewrite product code merely to make a runner start.

### Evidence standard

A later milestone may claim a capability only with:

1. Source location.
2. Executed command or other reliable runtime evidence.
3. Distinction between HEAD, working tree, and accepted target.
4. Remaining gaps.

## 8. Related documents

- [`STAGE_4_REPOSITORY_INVENTORY.md`](STAGE_4_REPOSITORY_INVENTORY.md)
- [`STAGE_4_GAP_AND_VALIDATION.md`](STAGE_4_GAP_AND_VALIDATION.md)
