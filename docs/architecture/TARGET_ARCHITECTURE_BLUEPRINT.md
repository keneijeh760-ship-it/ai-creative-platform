# Target Architecture Blueprint

**Repository:** `ai-creative-platform`  
**Branch context:** `architecture/transition-dec-2026`  
**Authoritative decision record:** [`OWNER_DECISION_REGISTER.md`](OWNER_DECISION_REGISTER.md)  
**Companion current-state audit:** [`ARCHITECTURE_TRANSITION_AUDIT.md`](ARCHITECTURE_TRANSITION_AUDIT.md)  
**Historical Phase A amendment:** [`ARCHITECTURE_PHASE_A_AMENDMENT.md`](ARCHITECTURE_PHASE_A_AMENDMENT.md)  
**Document status:** Accepted Stage 2 architectural direction. Subject to outstanding validation and specification gaps. Documentation only. Not implementation authorisation.  
**Decision labels:** `OWNER_DIRECTION_SELECTED` · `APPROVED` · `VALIDATE` · `PROPOSAL` · `DEFERRED` · `TRACEABILITY REQUIRED` · `PARTIALLY APPROVED` · `COMMERCIAL ECONOMICS DEFERRED` · `UNRESOLVED`

This blueprint does not override the Owner Decision Register. If this file and the register disagree, the register wins. Historical `PROPOSAL` or `OWNER_PENDING` labels in the Phase A amendment are not current authority.

Original numbered approval remains `TRACEABILITY REQUIRED` wherever the register says the original numbered identifier is unverified. A later selected direction is not rewritten here as original numbered `APPROVED` for those identifiers. `VALIDATE` means technical evidence is still required. It does not reopen a selected owner direction.

This document defines the accepted **target** architecture. It does not claim that the repository already implements these designs. Implementation-status statements are preliminary findings from cited review evidence. The Stage 3 source-level audit later completed against HEAD `647b391e65b57ac5c3b93c6f2e873641c57e2f89`. That audit completion is current-state evidence. It is not itself Stage 2 acceptance, and it is not proof that every architectural choice has been validated. It is also not a complete verification of later dirty or untracked working-tree changes. Billing, deletion, credit, quota, and generation-reconciliation behaviour still require further source-level verification where Stage 3 left them unverified.

Stage 2 acceptance qualifications: outstanding `VALIDATE` items remain open; missing specifications remain open; `TRACEABILITY REQUIRED` statuses remain unchanged; historical deferred decisions remain deferred; commercial economics remain deferred. This blueprint does not authorise migrations, implementation, or application-code changes. Any future implementation milestone requires separate, explicit owner authorisation with bounded scope.

Versions cited below come from package manifests checked during the earlier documentation pass:

| Package / pin | Version |
|---|---|
| Electron (`apps/desktop/package.json`) | `^45.6.1` |
| React / React DOM | `^19.3.1` |
| NestJS (`apps/api/package.json`) | `^11.2.12` |
| Prisma | `^6.19.3` |
| Temporal SDK | `^1.27.0` |
| pnpm / Node (root `package.json`) | `10.34.9` / `>=22.12` |
| Python worker (`services/ai-worker/pyproject.toml`) | `>=3.12,<3.14` |
| Local Compose Postgres / Redis / Temporal / RustFS | `16.15` / `7` / `1.10.1` / `1.0.7` |

Historical identifier note: the earlier assistant-authored version of this blueprint used **D07** for wgpu / GPU backend. In the Owner Decision Register, **D07 means performance benchmarking**. wgpu belongs under **D31**. No owner decision adopts wgpu unconditionally. The older D07 wgpu label is historical evidence only and is not the current meaning of D07.

---

## 1. Product scope and principles

### 1.1 Product scope

- General-purpose professional creative production platform.
- Seven professional workspaces: **Media**, **Cut**, **Edit**, **Fusion**, **Color**, **Fairlight**, **Deliver**.
- Separate **Project Management** and **AI Studio** surfaces.
- AI generation and professional editing are equal product pillars.
- Windows and macOS launch; Windows is primary.
- Minimum target class: 8 GB RAM and integrated graphics. A dedicated GPU must never be mandatory (D31).
- Primary performance target: 1080p playback and editing.
- Genuine 4K support for import, editing, and export. D33 distinguishes smooth 1080p editing, 4K editing using proxies, and genuine 4K import, editing, and export.
- Numeric acceptance thresholds are **not invented here**. D07 requires measurement before thresholds. D33 forbids invented numbers (`APPROVED` / `VALIDATE`).

### 1.2 Architectural principles

1. Ordinary editing is local-first and offline-capable. Account-independent local create, edit, save, and export is selected by D58.
2. One live editing authority per project. SQLite and PostgreSQL must not both accept competing authoritative writes (D15, D47).
3. The UI is untrusted; durable mutations go through versioned commands. D52 selects one framework-independent TypeScript domain package.
4. Rust owns genuine media clocks, seeking, scheduling, and A/V sync; FFmpeg libraries decode. D09 selects the audio-device clock as playback master.
5. A CLI-only FFmpeg wrapper is not a native engine. D22: Rust owns composition evaluation; FFmpeg CLI may encode only if it passes shared rendering-conformance tests.
6. Preview and export share rendering semantics and conformance tests (D55).
7. Electron remains until Tauri 2 achieves measured parity.
8. NestJS modular monolith, Temporal, and Python workers remain the cloud/AI control plane initially.
9. No premature microservices or GStreamer adoption. wgpu GPU effects only where D31 benchmarking proves a benefit.
10. Do not assume consumer AI subscriptions include API access.
11. Original product branding only; no proprietary UI copies; GPL study clones stay out of product code.
12. Project Management, the seven workspaces, and AI Studio must have meaningful tested end-to-end workflows before stable public release (D62). Private alpha and beta may contain unfinished capabilities if those limitations are clearly identified.

---

## 2. System context

```mermaid
flowchart TB
  subgraph Desktop["Desktop application"]
    UI["React / TypeScript UI\nProject Management · AI Studio · seven workspaces"]
    Adapter["PlatformAdapter + versioned IPC"]
    Host["Desktop host\nElectron now · Tauri 2 later"]
    Local["Local project service\nSQLite journal + filesystem"]
    Orch["Rust engine orchestrator\npreferred separate process · D08"]
    Media["Media processing subsystems\nFFmpeg libraries + conditional CLI encode"]
    UI --> Adapter --> Host
    Host --> Local
    Host --> Orch --> Media
  end

  subgraph Cloud["Cloud control plane"]
    API["NestJS modular monolith"]
    PG["PostgreSQL\naccounts · billing · cloud metadata"]
    TMP["Temporal"]
    PY["Python AI workers"]
    S3["S3-compatible object storage"]
    API --> PG
    API --> TMP --> PY
    API --> S3
    PY --> S3
  end

  Host -->|"HTTPS · cloud features only"| API
```

---

## 3. Ownership boundaries

| Concern | Owner | Must not own |
|---|---|---|
| Workspace UI | `@acp/ui` React | Clocks, absolute paths, journal commits, credits |
| Host OS integration | Electron now / Tauri 2 later | Domain apply logic, provider API keys |
| Local project authority | Local project service + SQLite | Cloud ledger, password hashes |
| Canonical editing rules | Framework-independent TypeScript domain package (D52) | Pixel buffers, provider keys |
| Device path bindings | Host / local private store | Cloud sync payloads |
| Playback clock / decode / compose | Rust orchestrator + media subsystems | Project revision, permissions |
| Shared command meaning | Domain package + `packages/contracts` + conformance tests | Engine pixel buffers |
| Cloud identity / billing / generation | NestJS + PostgreSQL | Local masters by default |
| Provider I/O | Python Temporal activities | Billing, permissions, SQLite |
| Durable cloud workflows | Temporal + outbox | Playback, local undo |
| Generated / opted-in cloud bytes | S3 | Default imported masters |
| Project-owned managed media | Project folder | Application cache directories |
| Proxies, caches, temporary renders | Application-managed storage | Project authority |

### 3.1 Anti-duplication rules

- One command catalogue; local and cloud executors share conformance tests.
- One composition snapshot feeds preview and export.
- Domain apply logic must not be reimplemented independently in NestJS, a TypeScript local service, **and** Rust.
- D52 (`OWNER_DIRECTION_SELECTED` / `VALIDATE`): one framework-independent TypeScript domain package is the canonical source for editing rules and commands. Desktop and cloud share these rules. NestJS and local storage remain adapters. Rust consumes validated immutable snapshots. Package boundaries and conformance testing remain to be specified.
- Redis is never a source of truth.
- React Query caches cloud views; it is not local project authority.

---

## 4. Desktop host and PlatformAdapter

### 4.1 Electron transition

Underlying direction selected. Numbered D02 approval remains `TRACEABILITY REQUIRED`.

Retain `apps/desktop` (Electron `^45.6.1`) until native-engine and host parity are proven.

Preserve current host strengths from `apps/desktop/src/main/main.ts`:

