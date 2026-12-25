# Stage 4 repository implementation inventory

**Repository:** `ai-creative-platform`  
**Branch:** `architecture/transition-dec-2026`  
**HEAD:** `647b391e65b57ac5c3b93c6f2e873641c57e2f89`  
**Inspection date:** 21 December 2026  
**Document status:** Accepted Stage 4 planning inventory. Approved basis for subsequent engineering planning, subject to the Stage 4 qualifications in the Owner Decision Register. Documentation only. Not implementation authorisation.  
**Authority:** [`OWNER_DECISION_REGISTER.md`](OWNER_DECISION_REGISTER.md) controls decision status. [`TARGET_ARCHITECTURE_BLUEPRINT.md`](TARGET_ARCHITECTURE_BLUEPRINT.md) is accepted Stage 2 architectural direction, subject to recorded qualifications. This inventory does not override either document. Stage 4 planning acceptance did not authorise M1 verification or Stage 5 implementation. The owner later accepted M1 verification as completed with qualifications, and retained the existing JSON local-editing path as the interim implementation. The owner later authorised M2 specification/planning only. The owner later accepted the M2 specification as written. The owner later authorised M3 specification/planning only, accepted the M3 specification as written, and authorised bounded M3 implementation. Stage 4 source-inspected findings remain distinct from later M1/M3 runtime evidence. This inventory is not itself that later verification record.

This inventory records **working-tree source** inspected on 21 December 2026. It is not a runtime proof. Product tests and builds were not executed in this Stage 4 pass. Later M1 verification is recorded in the Owner Decision Register Section 11.

Two implementation layers must stay distinct:

- **HEAD `647b391`:** Stage 3 current-state baseline. `git show HEAD:packages/ui/src/App.tsx` contains `if (state.status === 'signedOut') return <AuthScreen notice={state.notice} />;`. Local project stores are absent from HEAD.
- **Dirty / untracked working tree:** later local-editing files exist on disk. Their behaviour was source-inspected in this Stage 4 pass. Later M1 verification applied to that working tree and is recorded in the Owner Decision Register with qualifications. Register Section 10 still records HEAD implementation statuses, including D58 absent.

Companion documents: [`STAGE_4_GAP_AND_VALIDATION.md`](STAGE_4_GAP_AND_VALIDATION.md), [`STAGE_4_IMPLEMENTATION_ROADMAP.md`](STAGE_4_IMPLEMENTATION_ROADMAP.md).

## 1. Baseline

| Check | Result |
|---|---|
| Branch | `architecture/transition-dec-2026` |
| HEAD | `647b391e65b57ac5c3b93c6f2e873641c57e2f89` |
| Expected HEAD | Matches the Stage 4 reference. |
| Staged | none |
| Dirty tracked files | 18 tracked files modified. Preserved. `git diff --stat` reports 17 files with content changes. |
| `apps/api/src/projects/projects.module.ts` | Status-modified; `git diff -- apps/api/src/projects/projects.module.ts` produced no content. |
| Untracked local-editing files | Present. Preserved. Not treated as disposable. |
| SQLite in product code | Absent. Grep of `*.ts`, `*.js`, `*.json`, `*.prisma`, `*.yml`, `*.yaml` found no `sqlite`, `better-sqlite`, or `sql.js`. |
| Tauri / wgpu / GStreamer / OpenTelemetry | Absent from product TypeScript/JSON manifests. |
| Rust crates | Absent. |

Dirty tracked application files preserved:

- `apps/desktop/e2e/support.ts`, `apps/desktop/e2e/workspace.spec.ts`
- `apps/desktop/src/main/local-media.ts`, `main.ts`, `preload.ts`, `renderer/main.tsx`, `shared/bridge.ts`
- `packages/ui/src/App.tsx`, `index.ts`, `platform.ts`, `queryKeys.ts`, `styles.css`
- `packages/ui/src/screens/AuthScreen.tsx`, `ProjectsScreen.tsx`, `project/editor/DualViewers.tsx`, `TimelinePanel.tsx`
- `docs/ARCHITECTURE_DECISIONS.md`

