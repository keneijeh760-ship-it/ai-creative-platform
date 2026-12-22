# Architecture Transition Audit

**Repository:** `ai-creative-platform`  
**Branch:** `architecture/transition-dec-2026`  
**HEAD:** `647b391e65b57ac5c3b93c6f2e873641c57e2f89`  
**Document status:** Stage 3 source-level current-state audit. Documentation only. Runtime implementation is not authorised.  
**Authority hierarchy:** [`OWNER_DECISION_REGISTER.md`](OWNER_DECISION_REGISTER.md) controls owner decisions and decision status. [`TARGET_ARCHITECTURE_BLUEPRINT.md`](TARGET_ARCHITECTURE_BLUEPRINT.md) expresses the reconciled target architecture and cannot override the register. [`ARCHITECTURE_PHASE_A_AMENDMENT.md`](ARCHITECTURE_PHASE_A_AMENDMENT.md) is historical proposal evidence.  
**Inspection mode:** Source-grounded. Implementation, ADRs, schemas, package manifests, the register, and the blueprint were not modified by this Stage 3 pass.

This document describes the **existing** implementation and its gaps against the reconciled target. It is not the target blueprint. Architecture documents are not treated as proof that a feature has been implemented.

Sections 1–11 below retain the earlier inspection record. Where those sections conflict with the Stage 3 findings or with the Owner Decision Register, the Stage 3 findings control current-state facts and the register controls decision status.

---

## Stage 3. Source-level current-state audit

**Audit date:** 21 December 2026  
**Branch / HEAD:** `architecture/transition-dec-2026` / `647b391e65b57ac5c3b93c6f2e873641c57e2f89`  
**Classifications:** `KEEP` · `EXTEND` · `REFACTOR` · `MISSING` · `UNVERIFIED`

### S3.1 Baseline and limitations

Verified at the start of this Stage 3 pass:

| Check | Result |
|---|---|
| Branch | `architecture/transition-dec-2026` |
| HEAD | `647b391e65b57ac5c3b93c6f2e873641c57e2f89` |
| Staged files | none |
| Unstaged product change | `apps/api/src/projects/projects.module.ts` status-modified; `git diff` produced no content change |
| Untracked | `docs/architecture/` four architecture documents |
| Register hash | `7E03D5D5369D00A3BF487EED7D848074FC2BE112AC332DF1D6DF83865477289A` |
| Blueprint hash | `F12D36683A18ED7BD12B21A96EF9626573FE31800B346A95A1D48EBF5FA2623A` |
| Amendment hash | `5F28CF215070A434389ECAC2B45FBCE5F8AFF60AB55A46E50B5B1B27ADCA6E60` |

This pass inspected product source, schemas, package manifests, CI, and Compose. It did not print `.env` contents or secrets.

Safe tests executed in this pass:

| Suite | Command | Result |
|---|---|---|
| TypeScript unit / eval tests | `pnpm test` | Passed. Contracts 11, media-local 9, UI 7, evals 2, API unit 6. |
| Python worker tests | `services/ai-worker/.venv` `python -m pytest -q` | 22 passed. |

Not executed in this pass, and therefore not claimed as passing now:

- API integration tests. They migrate and write a test database.
- Desktop Playwright E2E. They start the app and create users.
- Live provider calls.
- Desktop runtime launch.
- Playback, seek, 4K, memory, or GPU benchmarks. No harness exists.

Other limitations: macOS was not run. Production AWS was not inspected. Live OpenAI quality remains unverified. PATH `ffmpeg` on this machine reported `9.1-full_build-www.gyan.dev`. That is a machine observation, not a packaging fact.

Product-tree search of `apps/` and `packages/` found no `tauri`, `sqlite`, `wgpu`, or `gstreamer`.

### S3.2 Product areas

| Area | Starting point | Classification | Remaining work |
|---|---|---|---|
| Project Management | `ProjectsScreen.tsx` list/create/archive against cloud API. Signed-out users see `AuthScreen` only (`App.tsx`). | `EXTEND` | Local create/open/recover/package; account-independent launch (D58). |
| Media | Enabled Media page. Local import references files in place, probes, hashes, and persists device bindings as Electron JSON. Hash-verified relink exists. No managed project-folder copy. | `EXTEND` | Managed copy into project folder; staged operations; D23/D50 lifecycle. |
| Cut | `PageBar.tsx` Cut tab disabled. No Cut page component. | `MISSING` | Shared-composition Cut workspace. |
| Edit | Enabled Edit page with dual viewers, timeline, inspector, agent dock, and command-backed gestures. Preview is HTML/React-clocked and muted. | `EXTEND` / `REFACTOR` | Genuine playback; linked A/V default; durable undo; lease-free local edit. |
| Fusion | Composite tab disabled. No composite object, rotation, opacity, or mask in `ClipTransform`. | `MISSING` | D56 first-class composites. |
| Color | Enabled `ColorPage.tsx`. Wheels labelled Lift/Gamma/Gain write brightness/contrast/saturation. | `EXTEND` | Deterministic grade matching rendering semantics. |
| Fairlight | Audio tab disabled. Program preview muted. No Fairlight page. | `MISSING` | Audible synced mix, gain/duck, meters. |
| Deliver | Enabled `DeliverPage.tsx`. Local FFmpeg render and interchange commands exist. Preview and export pipelines diverge. | `EXTEND` | Shared rendering semantics; master-default export; D22 conformance. |
| AI Studio | No dedicated AI Studio screen. Brief, generation, and edit-agent tools live in `AgentTab.tsx`. | `EXTEND` | Dedicated AI Studio surface over existing Temporal/Python workflows. |

### S3.3 Shared foundations

#### Desktop shell and platform abstraction — `KEEP` / `EXTEND`

Verified: Electron `^45.6.1`; `app.enableSandbox()`; privileged `app://` and `acplocal://`; `assertTrustedSender`; CSP helper; `SessionStore` uses Electron `safeStorage` and never writes the refresh token when OS encryption is unavailable. `PlatformAdapter` in `packages/ui/src/platform.ts` is the host boundary. Tauri is absent.

Treatment: keep current Electron security properties. Extend host IPC toward versioned contracts later. Do not migrate to Tauri in this stage.

#### Canonical domain model — `REFACTOR`

Verified: zod contracts in `packages/contracts`. Apply logic lives in NestJS command classes, not a store-agnostic domain package. Prisma `Composition.projectId` is unique, so the current model has one composition per project. `ClipTransform` has `scale`, `x`, `y` only.

Treatment: D52 domain package and D24 multiple sequences are not implemented. Extracting apply logic is not authorised by this audit.

#### Local-first persistence — `MISSING` for target authority; current cloud path `REFACTOR`

Verified: committed edits go through `CommandBus.execute` to PostgreSQL. Device media bindings persist as `join(rootDir, `${projectId}.json`)`. No SQLite project database exists. Ordinary edit requires a held lease (`ProjectScreen.tsx` `canEdit`).

Treatment: current Postgres edit authority is the working product path and must not be removed until a local successor exists. It conflicts with D14/D47/D58 and needs later structural correction.

#### Media storage and file lifecycle — `EXTEND`

Verified: `LocalMediaStore.importPaths` records `LOCAL_ONLY`, SHA-256, and the original absolute path. It does not copy masters into a project folder. `relinkWithDialog` rejects a hash mismatch. `RegisterLocalAsset` stores `countsTowardQuota: false` for local imports. Uploads and exports set `countsTowardQuota: true`. No code was found that sums `sizeBytes` against a plan quota.

#### Rust / media engine — `MISSING`

Verified: `packages/media-local/src/ffmpeg.ts` shells out to PATH `ffmpeg` / `ffprobe`. `FfmpegMediaEngine` reports encoder names and encode args only. No Rust crate, libav binding, or native playback engine exists.

#### Timeline and playback — `REFACTOR`

Verified: `DualViewers.tsx` advances `playheadSeconds` with `requestAnimationFrame`, uses muted `<video>`, and warns that overlapping tracks need Deliver for a true composite. `AddClipCommand.apply` creates one clip and does not auto-link audio. `ensureVideoAudioPair` is used by J/L-cut commands only. `UndoOperationCommand` undoes only the latest reversible operation at the current revision.

#### Rendering and export — `EXTEND` / `REFACTOR`

Verified: `compileComposition` builds an FFmpeg filter graph. `DeliverPage.tsx` calls `platform.renderLocalComposition`. Default proxy longest edge is 960 (`proxy.ts`). Preview is not the export compositor. D61 proxy ladder and D54 master-default export are not the current behaviour.

#### Cloud control plane — `KEEP` for current cloud product; later editing-authority move is separate

Verified: `AppModule` wires identity, access, billing, projects, leases, assets, models. `POST v1/projects/:projectId/commands` is the mutation endpoint. Redis is provisioned in Compose and unused by application code. Temporal worker and outbox exist. No AWS deployment tree was found.

#### Authentication and entitlements — `EXTEND` / `REFACTOR`

Verified: register/login/refresh/logout/verify-email exist. Access token is memory-only in `ApiClient`. Refresh token stays in Electron main. No account-deletion endpoint was found. `User.deletedAt` exists and blocks authentication, but no 30-day recovery workflow was found. No free-account inactivity policy was found. Signed-out launch cannot create local projects.

#### AI, credits, reconciliation — `EXTEND`; dedicated reconciler `MISSING`

Verified: `GenerateImageCommand.requiresLease = true` and reserves credits. `InterpretBriefCommand.requiresLease = true` and this inspection found no credit reservation on that command. `recordGeneratedAsset` is idempotent per `(generationId, variationIndex)`. `BillingService.finalize` is idempotent. Repository search found no `reconcile` implementation. A dedicated generation reconciler was not found. This pass did not re-execute every billing failure path.

Seed creates plans `free`, `creator`, `professional`, and extra `studio`. `Plan.monthlyAllowanceCredits` is nullable.

#### Storage quotas and billing — `EXTEND` / `UNVERIFIED` for runtime quota accounting

`countsTowardQuota` is stored. Private-alpha media-index quotas exist. Plan-level storage quota enforcement matching the 21 December 2026 quota policy was not found. Runtime quota behaviour was not independently exercised.

#### Backups, recovery, security — `EXTEND` / `MISSING`

Cloud DB backup scripts exist (`scripts/db-backup.mjs`, `db-restore.mjs`). No local project backup store exists. Crash JSONL exists. Local DB encryption for a project database is absent because the project database is absent. Electron `safeStorage` protects the refresh token only.

#### Testing and release gates — `EXTEND`

Unit tests and Python tests passed in this pass. CI runs lint, typecheck, unit tests, migrate, integration tests, and build, and does not run Electron E2E or benchmarks. D62 release gates are not met: Cut, Fusion, Fairlight, AI Studio, and genuine playback are incomplete or absent.

### S3.4 Capability register