- `app.enableSandbox()`
- Privileged `app://` and `acplocal://` schemes
- `assertTrustedSender` / trusted IPC
- CSP via `contentSecurityPolicy`
- `SessionStore` + Electron `safeStorage` pattern
- Crash JSONL with path/secret redaction (`crash-log.ts`)

During transition, Electron main also:

- Supervises the Rust engine. D08 prefers a separate engine process, subject to D08 validation.
- Forwards versioned engine and project IPC
- Stops treating HTML `<video>` as the professional program output once engine frames are available

`@acp/media-local` remains the behavioural oracle for probe/index/export comparison during the transition.

### 4.2 Tauri 2

Underlying direction selected. Numbered D03 approval remains `TRACEABILITY REQUIRED`. Migration timing remains evidence-dependent.

Long-term host. Migration only after:

- Engine playback/seek/sync parity
- Local project store
- `PlatformAdapter` parity for session, import, relink, render, diagnostics
- D57 equivalent token, sandbox, and IPC properties
- Windows primary evidence, then macOS evidence
- Existing E2E journeys pass on the new host

Tauri replaces host services, not the project domain or engine ABI. This blueprint does not authorise Tauri migration.

### 4.3 PlatformAdapter and IPC

This contract-family split remains specification detail. It is not a separately numbered owner approval.

Evolve `packages/ui/src/platform.ts` and `apps/desktop/src/shared/bridge.ts` into versioned contract families:

| Contract | Purpose |
|---|---|
| `host.v*` | Session, dialogs, diagnostics, capabilities |
| `project.v*` | Open, command, undo/redo, snapshot, recover |
| `engine.v*` | Bind snapshot, transport, seek, subscribe, render |
| `media.v*` | Import, list, relink, index |

Rules:

- Every request carries contract name and version.
- Host advertises capabilities at startup.
- Unknown versions fail closed.
- Commands keep `type`, `version`, `idempotencyKey`, `expectedRevision`.
- Absolute paths stay in the host; the renderer receives asset IDs, binding status, and local preview URLs.
- Large frames should not travel as JSON through React state; use shared buffers, native surfaces, or host-managed frame handles (`VALIDATE` exact transport).

### 4.4 Desktop / native-engine communication

```mermaid
sequenceDiagram
  participant UI as React UI
  participant AD as PlatformAdapter
  participant Host as Desktop host
  participant PS as Local project service
  participant EN as Engine orchestrator
  participant MP as Media processing

  UI->>AD: play / seek / command
  AD->>Host: versioned IPC
  Host->>PS: apply local command
  PS-->>Host: new revision + snapshot
  Host->>EN: bind snapshot / transport
  EN->>MP: decode / compose / mix
  MP-->>EN: frames and samples
  EN-->>Host: clock, present, meters
  Host-->>UI: view updates
```

D08 (`OWNER_DIRECTION_SELECTED` / `VALIDATE`) prefers a separate Rust engine process for playback, decoding, and rendering, with lightweight native interfaces where justified. IPC overhead, playback performance, crash recovery, and resource usage remain to be validated. An in-process exception is permissible only where evidence demonstrates that it is the better engineering choice.

### 4.5 Desktop / local architecture diagram

```mermaid
flowchart TB
  subgraph Renderer["Untrusted renderer"]
    React["@acp/ui workspaces"]
    QC["TanStack Query cloud views"]
  end

  subgraph HostProcess["Desktop host process"]
    Preload["Trusted preload bridge"]
    Main["Host main\nsession · dialogs · trust checks"]
    Bindings["Private path bindings"]
    LPS["Local project service"]
    SQLite[(SQLite journal)]
    Cache["Proxies · temps · app-managed storage"]
  end

  subgraph Native["Native media"]
    Orch["Rust orchestrator\npreferred separate process"]
    Libs["FFmpeg libraries"]
    CLI["FFmpeg CLI encode only if conforming"]
  end

  React --> Preload --> Main
  QC --> APICloud["NestJS HTTPS"]
  Main --> LPS --> SQLite
  Main --> Bindings
  Main --> Orch --> Libs
  Orch --> CLI
  LPS --> Cache
  Bindings --> Orch
```

The diagram shows the preferred D08 separate-process placement. It is not a completed validation result.

---

## 5. Local project service and storage

### 5.1 Intended authority

Underlying local-authority and offline directions are selected. Numbered D13, D14, D16, and D17 approvals remain `TRACEABILITY REQUIRED`. Later D47, D58, and D60 are current numbered owner authority for authority states, account-independent local editing, and generation-lease independence.

- SQLite + filesystem become the authoritative local editing store.
- PostgreSQL remains authoritative for cloud accounts, billing, and cloud metadata.
- Ordinary editing must work offline.
- Ordinary local editing must not require a cloud edit lease.
- Ordinary local editing must not require live or cached cloud permission checks.
- D58 (`APPROVED`): users can create, edit, save, and export projects without an account. Cloud-dependent features require authentication.
- Cloud generation, sharing, billing, and sync remain cloud-gated.
- Exact cloud projection contents remain unspecified. That specification gap does not reopen local authority.

### 5.2 Project authority state machine (D47, `APPROVED`)

Use these states: `CLOUD_AUTHORITATIVE`, `MIGRATING_TO_LOCAL`, `LOCAL_AUTHORITATIVE`, `LOCAL_OFFLINE`, `RECONNECTING`, `SYNC_OPTIONAL`, `COLLAB_HANDOFF`, and `RECOVERY_REQUIRED`. There must be one writable authority. Reconnection must not silently transfer authority. Migration must fail closed.

| State | Live editor | PostgreSQL role | Network required for ordinary edit |
|---|---|---|---|
| `CLOUD_AUTHORITATIVE` | NestJS command bus | Live edit store (current product) | Yes |
| `MIGRATING_TO_LOCAL` | Neither, fail closed for edits | Source snapshot being imported | Yes for download of metadata; no live dual write |
| `LOCAL_AUTHORITATIVE` | Local SQLite journal | Cloud metadata / read-only projection at most | No |
| `LOCAL_OFFLINE` | Local SQLite journal | Unreachable | No |
| `RECONNECTING` | Local SQLite journal | Re-auth and metadata refresh only | No for ordinary edit |
| `SYNC_OPTIONAL` | Local SQLite journal | Sync records / packages | No for ordinary edit |
| `COLLAB_HANDOFF` | Exactly one designated writer | Collaboration metadata | Depends on session; D28 handoff protocol still to be specified |
| `RECOVERY_REQUIRED` | No edits | Unchanged | N/A |

Illegal transitions include dual write, edits during incomplete migration, silent cloud promotion on reconnect, and sync overwrite without D27 conflict handling.

```mermaid
stateDiagram-v2
  [*] --> CLOUD_AUTHORITATIVE: current product
  CLOUD_AUTHORITATIVE --> MIGRATING_TO_LOCAL: owner-authorised migration
  MIGRATING_TO_LOCAL --> LOCAL_AUTHORITATIVE: validated import + cutover
  MIGRATING_TO_LOCAL --> CLOUD_AUTHORITATIVE: migration aborted before cutover
  LOCAL_AUTHORITATIVE --> LOCAL_OFFLINE: cloud unreachable
  LOCAL_OFFLINE --> RECONNECTING: network returns
  RECONNECTING --> LOCAL_AUTHORITATIVE: session/metadata refresh; local remains writer
  LOCAL_AUTHORITATIVE --> SYNC_OPTIONAL: user enables sync
  SYNC_OPTIONAL --> LOCAL_AUTHORITATIVE: sync disabled
  LOCAL_AUTHORITATIVE --> COLLAB_HANDOFF: enter shared session
  COLLAB_HANDOFF --> LOCAL_AUTHORITATIVE: leave shared session
  LOCAL_AUTHORITATIVE --> RECOVERY_REQUIRED: integrity failure
  LOCAL_OFFLINE --> RECOVERY_REQUIRED: integrity failure
  RECOVERY_REQUIRED --> LOCAL_AUTHORITATIVE: validated restore
```

### 5.3 Migration cutover (D48, `APPROVED`)

Validate source and dependencies; create a consistent snapshot; transfer required data; verify hashes, metadata, structure, and database integrity; prepare the local project without granting authority prematurely; permit explicit cutover only after mandatory checks pass; preserve the original cloud project as a recoverable source.

If validation fails before cutover, do not leave both sides writable. After cutover, cloud command endpoints must reject ordinary timeline mutations for that project.

### 5.4 Local project service language

Numbered D18 approval remains `TRACEABILITY REQUIRED`. Later D52 is current authority for domain-package ownership. Remaining service-boundary detail is specification or validation.

- TypeScript domain package applies the shared command catalogue.
- Local project service is the SQLite adapter.
- NestJS remains the cloud adapter.
- Rust engine consumes immutable snapshots and does not apply edit commands.
- Evidence may later require a different process boundary. That evidence requirement does not reopen D52.

Do not put domain apply-logic in both TypeScript and Rust.

### 5.5 Hybrid media import and managed storage

D23 (`APPROVED`): hybrid import. Default to referencing media in place. Offer optional copy into managed project storage. Preserve original source files. Support hash-verified relinking.