Git warned that `apps/desktop/src/main/local-media.ts` and `packages/ui/src/screens/project/editor/TimelinePanel.tsx` will have CRLF replaced by LF the next time Git touches them. Stage 4 did not touch those files.

## 2. Inventory method

Evidence used:

- Working-tree source files and package manifests.
- Prisma schema, seed, CI workflow, and local Compose file.
- Existing tests and scripts identified by path. None were executed in this pass.
- Stage 3 audit and register Section 10 for HEAD facts, used only as prior inspection evidence.
- `git show HEAD:packages/ui/src/App.tsx` to distinguish HEAD signed-out routing from the working tree.

Confidence labels:

| Label | Meaning |
|---|---|
| Verified | Directly established from current source in this pass. |
| Partially verified | Source evidence exists; runtime, packaging, or some edge path was not executed. |
| Unverified | Claim not established by this pass. |
| Absent | Searched and not found in product code. |

## 3. Area inventory

### 3.1 Electron main process and preload

| Field | Finding |
|---|---|
| Location | `apps/desktop/src/main/main.ts`, `session-store.ts`, `crash-log.ts`, `downloads.ts`; `apps/desktop/src/preload/preload.ts`; `apps/desktop/src/shared/bridge.ts`, `local-project-view.ts`, `local-content-view.ts` |
| Current behaviour | `app.enableSandbox()`. BrowserWindow uses `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`. `assertTrustedSender` requires the main-window frame and renderer origin. CSP is applied. Refresh token stays in main process; disk write occurs only if `safeStorage` encryption is available (`session-store.ts`). Preload throws if desktop config is missing. Bridge has no `readFile` or `writeFile`. Working-tree `main.ts` creates `LocalProjectStore(join(userData, 'Projects'))` and `LocalProjectContentStore`. Cloud local-media IPC still uses `assertProjectId` with length `>= 8`. Local-project IPC uses UUID v4 validation. |
| Working-tree delta | Dirty `main.ts`, `preload.ts`, and `bridge.ts` add local-project IPC. HEAD host has local media, not local project stores. |
| Verification | Source inspected. `@acp/desktop` has no unit-test script. Playwright specs exist and were not run. |
| Architecture target | Electron remains until measured Tauri parity (D02/D03). Main process owns local filesystem operations. D57 host-only refresh tokens. |
| Gap | HEAD host is not a local project authority. Working tree adds JSON local projects. Runtime security enforcement unverified. |
| Confidence | Verified from source for implemented controls. Runtime unverified. |
| Dependencies / risks | Dirty host wiring must stay isolated from cloud workflows. Save/export IPC still returns user-chosen absolute paths. |

### 3.2 Renderer and React application

| Field | Finding |
|---|---|
| Location | `apps/desktop/src/renderer/main.tsx`; `packages/ui/src/App.tsx`; `packages/ui/src/platform.ts`; `packages/ui/src/screens/LocalProjectsScreen.tsx`, `LocalEditorScreen.tsx`, `LocalTimelinePanel.tsx` |
| Current behaviour | Renderer mounts `@acp/ui`. HEAD signed-out route is `AuthScreen` only. Working-tree `App.tsx` routes signed-out desktop users with `localProjectsAvailable(platform)` to `LocalProjectsScreen` / `LocalEditorScreen`. Signed-in users can also open local projects. `LocalProjectScreen.tsx` is untracked and is not imported by `App.tsx`. |
| Verification | Source inspected. `workspace.spec.ts` is dirty. Untracked `local-projects.spec.ts` exists and describes signed-out create/list/restart. Neither was run. |
| Architecture target | React + TypeScript UI (D01). Account-independent local create/edit/save/export (D58). |
| Gap | Working-tree signed-out local launch exists in source. HEAD does not. Local editor has no export control. |
| Confidence | Verified from source. Runtime launch unverified. |
| Dependencies / risks | Cloud editor path must remain reachable after local-first changes. |

### 3.3 Local project management and persistence