| Capability | Class | Evidence | Implemented | Absent / incomplete | Decisions | Treatment | Confidence |
|---|---|---|---|---|---|---|---|
| React + TypeScript UI | `KEEP` | `packages/ui`, desktop renderer | Shared React 19 UI | Host adapter still Electron-specific in places | D01 direction | Preserve | High for source; runtime not relaunched |
| Electron host security | `KEEP` | `main.ts`, `session-store.ts` | Sandbox, trusted IPC, CSP, safeStorage | Tauri parity absent | D02, D57 | Preserve current host properties | High |
| NestJS modular monolith | `KEEP` | `app.module.ts` | Current cloud control plane | Not local edit authority | D10 | Retain | High |
| Command bus | `KEEP` for current product; later `REFACTOR` for local cutover | `command-bus.service.ts`, `projects.controller.ts` | Single mutation path, revision, idempotency, lease check | Ordinary local edits still require lease | D16, D28, D52, D60 | Keep now; later split local adapter | High |
| Temporal + Python worker | `KEEP` / `EXTEND` | `worker.ts`, `ai_worker/main.py` | Two activities, mock + OpenAI adapters | Live provider unverified; README broader than code | D11, D12 | Retain boundary | High for wiring; live quality unverified |
| Contracts | `KEEP` | `packages/contracts` | Zod command/timeline/auth schemas | No Fusion composite schema | D52, D56 | Preserve and extend later | High |
| Local reference import + hash relink | `EXTEND` | `local-media.ts` | Reference import, probe, hash, relink | No managed project-folder copy | D23, 21 Dec storage | Keep reference path; add managed copy later | High |
| Timeline edit commands | `EXTEND` | `timeline.commands.ts` | Add/trim/move/split/ripple/J/L/effects | Linked A/V default absent; lease required | D35, D16 | Keep commands; correct defaults later | High |
| Edit workspace chrome | `EXTEND` | `ProjectScreen.tsx`, `TimelinePanel.tsx` | Multi-track edit gestures | Genuine playback absent | D04, D09 | Keep craft UI; replace preview engine later | High |
| Color page | `EXTEND` | `ColorPage.tsx` | Partial grade page | Lift/Gamma/Gain map to brightness/contrast/saturation | D55, D62 | Keep as starting grade surface | High |
| Deliver local export | `EXTEND` | `DeliverPage.tsx`, `compile-composition.ts` | Local FFmpeg render + interchange | Diverges from preview; masters/proxies not D54/D61 | D22, D54, D61 | Keep export path as oracle during engine work | High for source; export runtime not re-run |
| Credit ledger | `EXTEND` | `billing.service.ts` | Reserve/settle/release, idempotent finalize | 21 Dec non-generation policy not reconciled; dedicated reconciler not found | D59, 21 Dec credits | Keep ledger; verify failure cases later | Medium: source present, failure-path runtime unverified |
| Identity and sessions | `EXTEND` | `auth.controller.ts`, `client.ts` | Cloud auth, memory access token | No local-only launch; no deletion recovery API found | D57, D58, 21 Dec deletion | Keep auth for cloud features | High for found endpoints |
| Projects list | `EXTEND` | `ProjectsScreen.tsx` | Cloud list/create/archive | Not local Project Management | D58, D62 | Extend later | High |
| Media page | `EXTEND` | `MediaBin.tsx`, `PageBar.tsx` | Pool, import, local assets | Managed storage and full lifecycle absent | D23 | Extend | High |
| Proxy generation | `EXTEND` | `proxy.ts` | Single default 960 proxy via CLI | No 1080/720/540/360 ladder | D61 | Extend later | High |
| Leases | `EXTEND` for collaboration; current ordinary-edit gate `REFACTOR` | `leases.service.ts`, `ProjectScreen.tsx` | Exclusive 90s project lease | Blocks ordinary local edit and generation | D28, D58, D60 | Keep as future collab primitive; remove ordinary-edit requirement later | High |
| Postgres edit persistence | `REFACTOR` | Prisma schema, command bus | Current system of record for edits | Conflicts with local authority target | D13, D14, D47 | Do not dual-write; move later | High |
| HTML preview / React clock | `REFACTOR` | `DualViewers.tsx` | Scrub and muted program view | Not genuine playback or A/V sync | D04, D09, D31 | Replace with engine later | High |
| Latest-only undo | `REFACTOR` | `undo.commands.ts` | Undo latest operation | No durable undo stack | D42 | Replace later | High |
| AddClip unpaired A/V | `REFACTOR` | `AddClipCommand.apply` | Adds one clip | Does not link embedded audio by default | D35 | Correct later | High |
| Auth-gated signed-out launch | `REFACTOR` | `App.tsx` | Cloud session restore | Signed-out users cannot reach projects | D58 | Correct later | High |
| Generation requires edit lease | `REFACTOR` | `GenerateImageCommand`, `ProjectScreen.canGenerate` | Generation works with held lease | Conflicts with D60 | D60 | Correct later | High |
| Cut workspace | `MISSING` | `PageBar.tsx` | Disabled tab only | No Cut page | D62 | Build later | High |
| Fusion workspace | `MISSING` | `PageBar.tsx`, `ClipTransform` | Disabled Composite tab | No composite object model | D56 | Build later | High |
| Fairlight workspace | `MISSING` | `PageBar.tsx`, muted preview | Disabled Audio tab | No audible Fairlight page | D09, D62 | Build later | High |
| AI Studio surface | `MISSING` as separate surface | `AgentTab.tsx` | Generation tools exist in editor dock | No dedicated AI Studio | D39, D62 | Add surface later; do not rebuild generation stack | High |
| SQLite local store | `MISSING` | product search | none | No SQLite | D14, D49 | Build later | High |
| Rust engine / libav decode | `MISSING` | `ffmpeg.ts`, `native-engine.ts` | CLI wrapper only | No Rust engine | D04, D05, D08 | Prototype later | High |
| Offline / local-only editing | `MISSING` | lease + auth gates | none for ordinary edit | Offline blocked | D16, D58 | Build later | High |
| Multiple sequences | `MISSING` | `Composition.projectId` unique | One composition | No multi-sequence model | D24 | Build later | High |
| Cloud edit sync | `MISSING` | no sync protocol found | none | No conflict-copy sync | D27, D36 | Later | High |
| Tauri host | `MISSING` | product search | none | No Tauri tree | D03 | Later | High |
| Account deletion recovery | `MISSING` | auth controllers | `deletedAt` blocks login | No deletion/recovery endpoint found | 21 Dec deletion | Build later | High for endpoint search |
| Free-account inactivity policy | `MISSING` | source search | none | No inactivity workflow | 21 Dec inactivity | Build later | High |
| Plan storage quota accounting | `UNVERIFIED` / incomplete | `countsTowardQuota` flag only | Flag stored | No plan quota sum/enforcement found | 21 Dec quota | Specify and implement later | Medium |
| Dedicated generation reconciler | `MISSING` | no `reconcile` symbol found | Idempotent register/finalize exist | No dedicated reconciler | D59 | Verify and add later | Medium-high |
| Benchmark harness | `MISSING` | no harness found | none | No D07 suite | D07, D33 | Build later; invent no thresholds | High |
| Desktop E2E this pass | `UNVERIFIED` | specs exist | Specs present | Not executed in Stage 3 | D62 | Re-run only under later authorisation if needed | High that they were not run now |
| API integration this pass | `UNVERIFIED` | int-spec files exist | Specs present | Not executed in Stage 3 | several | Do not treat historical passes as this audit’s runtime proof | High |
| macOS behaviour | `UNVERIFIED` | no macOS run | none | Unknown | D02, D03 | Later evidence | High |
| Live OpenAI generation | `UNVERIFIED` | adapter present | Adapter wired | Live call not made | D41 | Later | High |

### S3.5 Architecture mismatches and owner-review issues

These are current-state mismatches. This audit does not rewrite ADRs or owner decisions.

| Source | Mismatch |
|---|---|
| ADR-004 `Accepted` | PostgreSQL is system of record for all state. Target local editing authority is SQLite/filesystem. |
| ADR-007 / ADR-015 | Electron + whole-project cloud lease. Target: local edit independent of collaboration lease; Tauri later. |
| ADR-027 | Historical non-goal of Qt/Rust rewrite; Color/Fusion/Fairlight later. Source already has a partial Color page. Target requires Rust engine and seven workspaces before stable release. |
| ADR open-decision list | Still lists quota, credit, deletion, and inactivity items that the 21 December 2026 register records as decided or partially decided. |
| Current product | Signed-out launch, lease-gated edit, lease-gated generation, one composition, unpaired AddClip, latest-only undo, HTML preview. |

No contradiction was found that requires changing the Owner Decision Register or Target Architecture Blueprint in this stage.

### S3.6 Recommended implementation starting point

No implementation is authorised.

When later authorised, the evidence-based starting point is:

1. Keep the current Electron/NestJS/Temporal/Python product working.
2. Specify local authority, domain package, rendering semantics, and licensing before replacing playback or persistence.
3. Measure current playback/export with a D07 harness before inventing thresholds.
4. Do not treat the current FFmpeg CLI path as the native engine.
5. Do not enable disabled workspace tabs as a substitute for Cut, Fusion, or Fairlight.

### S3.7 Stage 3 status

Source inspection and the permitted unit/Python tests were completed. Integration, E2E, live provider, macOS, and runtime desktop behaviour remain unverified in this pass. The audit document was updated. Stage 4 and implementation were not started.

---

## 1. Repository safety at inspection

Verified facts:

| Check | Result |
|---|---|
| Current branch | `architecture/transition-dec-2026` |
| HEAD | `647b391e65b57ac5c3b93c6f2e873641c57e2f89` |
| Working tree at inspection | ` M apps/api/src/projects/projects.module.ts` |
| Staged files | none |
| Untracked product files | none |

`apps/api/src/projects/projects.module.ts` remained the only pre-existing working-tree change. This audit did not modify it.

Preservation context, from earlier checkpoint records rather than this inspection:

- Preservation commit `647b391e65b57ac5c3b93c6f2e873641c57e2f89` on `preservation/dec-2026-editor-baseline`, message `chore: preserve editor and local-first baseline`.
- Parent of that commit: `44628ad697f8579390e4fb00c6c4e2454bfe6875`.
- `origin/main` recorded as `f9d4ec44e7cc9d65f358e21df826627c241cb597`.
- The current branch was created from the preservation commit and had no upstream at inspection.

---

## 2. Evidence method

### Verified facts versus assumptions

**Verified facts** in this document are claims checked against source files, package manifests, tests, CI configuration, or local toolchain commands during this inspection.

**Assumptions** are claims that were not re-measured in this inspection, including:

- Prior desktop E2E pass/fail history from earlier implementation sessions.
- macOS behaviour. No macOS run was performed.
- Production AWS topology. No production deployment was inspected.
- Live provider quality. The OpenAI adapter is present; `docs/IMPLEMENTATION_STATUS.md` states it has not been run against the live API.
- Historical FFmpeg licence claims from earlier sessions. This inspection re-ran `ffmpeg -version` on the current Windows PATH and records that output only.

### Verified absences

Repository search of product code found no usage of `tauri`, `sqlite`, `wgpu`, `gstreamer`, or OpenTelemetry.

`redis` / `Redis` / `ioredis` appeared only in `infra/local/docker-compose.yml`.

On this Windows machine at inspection:

- `ffmpeg` and `ffprobe` resolved on PATH as `9.1-full_build-www.gyan.dev`, configuration includes `--enable-gpl --enable-version3 --enable-libx264 --enable-libx265`.
- `rustc`, `cargo`, and `gst-launch-1.0` were not available as commands.