21 December 2026 managed media storage (`APPROVED`):

- Project-owned managed media and assets reside in the project folder.
- Proxies, caches, and temporary renders reside in application-managed storage.
- Import defaults to referencing media in place.
- Users may optionally copy media into managed project storage.
- Originals are preserved.
- Relinking is hash-verified.

| Mode | Behaviour |
|---|---|
| Referenced asset | Bind media at its existing filesystem location; hash and probe; project stores binding + hash, not ownership of the bytes |
| Managed asset | Optional copy/consolidate into the project folder under staged operations |

Rules:

- Packages must distinguish externally referenced versus project-managed assets.
- Missing referenced media yields offline/relink. Relink remains hash-verified.
- **Never delete externally owned originals** when deleting a project or unbinding an asset.
- Portability: referenced-only projects require relink on another machine; managed copies travel with the package when included.
- Managed-copy packaging and project-folder layout details remain specification work. The default import policy itself is selected.

Cloud storage quota policy (`APPROVED`; exact plan quotas `DEFERRED`):

- Cloud-hosted assets count against subscription storage.
- Local-only project media does not count.
- Local proxies, caches, and temporary renders do not count.
- Cloud-generated assets retained in managed cloud storage count.
- Confirmed deletion of cloud assets releases quota.
- Exact plan quotas remain deferred.

### 5.6 SQLite durability and filesystem staged-operation protocol

Numbered D19 and D20 approvals remain `TRACEABILITY REQUIRED`. Later D49, D50, and D51 are current numbered authority for durability, cross-volume transfer, and backups.

D49 (`OWNER_DIRECTION_SELECTED` / `VALIDATE`): SQLite WAL mode and `synchronous=FULL` for the authoritative project database. Staged operation records and idempotent recovery. Validate crash, power-loss, and migration behaviour. Backups must include WAL state or use an appropriate SQLite backup mechanism. Crash, power-loss, and migration tests remain outstanding.

SQLite transactions cannot atomically commit filesystem creates, moves, or deletes.

Required protocol for every operation that touches both SQLite and the filesystem:

1. Allocate `operationId` and record durable intent (`STARTED`) with temp paths and expected hashes.
2. Write filesystem outputs to temporary names on the same volume where possible.
3. Validate size, hash, probe, and readability.
4. Commit logical database metadata and journal in one SQLite transaction (`DB_COMMITTED`).
5. Finalise filesystem names with atomic rename where supported; otherwise copy-then-replace with validation.
6. Mark `COMPLETED`.

**After a database commit, recovery must not claim to roll back that committed transaction.** Use retryable finalisation, a compensating transaction, or an explicit `RECOVERY_REQUIRED` state.

Before DB commit: leave originals untouched and delete temps.

D50 (`APPROVED`): `copy → validate → commit → release`. Copy first, validate hashes and metadata, commit database pointers, and only then release the old copy if it is application-owned. Never delete external originals. Atomic rename is not assumed across volumes.

Applies to media import copy path, proxy creation, asset movement and deletion, project packaging, export generation, and file relinking.

| Operation | Temporary write | DB commit | Finalisation | Original protection |
|---|---|---|---|---|
| Media import (managed copy) | Write `*.partial`, hash it | Insert asset + binding after validation | Rename into project-folder managed media | Never modify user original |
| Media import (reference) | No master copy | Insert binding after hash/probe | Persist binding | Never modify user original |
| Proxy creation | Proxy `*.partial` | Record proxy path/hash/settings | Rename into application-managed cache | Proxies disposable; masters untouched |
| Asset move | Copy/move to destination temp | Update binding after destination validates | Release old copy only if application-owned | Keep source until destination hash matches and DB points at destination |
| Asset delete | Move managed copies to trash/staging if product owns file | Mark deleted / apply domain dependency rules | Expire trash only after DB commit | Externally owned originals unbound, not deleted |
| Packaging | Package `*.partial` | Record export/package job | Rename completed package | Live project remains intact |
| Export | Output `*.partial` | Record success only after validation | Rename to final path | Incomplete exports never presented as success |
| Relink | No content rewrite | Update binding after hash match | Persist new path | Reject mismatch; keep old binding until new commits |

### 5.7 Crash recovery and backups

D51 (`APPROVED` / `VALIDATE`): hybrid backups; automatic backups separate from the active project database; dedicated application-managed backup location by default; user-chosen alternate drive or external location; multiple recovery points; configurable retention and storage limits; manual backup and restore; validate backups before treating them as trustworthy; safe checkpoints, including before risky operations; never silently overwrite a healthy project. Exact cadence and retention remain subject to validation.

| Failure | Behaviour |
|---|---|
| Interrupted filesystem operation | Resume from staged-operation record |
| Missing binding | Offline placeholder; hash-verified relink |
| Corrupt binding record | Fail closed for that asset; do not invent a path |
| Interrupted snapshot / autosave | Ignore incomplete snapshot; open last committed revision |
| Incomplete export | Fail/cancel job; quarantine `.partial`; never present as success |
| Interrupted schema migration | Keep pre-migration backup; do not open a half-migrated DB as current |
| SQLite corruption | Fail closed; restore from validated backup/package |
| Backup restoration | Restore aside first; verify schema version, integrity check, journal continuity, media hashes; then open or replace |

**Hard limit:** an operation journal cannot repair arbitrary SQLite corruption.

Autosave writes a recoverable snapshot; it does not replace the journal.

### 5.8 Local project operation and recovery flow

```mermaid
flowchart TB
  Intent["Record intent STARTED"] --> Temp["Stage temp filesystem writes"]
  Temp --> Validate["Validate hash / probe"]
  Validate --> DbCommit["SQLite commit DB_COMMITTED"]
  DbCommit --> Finalise["Finalise filesystem"]
  Finalise --> Done["COMPLETED"]
  Crash["Crash / restart"] --> Scan["Scan incomplete ops"]
  Scan --> PreDb["Pre-DB: delete temps · keep originals"]
  Scan --> PostDb["Post-DB: retry finalise · compensate · or RECOVERY_REQUIRED"]
  Corrupt["SQLite corruption"] --> FailClosed["Fail closed"]
  FailClosed --> Backup["Restore validated backup/package"]
```

### 5.9 Collaboration writer (D28, `APPROVED`)

Single active writer. Explicit release and handoff. Controlled takeover after a crash through a recovery protocol. Other collaborators remain read-only while another writer holds authority. Ordinary local editing remains independent of collaboration. The handoff protocol itself still requires specification. That specification need does not reopen D28.

---

## 6. Rust media engine and FFmpeg

### 6.1 Separate orchestration from processing

Underlying Rust-engine direction selected. Numbered D04 approval remains `TRACEABILITY REQUIRED`. Later D08 and D22 add process and export constraints.

| Layer | Owns | Does not own |
|---|---|---|
| Engine orchestrator | Session lifecycle, timeline clock, seek/preroll, job scheduling, snapshot bind, capabilities, IPC | Pixel math, codec internals, SQLite |
| Media-processing subsystems | Demux, library decode, convert, compose, mix, encode, proxies | Playback policy, project revision, permissions |

Current `packages/media-local/src/native-engine.ts` `FfmpegMediaEngine` is neither of these layers. It returns encode arguments and hardware-encoder names only. This implementation finding is preliminary.

### 6.2 FFmpeg roles

Underlying FFmpeg-foundation direction selected, subject to licensing review. Numbered D05 approval remains `TRACEABILITY REQUIRED`. Later D22 and D30 qualify export and licensing.

- Libraries (`libavformat`, `libavcodec`, and related) for actual playback decode.
- D22 (`OWNER_DIRECTION_SELECTED` / `VALIDATE`): Rust owns composition evaluation and rendering semantics. FFmpeg CLI may perform final encoding only if it passes shared rendering-conformance tests. Engine-native encoding remains an option if justified by evidence. Masters are the default export source. A prototype comparison is required.
- A prototype that merely shells out to FFmpeg for playback **fails acceptance**.

### 6.3 Process model (D08, `OWNER_DIRECTION_SELECTED` / `VALIDATE`)

Prefer a separate Rust engine process. Compare sidecar and in-process evidence before freezing the choice:

| Criterion | Sidecar | In-process |
|---|---|---|
| Fault isolation | Engine crash need not kill UI/SQLite | Engine fault can take down host |
| IPC overhead | Frames/clock cross process boundary | Lower copy cost if designed well |
| GPU integration | Shared GPU surfaces harder | Easier host GPU context |
| Electron compatibility | Natural with main-process supervision | Native addon / ABI risk |
| Tauri compatibility | Works with shared binary | Natural Rust fit; still needs crash policy |

The preferred direction is selected. Validation remains outstanding. An in-process exception requires evidence that it is the better engineering choice.

### 6.4 Hardware decode and GPU (D31, `OWNER_DIRECTION_SELECTED` / `VALIDATE`)

- CPU/software decoding and rendering are the baseline.
- Support hardware decoding with software fallback.
- Use wgpu GPU effects only where benchmarking proves a benefit.
- A dedicated GPU must never be mandatory.
- wgpu belongs under D31. It is not D07.
- No GStreamer without later evidence. Numbered D06 approval remains `TRACEABILITY REQUIRED`. Underlying non-adoption is selected.