| Field | Finding |
|---|---|
| Location | Untracked `apps/desktop/src/main/local-projects.ts`, `local-project-content.ts`; UI `LocalProjectsScreen.tsx`, `LocalEditorScreen.tsx` |
| Current behaviour | Local projects live under Electron `userData/Projects/<uuid>/`. Manifest is `project.json` schemaVersion 1 with `projectId`, `name`, `createdAt`, `updatedAt`. Local UUID identity has no owner user or organisation. Create/list/open exist. `LocalProjectStore.updateName` exists in the store, but local-project rename, delete, archive, duplicate, and packaging IPC/UI were not found. Corrupt manifests fail closed. Manifest writes use temp file plus rename and do not call `fsync`. |
| Verification | Untracked `local-projects.test.ts` asserts create/list/reopen/corrupt-fail-closed. Not run. |
| Architecture target | Project Management surface (ADR-039, D62). Local identity independent of cloud identity. |
| Gap | Local PM is partial. Cloud `ProjectsScreen.tsx` remains list/create/archive. No D47 authority-state machine. No cloud-to-local cutover. |
| Confidence | Verified from source for working-tree files. Runtime unverified. HEAD: local project store absent. |
| Dependencies / risks | Dirty local stores are existing work. Later milestones must not discard them without owner decision. |

### 3.4 SQLite usage or absence

| Field | Finding |
|---|---|
| Location | Product search found no SQLite usage. Prisma datasource is PostgreSQL (`apps/api/prisma/schema.prisma`). |
| Current behaviour | Local working-tree persistence is JSON files plus JSON journal/checkpoint. |
| Verification | Grep of product TypeScript/JSON/Prisma/YAML found no SQLite. |
| Architecture target | SQLite + filesystem eventual local editing store (D14). D49 WAL / `synchronous=FULL` remains `VALIDATE`. |
| Gap | Target local authority is not implemented. Current local path, where present, is JSON. |
| Confidence | Absent. |
| Dependencies / risks | SQLite introduction is a later authorised migration, not a Stage 4 action. JSON local files would become a compatibility input if retained. |

### 3.5 Filesystem access and IPC security

| Field | Finding |
|---|---|
| Location | Main-process stores; preload parsers `local-project-view.ts`, `local-content-view.ts`; `local-media.ts` |
| Current behaviour | Product filesystem I/O is in Electron main. Renderer does not import `node:fs`. Media preview uses `acplocal://`. Public media views omit `absolutePath`. Binding JSON is stored at `userData/local-media/<projectId>.json` and contains absolute paths. Cache lives under `userData/local-media-cache`. Local project IDs are UUID-validated. Cloud local-media IPC uses length-only project IDs (`>= 8`). |
| Verification | Source inspected. Untracked e2e asserts bridge has no `readFile`/`writeFile`/`require`. Not run. |
| Architecture target | Trusted IPC; absolute paths stay in the host (D57). |
| Gap | Cloud local-media ID checks are weaker than local-project UUID checks. Frame-cache fallback containment is only partially verified. |
| Confidence | Verified from source for ownership. Some path-safety details partially verified. |
| Dependencies / risks | AGENTS.md requires Electron main to own local filesystem operations. |

### 3.6 Local editing command/journal architecture

| Field | Finding |
|---|---|
| Location | Untracked `local-project-content.ts`, `local-timeline-ops.ts` |
| Current behaviour | Working-tree local edits use a JSON journal with `staged`/`committed` operations, inverses, undo/redo stacks, and checkpoint compaction. Commit writes journal staged, writes content, then marks committed, with rollback on failure. Same-project writes are serialized through `projectQueues`. Recovery marks a staged op committed if content already has that revision, reapplies if base revision matches, otherwise fails closed and leaves files unchanged. Content writes use `writeSynced`. History retention is `retain-all-committed-operations`. This is not the NestJS command bus and not a shared D52 domain package. |
| Verification | Untracked `local-project-content.test.ts`, `local-project-ipc.test.ts`, `local-content-ipc.test.ts` exist. Not run. |
| Architecture target | Versioned commands; durable journal; later SQLite authority; one TypeScript domain package (D52 `VALIDATE`). |
| Gap | Local apply logic lives in Electron main. Cloud apply logic lives in NestJS command classes. Two apply paths already exist. |
| Confidence | Verified from working-tree source. Runtime unverified. HEAD: local journal absent. |
| Dependencies / risks | Extending the JSON journal further without a D52 boundary decision increases later extraction cost. |