These toolchain observations describe this machine. They are not repository facts for every developer.

---

## 3. Current implementation, verified

### 3.1 Monorepo and tooling

Verified:

- Root `package.json`: `pnpm@10.34.9`, Node `>=22.12`, scripts for build, lint, typecheck, unit tests, integration tests, desktop E2E, media evals, local infra, backup/restore, and smoke.
- `pnpm-workspace.yaml`: `apps/*` and `packages/*`. `services/ai-worker` is outside the pnpm workspace and uses uv (`services/ai-worker/pyproject.toml`, Python `>=3.12,<3.14`).
- `turbo.json`: `build`, `typecheck`, `lint`, `test`, `dev`.
- Packages: `packages/ui` (`@acp/ui`), `packages/contracts` (`@acp/contracts`), `packages/media-local` (`@acp/media-local`), `packages/evals` (`@acp/evals`), `packages/mobile-adapters` (`@acp/mobile-adapters`).
- Apps: `apps/api` (`@acp/api`), `apps/desktop` (`@acp/desktop`).
- CI: `.github/workflows/ci.yml`.
- Local infra: `infra/local/docker-compose.yml` — PostgreSQL 16.15, Redis 7, Temporal 1.10.1, RustFS 1.0.7, Mailpit.

### 3.2 Desktop host

`apps/desktop` is an Electron 45 shell (`apps/desktop/package.json`).

Verified in `apps/desktop/src/main/main.ts`:

- `app.enableSandbox()`.
- Privileged schemes `app://acp` and `acplocal://`.
- `isTrustedSender` / `assertTrustedSender` for IPC.
- Production CSP via `contentSecurityPolicy`.
- `SessionStore` for the refresh token.
- `LocalMediaStore` for device-local media.

Verified adjacent files:

- `apps/desktop/src/preload/preload.ts`: typed bridge `window.acp`.
- `apps/desktop/src/shared/bridge.ts`: local media, index, proposal, and render IPC types.
- `apps/desktop/src/main/session-store.ts`: refresh token in memory and, when OS encryption is available, on disk via Electron `safeStorage`.
- `apps/desktop/src/main/local-media.ts`: `LocalMediaStore` keeps bindings, proposals, render jobs, and frame files. Device bindings persist as JSON at `join(this.rootDir, `${projectId}.json`)`.
- `apps/desktop/src/main/crash-log.ts`: crash JSONL with path and secret redaction.
- `apps/desktop/electron-builder.yml`: unsigned NSIS and DMG scaffold. FFmpeg is not listed as a bundled extra resource.

Renderer entry: `apps/desktop/src/renderer/`. Product UI lives in `packages/ui`.

`packages/ui/src/platform.ts` defines `PlatformAdapter` as the host boundary.

### 3.3 React editor and workspaces

`packages/ui/src/App.tsx` routes Projects → Project.

`packages/ui/src/screens/ProjectsScreen.tsx` is a project list with create/archive. It is not a separate Project Management product surface.

`packages/ui/src/screens/project/ProjectScreen.tsx`:

- Default page is `edit`.
- Owns `playheadSeconds`, `playing`, selected clip/asset, and lease state.
- `canEdit` requires project edit permission, non-archived project, and `lease.status === 'held'`.
- Page shortcuts currently cover Media (`Shift+2`), Edit (`Shift+4`), Color (`Shift+6`), Deliver (`Shift+8`).
- Undo fetches `api.operations` and submits `UndoOperation` for the latest reversible operation at the current revision.

`packages/ui/src/screens/project/editor/PageBar.tsx`:

- Ready pages: Media, Edit, Color, Deliver.
- Disabled later pages: Cut, Composite, Audio.
- Internal IDs include `composite` and `audio`, not Fusion or Fairlight.

`ProjectScreen.tsx` renders:

- Media page: `MediaBin` + `PropertiesPanel`.
- Edit page: `MediaBin`, `DualViewers`, `ClipInspector`, `AgentTab`, `TimelinePanel`.
- Color page: `ColorPage`.
- Deliver page: `DeliverPage`.

There is no dedicated AI Studio screen. Generation, brief, and edit-agent tools are docked in `AgentTab.tsx` / `AgentComposer.tsx`.

### 3.4 Timeline, preview, playback, export

Verified timeline contracts: `packages/contracts/src/timeline.ts` (`RationalTime`, `ClipEffects`, captions, audio, colour).

Verified composition schema: `apps/api/prisma/schema.prisma` models `Composition`, `Track`, `Clip`. Default composition is 1920×1080 at 30 fps. Clips may carry `linkedClipId`.

Verified commands in `packages/contracts/src/commands.ts` include `AddClip`, `TrimClip`, `MoveClip`, `SplitClip`, `RemoveClip`, `ReorderClips`, `RippleDeleteRange`, `SetJCut`, `SetLCut`, `SetClipEffects`, `ApplyPrimitive`, `UndoOperation`, `ExportComposition`, `RegisterLocalAsset`.

`apps/api/src/commands/definitions/timeline.commands.ts`:

- `AddClipCommand.apply` creates one clip. It does not create a linked audio clip.
- `ensureVideoAudioPair` exists and is used by J/L-cut commands. It can create a missing linked pair for primary video.

Preview, verified in `packages/ui/src/screens/project/editor/DualViewers.tsx`:

- `resolveProgramFrame` selects one video clip at the playhead.
- Overlapping video clips set `overlay` and show: “Upper track is on the playhead. Render on Deliver for a true composite.”
- Program playback advances the playhead with `requestAnimationFrame` and `performance.now()`.
- Program `<video>` is `muted`.
- The only `currentTime` write in this file is a load-data nudge to `0.04`. There is no playhead-driven `video.play()` or audio element in this viewer.
- Transport step size is `1/30`.
- Scrubber step is `0.05`.

`PreviewCanvas.tsx` exists and also uses `requestAnimationFrame`. `ProjectScreen.tsx` imports `DualViewers`, not `PreviewCanvas`.

Export, verified:

- `packages/media-local/src/compile-composition.ts` `compileComposition` builds an FFmpeg `filter_complex` graph with overlays, captions, ducking, and audio mix, then encodes.
- `DeliverPage.tsx` starts a local render through `platform.renderLocalComposition`.
- Interchange buttons exist for `STILLS_ZIP`, `FCPXML`, `PREMIERE_XML`, `CAPCUT_JSON`.
- `apps/desktop/e2e/local-first.spec.ts` covers local import, local proposal apply, Deliver render, and MP4 export.

Preview and export are different pipelines: HTML single-clip preview versus FFmpeg composite render.

### 3.5 FFmpeg integration

`packages/media-local/src/ffmpeg.ts`:

- `runFfmpeg` and `runFfprobeJson` spawn `ffmpeg` / `ffprobe` from PATH.
- Failure message if missing: install FFmpeg and ensure it is on PATH.

`packages/media-local/src/probe.ts` uses `runFfprobeJson`.

`packages/media-local/src/native-engine.ts`:

- `MediaEngine` currently exposes `capabilities()` and `encodeVideoArgs()`.
- `FfmpegMediaEngine` id is `ffmpeg-desktop`.
- Hardware encoder detection shells out to `ffmpeg -encoders`.
- Default encode args use `libx264`.

This is a TypeScript CLI wrapper. It is not a Rust-native decode/playback engine.

### 3.6 NestJS control plane

`apps/api/src/app.module.ts` wires:

- Config, Prisma, Audit, Access, Assets, Billing, Identity, Organizations, Models, Leases, Projects.
- Global `ThrottlerGuard`, `AuthGuard`, `ErrorFilter`.
- Pino logging with authorization, lease-token, and cookie redaction.

Additional modules verified by file presence:

- `apps/api/src/commands/commands.module.ts`
- `apps/api/src/temporal/temporal.module.ts`
- `apps/api/src/worker.module.ts`

`apps/api/src/common/auth.ts`: JWT access-token guard.

`apps/api/src/access/access.service.ts`: server-side permission resolution; no-access returns `NOT_FOUND`.

`apps/api/src/commands/command-bus.service.ts`:

- Single mutation path.
- Version, zod payload, permission, lease, revision, risk, confirmation, apply, operation log, outbox in one transaction.
- `definition.requiresLease` calls `this.leases.assertValid`.

Lease-required commands exist in timeline, local-asset, edit-agent, undo, export, upload, generation, creative-direction, and project command definition files.

`apps/api/src/leases/leases.service.ts`: whole-project exclusive lease, `LEASE_TTL_MS = 90_000`, `LEASE_HEARTBEAT_MS = 30_000`.

`apps/api/src/billing/billing.service.ts`: reserve / settle / release with append-only ledger entries.

`apps/api/src/projects/projects.module.ts` currently imports `CommandsModule` and `LeasesModule` and provides `ProjectsService`. Content at inspection matched this committed shape. The file remained status-modified and was not edited.

### 3.7 PostgreSQL, Prisma, Redis, Temporal, object storage

Verified Prisma models include identity, organisations, projects, briefs, generations, assets, composition/tracks/clips, leases, audit, plans, billing, credit ledger, reservations, usage, and outbox.

`Project.revision` increments on committed operations. `Project.graphSchemaVersion` defaults to `1`. The composition block comment in `schema.prisma` says `graph_schema_version 2`. ADR-012 says the graph schema version is currently `1`. This is a documentation/schema-comment inconsistency, not a completed local-store design.

PostgreSQL is currently the system of record for committed edits. Verified in source behaviour (command bus writes Prisma) and in `docs/SYSTEM_ARCHITECTURE.md`.

Redis is provisioned in Compose and unused by application code.

Temporal:

- `apps/api/src/worker.ts` starts the control-plane worker and `OutboxDispatcher`.
- Python worker consumes the AI task queue.

Object storage uses the S3 API (`@aws-sdk/client-s3` in `apps/api/package.json`). Local Compose uses RustFS.

### 3.8 Python workers and AI providers

`services/ai-worker/src/ai_worker/main.py` registers activities `interpret_brief` and `generate_image`.

`services/ai-worker/src/ai_worker/providers/registry.py`:

- Mock interpreter `mock-creative-director-v1`.
- Mock image `mock-image-v1`.
- OpenAI interpreter `openai-creative-director`.
- OpenAI image `openai-image`.

`services/ai-worker/README.md` still describes a broader worker responsibility set than the two implemented activities. Treat the README as aspirational where it exceeds `main.py`.

Local edit director lives in Electron / `@acp/media-local` (`director.ts`, `agent-tools.ts`), not in the Python worker.

### 3.9 Contracts and shared packages

`packages/contracts/src` is the zod source of truth: commands, timeline, permissions, auth, errors, media index, worker, creative, views, enums.

ADR-008 states JSON Schemas for Python activity payloads are generated from these contracts.

### 3.10 Local-first project storage and device state

Verified:

- Imported masters are `LOCAL_ONLY` graph assets. Device paths stay in Electron `userData` JSON.
- Portable media indexes can be persisted server-side (`SyncMediaIndex`, `Asset.mediaIndex`).
- Local render/index/export run in Electron main via `@acp/media-local`.
- Ordinary timeline mutation still goes to the API command bus.
- `ProjectScreen.tsx` cannot edit without a held cloud lease.

There is no SQLite project database and no portable local project package.

### 3.11 Cloud editing leases and synchronization