### 6.5 Engine lifecycle

This lifecycle remains specification detail for the selected engine direction.

1. Host starts engine after project open and binding resolution.
2. Host sends media handles and a composition snapshot.
3. Engine builds decode sessions and arms the clock paused.
4. UI transport commands go host → engine.
5. After journal commit, host sends a new snapshot; engine rebinds without writing SQLite.
6. Project close: pause, flush or cancel jobs, release devices, exit session.
7. Host shutdown: stop engine, then close SQLite.

The engine never opens the journal.

---

## 7. Timeline, clocks, and rendering semantics

### 7.1 Clock domains (D09, `OWNER_DIRECTION_SELECTED` / `VALIDATE`)

The audio device’s physical clock is the playback master. The project timeline remains the logical authority. Video presentation is scheduled against audio time. Drift correction must not move the playhead. Underrun or audio-device disconnection must pause playback and recover safely. Seeking resets synchronisation.

Distinguish four domains:

1. **Authoritative composition/timeline time** — user-facing playhead. Seek, step, and edit operations change this.
2. **Physical audio-device sample clock** — playback master; hardware consumption of output samples, including device latency.
3. **Video presentation scheduling** — which composed frame is shown for the current timeline interval, scheduled against audio time.
4. **Clock-domain mapping** — conversions among timeline time, source PTS, audio sample index, and device time.

Required behaviours:

- Bounded drift correction may resample audio or delay/repeat video presentation.
- **Clock correction must never unexpectedly move the user’s playhead.**
- Underruns pause or hold and resume from the same timeline time.
- Device change/disconnection pauses, freezes timeline time, rebuilds mapping, then resumes after buffers refill.
- Seeking flushes queues, rebuilds mappings, and lands on the requested timeline time.

D09 remains subject to drift, underrun, device-loss, and seek validation. Competing clock-master strategies are no longer an open owner choice.

Current preview is **not** this model: `DualViewers.tsx` advances `playheadSeconds` with `requestAnimationFrame` and uses muted HTML `<video>`. This implementation finding is preliminary.

### 7.2 Media playback and rendering flow

```mermaid
flowchart LR
  Src["Source file or proxy"] --> Demux["Demux"]
  Demux --> Dec["Library decode"]
  Dec --> VBuf["Video buffers"]
  Dec --> ABuf["Audio buffers"]
  Clock["Audio-device clock master"] --> Sched["Video scheduler"]
  Clock --> Mix["Audio mix / device sync"]
  VBuf --> Comp["Multi-track compose + effects"]
  Comp --> Sched
  ABuf --> Mix
  Sched --> Preview["Preview present"]
  Mix --> Preview
  Comp --> Export["Export / encode"]
  Mix --> Export
  Spec["Rendering-semantics spec"] -.-> Comp
  Spec -.-> Export
```

### 7.3 Domain model

D24 (`APPROVED`): support multiple independent sequences. Each sequence can have its own resolution, frame rate, and tracks. The UI may begin with a simpler presentation. The underlying project model must support multiple sequences.

D35 (`APPROVED`): video and embedded audio move, trim, and split together by default. Provide explicit unlink/relink. Audio-only and video-only editing remain possible. Provide a setting to change the default. The default is linked A/V.

D53 (`APPROVED`): exact rational frame rates and timebases, including rates such as `30000/1001`. Preserve variable-frame-rate presentation timestamps. Avoid floating-point rounding as the authority for frame/time calculations. Drop-frame handling may require additional specification.

Shared contracts continue from `packages/contracts` (`RationalTime`, tracks, clips, effects, commands).

Current verified baseline from earlier audit evidence, restated as preliminary:

- One `Composition` per project (`projectId` unique in Prisma).
- Default composition 1920×1080 at 30 fps.
- `ClipTransform` has `scale`, `x`, `y` only — no rotation, opacity, or mask.
- `AddClip` creates one clip and does not auto-link audio.
- `ensureVideoAudioPair` exists for J/L-cut commands.
- Undo currently allows only the latest reversible operation (`UndoOperationCommand`).

| Concept | Direction | Status |
|---|---|---|
| Project | Local identity + optional cloud metadata | Underlying direction selected; numbered D13/D14 unverified |
| Sequences | Multiple independent sequences in the project model | D24 `APPROVED` |
| Tracks / clips / linked A/V | Linked A/V default, with unlink/relink and a default setting | D35 `APPROVED` |
| Timebase | Exact rational rates; VFR timestamps preserved | D53 `APPROVED`; drop-frame still to specify |
| Nested compositions / Fusion composites | First-class composites; one nesting level initially | D56 `APPROVED` / `VALIDATE` |
| Transitions / keyframes | Later | Not selected as current MVP scope |
| Engine internals | Never enter SQLite/API payloads | Underlying direction retained |

### 7.4 Commands, transactions, undo/redo

Shared envelope today (`CommandEnvelope`): `type`, `version`, `idempotencyKey`, `expectedRevision`, `leaseToken`, `confirmed`, `payload`.

- Local envelope keeps type/version/idempotency/revision/confirmation.
- `leaseToken` is collaboration-oriented after local cutover. Ordinary local edits do not require it. D60: generation does not require the editing/collaboration lease.
- Numbered D42 approval remains `TRACEABILITY REQUIRED`. Later durable undo/redo direction is selected: current latest-only undo is not the target.
- Local and cloud executors pass the same conformance suite for domain results (D52).

### 7.5 Shared rendering semantics

Numbered D21 approval remains `TRACEABILITY REQUIRED`. Later D22 and D55 are current authority.

D55 (`APPROVED` / `VALIDATE`): equivalent visual and audio output within documented tolerances is required. Bit-identical output across all hardware is not required. Measure CPU/GPU variations. Preview and export share composition and effect semantics. Adaptive preview must never change the committed timeline or silently reduce export quality. Numerical tolerances require validation.

D54 (`APPROVED`): original master media remains authoritative. Proxies are disposable playback/editing substitutes. Final export uses masters by default. Proxy export is an explicit option.

Publish one specification used by preview and export:

- Track ordering and compositing (video `sortIndex`, mute exclusion, overlay order)
- Transform, crop, scaling, letterbox/pillarbox
- Alpha rules (premultiplied vs straight; missing alpha)
- Colour processing and effect order
- Audio gain, mixing, ducking, silence for missing audio
- Frame-rate conversion (composition fps vs source fps)
- Variable-frame-rate sources (PTS mapping; do not assume every source is 30 fps)
- CPU/GPU precision differences and documented tolerances

Conformance tests use shared composition snapshots.

Do **not** promise bit-identical output unless proven necessary and achievable.

CLI export is acceptable **only if** it passes the same rendering-semantics conformance suite. Otherwise export moves onto the engine graph (D22).

```mermaid
flowchart LR
  Snap["Composition snapshot"] --> Preview["Engine preview path"]
  Snap --> Export["Export path · engine or conforming CLI"]
  Spec["Rendering-semantics spec"] --> Preview
  Spec --> Export
  Preview --> Tests["Conformance tests + tolerances"]
  Export --> Tests
```

### 7.6 Proxy ladder (D61, `OWNER_DIRECTION_SELECTED` / `VALIDATE`)

Support 1080p, 720p, 540p, and 360p proxy tiers where useful. Adaptive playback and manual override. Never modify masters. Exports use masters by default. Exact defaults and switching thresholds require benchmarks. No switching threshold is invented here.

Adaptive playback may switch proxy, drop preview frames, reduce preview resolution, or pause with an underrun notice. It must not move the user playhead, change committed clip timing, change export output, or mark an incomplete preview as a successful Deliver render.

---

## 8. Seven professional workspaces

Architecture is defined now; implementation is progressive. Original branding only. Current UI labels include Cut / Composite / Audio (`PageBar.tsx`); target names include **Fusion** and **Fairlight**. GPL reference trees (`reference/kinoklip`, `reference/picasso`) remain study-only.

Performance lines below are measurement obligations, not invented thresholds.

### 8.1 Media

| Field | Content |
|---|---|
| Purpose | Ingest, organise, inspect, relink |
| Primary workflows | Import local (D23 hybrid policy), optional upload, list/grid, metadata, index, relink, send to timeline |
| UI panels | Media pool, metadata/inspector, offline/relink state |
| Domain | Asset records, locality, hashes, bindings, indexes |
| Engine needs | Probe, thumbnails, proxies, index frames |
| Inputs / outputs | Files in; asset IDs and indexes out |
| Dependencies | Host dialogs, local store, optional cloud upload |
| Perf to measure | Import and thumbnail time on 8 GB / iGPU; 4K import |
| MVP | Hybrid import with reference default, pool, metadata, offline/relink, probe/proxy/index |
| Later | Watch folders, advanced metadata batches |

Current Media page is a Resolve-like pool over generated and local assets.

### 8.2 Cut