### 3.7 Timeline, tracks, linked media, undo/redo, recovery

| Field | Finding |
|---|---|
| Location | Cloud: `apps/api/src/commands/definitions/timeline.commands.ts`, `undo.commands.ts`; `ProjectScreen.tsx`; `TimelinePanel.tsx`. Local working tree: `LocalTimelinePanel.tsx`, `localTimelineMath.ts`, local journal. |
| Current behaviour | Cloud editor supports multi-track add/move/trim/split/remove, latest-only undo (`Only the latest project operation can be undone safely`), and lease-gated edits. One composition per cloud project (`Composition.projectId` unique). Cloud `AddClipCommand.apply` creates one clip and does not auto-link embedded audio. Working-tree local editor supports tracks, explicit `LinkClips`/`UnlinkClips`/`RepairLinks`, multi-step persistent undo/redo, and checkpoint. Local `applyAddClip` sets `linkedClipId: null`. Cloud preview is HTML video muted with `requestAnimationFrame`. |
| Verification | Source inspected. Cloud integration specs exist. Local tests exist. None run in this pass. |
| Architecture target | Multiple sequences (D24). Linked A/V default (D35). Durable undo (D42). Genuine playback clock (D09). |
| Gap | D24 absent. D35 contrary on both paths. Cloud undo latest-only. Local undo is JSON-journal, not SQLite. Playback engine absent. |
| Confidence | Verified from source. |
| Dependencies / risks | Cloud and local timelines already diverge. Shared contracts exist in `packages/contracts`. |

### 3.8 Media import, references, proxies, caches, asset lifecycle

| Field | Finding |
|---|---|
| Location | `apps/desktop/src/main/local-media.ts`; untracked `local-media-binding.ts`; `packages/media-local/src/proxy.ts`; `apps/api/src/assets/storage.service.ts`; `local-asset.commands.ts` |
| Current behaviour | Desktop import references media in place. Binding JSON is under `userData/local-media/`, not inside the local project folder. Hash-verified relink exists; working tree adds binding inspection and confirmation. One 960-long-edge proxy is generated (`proxy.ts` default `maxEdge ?? 960`). Timeline preview uses master `acplocal://` URLs. Cloud generated/uploaded bytes use S3-compatible storage. Local-only cloud assets have null object keys. |
| Verification | Source inspected. Untracked `local-media-binding.test.ts` exists and likely needs FFmpeg. Not run. |
| Architecture target | Hybrid import, reference default, optional managed copy into the project folder (D23). Proxy ladder D61 `VALIDATE`. |
| Gap | Managed project-folder copy absent. Proxy ladder absent. Media bindings are outside `Projects/<uuid>/`. |
| Confidence | Verified from source. |
| Dependencies / risks | Managed-copy packaging and project-folder layout remain unspecified. Originals must not be deleted. |

### 3.9 FFmpeg and native processing

| Field | Finding |
|---|---|
| Location | `packages/media-local/src/ffmpeg.ts`, `native-engine.ts`, `compile-composition.ts`, `probe.ts`, `index-media.ts`; `packages/mobile-adapters` |
| Current behaviour | `runFfmpeg` calls `ffmpeg` on PATH and throws if missing. `FfmpegMediaEngine` is a TypeScript façade over CLI encode/probe, not a Rust engine. Deliver render compiles via `filter_complex`. `packages/mobile-adapters` is a contract-stub package. No decode/seek/compositor process. |
| Verification | Source inspected. `@acp/media-local` Vitest files exist. Not run. CI does not install FFmpeg. |
| Architecture target | Rust orchestrator; FFmpeg libraries for decode; CLI encode only if conforming (D22). CLI-only playback fails acceptance. |
| Gap | Native engine absent. Current path is CLI. |
| Confidence | Verified from source. |
| Dependencies / risks | D08 process model, D09 clock, D30 licensing, and D31 GPU remain `VALIDATE`. |

