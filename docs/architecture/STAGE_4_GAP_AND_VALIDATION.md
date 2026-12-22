# Stage 4 gap, reconciliation, and validation register

**Repository:** `ai-creative-platform`  
**Branch:** `architecture/transition-dec-2026`  
**HEAD:** `647b391e65b57ac5c3b93c6f2e873641c57e2f89`  
**Document status:** Accepted Stage 4 planning reconciliation. Approved basis for subsequent engineering planning, subject to the Stage 4 qualifications in the Owner Decision Register. Documentation only. Not implementation authorisation.  
**Authority:** Register and accepted Stage 2 blueprint remain controlling. This file classifies current code against that direction. It does not change owner decisions. Stage 4 planning acceptance does not resolve `VALIDATE`, `TRACEABILITY REQUIRED`, or deferred items, and did not authorise M1 verification or Stage 5 implementation. The owner later accepted M1 verification as completed with qualifications, and retained the existing JSON local-editing path as the interim implementation. That later acceptance is recorded in the register. It does not make JSON the permanent architecture and does not authorise Stage 5 or SQLite migration. M2 was not authorised by that acceptance. The owner later authorised M2 specification/planning only. The owner later accepted the M2 specification as written. Open M2 decisions remain open. That acceptance is not implementation authorisation. The owner later authorised M3 specification/planning only, accepted the M3 specification as written, and authorised bounded M3 implementation.

Inventory evidence: [`STAGE_4_REPOSITORY_INVENTORY.md`](STAGE_4_REPOSITORY_INVENTORY.md).

## 1. Reconciliation rule

HEAD `647b391` and the dirty working tree are different evidence. Stage 3 findings remain HEAD findings. Working-tree local-editing files are existing work and are not marked Implemented for architecture targets. Register Section 10 still records HEAD implementation statuses.

Classification values: Retain · Extend · Refactor · Replace · Defer · Investigate further.

Accepted ADRs used: ADR-028 through ADR-040. Historical ADR-001 through ADR-027 remain current-product history.

## 2. Architecture-to-code gap matrix

| Component | Current evidence | Classification | Why |
|---|---|---|---|
| React + TypeScript UI | `packages/ui`, desktop renderer | Retain | Implemented foundation matching D01 direction. |
| Electron host security | sandbox, contextIsolation, trusted IPC, CSP, safeStorage | Retain | Matches current host strengths and ADR-032. Tauri is later. |
| Cloud NestJS / Temporal / Python | `apps/api`, `services/ai-worker` | Retain | Current control plane. Do not rewrite to start local work. |
| Cloud PostgreSQL edit authority | Prisma + command bus | Retain now; later Refactor | Current cloud product depends on it. Target local authority is later and must not dual-write (ADR-029). |
| Cloud lease gate | `ProjectScreen.tsx` `canEdit` requires held lease | Refactor later | Ordinary local editing must become lease-independent (ADR-030, D16 direction). Collaboration lease can remain. |
| Generation lease gate | `GenerateImage.requiresLease = true` | Refactor later | D60 approved: generation does not require the editing lease. |
| Cloud latest-only undo | `undo.commands.ts` | Replace later | Target is durable undo. Local working tree already has a JSON undo stack. |
| Cloud one composition | `Composition.projectId` unique | Extend later | D24 requires multiple sequences. |
| AddClip unpaired A/V | cloud `AddClipCommand`; local `applyAddClip` | Refactor later | D35 linked default is approved. |
| HTML preview / React clock | `DualViewers.tsx` | Replace later | Not genuine playback. Engine work comes after specs and baselines. |
| FFmpeg CLI media path | `packages/media-local` | Retain as oracle; later Replace for playback | Useful comparison path. Not the native engine (ADR-040). |
| Local media reference import | `local-media.ts` hash relink | Extend | D23 default is reference-in-place. Managed copy still missing (ADR-031). |
| Working-tree JSON local projects | `local-projects.ts`, `local-project-content.ts` | Investigate further | Existing uncommitted local path. Not SQLite. Not proven by tests in this Stage 4 pass. The owner later retained this JSON path as the interim implementation, subject to M2 specifications and validation. That retention is not approval of JSON as the permanent architecture. |
| SQLite local authority | absent | Defer implementation; Investigate specification | D14 selected; D49 unvalidated. Stage 4 does not start SQLite. |
| Shared TypeScript domain package | absent; apply logic split across NestJS and Electron main | Investigate further | D52 selected / `VALIDATE`. ADR-033 says boundaries unspecified. Dual apply paths already exist. |
| Desktop preload/IPC | narrow bridge | Retain and Extend carefully | Filesystem stays in main. New local methods already exist in dirty tree. |
| Seven workspaces | Media/Edit/Color/Deliver enabled; Cut/Composite/Audio disabled | Extend later | D62 not met. Disabled tabs are not a release story (ADR-040). |
| AI Studio | generation in Agent Tools | Extend later | Keep generation stack; add surface later (ADR-039). |
| Project Management | cloud list/create/archive; local list/create/open | Extend later | Packaging, recovery, migration absent. |
| Optional sync / collaboration handoff | absent | Defer | D36 later. D28 protocol unspecified. |
| Tauri host | absent | Defer | Parity evidence required first (ADR-032). |
| AWS production | local Compose only | Defer | Region unspecified. |
| Benchmarks | absent | Investigate further | D07 requires measurement before thresholds. |
| Local backups | checkpoint compaction only | Extend later | D51 cadence/retention unvalidated. |
| Account deletion / inactivity | endpoints/jobs absent | Defer implementation; specification open | Direction approved; workflow unspecified (ADR-034). |
| Commercial economics | seed allowances null | Defer | Remain deferred. Do not invent numbers. |