| Field | Content |
|---|---|
| Purpose | Fast assembly on the shared composition |
| Primary workflows | Source mark in/out, insert/overwrite, ripple assembly |
| UI panels | Source viewer, assembly timeline, transport |
| Domain | Same clips/commands as Edit — no second timeline model |
| Engine needs | Accurate source playback and insert preview |
| Inputs / outputs | Source selection in; assembly commands out |
| Dependencies | Media, Edit domain, engine transport |
| Perf to measure | Source seek and insert responsiveness |
| MVP | Enable Cut on shared engine/domain |
| Later | Dual-timeline assembly tools |

Current Cut tab is disabled in `PageBar.tsx`.

### 8.3 Edit

| Field | Content |
|---|---|
| Purpose | Primary timeline craft and docked edit agent |
| Primary workflows | Multi-track edit, trim/split/ripple, inspector, J/L, agent propose/apply |
| UI panels | Media pool strip, dual viewers, timeline, clip inspector, agent dock |
| Domain | Sequences, composition, commands, proposals |
| Engine needs | Program playback, A/V sync, composite preview of ordinary track stacking |
| Inputs / outputs | Gestures/commands in; clock and frames out |
| Dependencies | Local journal, engine, agent path |
| Perf to measure | 1080p edit/play; seek; background index/render contention |
| MVP | Current edit commands on genuine playback, with D35 linked A/V default |
| Later | Transitions, keyframes, advanced trim modes |

**Edit owns ordinary multi-track stacking.** It does not replace Fusion. A Fusion composite may appear on the Edit timeline as a referenced clip (D56).

Current default page already has `DualViewers`, `TimelinePanel`, `ClipInspector`, `AgentTab`.

### 8.4 Fusion

Numbered D25 approval remains `TRACEABILITY REQUIRED`. Later D56 is current Fusion authority.

Distinct compositing workspace — **not** merely Edit multi-track preview or “render on Deliver to see overlap.”

D56 (`APPROVED` / `VALIDATE`): first-class composite project objects with stable IDs; ordered layers; media, asset, and nested-composite references; position, scale, rotation, opacity, and basic masks; Edit workspace support for referencing a composite as a timeline clip; undo and reversible operations; one level of nesting initially; cycle detection. Advanced node graphs, tracking, and keying are deferred. Initial nesting scope is selected. Exact schema, units, and serialization remain to be specified and do not reopen the selected Fusion direction. Numbered D26 approval remains `TRACEABILITY REQUIRED`.

| Field | Content |
|---|---|
| Purpose | Dedicated composite craft beyond ordinary track overlays |
| Primary workflows | Create composite, order layers, transform layers, mask, preview, apply to timeline |
| UI panels | Composite canvas, layer stack, transform/opacity/mask controls, preview |
| Domain | Composite objects/references, layer stack, extended transforms |
| Engine needs | Multi-input compose, live preview on shared path |
| Inputs / outputs | Clip/composite selection in; reversible composite reference on Edit timeline out |
| Dependencies | Rendering semantics, engine compose, Edit snapshot |
| Perf to measure | Composite preview without forcing a full Deliver export |
| MVP | D56 selected composite capabilities |
| Later | Node graphs, tracking, keying, sophisticated effects |

Requires contract extensions beyond current `ClipEffects` / `ClipTransform`. Schema, units, and serialization remain specification work.

### 8.5 Color

| Field | Content |
|---|---|
| Purpose | Grade and match |
| Primary workflows | Select clip, adjust grade, compare, apply |
| UI panels | Gallery, viewer, wheels/controls, later scopes |
| Domain | Colour effects on clips; later grade structures |
| Engine needs | Colour pipeline consistent with export; later scopes |
| Inputs / outputs | Clip in; grade parameters out |
| Dependencies | Engine preview, clip effects, rendering semantics |
| Perf to measure | Real-time grade preview at 1080p; 4K support measured |
| MVP | Deterministic colour correctly previewed (current brightness/contrast/saturation is a starting point, not a finished grade suite) |
| Later | Scopes, secondaries, managed colour (`VALIDATE` if OCIO) |

Current `ColorPage.tsx` is enabled but simplified; wheels labelled Lift/Gamma/Gain map onto brightness/contrast/saturation.

### 8.6 Fairlight

| Field | Content |
|---|---|
| Purpose | Audio edit, mix, and monitor |
| Primary workflows | Clip gain, duck, J/L listen, mix, meters |
| UI panels | Mixer, meters, audio timeline lanes |
| Domain | Audio tracks/clips, gain, duck, links |
| Engine needs | Audible playback, mix, meters, A/V sync |
| Inputs / outputs | Audio edits in; monitored mix out |
| Dependencies | D09 clock, mixer, D35 linked A/V |
| Perf to measure | Stable monitoring; no progressive A/V drift |
| MVP | Hear the timeline in sync; gain/duck; basic meters |
| Later | Buses, automation, restoration |

Current Audio tab is disabled in `PageBar.tsx`. Program preview is muted today.

### 8.7 Deliver

| Field | Content |
|---|---|
| Purpose | Render, export, interchange |
| Primary workflows | Choose preset, queue, cancel, export file, interchange |
| UI panels | Render settings, job progress, export actions |
| Domain | Export jobs, snapshot revision, formats |
| Engine needs | Same processing as preview; encode/mux |
| Inputs / outputs | Snapshot in; file or package out |
| Dependencies | Media availability, D22 encode path, D54 masters, local store |
| Perf to measure | 1080p and 4K export; background contention with playback |
| MVP | Local export under shared rendering semantics; interchange formats already present (`FCPXML`, `PREMIERE_XML`, `CAPCUT_JSON`, `STILLS_ZIP`) |
| Later | Queue presets, optional cloud render |

Current `DeliverPage.tsx` exists; preview/export pipelines currently diverge. This implementation finding is preliminary.

### 8.8 Project Management (separate)

| Field | Content |
|---|---|
| Purpose | Create, open, archive, recover, package, optionally sync projects |
| Current | `ProjectsScreen.tsx` list/create/archive only |
| MVP | Local project list, open, recover, import migrated cloud projects; account-independent local create (D58) |
| Later | Templates, org libraries, sync status |

### 8.9 AI Studio (separate)

| Field | Content |
|---|---|
| Purpose | Brief, directions, generation, provenance, cost confirmation |
| Current | Tools live in `AgentTab` / Tools, backed by `InterpretBrief` and `GenerateImage` |
| MVP | Dedicated surface over existing workflows and ledger — do not rebuild Temporal/Python generation |
| Later | Additional modalities after provider validation |
| Rule | Do not assume consumer AI subscriptions include API access |

Edit-agent docking remains on Edit. AI Studio is the generation pillar, not a replacement for timeline craft.

```mermaid
flowchart LR
  PM["Project Management"] --> Media
  Media --> Cut
  Media --> Edit
  Edit --> Fusion
  Edit --> Color
  Edit --> Fairlight
  Edit --> Deliver
  AI["AI Studio"] --> Edit
  AI --> Deliver
```

### 8.10 Release gates (D62, `APPROVED`)

Before stable public release, Project Management, Media, Cut, Edit, Fusion, Color, Fairlight, Deliver, and AI Studio must have meaningful, tested end-to-end workflows. Private alpha and beta releases may contain unfinished capabilities if those limitations are clearly identified. Disabled tabs fail the stable-release gate. Current product does not meet these gates. This implementation finding is preliminary.

---

## 9. Cloud control plane and AI

### 9.1 NestJS modular monolith

Underlying direction selected. Numbered D10 approval remains `TRACEABILITY REQUIRED`.

Retain `apps/api` modules:

- config, prisma, identity, organizations, access
- assets, billing, models, leases, projects
- commands, audit, temporal, worker

Do not split into microservices without evidence.

### 9.2 Command semantics

Canonical catalogue: `packages/contracts/src/commands.ts`. D52 selects the shared TypeScript domain package.

Local and cloud executors share conformance tests for:

- schema validation and command `version`
- idempotency key replay
- `expectedRevision` conflict
- actor whitelist (`allowedActors`)
- preconditions, risk, confirmation
- apply result, inverse, revision increment
- undo of the recorded inverse
- rejection of unknown commands

After local cutover, `leaseToken` is collaboration-oriented; ordinary local edits do not require it.

### 9.3 Temporal

Underlying direction selected. Numbered D11 approval remains `TRACEABILITY REQUIRED`.

Keep current workflow patterns:

- `interpretBriefWorkflow`
- `generateImageWorkflow`

Control-plane worker: `apps/api/src/worker.ts` + outbox dispatcher.

Do not use Temporal for playback or local undo.

### 9.4 Python workers

Underlying direction selected. Numbered D12 approval remains `TRACEABILITY REQUIRED`.

Keep provider boundary in `services/ai-worker`.

Current activities: `interpret_brief`, `generate_image`.

Registry includes mock and OpenAI adapters. Keys stay off the renderer. Mocks remain labelled. Expand activities only for new ML/provider work.

### 9.5 Agents, approvals, credits

- Permission-enforced agents
- Propose → inspect → confirm → apply
- Agents act with the starter’s authority; re-checked at apply time (`resolveAuthority` pattern)
- Append-only credit ledger with reserve / settle / release (`billing.service.ts`)
- Transparent generation costs
- Provider routing via model registry; unverified models gated (`ALLOW_UNVERIFIED_MODELS` forbidden in production)