### 3.10 Python services

| Field | Finding |
|---|---|
| Location | `services/ai-worker` |
| Current behaviour | Temporal Python worker. Activities: `interpret_brief`, `generate_image`. Provider registry includes mock and OpenAI adapters. Live OpenAI calls were not made. |
| Verification | `pnpm test:ai-worker` exists. CI Python job runs pytest. Not run in this pass. |
| Architecture target | Retain Python AI/ML boundary. |
| Gap | Live provider quality unverified. No transcription/video-generation activity found. |
| Confidence | Verified from source for wiring. Live calls unverified. |
| Dependencies / risks | D41: do not assume consumer subscriptions include API access. |

### 3.11 NestJS API and PostgreSQL

| Field | Finding |
|---|---|
| Location | `apps/api`; `apps/api/prisma/schema.prisma` |
| Current behaviour | NestJS modular monolith. PostgreSQL is the live cloud edit store. Command bus locks the project row with `FOR UPDATE`, applies the command, increments revision, and appends `ProjectOperation`. |
| Verification | API Jest unit tests and integration specs exist. CI runs them. Not run in this pass. |
| Architecture target | Retain NestJS. PostgreSQL remains cloud accounts/billing/metadata authority. Local editing authority later moves off PostgreSQL. |
| Gap | PostgreSQL currently also holds cloud timeline authority. |
| Confidence | Verified from source. |
| Dependencies / risks | No dual-write. Cloud workflows must stay isolated. |

### 3.12 Temporal workflows and workers

| Field | Finding |
|---|---|
| Location | `apps/api/src/worker.ts`; `apps/api/src/temporal/workflows/interpret-brief.workflow.ts`; `generate-image.workflow.ts`; `outbox-dispatcher.service.ts`; `services/ai-worker` |
| Current behaviour | Workflows: `interpretBriefWorkflow`, `generateImageWorkflow`. Outbox dispatcher is present. |
| Verification | `workflows.int-spec.ts` exists. CI starts a Temporal dev server. Not run here. |
| Architecture target | Retain Temporal for durable cloud AI workflows. Do not use Temporal for playback or local undo. |
| Gap | None for current generation wiring. Dedicated generation reconciler absent (`reconcile` search in `apps/api/src` found no match). |
| Confidence | Verified from source. |
| Dependencies / risks | Local Compose Temporal is development infrastructure only. |

### 3.13 Authentication and cloud identity

| Field | Finding |
|---|---|
| Location | `apps/api/src/identity/auth.service.ts`; `apps/desktop/src/main/session-store.ts`; `packages/ui/src/session.tsx` |
| Current behaviour | Email/password, Argon2id, JWT access token, rotating refresh tokens with reuse detection. Desktop stores refresh token in main process. Server resolves permissions. `User.deletedAt` blocks login. No account-deletion or recovery endpoint found in `apps/api/src`. |
| Verification | `auth.int-spec.ts` exists. Not run. |
| Architecture target | D57 host-only refresh tokens; local editing independent of cloud authentication. |
| Gap | HEAD signed-out users cannot edit. Working-tree local IPC is not session-gated. Cloud auth remains required for cloud features. |
| Confidence | Verified from source. |
| Dependencies / risks | Local identity schema remains unspecified. |

### 3.14 Cloud project and editing workflows

| Field | Finding |
|---|---|
| Location | `ProjectScreen.tsx`; `useEditLease.ts`; `command-bus.service.ts`; `leases.service.ts` |
| Current behaviour | Ordinary cloud edits require a held lease. `LEASE_TTL_MS = 90_000`. `canEdit` requires `lease.status === 'held'`. Generation also requires the lease (`GenerateImageCommand.requiresLease = true`; `canGenerate` requires held lease). USER commands that set `requiresLease = true` are checked in the command bus. |
| Verification | Source inspected. `workspace.spec.ts` covers lease UI. Not run. |
| Architecture target | Ordinary local editing independent of collaboration lease. D60: generation does not require the editing lease. |
| Gap | Current cloud product still lease-gates ordinary edit and generation. |
| Confidence | Verified from source. |
| Dependencies / risks | Lease remains a future collaboration primitive. Removing ordinary-edit lease gating is a later authorised change. |