Leases exist and are tested in API integration coverage (`apps/api/test/integration/projects.int-spec.ts`).

No edit-sync protocol exists. ADR-026 allows portable index sync; masters stay local by default.

### 3.12 Tests, E2E, benchmarks, observability

Verified test files:

- Desktop E2E: `apps/desktop/e2e/journey.spec.ts`, `local-first.spec.ts`, `workspace.spec.ts`, `support.ts`.
- Media-local: `native-engine.test.ts`, `edit-range.test.ts`, `director.test.ts`, `index-media.test.ts`.
- Contracts: `packages/contracts/test/commands.test.ts`.
- UI: `packages/ui/test/client.test.ts`, `agentIntent.test.ts`.
- Evals: `packages/evals/test/pipeline.eval.test.ts`, `live-acceptance.eval.test.ts`.
- API unit: `apps/api/src/models/model-registry.service.spec.ts`.
- API integration: `auth.int-spec.ts`, `projects.int-spec.ts`, `workflows.int-spec.ts`.
- Python: `services/ai-worker/tests/`.

CI runs TypeScript lint/typecheck/unit/migrate/integration/build and Python ruff/pytest. CI does not run Electron E2E, evals, or playback benchmarks.

No playback, seek, 4K, memory, or GPU benchmark harness exists in the repository.

Observability: Pino logs, `crash-log.ts`, `scripts/diagnostics-bundle.mjs`. No OpenTelemetry.

### 3.13 Build, packaging, deployment, release

- Desktop packaging scaffold: `apps/desktop/electron-builder.yml`. Unsigned by default.
- No AWS ECS/RDS/Terraform deployment tree was found.
- No signed update channel was found.
- `docs/ops/PRIVATE_ALPHA_HARDENING.md` exists as an operations note; this inspection did not treat it as proof of production readiness.

### 3.14 Documentation and references

Verified docs include:

- `docs/ARCHITECTURE_DECISIONS.md` (ADR-001 through ADR-027, plus open decisions).
- `docs/SYSTEM_ARCHITECTURE.md`, `docs/specs/SYSTEM_ARCHITECTURE_SPEC.md`, `docs/specs/PRD.md`.
- `docs/IMPLEMENTATION_STATUS.md`, `docs/IMPLEMENTATION_PLAN.md`, `docs/DATABASE_DESIGN.md`.
- `docs/research/RESOLVE_LIKE_EDITOR_REFERENCES.md`.
- `reference/README.md`: Kinoklip and Picasso are GPL-3.0 study-only clones, gitignored.

`docs/IMPLEMENTATION_STATUS.md` is stale relative to source. Examples verified:

- It still says Color / Fusion / Fairlight pages are later or deferred. `PageBar.tsx` enables Color; `ProjectScreen.tsx` renders `ColorPage`.
- It still says Creative Editor UX is Media / Edit / Deliver only.
- It still says `pnpm test:e2e` is 3 Playwright tests. Four E2E files exist, of which three are specs.
- Subsystem rows still say composition/timeline is missing, while Prisma models and timeline commands exist.
- Desktop client row still says project UX is AI Studio panels.

`docs/research/RESOLVE_LIKE_EDITOR_REFERENCES.md` still says the first slice ships Media, Edit, Deliver and that Color is deferred. Source now includes an enabled Color page.

---

## 4. Approved target architecture

These decisions are treated as approved for reconciliation. They are not implementation instructions.

### Product

- Seven professional workspaces: Media, Cut, Edit, Fusion, Color, Fairlight, Deliver.
- Separate Project Management and AI Studio.
- General-purpose professional creative production.
- AI generation and professional editing are equally important product pillars.

### Desktop and frontend

- React + TypeScript.
- Hybrid desktop architecture.
- Tauri 2 as the long-term host.
- Electron retained until native-engine and host parity are proven.
- Rust for performance-critical native media processing.

### Media engine

- Proprietary Rust-native engine.
- FFmpeg underlying libraries for actual media decoding.
- Rust ownership of playback clocks, seeking, scheduling, and audio/video synchronization.
- Audio and video playback against the same timeline clock.
- FFmpeg CLI for appropriate inspection, transcoding, and export tasks.
- Hybrid GPU/CPU processing, with wgpu evaluated through benchmarks.
- Genuine playback, seeking, clock management, and audio/video synchronization.
- No premature GStreamer adoption.
- Preview/export processing consistency.
- A prototype that merely shells out to FFmpeg CLI must not be claimed as a native engine.

### Project architecture

- Local-first editing.
- SQLite and filesystem as the eventual authoritative local editing store.
- PostgreSQL remains authoritative for cloud accounts, billing, and cloud metadata.
- Versioned portable project format.
- Durable operations journal, undo/redo, autosave, crash recovery.
- Optional cloud sync.
- Ordinary editing must work offline.
- SQLite and PostgreSQL must not both accept competing authoritative writes to the same project.

### Backend and AI

- NestJS modular monolith initially.
- TypeScript for APIs, business logic, and orchestration.
- Python for AI/ML integrations and specialised processing.
- Temporal for durable workflows.
- Hybrid external/proprietary model strategy.
- Permission-enforced agents.
- Append-only credit ledger and transparent generation costs.

### Infrastructure and release

- AWS-first, portable architecture.
- ECS/Fargate by default, specialised EC2 where justified.
- PostgreSQL/RDS, S3, Redis, observability.
- Windows and macOS launch, Windows primary.
- 8 GB RAM / integrated graphics as minimum target.
- 1080p primary performance target, genuine 4K support.
- Seven workspaces must have meaningful functionality before stable public release.

---

## 5. Reconciliation against the approved target

| Target decision | Current verified state | Verdict |
|---|---|---|
| Seven professional workspaces | Media/Edit/Color/Deliver partial; Cut/Composite/Audio disabled; no Fusion/Fairlight pages | Gap |
| Separate Project Management and AI Studio | Projects list + editor Agent dock | Partial |
| General-purpose professional production | Editor chrome exists; media engine and several workspaces do not | Gap |
| AI and editing as equal pillars | Both exist; AI generation is mock-first; editing preview is incomplete | Partial |
| React + TypeScript | Present in `@acp/ui` and desktop renderer | Aligned |
| Hybrid desktop architecture | Electron host + React UI + local main-process media | Partial |
| Tauri 2 long-term host | Absent | Not started |
| Electron until parity | Present | Aligned with transition rule |
| Rust native media processing | Absent; Rust toolchain missing on this machine | Gap |
| FFmpeg libraries for decode | Current code uses FFmpeg CLI, not libav* bindings | Gap |
| Rust-owned clock/seek/sync | Absent | Gap |
| FFmpeg CLI for inspect/transcode/export where appropriate | Present for probe/index/proxy/export | Partial |
| wgpu after benchmarks | Absent; no GPU benchmarks | Validate |
| Genuine playback/seek/clock/A-V sync | HTML preview, muted video, React clock | Gap |
| No premature GStreamer | GStreamer absent from repo and this machine PATH | Aligned as a non-decision |
| Preview/export consistency | Preview is not the export compositor | Gap |
| Local-first editing | Masters local; edits require API + lease | Partial |
| SQLite local authority | Absent | Gap |
| Postgres for accounts/billing/cloud metadata | Present, and currently also edit authority | Partial |
| Versioned portable project format | Graph + contracts exist; no local project package | Partial |
| Journal, undo, autosave, crash recovery | Cloud `ProjectOperation` log; latest-operation undo; no local autosave store | Partial |
| Optional cloud sync | No edit sync protocol | Gap |
| Offline ordinary editing | Blocked by API/lease | Gap |
| NestJS modular monolith | Present | Aligned |
| TypeScript API/orchestration | Present | Aligned |
| Python AI workers | Present; two activities | Aligned, incomplete providers |
| Temporal | Present | Aligned |
| Hybrid model strategy | Registry + mock + unverified OpenAI | Partial |
| Permission-enforced agents | Command bus + actor whitelist | Aligned |
| Append-only credits | Present | Aligned |
| AWS-first infra | Local Compose only | Gap |
| Windows + macOS, Windows primary | Windows evidence only | Gap |
| 8 GB / iGPU, 1080p, 4K | Unmeasured | Validate |
| Seven workspaces before stable release | Not met | Gap |

---

## 6. Component classification

Classifications from the approved proposed audit are retained. Amendments add requirements; they do not silently reclassify working components.

Replacement of a current component is justified only after a successor proves parity. None of the REPLACE items should be removed now.

### 6.1 RETAIN

#### NestJS modular monolith — `apps/api`

- **Current:** Working control plane with identity, access, billing, projects, commands, leases, assets, models.
- **Target:** Keep initially as the cloud control plane.
- **Gap:** None for cloud policy. Editing authority later moves locally for ordinary edits.
- **Action:** Retain. Do not split into microservices without evidence.
- **Dependencies:** Prisma, PostgreSQL, Temporal outbox.
- **Risks:** Premature service split.
- **Blocks other work:** No.

#### Identity, access, and collaboration leases — `apps/api/src/identity/*`, `access.service.ts`, `leases.service.ts`

- **Current:** JWT + refresh rotation, server-side permissions, whole-project lease.
- **Target:** Keep for cloud sessions and shared editing.
- **Gap:** Lease currently gates ordinary local edits.
- **Action:** Retain for shared/cloud sessions. Later separate collaboration leases from offline local edits.
- **Dependencies:** Auth, command bus.
- **Risks:** Removing leases too early breaks collaboration tests and ADR-015 behaviour.
- **Blocks other work:** No, if preserved during local-first work.

#### Command-bus semantics — `command-bus.service.ts`, `packages/contracts/src/commands.ts`

- **Current:** Only mutation path, with idempotency, revision, risk, operation log.
- **Target:** Agents and UI must not write authoritative storage directly. Local editing later needs equivalent transaction semantics.
- **Gap:** Bus writes PostgreSQL today.
- **Action:** Retain semantics. Later apply them on the local journal.
- **Dependencies:** Contracts, access, leases, Prisma.
- **Risks:** A second ungoverned write path.
- **Blocks other work:** Yes, for later SQLite work. Local storage must not bypass these semantics.

#### Credit ledger and model registry — `billing.service.ts`, `apps/api/src/models/*`

- **Current:** Reserve/settle/release; labelled mocks; unverified live models gated.
- **Target:** Append-only credits and transparent generation costs.
- **Gap:** Credit weights remain provisional (ADR-016). Live providers unverified.
- **Action:** Retain.
- **Dependencies:** Temporal generation workflows.
- **Risks:** Rebuilding working billing while media work is underway.
- **Blocks other work:** No.

#### Temporal and outbox — `apps/api/src/worker.ts`, `apps/api/src/temporal/`

- **Current:** Durable generation and brief workflows with transactional outbox.
- **Target:** Temporal for durable workflows.
- **Gap:** Edit/export cloud workflows are not the local render path.
- **Action:** Retain.
- **Dependencies:** PostgreSQL outbox, Python worker.
- **Risks:** Replacing Temporal with ad-hoc jobs.
- **Blocks other work:** No.

#### Python worker boundary — `services/ai-worker`