21 December 2026 non-generation AI credit policy: owner direction approved; exact limits remain unresolved / `VALIDATE`.

- Brief interpretation is included in subscription allowances and is not charged per operation.
- Media indexing is included, subject to reasonable usage limits.
- Lightweight deterministic inspect-frame extraction is included.
- Inspect-frame packs involving substantial model inference or generation consume credits.
- Users must see the cost before execution.
- Exact limits are not invented here.

21 December 2026 subscription structure: `PARTIALLY APPROVED` / `COMMERCIAL ECONOMICS DEFERRED`. Tiers are Free, Creator, and Professional. Exact prices, credit allowances, and feature boundaries remain deferred pending operating-cost modelling.

### 9.6 Generation reconciliation and lease independence

D59 (`APPROVED` / `VALIDATE`): durable reconciliation for provider success but missing output registration; upload success but database finalisation failure; duplicate retries and duplicate charging; reservation expiry; partial or cancelled success; orphaned assets. Use stable generation IDs and idempotency. Never double-charge. Do not charge for output that was not successfully registered and delivered under the agreed rules. Do not leave abandoned reservations. Verify whether implementation has a dedicated reconciler. This Stage 2 pass does not re-audit every billing path.

D60 (`APPROVED`): AI generation does not require the editing/collaboration lease. It still requires cloud authentication, entitlement, credit reservation/settlement, and permissions. The local project remains authoritative.

### 9.7 Cloud AI generation and credit lifecycle

```mermaid
sequenceDiagram
  participant Studio as AI Studio
  participant API as NestJS CommandBus
  participant Bill as Credit ledger
  participant TW as Temporal
  participant PY as Python worker
  participant S3 as Object storage

  Studio->>API: GenerateImage + confirmation
  API->>Bill: RESERVE
  API->>TW: start workflow via outbox
  TW->>PY: generate_image
  PY->>S3: put assigned key
  TW->>API: register asset + provenance
  API->>Bill: SETTLE / RELEASE
```

### 9.8 Desktop authentication (D57, `APPROVED`)

Refresh tokens stored exclusively in native-host secure storage. Access tokens short-lived and memory-only. Prefer host-mediated cloud requests so the renderer does not directly handle tokens. Sandboxed renderer and narrow IPC. Server revalidates authentication, permissions, billing, and entitlements. Local editing remains independent of cloud authentication. Tauri secure-storage implementation remains later validation.

---

## 10. Optional cloud synchronisation

Underlying optional-later sync direction selected. Numbered D36 approval remains `TRACEABILITY REQUIRED`. D27 (`APPROVED`) selects conflict preservation.

Rules:

- Local journal remains editing authority.
- Sync packages / journal batches; masters stay local by default.
- Interrupted sync resumes.
- Preserve both versions as conflict copies and let the user resolve the conflict. Do not silently use last-write-wins or discard either version. Detailed conflict-resolution algorithms may still require specification.
- PostgreSQL stores sync metadata, not a second live editor.
- Offline edit path still works with sync disabled.

```mermaid
flowchart TB
  Local["Local journal authority"] --> Pack["Portable package / journal batch"]
  Pack --> Sync["Optional sync"]
  Sync --> API["NestJS sync API"]
  API --> Meta["PostgreSQL sync records"]
  API --> Obj["S3 packages"]
  API --> Conflict{"Conflict?"}
  Conflict -->|yes| Keep["Keep both versions as conflict copies"]
  Conflict -->|no| Meta
  Offline["Offline edit"] --> Local
```

---

## 11. Cloud infrastructure (AWS-first)

Underlying AWS-first direction selected. Numbered D37 approval remains `TRACEABILITY REQUIRED`. Production rollout is later. Region is unspecified.

- ECS/Fargate by default; specialised EC2 only where justified
- RDS PostgreSQL, S3, observability
- Redis only if a measured non-authoritative need appears. Numbered D34 approval remains `TRACEABILITY REQUIRED`. Historical audit classification remains `DEFER`.
- Local development remains Compose (`infra/local/docker-compose.yml`)

```mermaid
flowchart TB
  Desktop["Desktop clients"] --> ALB["HTTPS API"]
  ALB --> API["ECS/Fargate NestJS"]
  API --> RDS["RDS PostgreSQL"]
  API --> S3["S3"]
  API --> TMP["Temporal workers"]
  TMP --> PY["Python AI workers"]
  PY --> S3
  API --> Obs["Observability"]
```

---

## 12. Security, privacy, licensing, portability

### 12.1 Security and privacy

- Renderer untrusted; trusted IPC; CSP-equivalent controls on both hosts
- D57 host-only refresh tokens and memory-only access tokens
- Provider API keys never in the renderer
- Local director egress budgets and no-master-upload rules remain (`DIRECTOR_LIMITS`, private payload checks in contracts)
- Plugin isolation later. Numbered D45 approval remains `TRACEABILITY REQUIRED`. Historical classification remains deferred, not rejected.
- D32 (`OWNER_DIRECTION_SELECTED` / `VALIDATE`): OS-backed encryption, such as Windows DPAPI and macOS Keychain-backed protection. Keep encryption keys outside the database. Design secure backup, recovery, and cross-device portability. Encryption versus plaintext is selected. Threat model, backup/recovery, and portability remain to be validated.

### 12.2 Licensing (D30, `OWNER_DIRECTION_SELECTED` / `VALIDATE`)

Licensing clearance is a mandatory release gate. Audit LGPL/GPL obligations, codec patent exposure, and dependencies. Prefer LGPL-compatible configurations where viable. Do not assume that this makes the product patent-safe. Obtain specialist legal review before commercial distribution and maintain an SBOM. The direction is approved; actual legal clearance remains outstanding.

Investigate:

- FFmpeg build configuration
- GPL/LGPL obligations
- Codec patent considerations
- Third-party dependency licensing
- Commercial distribution requirements
- Packaging and redistribution obligations

Evidence to carry forward from the earlier audit: Windows PATH FFmpeg observed as a GPL full build; Electron packaging does not bundle FFmpeg; Kinoklip/Picasso are GPL-3.0 study-only. Stage 3 later inspected source-level current state. These licensing findings remain preliminary where Stage 3 left runtime or distribution evidence unverified.

### 12.3 Portability and interoperability

- Versioned portable project packages
- Interchange export formats retained; import remains partial/`DEFERRED` as today
- Windows primary; macOS required for launch parity evidence

### 12.4 Account, entitlement, deletion, and inactivity

D29 (`APPROVED`): 30-day signed, secure entitlement grace period for subscription-dependent local features. Expiry must not lock projects or prevent ordinary editing, saving, or exporting. Cloud AI features still require internet access. Signing and tamper specification remain outstanding.

21 December 2026 account deletion: owner direction approved; detailed workflow remains outstanding. A 30-day recovery window applies after an account deletion request. During the window, the account is deactivated and cloud data is scheduled for permanent deletion. The user can cancel deletion by recovering the account during the recovery period. After 30 days, deletion proceeds, subject to clearly disclosed legal and security retention requirements.

21 December 2026 free-account inactivity: owner direction approved; inactivity thresholds, warning schedule, and cloud retention remain unresolved. Do not automatically delete projects or local files solely because a free account is inactive. Send advance warnings before restricting cloud services. Cloud-dependent services may eventually be restricted or suspended under a clearly published policy. Preserve local project access, editing, saving, and exporting.

---

## 13. Testing, benchmarking, packaging, release

### 13.1 Testing

Retain:

- Unit tests
- API integration tests
- Python tests
- Desktop E2E
- Media/agent evals

Add:

- Command conformance (local vs cloud)
- Rendering-semantics conformance
- Staged-operation crash injection
- Recovery tests
- Offline E2E
- D07 benchmark harness

CI today (`.github/workflows/ci.yml`) does not run Electron E2E; whether/when to add it remains open.

### 13.2 Benchmarking (D07, `OWNER_DIRECTION_SELECTED` / `VALIDATE`)

D07 in this reconciled blueprint means performance benchmarking. Maintain a continuous benchmark suite covering:

- Startup and project opening
- Media import and metadata extraction
- Playback, seeking, and A/V sync
- Timeline complexity
- Proxy generation and switching
- Export performance and memory
- Sustained workloads and thermal stability
- CPU/GPU utilisation and hardware decoding
- 8 GB RAM and integrated-graphics systems, and stronger systems, across Windows and macOS
- 1080p playback and editing
- 4K import, editing, and export

Measure actual performance before defining numerical thresholds. Use the same suite when comparing the existing application with major replacements. D33 remains `APPROVED` / `VALIDATE`: derive targets from measurements; define tiered minimum, recommended, and high-performance hardware categories; do not invent arbitrary numerical performance targets.

GPU-effect evaluation remains under D31.

### 13.3 Packaging and release

- Unsigned electron-builder scaffold exists today (`apps/desktop/electron-builder.yml`)
- Signed Windows/macOS installers later
- Redistribution-compliant native libraries required before shipping
- D62 stable-release gate before stable public release
- Consumer AI subscription ≠ API access