## 3. Focus areas

### Local-first authority and single-writer guarantees

Cloud projects currently have one PostgreSQL writer. Working-tree local projects have one JSON journal writer per local UUID, serialized in process. There is no D47 state machine and no cutover. Local and cloud projects are separate identities. Risk: later connecting them without a fail-closed authority model would create dual write.

### Electron main-process filesystem ownership

Product I/O is in main. This matches AGENTS.md. Renderer media uses `acplocal://`. Binding files still store absolute paths on disk inside main-owned JSON.

### Preload and IPC security

Bridge is narrow. Dirty preload re-validates local-project payloads. Runtime enforcement was not launched in this pass. Cloud local-media project IDs remain length-checked rather than UUID-checked.

### SQLite/filesystem consistency and durability

SQLite is absent. Working-tree JSON content writes use `writeSynced`. Manifest writes use temp/rename without `fsync`. This is not D49 evidence.

### Existing JSON manifests and journals

Working-tree local projects already have `project.json`, `content.json`, `journal.json`, and checkpoints. These are current local artifacts. They are not the accepted SQLite target. Any later SQLite work needs an explicit compatibility decision.

### Existing local editing functionality

Working tree supports signed-out create/open/import/timeline edit/undo/redo/checkpoint/relink in source. `LocalEditorScreen.tsx` has no Export, `exportLocal`, or Deliver control. Tests exist and were not run.

### Cloud/local authority separation

Signed-in users can open local projects without cloud editor chrome, according to unrun e2e source. Cloud edits still go through API + lease. No shared revision authority exists between a cloud project and a local UUID.

### Native engine and FFmpeg boundaries

CLI path is the current oracle. Native engine work is later and must not be claimed from the TypeScript `FfmpegMediaEngine` wrapper.

### Domain package boundaries

`packages/contracts` holds shared schemas. Apply/inverse logic is duplicated across NestJS commands and Electron local stores. D52 remains `VALIDATE`. ADR-033 does not invent the package boundary.

### Media identity and lifecycle

Local assets have hashes and device bindings. Bindings live outside the project folder. Managed copies are absent. Cloud assets have locality and quota flags.

### Backup and crash recovery

Local journal recovery fails closed on unsafe interruption. Checkpoint is compaction, not backup. Cloud `db:backup` dumps Postgres only.

### Future sync and collaboration

No sync protocol. Cloud lease is the only collaboration primitive. D27/D28/D36 remain later relative to local authority.

## 4. Outstanding validation and specification register

Stage 2 acceptance left these open. Stage 4 does not resolve them.

For each item: unresolved question, available evidence, safe investigation, options, owner approval, next evidence action.

### 4.1 Electron/Tauri parity

- **Unresolved question:** When is Tauri migration allowed?
- **Available evidence:** Electron host exists. Tauri tree absent. No parity measurements. ADR-032 records D02/D03.
- **Safe investigation:** define a parity checklist against current Electron journeys. Do not start Tauri.
- **Options / tradeoffs:** remain on Electron until Windows then macOS parity; migrating earlier would break the recorded constraint.
- **Owner approval:** required before any host migration milestone.
- **Next evidence action:** keep Electron; write parity criteria only after local/engine baselines exist.
- **Class:** technical validation + owner decision before migration.

### 4.2 SQLite durability and transaction semantics

- **Unresolved question:** Can SQLite WAL / `synchronous=FULL` plus staged filesystem ops meet crash/power-loss requirements?
- **Available evidence:** no SQLite. Working-tree JSON journal has staged recovery. D49 remains `VALIDATE`. Register says local transaction semantics must be specified before SQLite authority.
- **Safe investigation:** specify transaction boundaries and crash cases. A later isolated durability prototype would need separate authorisation.
- **Options / tradeoffs:** JSON journal as interim local store; SQLite after durability evidence; do not dual-write with Postgres.
- **Owner approval:** required before SQLite authority implementation.
- **Next evidence action:** specify local transaction semantics and JSON compatibility before any store replacement.
- **Class:** specification + validation. Not resolved.