### 3.15 Storage, quotas, and asset ownership

| Field | Finding |
|---|---|
| Location | `storage.service.ts`; Prisma `Asset.countsTowardQuota`; `apps/api/src/seed.ts`; `billing.service.ts` |
| Current behaviour | Object keys are tenant/project scoped. `countsTowardQuota` is stored. Plan storage quota summation was not found. Media-index private-alpha quotas are enforced in `local-asset.commands.ts`. Seed creates `free`, `creator`, `professional`, and `studio`. `monthlyAllowanceCredits` is nullable and commented as not yet decided. |
| Verification | Source inspected. |
| Architecture target | Quota policy approved; exact plan quotas deferred. Managed media in project folder; caches in application storage. |
| Gap | Quota policy not implemented as approved policy. Commercial numbers remain deferred. |
| Confidence | Verified from source. |
| Dependencies / risks | Do not invent prices, allowances, or quotas. |

### 3.16 AI / model-provider integrations

| Field | Finding |
|---|---|
| Location | `apps/api/src/models/model-registry.service.ts`; `services/ai-worker`; `packages/ui/src/screens/project/editor/AgentTab.tsx` |
| Current behaviour | Model registry with mock and OpenAI adapters. Generation tools live in the Edit agent Tools tab, labelled `AI Studio tools`. No separate AI Studio route. |
| Verification | `model-registry.service.spec.ts` exists. Not run. Live OpenAI call not made. |
| Architecture target | Keep generation stack. Add separate AI Studio. Equal AI and editing pillars. |
| Gap | AI Studio surface absent. D59 dedicated reconciler absent; in-path idempotency exists. |
| Confidence | Verified from source for wiring. Live provider unverified. |
| Dependencies / risks | Do not rebuild Temporal/Python generation to add a surface. |

### 3.17 Testing, CI, builds, packaging, and deployment

| Field | Finding |
|---|---|
| Location | `.github/workflows/ci.yml`; root `package.json`; `apps/desktop/package.json`; `apps/desktop/playwright.config.ts`; `apps/desktop/electron-builder.yml` |
| Current behaviour | CI: lint, typecheck, unit test, Prisma deploy, Temporal integration, build; Python ruff/pytest. CI does not run Playwright, FFmpeg paths, evals, or benchmarks. `@acp/desktop` has `test:e2e` and no unit `test` script. Packaging config is an unsigned scaffold. No installer pack script in desktop `package.json`. Local Compose provides Postgres, Redis, Temporal, object storage, and Mailpit. No production AWS deployment files were found in this pass. |
| Verification | Files inspected. Tests not run. |
| Architecture target | Desktop E2E, conformance, recovery, offline E2E, D07 harness. Signed installers later. |
| Gap | Desktop unit tests have no declared runner. E2E not in CI. FFmpeg not bundled. |
| Confidence | Verified from source. |
| Dependencies / risks | Running desktop `node:test` files needs an established invocation. Running Playwright needs a prior desktop build and, for some specs, live services. |

### 3.18 Observability, security, backup, and recovery

| Field | Finding |
|---|---|
| Location | `nestjs-pino` in API/worker modules; `crash-log.ts`; `scripts/db-backup.mjs`; `scripts/db-restore.mjs`; `scripts/diagnostics-bundle.mjs`; `infra/local/docker-compose.yml` |
| Current behaviour | API structured logs. Desktop crash JSONL with path and secret redaction. Cloud Postgres dump/restore scripts write under `tmp/backups`. Diagnostics bundle exists. No OpenTelemetry match in product manifests. No local-project backup catalogue. Working-tree local recovery is journal/checkpoint fail-closed, not backup restore. |
| Verification | Source and scripts inspected. Backup scripts not executed. `db:restore` is destructive and was not run. |
| Architecture target | D51 hybrid backups `APPROVED` / `VALIDATE`. Crash recovery fail-closed. |
| Gap | Local project backup/restore absent. Cloud backup is a developer script, not a product recovery system. |
| Confidence | Verified from source. |
| Dependencies / risks | Later verification must not run restore unless explicitly authorised. |