---

## 14. Phased migration plan

```mermaid
flowchart TB
  A["A Specs · ADRs · semantics · licensing kickoff"] --> B["B Baseline measurement"]
  A --> C["C Rust engine prototype"]
  B --> C
  C --> D["D Timeline / composition architecture"]
  D --> E["E Local SQLite · staged ops · recovery"]
  E --> F["F Seven workspaces · PM · AI Studio"]
  F --> G["G Optional sync"]
  F --> H["H Tauri after parity"]
  G --> I["I Production readiness"]
  H --> I
```

| Phase | Objective | Exit criteria (summary) | Must not change yet |
|---|---|---|---|
| A | Specs, ADRs, workspace/Fusion contracts, staged ops, clocks, rendering semantics, licensing kickoff | Specs consistent with this blueprint and the register; no runtime change | Product behaviour |
| B | D07 baseline harness | Repeatable measurements; no invented thresholds | Preview architecture |
| C | Genuine Rust/FFmpeg-library prototype | Decode/seek/sync evidence; CLI-only rejected; D08/D09/D31 evidence collected | Tauri, SQLite authority, UI rewrite |
| D | Timeline behaviour capture + composition architecture | Golden cases; D24 sequences; D56 Fusion contracts | Premature command renames |
| E | Local authority | Offline edit; staged-op recovery; no dual write; corruption fail-closed | Sync, Tauri |
| F | Meaningful seven workspaces + PM + AI Studio | Acceptance notes; conformance; no disabled-tab release story | Host swap unless H ready |
| G | Optional sync | Resume + D27 conflict copies | Local authority model |
| H | Tauri | Parity E2E on new host | Engine ABI churn mid-migration |
| I | Production | D30 licence clearance; matrix; packaging | Microservice split without evidence |

**Parallel from A:** licensing research, workspace writing, harness design, timeline inventory.

**Forbidden early:** Tauri, SQLite authority, sync, GStreamer, unconditional wgpu adoption, NestJS split, AI rewrite.

This phased plan is a documentation migration sequence. It does not authorise implementation.

---

## 15. Decision register

Status text below follows the Owner Decision Register. Original numbered approval is recorded separately from later supporting direction.

| ID | Decision | Original numbered approval | Current authoritative status | Direction retained in this blueprint |
|---|---|---|---|---|
| D01 | React + TypeScript frontend | `TRACEABILITY REQUIRED` | Underlying direction selected. Numbered D01 unverified. | React and TypeScript remain the desktop UI foundation. |
| D02 | Electron until Tauri parity | `TRACEABILITY REQUIRED` | Underlying direction selected. Numbered D02 unverified. | Electron remains until native-engine and host parity are proven. |
| D03 | Tauri 2 long-term host | `TRACEABILITY REQUIRED` | Underlying direction selected. Numbered D03 unverified. Timing remains evidence-dependent. | Tauri 2 after measured parity. |
| D04 | Rust native media engine | `TRACEABILITY REQUIRED` | Underlying direction selected. Numbered D04 unverified. | Proprietary Rust engine; CLI-only is not a native engine. |
| D05 | FFmpeg foundation | `TRACEABILITY REQUIRED` | Underlying direction selected, subject to licensing review. Numbered D05 unverified. | FFmpeg foundation; libraries for native decode; D22/D30 qualify export and licensing. |
| D06 | No premature GStreamer | `TRACEABILITY REQUIRED` | Underlying non-adoption direction selected. Numbered D06 unverified. | Do not adopt GStreamer without later evidence. |
| D07 | Performance benchmarking | `OWNER_DIRECTION_SELECTED` / `VALIDATE` | `OWNER_DIRECTION_SELECTED` / `VALIDATE` | Continuous benchmark suite; measure before thresholds. Historical blueprint D07 wgpu label is not current D07. |
| D08 | Engine process architecture | `OWNER_DIRECTION_SELECTED` / `VALIDATE` | `OWNER_DIRECTION_SELECTED` / `VALIDATE` | Prefer a separate Rust engine process; in-process exception only with evidence. |
| D09 | Playback clock master | `OWNER_DIRECTION_SELECTED` / `VALIDATE` | `OWNER_DIRECTION_SELECTED` / `VALIDATE` | Audio-device clock is playback master; timeline remains logical authority. |
| D10 | NestJS modular monolith | `TRACEABILITY REQUIRED` | Underlying direction selected. Numbered D10 unverified. | Retain NestJS modular monolith initially. |
| D11 | Temporal for durable AI workflows | `TRACEABILITY REQUIRED` | Underlying direction selected. Numbered D11 unverified. | Retain Temporal. |
| D12 | Python AI/ML workers | `TRACEABILITY REQUIRED` | Underlying direction selected. Numbered D12 unverified. | Retain Python AI/ML boundary. |
| D13 | PostgreSQL cloud authority | `TRACEABILITY REQUIRED` | Underlying direction selected. Numbered D13 unverified. | PostgreSQL for accounts, billing, and cloud metadata. |
| D14 | SQLite + filesystem local authority | `TRACEABILITY REQUIRED` | Underlying direction selected. Numbered D14 unverified. | SQLite and filesystem become the eventual local editing store. |
| D15 | Single live writer per project | `TRACEABILITY REQUIRED` | Later single-writer / one writable authority directions stand. Numbered D15 unverified. | No competing authoritative writes. |
| D16 | Offline ordinary editing | `TRACEABILITY REQUIRED` | Later offline / local-edit directions stand. Numbered D16 unverified. | Ordinary editing works offline; no cloud lease for ordinary local editing. |
| D17 | Local edit without cached cloud permission checks | `TRACEABILITY REQUIRED` | Later directions support local-edit independence. Numbered D17 unverified. | Ordinary editing must not require cached cloud permission checks. |
| D18 | Local project service language | `TRACEABILITY REQUIRED` | D52 is later authority for domain-package ownership. Numbered D18 unverified. | TypeScript domain package; remaining boundary detail is specification or validation. |
| D19 | Staged filesystem operations | `TRACEABILITY REQUIRED` | Later D49/D50 stand. Numbered D19 unverified. | Recoverable staged operations; protect originals. |
| D20 | Crash recovery limits | `TRACEABILITY REQUIRED` | Later D51 stands. Numbered D20 unverified. | Journal cannot repair arbitrary SQLite corruption. |
| D21 | Preview/export shared semantics | `TRACEABILITY REQUIRED` | Later D22/D55 stand. Numbered D21 unverified. | Shared semantics and documented tolerances. |
| D22 | Export architecture | `OWNER_DIRECTION_SELECTED` / `VALIDATE` | `OWNER_DIRECTION_SELECTED` / `VALIDATE` | Rust owns composition; CLI encode only if conforming. |
| D23 | Media import | `APPROVED` | `APPROVED` | Hybrid import; reference-in-place default; preserve originals; hash-verified relink. |
| D24 | Multiple sequences | `APPROVED` | `APPROVED` | Multiple independent sequences in the project model. |
| D25 | Fusion MVP scope | `TRACEABILITY REQUIRED` | Later D56 stands. Numbered D25 unverified. | Distinct Fusion workspace; D56 is current scope authority. |
| D26 | Exact Fusion contract fields | `TRACEABILITY REQUIRED` | Fusion direction selected in D56. Numbered D26 unverified. | Schema, units, and serialization remain specification work. |
| D27 | Sync conflicts | `APPROVED` | `APPROVED` | Preserve both versions as conflict copies. |
| D28 | Collaboration writer handoff | `APPROVED` | `APPROVED` | Single active writer; explicit handoff; local editing independent of collaboration. |
| D29 | Offline entitlement grace | `APPROVED` | `APPROVED` | 30-day grace; expiry does not block ordinary local edit, save, or export. |
| D30 | FFmpeg licensing and patents | `OWNER_DIRECTION_SELECTED` / `VALIDATE` | `OWNER_DIRECTION_SELECTED` / `VALIDATE` | Licensing and patent clearance is a mandatory release gate. |
| D31 | Hardware decoding and GPU | `OWNER_DIRECTION_SELECTED` / `VALIDATE` | `OWNER_DIRECTION_SELECTED` / `VALIDATE` | CPU baseline; hardware decode with software fallback; wgpu only if benchmarks prove benefit. |
| D32 | Local database encryption | `OWNER_DIRECTION_SELECTED` / `VALIDATE` | `OWNER_DIRECTION_SELECTED` / `VALIDATE` | OS-backed encryption; keys outside the database. |
| D33 | Performance targets | `APPROVED` / `VALIDATE` | `APPROVED` / `VALIDATE` | No invented numerical targets; derive from baselines. |
| D34 | Redis responsibilities | `TRACEABILITY REQUIRED` | Later measured-need direction is supporting. Numbered D34 unverified. Historical audit classification remains `DEFER`. | Redis is not a source of truth. |
| D35 | Linked audio/video | `APPROVED` | `APPROVED` | Linked A/V by default, with unlink/relink and a default setting. |
| D36 | Optional cloud sync | `TRACEABILITY REQUIRED` | Later optional-sync direction selected. Numbered D36 unverified. | Optional and later; local journal remains authority. |
| D37 | AWS-first production | `TRACEABILITY REQUIRED` | Later AWS-first direction selected. Numbered D37 unverified. | AWS-first portable architecture; region unspecified. |
| D38 | Seven workspaces before stable release | `TRACEABILITY REQUIRED` | Later D62 is current release-gate authority. Numbered D38 unverified. | Meaningful seven-workspace functionality before stable release. |
| D39 | AI and editing equal pillars | `TRACEABILITY REQUIRED` | Underlying direction selected. Numbered D39 unverified. | Keep generation stack; add AI Studio. |
| D40 | Original branding | `TRACEABILITY REQUIRED` | Underlying direction selected. Numbered D40 unverified. | Original branding; no proprietary UI copies. |
| D41 | Consumer AI subscription ≠ API access | `TRACEABILITY REQUIRED` | Underlying caution selected. Numbered D41 unverified. | Do not assume consumer subscriptions include API access. |
| D42 | Undo model | `TRACEABILITY REQUIRED` | Later durable undo/redo direction selected. Numbered D42 unverified. | Durable journal and undo/redo; latest-only is not the target. |
| D43 | Next.js web client | `TRACEABILITY REQUIRED` | Historical status preserved: deferred from the current transition, not rejected. Numbered D43 unverified. | Deferred, not rejected. |
| D44 | Native mobile applications | `TRACEABILITY REQUIRED` | Historical status preserved: explicitly deferred until desktop spike proves the loop, not rejected. Numbered D44 unverified. | Deferred, not rejected. |
| D45 | Plugin system | `TRACEABILITY REQUIRED` | Later “later capability” direction is supporting. Numbered D45 unverified. Historical audit classification remains `DEFER`. | Plugin ecosystem is later. |
| D46 | Decision governance | `APPROVED` | `APPROVED` | Only the product owner may approve or reject architecture decisions. |
| D47 | Project authority state machine | `APPROVED` | `APPROVED` | Named authority states; one writable authority; fail-closed migration. |
| D48 | Migration cutover | `APPROVED` | `APPROVED` | Validate, snapshot, transfer, verify, then explicit cutover; preserve cloud source. |
| D49 | SQLite durability | `OWNER_DIRECTION_SELECTED` / `VALIDATE` | `OWNER_DIRECTION_SELECTED` / `VALIDATE` | WAL and `synchronous=FULL`; crash and power-loss validation outstanding. |
| D50 | Cross-volume transfer | `APPROVED` | `APPROVED` | Copy, validate, commit, then release application-owned copies. |
| D51 | Backup strategy and default | `APPROVED` / `VALIDATE` | `APPROVED` / `VALIDATE` | Hybrid backups; cadence and retention still to validate. |
| D52 | Canonical domain package | `OWNER_DIRECTION_SELECTED` / `VALIDATE` | `OWNER_DIRECTION_SELECTED` / `VALIDATE` | One TypeScript domain package; adapters persist; Rust consumes snapshots. |
| D53 | Rational timebase | `APPROVED` | `APPROVED` | Exact rational rates; VFR timestamps preserved; drop-frame still to specify. |
| D54 | Proxies and master media | `APPROVED` | `APPROVED` | Masters authoritative; export uses masters by default. |
| D55 | Rendering determinism | `APPROVED` / `VALIDATE` | `APPROVED` / `VALIDATE` | Equivalent output within tolerances; tolerances still to validate. |
| D56 | Fusion composites | `APPROVED` / `VALIDATE` | `APPROVED` / `VALIDATE` | First-class composites; one nesting level; schema still to specify. |
| D57 | Desktop authentication | `APPROVED` | `APPROVED` | Host-only refresh tokens; memory-only access tokens; local edit independent of cloud auth. |
| D58 | Local-only first launch | `APPROVED` | `APPROVED` | Create, edit, save, and export without an account. |
| D59 | AI generation reconciliation | `APPROVED` / `VALIDATE` | `APPROVED` / `VALIDATE` | Durable reconciliation; dedicated reconciler not verified in this pass. |
| D60 | Generation lease after local cutover | `APPROVED` | `APPROVED` | Generation does not require the editing/collaboration lease. |
| D61 | Proxy ladder | `OWNER_DIRECTION_SELECTED` / `VALIDATE` | `OWNER_DIRECTION_SELECTED` / `VALIDATE` | 1080p/720p/540p/360p tiers; defaults and thresholds require benchmarks. |
| D62 | Release gates | `APPROVED` | `APPROVED` | Meaningful tested workflows before stable public release; labelled alpha/beta exception. |