- **Current:** No product DB ownership in the inspected worker path; Temporal activities; mock and OpenAI adapters; S3 copy.
- **Target:** Python for AI/ML integrations and specialised processing.
- **Gap:** Activity set is narrow. README overstates current responsibilities.
- **Action:** Retain. Do not rebuild working AI plumbing.
- **Dependencies:** Generated contracts, Temporal.
- **Risks:** Moving billing or permissions into Python.
- **Blocks other work:** No.

#### Shared contracts — `packages/contracts`

- **Current:** zod schemas for API, UI, and worker payloads.
- **Target:** Keep as the language-neutral contract source; later generate native bindings if needed.
- **Gap:** No Rust bindings exist.
- **Action:** Retain.
- **Dependencies:** All TypeScript apps; Python contract tests.
- **Risks:** Divergent native types.
- **Blocks other work:** Yes, for engine ABI and local journal design.

#### Local-first privacy rules — `packages/contracts/src/media-index.ts`, `local-media.ts`, ADR-026

- **Current:** Imported masters stay on device; paths are private; indexes are portable.
- **Target:** Local-first editing with optional cloud sync.
- **Gap:** Edit authority is still cloud-side.
- **Action:** Retain as a hard constraint.
- **Dependencies:** Electron store, asset locality.
- **Risks:** Accidental master upload during sync design.
- **Blocks other work:** Yes, for any sync or AI egress design.

#### Electron host during transition — `apps/desktop`

- **Current:** Working sandboxed shell with tested IPC.
- **Target:** Tauri 2 later; Electron until native-engine and host parity.
- **Gap:** Not the long-term host.
- **Action:** Retain now. Do not replace first.
- **Dependencies:** `@acp/ui`, preload bridge.
- **Risks:** Premature Tauri migration before playback and IPC contracts exist.
- **Blocks other work:** No. It is the current host for engine integration.

#### S3-compatible object storage boundary — `apps/api/src/assets/storage.service.ts`, ADR-005

- **Current:** S3 API, tenant-scoped keys, presigned URLs.
- **Target:** S3 in AWS-first portable architecture.
- **Gap:** Production bucket/IAM design not present.
- **Action:** Retain the abstraction.
- **Dependencies:** Cloud assets and generated outputs.
- **Risks:** Binding the product to RustFS-specific APIs. Current code uses the S3 API.
- **Blocks other work:** No.

### 6.2 REFACTOR

#### React editor UI — `packages/ui`

- **Current:** Real workspace chrome, timeline gestures, inspector, agent UX.
- **Target:** React + TypeScript retained; host and engine sit behind adapters.
- **Gap:** UI owns playhead and edit session; editing depends on cloud polling and lease.
- **Action:** Keep screens. Move authoritative edit/playback state behind `PlatformAdapter` and a future engine adapter.
- **Dependencies:** Electron bridge today; Tauri later.
- **Risks:** Rewriting UI while engine contracts are undefined.
- **Blocks other work:** Blocks Tauri, not the first media prototype.

#### Timeline and command model — Prisma composition graph, `timeline.commands.ts`

- **Current:** Working add/trim/move/split/ripple/J-L/effects. `AddClip` does not auto-link A/V.
- **Target:** Shared composition model for all seven workspaces, local journal, engine timeline.
- **Gap:** Cloud-authoritative; undo is latest reversible operation only; A/V pairing is incomplete on add.
- **Action:** Document current behaviour before any replacement. Keep command names unless an ADR changes them.
- **Dependencies:** Contracts, command bus.
- **Risks:** Replacing the timeline before understanding current behaviour.
- **Blocks other work:** Yes, for local journal and engine timeline.

#### `@acp/media-local` — `packages/media-local`

- **Current:** Probe, index, compile, proxy, export via FFmpeg CLI. Useful behavioural reference.
- **Target:** FFmpeg remains for codecs, inspection, transcode, and appropriate export. Runtime playback moves to Rust + FFmpeg libraries.
- **Gap:** No library decode, no clock, CLI-only.
- **Action:** Keep as reference implementation and test oracle. Do not delete when the prototype starts. Do not treat a CLI wrapper as the native engine.
- **Dependencies:** PATH FFmpeg today.
- **Risks:** Discarding proven export behaviour; or promoting the CLI path as “native”.
- **Blocks other work:** Yes, as the oracle for Phase C comparison. Not as the future playback core.

#### Prisma graph — `apps/api/prisma/schema.prisma`

- **Current:** Cloud system of record, including edits.
- **Target:** PostgreSQL remains for accounts, billing, and cloud metadata. Local edits eventually live in SQLite.
- **Gap:** Edit tables currently live in Postgres.
- **Action:** Later split editing authority after local transaction semantics exist. Do not migrate schema first.
- **Dependencies:** Command bus, assets, operations.
- **Risks:** Dual writes; irreversible migration without a portable export.
- **Blocks other work:** Yes, for SQLite implementation. Schema change is not the first step.

#### Color workspace — `ColorPage.tsx`

- **Current:** Enabled page with gallery, muted viewers, and wheels labelled Lift/Gamma/Gain/Sat. Wheels write `brightness` / `contrast` / `saturation`.
- **Target:** Meaningful Color workspace before stable release.
- **Gap:** Not a professional grade pipeline. Viewers are muted HTML media. Docs still call Color deferred.
- **Action:** Retain the page as a starting surface. Do not claim Color completeness. Define the Color workspace in Phase A.
- **Dependencies:** Clip effects, preview engine, command bus.
- **Risks:** Shipping renamed brightness controls as a grade suite.
- **Blocks other work:** No.

#### Desktop E2E — `apps/desktop/e2e`

- **Current:** Journey, local-first, and workspace specs. Local only. Not in CI.
- **Target:** Regression baseline across host and engine changes.
- **Gap:** CI omission; no playback or performance coverage.
- **Action:** Keep as functional baseline. Add to CI later. Extend rather than replace.
- **Dependencies:** API, Temporal, Python worker, Mailpit, FFmpeg, Electron.
- **Risks:** Engine work landing without desktop regression.
- **Blocks other work:** No, but Phase C acceptance should keep these journeys passing on Electron.

#### Docs and ADRs — `docs/ARCHITECTURE_DECISIONS.md` and related docs

- **Current:** ADR-004/007/012/015/026/027 and status docs describe the Electron/Postgres editor. Several status rows are stale.
- **Target:** ADRs record the approved target after reconciliation.
- **Gap:** Conflicts listed in section 7.
- **Action:** Supersede only in Phase A after this audit. Do not rewrite history in the first implementation step.
- **Dependencies:** Product-owner approval of this document.
- **Risks:** Implementing against stale ADRs.
- **Blocks other work:** Yes, for authorised architecture changes. Not for baseline measurement.

#### Project Management and AI Studio surfaces

- **Current:** `ProjectsScreen` and docked `AgentTab`. Brief/generation/edit tools exist.
- **Target:** Separate Project Management and AI Studio, with AI generation as an equal pillar.
- **Gap:** Surfaces are not product-separated.
- **Action:** Define both surfaces in Phase A. Implement progressively. Reuse existing command and generation flows.
- **Dependencies:** Identity, billing, generation workflows.
- **Risks:** Rebuilding working AI integrations to create a new shell.
- **Blocks other work:** No.

### 6.3 REPLACE

Replacement is of the long-term role, not an immediate deletion.

#### HTML program preview as final architecture — `DualViewers.tsx`

- **Current:** Single muted clip, no composite, React clock, no audible program audio, no playhead-driven media clock.
- **Target:** Genuine playback, seeking, clock management, and A/V sync on one timeline clock.
- **Gap:** Preview cannot represent the Deliver composite.
- **Action:** Keep as current UX. Replace after native playback exists.
- **Dependencies:** Rust engine, composition model, audio output.
- **Risks:** UI polish on a non-engine preview.
- **Blocks other work:** Yes, for professional Edit, Cut, Color, Fairlight, and Deliver preview.

#### JSON device store as long-term local project store — `LocalMediaStore`

- **Current:** Path bindings and caches in `userData` JSON (`${projectId}.json`).
- **Target:** SQLite + filesystem as eventual local editing store. Bindings remain device-private.
- **Gap:** JSON is not a transactional project database.
- **Action:** Keep until SQLite schema, identity, and recovery are specified. Bindings must survive migration.
- **Dependencies:** Local-first specification.
- **Risks:** Losing path bindings; treating JSON as project authority.
- **Blocks other work:** No, if preserved.

#### Cloud lease as a requirement for ordinary local edits — `ProjectScreen.tsx` `canEdit`, command `requiresLease`

- **Current:** Trim/split/undo and other edit commands require API + lease.
- **Target:** Ordinary editing works offline. Leases remain for multi-session collaboration.
- **Gap:** Offline editing is blocked.
- **Action:** Replace that requirement for local sessions after a local journal exists.
- **Dependencies:** Local transaction semantics, identity cache policy.
- **Risks:** Offline edits conflicting with cloud authority; permission bypass.
- **Blocks other work:** Yes, for the local-first product promise.

#### TypeScript FFmpeg CLI runtime as the long-term playback engine — `ffmpeg.ts`, `FfmpegMediaEngine`

- **Current:** Proven probe/index/export path via CLI.
- **Target:** Rust engine using FFmpeg libraries for decode; Rust owns clock, seek, schedule, and A/V sync. CLI remains appropriate for inspection, transcode, and some export tasks.
- **Gap:** No library decode or native clock.
- **Action:** Replace the playback runtime only after a prototype matches required behaviour. Keep CLI inspection/export until a better path is proven. A CLI shell-out prototype must not be accepted as the native engine.
- **Dependencies:** FFmpeg library packaging, licence clearance, Rust toolchain.
- **Risks:** Shipping another CLI wrapper; licence violation if GPL builds are redistributed casually.
- **Blocks other work:** Yes, for genuine playback and later workspace implementation.

### 6.4 DEFER

- Tauri 2 host migration, until engine and IPC parity exist.
- GStreamer adoption, unless later evidence justifies it. No premature adoption.
- wgpu production compositor, until benchmarks exist.
- `project-sync` and cloud edit sync, until local journal and conflict rules exist.
- AWS ECS/RDS/OTel/Sentry production rollout.
- Next.js web client.
- Native mobile apps. `@acp/mobile-adapters` is a contract stub.
- Plugin ecosystem.
- Redis application use. Provisioned and unused; ADR-006 already treats it as non-authoritative.
- Signed updates and notarized installers.
- Fairlight advanced buses/automation and Fusion node graphs/tracking/keying until after their MVP scopes. Architecture definition for all seven workspaces is not deferred; see amendment 2, Correction D, and Phase A.

### 6.5 VALIDATE

- Native decode through FFmpeg libraries, with Rust-owned seek, clock, and A/V sync.
- 1080p playback and editing on 8 GB RAM / integrated GPU.
- 4K import, editing, and export.
- wgpu versus CPU fallback.
- macOS host and media behaviour.
- SQLite transaction/recovery design against current command semantics.
- Preview/export golden-frame consistency.
- FFmpeg build, GPL/LGPL, codec patent, packaging, and redistribution obligations.
- Sustained-workload memory, CPU/GPU utilisation, seek responsiveness, playback stability, and background-render contention.
- Whether the current Windows GPL FFmpeg PATH build is acceptable for development only.

No benchmark numbers were collected in this audit. No acceptance thresholds are invented here.

---

## 7. Contradictions, unknowns, and outstanding decisions