### 4.3 TypeScript domain package boundaries

- **Unresolved question:** What belongs in the canonical domain package versus NestJS and Electron adapters?
- **Available evidence:** shared Zod contracts exist. Apply logic is duplicated. ADR-033 leaves boundaries unspecified.
- **Safe investigation:** inventory current command catalogues and inverses. No package extraction in Stage 4.
- **Options / tradeoffs:** extract shared apply package first; keep adapters temporarily; avoid a third apply implementation.
- **Owner approval:** required before extraction that changes runtime paths.
- **Next evidence action:** produce a boundary specification from current command lists.
- **Class:** specification. D52 remains `VALIDATE`.

### 4.4 Rust/FFmpeg native engine interfaces

- **Unresolved question:** What host/engine ABI, process model, and FFmpeg library boundary should be prototyped?
- **Available evidence:** CLI wrapper only. D08/D09/D22/D31 remain `VALIDATE`. ADR-040 records Rust/FFmpeg direction.
- **Safe investigation:** capture current preview/export behaviour as golden cases. Do not start the Rust engine in Stage 4.
- **Options / tradeoffs:** separate process preferred; in-process only with evidence; CLI encode only if conforming.
- **Owner approval:** required before engine implementation.
- **Next evidence action:** D07 baseline and rendering-semantics specification before prototype claims.
- **Class:** validation.

### 4.5 Cloud projection and local/cloud authority boundaries

- **Unresolved question:** What cloud metadata remains after local cutover, and which commands are rejected?
- **Available evidence:** blueprint says projections unspecified. No cutover code. ADR-029 records later local authority.
- **Safe investigation:** list current Postgres project fields and command set.
- **Options / tradeoffs:** metadata/read-only projection; no silent reconnect promotion.
- **Owner approval:** required before migration/cutover implementation.
- **Next evidence action:** specification only.
- **Class:** specification. D47/D48 approved; details open.

### 4.6 Fusion and D26 schema, units, serialization

- **Unresolved question:** What schema, units, and serialization implement selected D56 capabilities?
- **Available evidence:** Composite tab disabled. No composite model. D26 numbered approval remains `TRACEABILITY REQUIRED`. D56 remains `VALIDATE`.
- **Safe investigation:** draft schema options against D56 capabilities. Do not implement Fusion.
- **Options / tradeoffs:** first-class composites, one nesting level, cycle detection.
- **Owner approval:** required before Fusion implementation freeze.
- **Next evidence action:** specification after domain/timeline foundations.
- **Class:** specification. D56 remains `VALIDATE`.

### 4.7 Local identity, permissions, and handoff protocols

- **Unresolved question:** How is a local-only project identified and authorised, and how does collaboration handoff work later?
- **Available evidence:** local UUID with no owner. Cloud ownership is user XOR org. D17 numbered approval `TRACEABILITY REQUIRED`. D58 local identity specification outstanding. D28 handoff unspecified.
- **Safe investigation:** document current local and cloud identity paths.
- **Options / tradeoffs:** local projects remain device-local until sync; cloud permissions stay server-side.
- **Owner approval:** required before permission-model or handoff implementation.
- **Next evidence action:** local identity/permission specification before expanding local PM.
- **Class:** specification.

### 4.8 Managed-copy packaging and project folder layout

- **Unresolved question:** Where do managed copies, bindings, journals, and caches live?
- **Available evidence:** current local project folder holds JSON only. Bindings live in `userData/local-media/`. Reference import exists.
- **Safe investigation:** compare current layout with the approved managed-media policy.
- **Options / tradeoffs:** keep reference default; add optional managed copy later.
- **Owner approval:** required before layout freeze if it changes product behaviour.
- **Next evidence action:** layout specification. Do not invent packaging.
- **Class:** specification.

### 4.9 Backup cadence and retention

- **Unresolved question:** What backup cadence and retention values apply?
- **Available evidence:** D51 approved / `VALIDATE`. Current local checkpoint is not backup. Cloud dump script exists.
- **Safe investigation:** list current recovery artifacts. Do not invent cadence.
- **Options / tradeoffs:** hybrid backups, user-chosen location, validate before restore.
- **Owner approval:** required for cadence/retention values.
- **Next evidence action:** keep values unspecified until owner/validation.
- **Class:** validation + product parameters.

### 4.10 Numerical tolerances and AWS region