### 15.1 Additional owner decisions dated 21 December 2026

These decisions are unnumbered. They are not assigned new D identifiers.

| Topic | Status | Substance retained here |
|---|---|---|
| Managed media storage | `APPROVED` | Project-owned managed media in the project folder; proxies/caches/temporary renders in application-managed storage; reference-in-place default; optional managed copy; originals preserved; hash-verified relink. |
| Subscription structure | `PARTIALLY APPROVED` / `COMMERCIAL ECONOMICS DEFERRED` | Tiers Free, Creator, and Professional. Prices, credit allowances, and feature boundaries remain deferred. |
| Non-generation AI credit policy | Owner direction approved; exact limits unresolved / `VALIDATE` | Brief interpretation included and not charged per operation; indexing included subject to reasonable limits; lightweight inspect-frame extraction included; substantial inference/generation inspect-frame packs consume credits; cost shown before execution. |
| Account deletion | Owner direction approved; detailed workflow outstanding | 30-day recovery window; deactivation and scheduled cloud deletion during the window; recovery cancels deletion; after 30 days deletion proceeds subject to disclosed legal and security retention. |
| Free-account inactivity | Owner direction approved; thresholds, warnings, and cloud retention unresolved | No automatic deletion of projects or local files solely for inactivity; advance warnings; cloud services may later be restricted; local access, editing, saving, and exporting preserved. |
| Storage quota | Policy `APPROVED`; exact plan quotas `DEFERRED` | Cloud-hosted and retained cloud-generated assets count; local-only media, local proxies, caches, and temporary renders do not; confirmed cloud deletion releases quota. |

### 15.2 Deferred and unresolved matters retained

Deferred, not rejected: Next.js web client (D43); native mobile applications (D44); plugin SDK/marketplace (D45); Redis application use (D34); Tauri migration until parity; GStreamer adoption; unconditional wgpu compositor; cloud edit-sync implementation; AWS production rollout; Fusion node graphs, tracking, and keying; Linux as a historical PRD/roadmap deferral; exact prices, allowances, and feature boundaries; exact storage quotas; credit weights and provider commercial terms; production region.

Unresolved parameters that do not reopen selected architecture: exact non-generation usage limits; account-deletion workflow specification; free-account inactivity thresholds and retention; D51 cadence and retention; D53 drop-frame specification; D56 schema, units, and serialization; D26 numbered traceability; numbered confirmation of D01–D06, D10–D21, D25, D34, and D36–D45.

---

## 16. Relationship to other architecture documents

| Document | Role |
|---|---|
| [`OWNER_DECISION_REGISTER.md`](OWNER_DECISION_REGISTER.md) | Authoritative owner decisions and decision status |
| This blueprint | Accepted Stage 2 architectural direction, subject to outstanding validation and specification gaps |
| [`ARCHITECTURE_PHASE_A_AMENDMENT.md`](ARCHITECTURE_PHASE_A_AMENDMENT.md) | Historical Phase A proposal evidence. Body labels are not current authority. |
| [`ARCHITECTURE_TRANSITION_AUDIT.md`](ARCHITECTURE_TRANSITION_AUDIT.md) | Stage 3 source-level current-state audit. Historical sections 1–11 retain earlier outstanding-decision wording. Stage 3 findings control current-state facts. The register controls decision status. |
| `docs/ARCHITECTURE_DECISIONS.md` | Historical ADR log. Not rewritten in this stage. |

If the audit and this blueprint disagree on **current facts**, trust the audit’s verified evidence, subject to the implementation-status limitation above.

If any document disagrees with the Owner Decision Register on **target direction**, the register wins.

Do not silently treat historical amendment `PROPOSAL` or `OWNER_PENDING` labels as current status.

---

## 17. What this document does not authorise

- Runtime implementation of Rust engine, SQLite authority, Tauri, sync, or workspace rebuilds
- ADR file rewrites without an explicit follow-up task
- Closing `VALIDATE` items without evidence
- Invented performance thresholds, prices, quotas, or credit allowances
- Shipping FFmpeg/native binaries without licensing clearance
- Treating this Stage 2 acceptance as implementation approval
- Treating Stage 3 audit completion as proof that every architectural choice has been validated
- Closing outstanding `VALIDATE` items or missing specifications without evidence and the existing owner-decision process
- Modification of the Owner Decision Register

**Stop point:** Stage 2 is accepted as architectural direction, subject to outstanding validation and specification gaps. This file does not authorise Stage 4, migrations, or runtime implementation.