### 7.1 Verified facts

- Product runtime is Electron + React + NestJS + PostgreSQL + Temporal + Python + TypeScript/FFmpeg CLI.
- Preservation HEAD is `647b391e65b57ac5c3b93c6f2e873641c57e2f89`.
- Ordinary edits require network, auth, revision, and lease.
- Preview and export are different pipelines.
- CI does not run desktop E2E or performance benchmarks.
- No playback benchmark suite exists.
- No Tauri, SQLite, wgpu, GStreamer, or OpenTelemetry implementation exists in product code.
- Color is implemented as a partial page even though status docs still call it deferred.
- This machine’s PATH FFmpeg is a GPL full build with libx264/libx265.
- Rust and GStreamer commands were unavailable on this machine at inspection.

### 7.2 Conflicting ADRs and documentation

| Source | Conflict with approved target or current source |
|---|---|
| ADR-004 | PostgreSQL is system of record for all authoritative state. Target: SQLite eventual local editing authority. |
| ADR-006 | Hosting undecided. Redis provisioned but unused. Target is AWS-first; Redis remains optional until needed. |
| ADR-007 | Electron is the desktop host. Target: Tauri 2 later, Electron until parity. |
| ADR-012 | Graph schema version currently `1`. Prisma composition comment says version `2`. |
| ADR-015 | Whole-project cloud lease. Target: ordinary offline editing. |
| ADR-026 | Graph + command bus remain authoritative; local caches are not a second source of truth. Target: local journal becomes editing authority, with no competing Postgres writes. |
| ADR-027 | No Qt/Rust rewrite; Color / Fusion / Fairlight later. Target: Rust engine; seven workspaces before stable release. Source already enables a partial Color page. |
| `docs/specs/SYSTEM_ARCHITECTURE_SPEC.md` | Electron/Nest/Postgres/Redis baseline. |
| `docs/SYSTEM_ARCHITECTURE.md` | PostgreSQL remains source of truth for committed edits. |
| `docs/IMPLEMENTATION_STATUS.md` | Partially stale versus current editor, tests, and Color page. |
| `docs/research/RESOLVE_LIKE_EDITOR_REFERENCES.md` | First slice described as Media/Edit/Deliver; Color deferred. |
| `docs/specs/PRD.md` | Still records CapCut-oriented discovery language. ADR-027 says owner decision wins. |
| `services/ai-worker/README.md` | Broader than implemented activities. |
| Open decisions in ADR register | Hosting, commercial terms, credit weights, storage quotas remain open in current ADRs. Target now settles AWS-first direction at architecture level; commercial terms remain open. |

### 7.3 Decisions already settled by the approved target

Pending ADR updates, these are settled for transition planning:

- Tauri 2 is the long-term host; Electron stays until parity.
- Rust is the native media language.
- FFmpeg libraries are required for actual decode in the native engine.
- Rust owns playback clocks, seeking, scheduling, and A/V sync.
- FFmpeg CLI remains appropriate for inspection, transcoding, and some export tasks.
- A CLI-only prototype is not a native engine.
- SQLite is eventual local editing authority.
- PostgreSQL remains cloud authority for accounts, billing, and cloud metadata.
- SQLite and PostgreSQL must not compete as writers of the same project.
- FFmpeg is required; GStreamer is not adopted prematurely.
- wgpu is evaluated by benchmark, not assumed.
- NestJS modular monolith, Temporal, and Python workers stay.
- Seven workspace architectures are defined before implementation.
- Licensing research starts before production implementation.
- Performance validation is continuous after baseline measurement.

### 7.4 Outstanding decisions

Historical outstanding-decision list from the earlier inspection. Later numbered owner decisions, the Owner Decision Register, Stage 2 blueprint reconciliation, and Stage 3 findings control current status. This list is preserved as historical evidence and is not current authority.

These still need evidence or an explicit later ADR. Full labelled register lives in [`TARGET_ARCHITECTURE_BLUEPRINT.md`](TARGET_ARCHITECTURE_BLUEPRINT.md).

- Engine process model (sidecar / in-process / hybrid) — VALIDATE.
- Clock-master strategy — VALIDATE.
- Local project service implementation language — PROPOSAL TypeScript domain; VALIDATE if Rust journal.
- Exact media import policy (reference vs managed vs hybrid details) — VALIDATE; hybrid documented as proposal.
- Multiple sequences — VALIDATE.
- Exact Fusion contract fields beyond MVP scope — PROPOSAL/VALIDATE.
- Sync conflict resolution — VALIDATE.
- Collaboration authority handoff — VALIDATE.
- Offline entitlement grace period — VALIDATE.
- FFmpeg and codec licensing/distribution — VALIDATE.
- Hardware decoding — VALIDATE.
- wgpu and rendering backend — VALIDATE.
- CLI export versus engine export after conformance — VALIDATE.
- Tauri migration timing — APPROVED direction, timing VALIDATE after parity.
- Local database encryption — VALIDATE.
- Performance thresholds — VALIDATE after Phase B baselines.
- Redis responsibilities — DEFERRED/VALIDATE until measured need.
- Linked audio/video defaults on AddClip — VALIDATE.
- Exact local/cloud record split and read-only cloud projections.
- Credit weights, provider commercial terms, storage quotas.
- Whether consumer AI subscriptions include API access — do not assume they do.
- Product naming: Fusion/Fairlight versus current Composite/Audio labels.
- When to add desktop E2E and benchmarks to CI.

### 7.5 Hidden dependencies

- Desktop E2E requires API, Temporal, Python worker, Mailpit, FFmpeg, and Electron.
- Local render depends on PATH FFmpeg.
- UI editability depends on lease acquisition and API reachability.
- Generated JSON schemas are committed artifacts for Python contract tests.
- `@acp/media-local` depends on system FFmpeg, not a bundled binary.
- `pnpm-workspace.yaml` does not include `services/ai-worker`; Python CI is a separate job.
- `projects.module.ts` is currently status-dirty on this branch.
- GPL study clones in `reference/` must stay out of `@acp/ui`.
- Native engine work depends on a Rust toolchain that is absent on this machine.

### 7.6 Technical debt and migration risks

- Split-brain if SQLite and PostgreSQL both accept edits.
- Offline work blocked until lease/command locality changes.
- Timeline replacement without a captured behaviour inventory.
- Preview work that never converges with export.
- Stale docs causing a wrong migration baseline.
- `AddClip` without linked A/V, while J/L later assumes pairs.
- Latest-only undo versus a durable local undo/redo stack.
- PATH-resolved FFmpeg and GPL build configuration.
- No macOS evidence.
- Status-dirty `projects.module.ts` on the transition branch.

### 7.7 Security, licensing, data integrity, and performance concerns

**Security**

- Electron sandbox, trusted IPC, CSP, and `safeStorage` are present and should be retained through host migration.
- Client and agent claims are re-validated server-side today. Local-first editing must preserve permission enforcement; offline mode is not an authorisation bypass.
- Local director path redaction and no-master-upload rules remain mandatory.
- Provider keys stay on the worker. `main.py` strips `SSLKEYLOGFILE`.

**Licensing**

- This machine’s FFmpeg is `--enable-gpl --enable-version3` with libx264/libx265. Redistribution obligations are unresolved.
- No repository `LICENSE` file was found by filename search during this inspection.
- Kinoklip and Picasso are GPL-3.0 and study-only.
- Codec patent exposure for H.264/H.265 is unresolved.
- FFmpeg CLI usage in development is not the same as shipping libraries or binaries.

**Data integrity**

- Command bus transactions and operation log are the current integrity mechanism.
- JSON device bindings have no transactional journal.
- Undo refuses non-latest operations.
- Crash logging exists; project crash recovery does not.
- Dual authority is currently a future risk, not a current dual-write implementation.

**Performance**

- No measurements were taken in this audit.
- Current preview is not a representative engine workload.
- 8 GB / iGPU / 1080p / 4K claims are unvalidated.
- Background FFmpeg render contention with UI playback is unmeasured.

### 7.8 Features that appear implemented but are partial or stubbed

- Cut / Composite / Audio pages: disabled tabs in `PageBar.tsx`.
- Color: visual page with simplified grade controls and muted viewers.
- Preview: not a compositor; muted; React-clocked.
- `PreviewCanvas.tsx`: present, not the active program viewer.
- Fairlight/Fusion: absent as pages.
- Mobile adapters: contract re-exports and a documented slice list only.
- Live OpenAI/Gateway providers: unverified or gated.
- Color scopes, Fairlight mixer, Fusion node graph: not implemented.
- `MediaEngine`: encode-args and capability probe, not playback.
- Hardware/native pipelines: `docs/IMPLEMENTATION_STATUS.md` itself says they remain post-alpha.
- M15 fidelity: status notes remaining face/transcript mock inputs.
- Crash recovery: crash log exists; no project recovery store.
- Organisations: schema and permission resolution exist; invite/member UI deferred.
- Interchange export exists; import does not.
- Native engine naming in `@acp/media-local` overstates current capability.

---

## 8. Amendments incorporated

### Amendment 1 — Genuine Rust-native media engine

The native engine requirement is now explicit:

1. Actual media decoding uses FFmpeg underlying libraries (`libavformat`, `libavcodec`, and related libraries as required), not a claim based on spawning the `ffmpeg` executable.
2. Rust owns playback clocks, seeking, scheduling, and audio/video synchronization.
3. Audio and video play against the same timeline clock.
4. FFmpeg CLI remains appropriate for inspection, transcoding, and export tasks where a process boundary is justified.
5. A prototype that merely shells out to FFmpeg and reports success is not a native engine and fails Phase C.

`@acp/media-local` remains the behavioural oracle for probe/export. It is not the target playback architecture.

### Amendment 2 — Define all seven workspaces early

Phase A must define responsibilities, interfaces, data requirements, and workflows for:

- Media
- Cut
- Edit
- Fusion
- Color
- Fairlight
- Deliver

Implementation remains progressive. Workspace architecture is not postponed to Phase F.

Product language uses original branding. Current source labels Composite and Audio. The approved target names Fusion and Fairlight. Phase A must map those names without copying proprietary UI, icons, trademarks, or GPL reference source.

Project Management and AI Studio are defined in the same specification pass.

### Amendment 3 — Continuous performance validation

Phase B establishes a repeatable benchmark system. Later phases continue to use it.

The system must measure at least:

- 8 GB RAM systems
- Integrated graphics
- 1080p playback and editing
- 4K import, editing, and export
- Memory consumption under sustained workloads
- CPU/GPU utilisation
- Seek responsiveness and playback stability
- Background rendering and resource contention

This audit invents no thresholds. Phase B records baselines. Explicit acceptance targets are set only after those baselines exist.

### Amendment 4 — Stronger local-first architecture specification

Before SQLite becomes authoritative local editing storage, Phase A/E must define:

- Local transaction boundaries
- Project identity and versioning
- Undo/redo semantics
- Autosave and crash recovery
- Conflict resolution
- Project portability
- Migration from existing PostgreSQL project data

Competing authoritative writes to the same project from SQLite and PostgreSQL are prohibited. A project has one editing authority at a time. Cloud copies, if any, are projections, backups, or sync payloads, not a second live editor.

### Amendment 5 — Dedicated licensing and distribution workstream