## 4. Product-area current state

| Area | Current implementation | Confidence |
|---|---|---|
| Project Management | Cloud list/create/archive. Working-tree local list/create/open. | Verified from source |
| Media | Cloud Media bin plus desktop reference import, hash relink, 960 proxy | Verified from source |
| Cut | `PageBar` tab disabled, `ready: false` | Verified from source |
| Edit | Cloud Edit workspace. Working-tree local editor is Edit-like only. | Verified from source |
| Fusion | Composite tab disabled. No composite model. | Verified from source |
| Color | `ColorPage.tsx` stores brightness/contrast/saturation | Verified from source |
| Fairlight | Audio tab disabled | Verified from source |
| Deliver | Cloud `DeliverPage` local FFmpeg render and export. Local editor has no Deliver/export control. | Verified from source |
| AI Studio | Generation tools docked in Agent Tools. No separate surface. | Verified from source |

## 5. Test and script inventory

| Harness | Path / command | Stage 4 execution |
|---|---|---|
| Root unit tests | `pnpm test` | Not run |
| API unit | `@acp/api` Jest | Not run |
| API integration | `pnpm test:integration` | Not run |
| UI Vitest | `@acp/ui` `vitest run` | Not run |
| Contracts Vitest | `@acp/contracts` | Not run |
| Media-local Vitest | `@acp/media-local` | Not run |
| Desktop node:test | `apps/desktop/src/main/local-*.test.ts` | Identified. No package `test` script. Not run |
| UI local tests | `localTimelineMath.test.ts`, `LocalTimelinePanel.test.ts` | Identified. Not run |
| Desktop Playwright | `pnpm --filter @acp/desktop test:e2e` | Not run. Requires prior desktop build. Some specs need API/services |
| Python worker | `pnpm test:ai-worker` | Not run |
| CI | `.github/workflows/ci.yml` | Inspected only |
| Typecheck / lint / build | `pnpm typecheck`, `pnpm lint`, `pnpm build` | Not run. Builds can regenerate Prisma client and desktop `dist/` |

Playwright config drives the built app and, for some specs, API on `:4000`, workers, and Docker services. `local-projects.spec.ts` has signed-out cases; its later signed-in case needs services.

## 6. Working-tree local-editing file set

These files are pre-existing dirty or untracked work. Stage 4 inspected them and did not modify them.

Dirty:

- `apps/desktop/src/main/main.ts`, `local-media.ts`, `preload.ts`, `shared/bridge.ts`, `renderer/main.tsx`
- `apps/desktop/e2e/support.ts`, `workspace.spec.ts`
- `packages/ui/src/App.tsx`, `platform.ts`, `queryKeys.ts`, `index.ts`, `styles.css`
- `packages/ui/src/screens/AuthScreen.tsx`, `ProjectsScreen.tsx`, `project/editor/DualViewers.tsx`, `TimelinePanel.tsx`

Untracked:

- `apps/desktop/src/main/local-projects.ts`, `local-project-content.ts`, `local-timeline-ops.ts`, `local-media-binding.ts`
- corresponding `local-*.test.ts` files
- `apps/desktop/src/shared/local-project-view.ts`, `local-content-view.ts`
- `apps/desktop/e2e/local-projects.spec.ts`
- `packages/ui/src/screens/LocalProjectsScreen.tsx`, `LocalProjectScreen.tsx`, `LocalEditorScreen.tsx`, `LocalTimelinePanel.tsx`, `localTimelineMath.ts` and tests

## 7. Related planning documents

- [`STAGE_4_GAP_AND_VALIDATION.md`](STAGE_4_GAP_AND_VALIDATION.md)
- [`STAGE_4_IMPLEMENTATION_ROADMAP.md`](STAGE_4_IMPLEMENTATION_ROADMAP.md)