- **Unresolved question:** What preview/export tolerances and production region apply?
- **Available evidence:** D55 tolerances unset. AWS-first direction selected; region unspecified. No production AWS deployment found.
- **Safe investigation:** no invented numbers or region.
- **Options / tradeoffs:** measure tolerances later; region remains an owner/ops decision.
- **Owner approval:** required.
- **Next evidence action:** leave unspecified.
- **Class:** validation / owner decision. Deferred rollout.

### 4.11 D07 performance benchmarks

- **Unresolved question:** What current playback/export measurements exist, and what later targets follow from them?
- **Available evidence:** no harness. HTML preview and CLI export exist.
- **Safe investigation:** design the harness. Do not publish thresholds.
- **Options / tradeoffs:** measure first; do not invent D33 numbers.
- **Owner approval:** required before publishing targets.
- **Next evidence action:** later authorised baseline harness after owner review of this package.
- **Class:** validation.

### 4.12 D32 project encryption

- **Unresolved question:** Should local projects be encrypted, and what threat model applies?
- **Available evidence:** local JSON files are plaintext. Refresh tokens use safeStorage. D32 remains `VALIDATE`.
- **Safe investigation:** document current at-rest exposure. Do not implement encryption.
- **Options / tradeoffs:** encryption vs plaintext; portability and recovery costs.
- **Owner approval:** required after validation.
- **Next evidence action:** threat-model specification.
- **Class:** validation.

### 4.13 D33 published performance targets

- **Unresolved question:** What published targets follow D07 measurements?
- **Available evidence:** no measurements.
- **Safe investigation:** none until D07 exists.
- **Options / tradeoffs:** derive later; do not invent numbers.
- **Owner approval:** required.
- **Next evidence action:** wait for D07 evidence.
- **Class:** validation.

### 4.14 D59 generation reconciliation

- **Unresolved question:** Does current generation billing fail closed across missing registration, duplicate charge, reservation expiry, and orphans?
- **Available evidence:** dedicated reconciler absent. In-path idempotency exists. Stage 1/3 left billing paths only partially audited.
- **Safe investigation:** source-trace generation/billing commands and Temporal activities. Do not change billing code in Stage 4.
- **Options / tradeoffs:** keep in-path idempotency; add dedicated reconciler later.
- **Owner approval:** required before claiming billing correctness.
- **Next evidence action:** authorised later source-and-test investigation of billing failure cases.
- **Class:** validation.

### 4.15 D61 proxy ladder

- **Unresolved question:** What proxy tiers, defaults, and switching rules apply?
- **Available evidence:** single 960 proxy. Playback uses master URLs.
- **Safe investigation:** record current proxy behaviour. Do not invent ladder defaults.
- **Options / tradeoffs:** one proxy vs measured ladder; master-preserving export required.
- **Owner approval:** required before published defaults.
- **Next evidence action:** playback benchmarks after D07.
- **Class:** validation.

### 4.16 Remaining still-open register items

These remain open and are not resolved by Stage 4:

- `TRACEABILITY REQUIRED` for D01–D06, D10–D21, D25–D26, D34, D36–D45.
- D43/D44 historical deferral. They are not rejected.
- Non-generation limits, deletion workflow, inactivity parameters.
- D23/D24/D27/D28/D29/D35/D47/D48/D50/D51/D53/D54/D57/D58/D60/D62 specification or tests.
- Commercial economics remain deferred.

Original numbered approval is not invented here.

## 5. Facts, recommendations, product decisions, owner decisions

**Technical facts:** recorded in the inventory and this matrix.

**Engineering recommendations:** verify existing local-editing work before expanding it; specify domain and local-authority boundaries before SQLite or engine work; keep cloud workflows isolated; do not start Tauri, sync, or workspace rebuilds first.

**Product decisions already recorded:** seven workspaces, AI Studio, local-first editing, deferred commercial numbers. Stage 4 does not reopen them.

**Owner decisions still required:** later M4/SQLite/engine/workspace authorisations; unresolved specification values listed above. The M2 specification was later accepted as written. The owner later retained the dirty JSON local path as the interim implementation. That decision is recorded in the Owner Decision Register. JSON is not the permanent architecture. M2 was not authorised by that retention. The owner later authorised M2 specification/planning only. The owner later accepted the M2 specification as written. Open M2 decisions remain open. The owner later authorised M3 specification/planning only, accepted the M3 specification as written, and authorised bounded M3 implementation. Later milestones still require separate owner authorisation.

## 6. Related documents

- [`STAGE_4_REPOSITORY_INVENTORY.md`](STAGE_4_REPOSITORY_INVENTORY.md)
- [`STAGE_4_IMPLEMENTATION_ROADMAP.md`](STAGE_4_IMPLEMENTATION_ROADMAP.md)