Licensing research starts in Phase A and continues in parallel. It is not postponed to Phase I.

Investigate:

- FFmpeg build configuration
- GPL/LGPL obligations
- Codec patent considerations
- Third-party dependency licensing
- Commercial distribution requirements
- Packaging and redistribution obligations

Current evidence to carry forward: the inspected Windows PATH FFmpeg is a GPL full build; Electron packaging does not currently document a redistributable FFmpeg; study clones are GPL-3.0.

### Final review corrections (required for Phase A)

These corrections close gaps identified when the audit, blueprint drafts, and final review were read together. They constrain the **target** specification. They do not claim the current product already implements them.

#### Correction A — Filesystem and SQLite transaction boundaries

SQLite transactions cannot atomically commit filesystem creates, moves, or deletes. Current local media (`LocalMediaStore`) writes JSON bindings after hashing user paths; there is no staged-operation record and no startup recovery of interrupted file work.

**Required protocol for any future SQLite + filesystem project store:**

1. Allocate `operationId` and record durable intent (type, targets, temp paths, expected hashes, state `STARTED`).
2. Write filesystem outputs to temporary names on the same volume where possible.
3. Validate size, hash, probe, and readability.
4. Commit logical database metadata and journal in one SQLite transaction; mark state `DB_COMMITTED`.
5. Finalise filesystem names with atomic rename where supported; otherwise copy-then-replace with validation.
6. Mark `COMPLETED`.

**Recovery after database commit must not claim to roll back that committed transaction.** Use retryable finalisation, a compensating transaction, or an explicit `RECOVERY_REQUIRED` state. Before DB commit, leave originals untouched and delete temps. Protect original user media: never modify or delete externally owned originals as part of project operations. Relink already requires SHA-256 match (`relinkWithDialog`); that rule remains.

Applies to media import, proxy creation, asset movement/deletion, packaging, export, and relinking. Detail belongs in the target blueprint and Phase A local-first specification.

#### Correction B — Timeline and audio-device clock domains

Current preview advances `playheadSeconds` with `requestAnimationFrame` in `DualViewers.tsx`. That is not the target clock model.

**Required distinction:**

- **Authoritative composition/timeline time** — user-facing playhead authority.
- **Physical audio-device sample clock** — including output latency.
- **Video presentation scheduling** — which composed frame is shown for the current timeline interval.
- **Clock-domain mapping** — conversions among timeline time, source PTS, sample index, and device time.

Bounded drift correction may resample audio or delay/repeat video presentation. Clock correction must never unexpectedly move the user’s playhead. Underruns pause or hold and resume from the same timeline time. Device change/disconnection pauses, freezes timeline time, rebuilds mapping, then resumes after buffers refill. The final clock-master strategy (device-master, timeline-master, or hybrid) remains **VALIDATE**.

#### Correction C — Preview/export equivalence

Preview and export are different pipelines today (HTML single-clip preview versus FFmpeg `compileComposition`). Target requires a shared rendering-semantics specification covering track ordering, transforms, scaling, alpha, colour and effect order, audio gain/mix/duck, frame-rate conversion, variable-frame-rate sources, and CPU/GPU precision tolerances.

Conformance tests must use shared composition snapshots. Do not promise bit-identical output unless proven necessary and achievable. CLI export remains acceptable only if it passes the same rendering-semantics conformance suite.

#### Correction D — Fusion MVP is distinct from Edit multi-track preview

Current Composite tab is disabled (`PageBar.tsx`). Edit overlap warning tells users to render on Deliver. Export can overlay tracks.

**Target:** Fusion is a distinct compositing workspace. Edit keeps ordinary multi-track stacking. Fusion MVP must include composite objects, layer order, position/scale/rotation/opacity, basic masking, foreground/background compositing, live preview on the shared engine path, and reversible application to the timeline. Advanced node graphs, tracking, and keying are later unless separately justified. Current `ClipEffects` / `ClipTransform` lack rotation, opacity, masks, and composite references — Phase A must extend contracts before implementation.

#### Correction E — Local-project crash recovery limits

Current product has crash JSONL (`crash-log.ts`) and no project recovery store.

**Required recovery cases:** interrupted filesystem operations, missing/corrupt bindings, interrupted snapshots, incomplete exports, interrupted schema migrations, SQLite corruption, and backup restoration.

**Hard limit:** an operation journal cannot repair arbitrary SQLite corruption. On corruption, fail closed and restore from a validated backup/package. Incomplete exports must never be presented as success. Backup restore validates schema version, integrity, journal continuity, and media hashes before use.

### Resolved contradictions (final review)

| Issue | Resolution for planning |
|---|---|
| Sidecar as default process model | Premature. Engine process model remains VALIDATE. |
| Cached cloud permissions for offline edit | Ordinary local editing must not require live or cached cloud permission checks. Cloud features still use NestJS permissions. |
| Fusion equated to Edit overlay preview | Rejected. Fusion MVP is Correction D. |
| Crash recovery = journal replay always | Rejected for SQLite corruption. See Correction E. |
| CLI export vs preview consistency | Allowed only under shared rendering-semantics conformance (Correction C). |
| Local project service language | PROPOSAL: TypeScript domain + SQLite; Rust consumes snapshots. Rust journal ownership remains VALIDATE. |

### Remaining technical risks (carry into blueprint)

- Preview/export divergence if CLI export and Rust preview implement different graphs.
- Filesystem/DB split-brain without staged operations.
- False recovery claims if journal replay is treated as SQLite repair.
- Clock correction that moves the playhead.
- Duplicated domain apply logic across NestJS and a local service.
- Import-by-reference versus managed copies left undecided (hybrid proposal; exact policy VALIDATE).
- Fusion under-scoped relative to the seven-workspace release rule.
- FFmpeg/GPL/codec licensing unresolved for distribution.
- 8 GB / iGPU / 4K unmeasured.
- Offline collaboration and entitlement handoff ambiguous.
- Blueprint and audit must stay distinct: this file is current state; the companion is target.

---

## 9. Proposed transition sequence

The sequence avoids:

- Rewriting the entire application
- Migrating Electron to Tauri prematurely
- Building SQLite sync before defining local transaction semantics
- Replacing the timeline before understanding its current behaviour
- Splitting the NestJS modular monolith without evidence
- Adopting GStreamer or wgpu without benchmarks
- Rebuilding working AI integrations unnecessarily

Independent research and preparatory work may run in parallel where noted. Implementation of a later phase still waits on its prerequisites.

No arbitrary performance thresholds are prescribed.

### Parallel workstreams allowed from Phase A onward

These may proceed without waiting for engine code:

- ADR and documentation reconciliation
- Seven-workspace and surface specification
- Local-first semantic specification
- Licensing and distribution research
- Benchmark harness design
- Timeline behaviour inventory from current source and tests
- Toolchain planning for Rust, without changing product runtime

These must not proceed in parallel as implementation:

- Tauri host rewrite
- SQLite as authority
- Cloud edit sync
- wgpu or GStreamer adoption
- NestJS service split

---

### Phase A — Architecture specification and reconciliation

**Objective:** Record the approved target, workspace architecture, engine ABI, local transaction semantics, and licensing scope without changing runtime behaviour.

**Scope:**

- ADR supersessions for host, media engine, edit authority, leases, and workspace release criteria.
- Engine ABI draft: library decode, Rust clock/seek/sync, CLI roles, preview/export consistency contract.
- Seven workspace definitions: responsibilities, interfaces, data, workflows — including Fusion MVP as a distinct composite workspace (Correction D).
- Project Management and AI Studio definitions.
- Local-first specification covering transaction boundaries, staged filesystem operations (Correction A), identity/versioning, undo/redo, autosave/crash recovery with corruption limits (Correction E), conflict resolution, portability, hybrid import proposal, and Postgres migration.
- Clock-domain requirements (Correction B); clock-master strategy remains VALIDATE.
- Shared rendering-semantics specification and conformance plan (Correction C).
- Explicit single-writer rule for each project; ordinary local editing without cloud lease or cached cloud permission checks.
- Licensing workstream kickoff and inventory.
- Current timeline behaviour inventory.
- Keep [`TARGET_ARCHITECTURE_BLUEPRINT.md`](TARGET_ARCHITECTURE_BLUEPRINT.md) and this audit consistent.

**Prerequisites:** Architecture documentation pass complete. Repository remains on the preservation baseline for implementation starts.

**Deliverables:**

- Updated ADRs (after explicit authorisation; not part of this documentation-only pass).
- Workspace architecture specification.
- Engine ABI draft.
- Local-first specification.
- Timeline behaviour inventory.
- Licensing research plan and initial findings log.
- Outstanding-decision register.

**Acceptance criteria:**

- No ambiguous edit-authority owner.
- All seven workspaces have written responsibilities and interfaces.
- Native-engine definition excludes CLI-only prototypes.
- Local-first spec exists before any SQLite implementation.
- Licensing research has started and recorded the current FFmpeg situation.
- No product runtime behaviour change.

**Tests and benchmarks:** Document review. No performance thresholds.

**Risks:** Specifying Fusion/Fairlight by copying proprietary or GPL reference UI; writing ADRs that imply implementation has already moved.

**Must not be changed yet:** Electron runtime, command bus, Postgres schema, UI behaviour, `@acp/media-local` runtime, package manifests.

**Blocks:** Authorised implementation of later phases.

---

### Phase B — Baseline measurement and test infrastructure

**Objective:** Measure the current Electron/FFmpeg product and establish a repeatable benchmark system that later work must keep using.

**Scope:**

- Startup, import, preview seek, export, and memory on the current Windows baseline.
- Harness design covering 8 GB RAM, integrated graphics, 1080p playback/editing, 4K import/editing/export, sustained memory, CPU/GPU utilisation, seek responsiveness, playback stability, and background-render contention.
- Fixture list and repeatable run procedure.
- Record raw results. Do not invent pass/fail bars.
- Identify CI gaps: desktop E2E and benchmarks are currently local/absent.

**Prerequisites:** Phase A inventory of current preview/export behaviour. Runnable preserved baseline. FFmpeg available.

**Deliverables:**

- Benchmark harness and fixtures.
- Raw baseline report for the current product.
- List of unmeasured targets, including macOS.
- Proposed acceptance-target process: targets are written only after baseline review.

**Acceptance criteria:**

- Measurements are repeatable.
- Current HTML preview limitations are recorded rather than scored as professional playback.
- No invented thresholds.
- Electron functional journeys remain the behavioural baseline.

**Tests and benchmarks:** Baseline runs only. Existing unit/integration/E2E remain regression checks. This phase may document that E2E is not in CI; it does not have to add CI yet unless separately approved.

**Risks:** Benchmarking the HTML preview as if it were the future engine; using one high-end GPU machine as the only baseline.

**Must not be changed yet:** Preview architecture, engine, storage authority, host.

**Parallel:** Licensing research and workspace specification may continue.

---

### Phase C — Rust media-engine prototype

**Objective:** Prove a genuine native media path beside Electron. Retire uncertainty about library decode, clock, seek, and A/V sync.

**Scope:**

- One crate/CLI or equivalent isolated prototype.
- FFmpeg libraries for decode.
- Rust-owned playback clock, seeking, scheduling, and A/V sync.
- Audio and video on the same timeline clock.
- Inspect via CLI or libraries, as specified in Phase A.
- Play/pause, seek, drift observation, and a trim/export comparison against current `@acp/media-local`.
- Keep the prototype out of the product UI until acceptance.

**Prerequisites:**

- Phase A ABI and native-engine definition.
- Phase B harness and fixtures.
- Rust toolchain installed after approval.
- Licensing notes sufficient to choose a development FFmpeg library build. Production redistribution can remain unresolved, but the prototype build configuration must be recorded.

**Deliverables:**

- Prototype source and tests.
- Recorded FFmpeg library versions and licence flags.
- Comparison against current ffprobe/export oracle.
- Benchmark results using the Phase B harness.

**Acceptance criteria:**

- Decode is performed through FFmpeg libraries.
- Pause freezes the timeline clock.
- Seek lands on the requested media time within a tolerance set after baseline/prototype measurement, not invented here.
- Audio and video remain aligned to the same clock for the prototype fixtures.
- Unsupported media fails cleanly.
- A CLI-only shell-out is rejected.
- Electron E2E still passes; product preview is unchanged.

**Tests and benchmarks:** Prototype unit tests; seek/sync fixtures; Phase B harness; existing desktop E2E on Electron.

**Risks:** Accidental GPL redistribution; claiming success from CLI wrappers; GPU path started before CPU correctness.

**Must not be changed yet:** Tauri, SQLite, UI rewrite, GStreamer, wgpu requirement, command-bus contracts, local authority.

**Blocks:** Professional playback, preview/export consistency, later workspace implementation.

---

### Phase D — Timeline and composition architecture

**Objective:** Understand current clip semantics, then define the shared composition architecture used by the engine and all workspaces.

**Scope:**

- Capture current Add/Trim/Move/Split/Ripple/J-L/effects/undo behaviour, including `AddClip` non-pairing and `ensureVideoAudioPair`.
- Define composition interfaces needed by Media, Cut, Edit, Fusion, Color, Fairlight, and Deliver.
- Implement equivalent native timeline operations only after the inventory exists.
- Keep preview/export consuming the same composition snapshot contract where possible.

**Prerequisites:** Phase C clock/timebase. Phase A workspace and timeline inventories.

**Deliverables:**

- Golden timeline cases derived from current commands.
- Composition architecture covering tracks, links, effects, audio, and future workspace data.
- Native operation prototype or engine module matching captured cases.

**Acceptance criteria:**

- Native operations match current command results for captured cases, or documented ADR-approved differences.
- Workspace specs can consume the composition model without inventing a second timeline.
- Command names remain stable unless an ADR changes them.

**Tests and benchmarks:** Golden command cases; composition snapshot fixtures; Phase B/C playback fixtures extended to multi-clip timelines.

**Risks:** Replacing the timeline from UI intuition; dropping J/L or ripple behaviour; designing Fusion/Fairlight data too late.

**Must not be changed yet:** Cloud command-bus contract names without ADR; SQLite authority; Tauri.

**Depends on:** Phase C. Workspace implementation in Phase F depends on this phase.

---

### Phase E — Local-first project architecture

**Objective:** Define and then implement local transaction semantics before SQLite becomes authoritative.

**Scope:**

- Implement the Phase A local-first specification.
- Local journal, undo/redo, autosave, crash recovery.
- Versioned portable project format.
- Migration from PostgreSQL snapshots and JSON path bindings.
- Offline ordinary editing.
- Single-writer enforcement: SQLite and PostgreSQL must not both accept authoritative edits to the same project.
- Collaboration leases remain for shared sessions, with a specified handoff.

**Prerequisites:**

- Timeline semantics and engine ABI.
- Local-first specification approved.
- Licensing notes for any bundled native libraries.
- Migration plan for existing cloud projects.

**Deliverables:**

- Schema and journal design.
- Migration tool or procedure.
- Recovery tests.
- Offline E2E.
- Authority-mode documentation: local editing versus cloud collaboration.

**Acceptance criteria:**

- Edit/save/reopen/undo works without network for ordinary local edits.
- Crash recovery restores the last durable committed journal state on an intact database; staged filesystem operations recover via finalisation, compensation, or `RECOVERY_REQUIRED` (never by pretending a committed SQLite transaction was rolled back).
- SQLite corruption fails closed and restores only from a validated backup/package; the journal does not repair arbitrary corruption.
- Path bindings survive migration; externally owned originals are never deleted by project deletion.
- No silent overwrite.
- No competing SQLite/Postgres authoritative writes.
- Billing, auth, and cloud metadata remain in PostgreSQL.
- Agents still mutate through local command/approval rules for local projects, and NestJS permission checks for cloud/collaboration/generation features.

**Tests and benchmarks:** Crash-injection at each staged-operation state; recovery tests; offline E2E; migration fixtures from current Postgres projects; Phase B harness re-run on local open/save.

**Risks:** Dual writes; lost bindings; permission bypass; migrating schema before semantics; false recovery claims.

**Must not be changed yet:** Postgres billing/auth; Tauri; cloud sync protocol; working AI worker contracts.

**Must not happen earlier:** SQLite implementation before this specification is complete.

---

### Phase F — Professional workspace development

**Objective:** Make the seven workspaces meaningful on the shared engine and local project architecture.

**Scope:**

- Implement Media, Cut, Edit, Fusion, Color, Fairlight, and Deliver according to Phase A specs.
- Use original product branding.
- Progressive implementation is allowed. Stable public release still requires meaningful functionality in all seven.
- Project Management and AI Studio progress without rebuilding working generation, billing, or agent command paths.
- Preview and export converge on consistent processing.

**Prerequisites:** Native playback, composition architecture, local store. Workspace specs from Phase A.

**Deliverables:**

- Workspace acceptance notes for each of the seven pages.
- Updated E2E covering each workspace’s minimum workflow.
- Benchmark re-runs for 1080p and 4K workspace operations.

**Acceptance criteria:**

- Each workspace has a coherent workflow, not a disabled tab.
- Edit/Cut/Color/Fairlight preview use the engine clock, not muted HTML as the professional path.
- Deliver uses processing consistent with preview for supported operations.
- AI generation remains available and permissioned.
- Existing AI integrations are extended, not rewritten without cause.

**Tests and benchmarks:** Workspace E2E; engine preview/export consistency tests; continuous Phase B harness.

**Risks:** UI-first pages on the old preview; copying Resolve/GPL layouts; declaring Color complete because wheels exist.

**Must not be changed yet:** Tauri, unless Phase H prerequisites are already independently met. NestJS split. GStreamer/wgpu without benchmark evidence.

---

### Phase G — Optional cloud synchronization

**Objective:** Sync projects without compromising local authority or single-writer integrity.

**Scope:**

- Optional cloud sync of portable project data.
- Conflict resolution from the local-first spec.
- Resume after interruption.
- Masters remain local by default unless the user opts into upload/share/cloud render.
- PostgreSQL stores cloud metadata and sync records, not a second live editor.

**Prerequisites:** Local journal, identity/versioning, conflict rules, authority mode.

**Deliverables:** Sync protocol, conflict UX, recovery tests.

**Acceptance criteria:**

- Interrupted sync resumes.
- Conflicts remain recoverable.
- Offline edit path still works with sync disabled.
- No competing authoritative writes.

**Tests and benchmarks:** Sync interruption/resume; conflict fixtures; no regression of offline E2E.

**Risks:** Building sync before journal semantics; uploading masters by default; last-write-wins data loss.

**Must not be changed yet:** Local authority model; AI privacy boundary; Tauri unless Phase H is separately unblocked.

---

### Phase H — Tauri migration

**Objective:** Move the React app to Tauri 2 after engine, local store, and IPC contracts are stable.

**Scope:**

- Implement `PlatformAdapter` on Tauri.
- Secure storage, file dialogs, local media protocol, engine IPC.
- Windows and macOS builds.
- Keep Electron until parity is proven.

**Prerequisites:** Native engine integrated behind a host-neutral adapter; local project store; E2E journeys defined independently of Electron internals.

**Deliverables:** Tauri host, parity matrix, Windows/macOS build notes.

**Acceptance criteria:**

- Existing E2E journeys pass on the new host.
- Token storage, local media privacy, and engine playback match Electron behaviour.
- Electron remains available until parity is accepted.

**Tests and benchmarks:** Host E2E; Phase B harness on Tauri; macOS first evidence if not collected earlier.

**Risks:** Premature migration; rewriting UI during host swap; engine ABI drift.

**Must not be changed yet:** Engine ABI during the host swap; command semantics; licence-uncleared native binaries.

---

### Phase I — Production readiness

**Objective:** Packaging, observability, AWS deployment, licensing clearance, and hardware-matrix acceptance.

**Scope:**

- Redistribution-compliant FFmpeg/library packaging.
- Signed Windows and macOS installers.
- Observability.
- AWS-first portable deployment: ECS/Fargate by default, specialised EC2 only where justified; RDS, S3, Redis if needed.
- Hardware matrix against targets set after Phase B baselines.
- Seven-workspace release gate.

**Prerequisites:** Seven workspaces, offline local loop, licensing findings, continuous benchmark history, Tauri or an explicitly accepted Electron interim.

**Deliverables:** Release checklist, licence notices, packaging pipeline, deployment runbooks, hardware-matrix report.

**Acceptance criteria:**

- Licence and codec obligations are documented and satisfied for the chosen distribution.
- Benchmark acceptance targets exist and were derived from baselines.
- Minimum target class includes 8 GB RAM and integrated graphics.
- 1080p is the primary performance target; 4K support is genuine for import, edit, and export as defined after measurement.
- Stable public release does not ship with disabled professional workspaces.

**Tests and benchmarks:** Full harness on the matrix; E2E; integration; licence/packaging verification.

**Risks:** Discovering GPL/patent issues at release; shipping PATH-dependent FFmpeg; declaring 4K support from import success alone.

**Must not be changed yet:** Modular monolith, without scaling evidence. Working AI/Temporal architecture, without a demonstrated limit.

---

## 10. What must not happen next

- Do not start Tauri.
- Do not create the Rust engine until Phase A/B prerequisites are accepted.
- Do not introduce SQLite as authority.
- Do not allow SQLite and PostgreSQL to both write the same project.
- Do not accept a CLI-only media prototype as the native engine.
- Do not postpone seven-workspace architecture until Phase F.
- Do not postpone licensing research until release.
- Do not invent performance thresholds before baselines exist.
- Do not rewrite NestJS, Temporal, or Python workers.
- Do not adopt GStreamer or wgpu before measurement.
- Do not modify `apps/api/src/projects/projects.module.ts` as part of this documentation checkpoint.
- Do not treat stale status docs as the implementation baseline.

---

## 11. Recommended immediate next step

Historical next-step wording from the earlier inspection is retained above only as process history in sections 1–10. Stage 3 has now completed the source-level current-state audit.

**Stage 3 status: COMPLETE**  
**Implementation authorisation: NOT GRANTED**  
**Next action: STOP FOR OWNER REVIEW**

Stage 3 completion is current-state audit completion. It is not owner acceptance of Checkpoint B and it is not owner acceptance of the Stage 2 blueprint text.

Do not start Stage 4 or runtime implementation from this audit alone. Later dirty or untracked working-tree changes were not verified by this Stage 3 pass.
