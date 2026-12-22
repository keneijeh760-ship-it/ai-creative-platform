# M2 specification: local authority, identity, and domain boundaries

**Repository:** `ai-creative-platform`  
**Branch:** `architecture/transition-dec-2026`  
**HEAD:** `647b391e65b57ac5c3b93c6f2e873641c57e2f89`  
**Document status:** Accepted M2 specification. Accepted as written on 21 December 2026. Documentation only. Not implementation authorisation. Open owner decisions in this document remain open.  
**Authority:** [`OWNER_DECISION_REGISTER.md`](OWNER_DECISION_REGISTER.md) controls decision status. Accepted Stage 2 blueprint and accepted ADRs remain architectural direction and qualification records. This specification does not override them, invent unresolved values, or authorise SQLite, package extraction, M3, or any later milestone.

Companion evidence: M1 verification results and qualifications in register Section 11; Stage 4 inventory, gap register, and roadmap; working-tree JSON local path; HEAD/Stage 3 cloud path; accepted ADR-029, ADR-031, ADR-033 through ADR-036, and ADR-038.

Stage 4 M2 bounded scope covered here: local identity, local permissions, JSON compatibility, proposed SQLite transaction boundaries, D52 package boundary, managed-media folder layout options, and current command inventory.

## 1. Purpose and bounded scope

M2 specifies the boundaries required before store, package, or engine implementation.

In scope:

- Local versus cloud authority.
- SQLite durability and transaction semantics, as specification only.
- Crash consistency and recovery.
- Filesystem/database transaction boundaries.
- Local device identity and project identity.
- Cloud account linking and permission boundaries.
- Domain package boundaries.
- Command and event ownership.
- Domain and event versioning.
- Cloud projection and synchronization boundaries.
- Backup and restore requirements.
- Compatibility and migration strategies.
- Failure modes and acceptance criteria.
- Managed-media folder layout options.
- Current local and cloud command inventories.
- Architecture diagrams, proposed decision records, and an implementation dependency map.

Out of scope:

- Application-code changes.
- SQLite introduction or schema migration.
- Domain-package extraction.
- ADR rewrites.
- M3 export or project-management implementation.
- Invented D49 crash-test results, D51 cadence/retention numbers, D27 algorithms, D28 handoff protocol details, D32 encryption choices, D53 drop-frame rules, or commercial quotas.

The existing JSON local-editing path remains the approved interim implementation. It is not the permanent architecture.

## 2. Current-state facts used by this specification

Two implementation layers remain distinct.

| Layer | Fact |
|---|---|
| HEAD `647b391` / Stage 3 | Signed-out users see `AuthScreen`. Ordinary timeline mutation goes to the NestJS command bus and PostgreSQL. Cloud edit requires a lease. No local project store. |
| Working tree after M1 | JSON local projects exist under Electron `userData/Projects/<uuid>/`. M1 verified specified local create/open/edit/undo/checkpoint/relink behaviour with qualifications. Register Section 10 remains the HEAD implementation table. |
| Interim status | Owner retained the JSON path as interim implementation. D14 SQLite plus filesystem remains the selected eventual local-authority direction. Numbered D14 approval remains `TRACEABILITY REQUIRED`. |

Working-tree local persistence, inspected for this specification:

| Store | Path | Schema / contents |
|---|---|---|
| Project manifest | `userData/Projects/<uuid>/project.json` | schema version 1; UUID v4 `projectId`; name; created/updated timestamps |
| Content | `userData/Projects/<uuid>/content.json` | schema version 1; `projectId`; revision; one composition; assets without absolute paths; link groups |
| Journal | `userData/Projects/<uuid>/journal.json` | schema version 1; staged/committed operations; undo/redo stacks; checkpoint id |
| Checkpoint | `userData/Projects/<uuid>/checkpoint.json` | schema version 1; complete snapshot plus retained undo/redo |
| Media bindings | `userData/local-media/<projectId>.json` | device-local asset records including absolute paths, which stay in main |
| Proxies and indexes | `userData/local-media-cache` | application-managed cache, not project authority |

Additional inspected facts:

- Local project UUID v4 is independent of cloud project IDs. Directory name equals `projectId`.
- Content assets store `id`, `kind`, `fileName`, `mimeType`, `sha256`, duration, width, and height. Absolute paths are not stored in `content.json`.
- Content writes use `writeSynced` (open, write, file `sync`) plus temp/rename. Directory `fsync` is best-effort and may be unavailable on Windows.
- Manifest writes are a separate store from content/journal writes.
- Local history retention policy in the interim store is `retain-all-committed-operations`. No numeric history cap is applied. This document does not convert that interim policy into a permanent D51 retention number.
- Local import currently references media in place. Managed-copy import into the project folder is not the working-tree default path.
- Renderer-facing local media views omit `absolutePath`.
- Apply logic is duplicated: NestJS command classes for cloud projects; Electron main stores for interim local projects.
- `packages/contracts` remains the shared schema source. The D52 domain package is absent. No `packages/domain` or `@acp/domain` package exists.
- Cloud and local `AddClip` payload fields overlap: both use `assetId`, `trackKind`, optional `trackRole`, and optional rational timeline fields. Catalogue coverage still differs, and apply logic remains duplicated. That divergence is current-state evidence, not a silent unification.

These working-tree facts are interim implementation evidence. They are not SQLite evidence and not D49 validation.

### 2.1 Current local journal command inventory

Working-tree `LocalJournalCommandType`:

| Command | Undoable in interim store | Notes |
|---|---|---|
| `AddClip` | yes | Local parser requires `assetId`; `trackKind` defaults to `VIDEO` |
| `RecordLocalAssets` | no | Local-only asset recording |
| `MoveClip` | yes | |
| `TrimClip` | yes | |
| `SplitClip` | yes | |
| `RemoveClip` | yes | |
| `AddTrack` | yes | |
| `RenameTrack` | yes | |
| `ReorderTracks` | yes | |
| `RemoveTrack` | yes | |
| `LinkClips` | yes | |
| `UnlinkClips` | yes | |
| `RepairLinks` | yes | |
| `Undo` | n/a | Local journal undo |
| `Redo` | n/a | Local journal redo |

### 2.2 Current cloud command inventory

`packages/contracts` `COMMAND_TYPES`, current cloud catalogue:

| Class | Commands |
|---|---|
| Project metadata | `UpdateProjectMetadata`, `ArchiveProject`, `UnarchiveProject` |
| Brief / direction | `UpdateBrief`, `InterpretBrief`, `RecordBriefInterpretation`, `UpdateCreativeDirection`, `ApproveCreativeDirection`, `RejectCreativeDirection` |
| Generation / assets | `GenerateImage`, `CancelGeneration`, `DeleteAsset`, `RegisterLocalAsset`, `SyncMediaIndex`, `CompleteUpload` |
| Timeline edits present in cloud and local | `AddClip`, `MoveClip`, `TrimClip`, `SplitClip`, `RemoveClip` |
| Cloud-only timeline / effects | `ReorderClips`, `RestoreTrackSnapshot`, `RippleDeleteRange`, `SetJCut`, `SetLCut`, `SetClipEffects`, `ApplyPrimitive` |
| Proposals | `ProposeTimelineEdits`, `PersistLocalEditProposal`, `RecordEditProposal`, `ApplyEditProposal` |
| Undo / export | `UndoOperation`, `ExportComposition` |

Cloud envelope fields: `type`, `version`, `idempotencyKey`, `expectedRevision`, `leaseToken`, `confirmed`, `payload`.

Local-only commands not in the cloud catalogue: `RecordLocalAssets`, `AddTrack`, `RenameTrack`, `ReorderTracks`, `RemoveTrack`, `LinkClips`, `UnlinkClips`, `RepairLinks`, local `Undo`, local `Redo`.

M2 does not add, remove, or unify commands.

## 3. Local versus cloud authority

### 3.1 Authority rule

One project has one writable authority at a time.

- Cloud accounts, billing, entitlements, and cloud metadata remain PostgreSQL concerns. D13 underlying direction selected; numbered D13 unverified.
- Eventual local editing authority is SQLite plus filesystem. D14 underlying direction selected; numbered D14 unverified.
- SQLite and PostgreSQL must not both accept competing authoritative writes to the same project. Later single-writer direction stands; numbered D15 unverified.
- Ordinary local editing does not require a cloud lease or cached cloud permission checks. Later D16/D17 directions stand; numbered approvals remain `TRACEABILITY REQUIRED`.
- D47 `APPROVED` states remain the authority vocabulary: `CLOUD_AUTHORITATIVE`, `MIGRATING_TO_LOCAL`, `LOCAL_AUTHORITATIVE`, `LOCAL_OFFLINE`, `RECONNECTING`, `SYNC_OPTIONAL`, `COLLAB_HANDOFF`, `RECOVERY_REQUIRED`.
- Reconnection must not silently transfer authority. Migration must fail closed.
- D47 transition-guard specification remains outstanding.

### 3.2 Current and interim mapping

| Project class | Current writer | Target writer | Notes |
|---|---|---|---|
| Existing cloud project | NestJS + PostgreSQL | Remains cloud-authoritative until an explicit D48 cutover | Current product path. Protect it. |
| Interim local project | Electron main JSON journal | Later SQLite local store, after M2 acceptance and later M6 authorisation | Separate identity from cloud projects. |
| Future migrated project | None until cutover completes | Local SQLite after validated cutover | Cloud original remains recoverable. Cloud command endpoints must reject ordinary mutations after cutover. |

Interim local projects are not D47 `LOCAL_AUTHORITATIVE` SQLite projects. They are a separate interim local class. Connecting them to cloud projects is forbidden until identity, authority, and migration specifications are accepted.

### 3.3 Illegal states

- Dual write to one project identity.
- Treating a cloud UUID and a local UUID as the same project without an explicit linking record.
- Promoting cloud authority because the network returned.
- Opening a half-migrated store as current.
- Using React Query, Redis, or renderer memory as project authority.
- Writing SQLite or JSON project files from the renderer.

```mermaid
flowchart LR
  UI["React UI"] --> Host["Electron main"]
  Host --> Interim["Interim JSON local store"]
  Host --> CloudAPI["NestJS cloud API"]
  CloudAPI --> PG["PostgreSQL cloud authority"]
  Interim -.-> FutureSQLite["Future SQLite local authority"]
  FutureSQLite -.-> Domain["Future D52 domain package"]
  CloudAPI -.-> Domain
  Domain -.-> Engine["Rust snapshot consumer"]
```

The dotted edges are target boundaries. They are not current implementation.

### 3.4 Proposed D47 transition guards

These guards are proposed for owner review. They do not close D47 validation.

| From | Allowed next | Forbidden |
|---|---|---|
| Interim local JSON | Remain interim local; later enter a separately authorised JSON-to-SQLite migration | Silent promotion to `LOCAL_AUTHORITATIVE`; linking to a cloud UUID without a linking decision |
| `CLOUD_AUTHORITATIVE` | `MIGRATING_TO_LOCAL` only after an authorised D48 start | Silent cutover on reconnect |
| `MIGRATING_TO_LOCAL` | `LOCAL_AUTHORITATIVE` only after mandatory checks; otherwise fail closed | Opening the incomplete local copy as current |
| `LOCAL_AUTHORITATIVE` | `LOCAL_OFFLINE`, later `SYNC_OPTIONAL` or `COLLAB_HANDOFF` if those later specs exist | Cloud command endpoint accepting ordinary mutations |
| `LOCAL_OFFLINE` / `RECONNECTING` | Return to `LOCAL_AUTHORITATIVE` | Transferring write authority because the network returned |
| Any | `RECOVERY_REQUIRED` on fail-closed corruption or half-migration | Treating recovery as a second writer |

Exact D47 protocol messages, timeouts, and UI copy remain unspecified.

## 4. Identity

### 4.1 Distinct identifiers

| Identifier | Current evidence | Specification |
|---|---|---|
| Cloud user ID | PostgreSQL `User.id` UUID | Cloud account identity. Required for cloud features. |
| Cloud project ID | PostgreSQL `Project.id` UUID | Cloud project identity. Owned by exactly one user or organisation. |
| Local project ID | Working-tree UUID v4 in `project.json` and directory name | Local project identity. Must remain independent of cloud identity. |
| Local media asset ID | Working-tree content/binding asset UUID | Logical media identity inside one local project. |
| Local device binding | Working-tree `local-media/<projectId>.json`, including host-private absolute path | Device-local path binding. Absolute paths stay in main. |
| Future local installation ID | Absent | OPEN. Required before account linking or multi-device local projects. Do not invent a format here. |

A local project created without an account has no cloud owner. ADR-035 records that cloud ownership rules must not force every local project to begin as a cloud-authenticated project.

Local project identity is not the same as a device binding. Moving or relinking media may change the device path while the local asset ID and project ID remain stable, subject to later authorised relink rules.

### 4.2 Local-only launch

D58 `APPROVED`: create, edit, save, and export without an account. Cloud-dependent features require authentication.

Working-tree M1 evidence: signed-out create/edit/save journeys passed with qualifications. Local export remains absent. That export gap is M3 work if later authorised. M2 specifies that export, when implemented, must not require a cloud account and must not change project identity.

D29 `APPROVED`: entitlement expiry must not lock projects or prevent ordinary editing, saving, or exporting. This specification does not invent the outstanding deletion or inactivity workflows.

### 4.3 Account linking

OPEN owner/specification items:

- Whether a local project may later be linked to a cloud account.
- Whether linking creates a new cloud project, attaches metadata only, or starts D48 migration.
- What happens if the same local project is opened on another device.
- Local installation identity format.

Until those items are decided, the only legal relationship is: local UUID and cloud UUID remain distinct, unlinked identities.

### 4.4 Permissions

- Cloud features continue to use the existing server-side permission catalogue.
- Ordinary interim or future local editing must not require live or cached cloud permission checks. D17 numbered approval remains `TRACEABILITY REQUIRED`; later local-edit independence directions stand.
- A local-only project has one local editor on the current device. This specification does not invent a local role catalogue, sharing model, or collaboration permission set.
- D28 collaboration handoff remains `APPROVED`, with the handoff protocol still unspecified.
- Renderer IPC may request local operations. It must not receive absolute media paths or become a second writer.

## 5. Interim JSON compatibility

The interim JSON files are a future compatibility input. They are not the SQLite schema.

Required later migration properties, not authorised for implementation now:

- Read schema version 1 manifests, content, journals, checkpoints, and media bindings.
- Preserve local project UUID, name, timestamps, revision, composition, assets, link groups, undo/redo, and media bindings.
- Preserve host-private absolute paths in main. Do not copy them into renderer views or cloud payloads.
- Fail closed on corrupt or unsupported JSON, including unsupported `schemaVersion`. Do not repair by deletion.
- Never discard a project or history to complete a migration.
- Keep referenced original media untouched.
- Record a migration journal that can resume or roll back to the JSON source.
- Leave the JSON source recoverable until the owner accepts a later retirement rule.
- Treat current local/cloud command and payload differences as compatibility inputs. Do not silently rewrite journals to the cloud catalogue.

OPEN: whether interim JSON projects are migrated in place, copied aside, or imported as a new local store while JSON remains a backup.

## 6. SQLite durability and transaction semantics

D49 is `OWNER_DIRECTION_SELECTED` / `VALIDATE`. This section specifies intended semantics. It does not claim crash or power-loss evidence.

Proposed authoritative local database rules, pending later validation:

- One SQLite database per local project, owned by the local project service in the desktop host.
- WAL mode and `synchronous=FULL` for that authoritative database, as D49 selected direction.
- One SQLite transaction commits the domain revision, journal/operation record, and durable metadata for one accepted command.
- Renderer and cloud API are not SQLite writers.
- Backups must include WAL state or use a SQLite backup mechanism that captures WAL state.
- Idempotent recovery must use staged operation records. Replaying a completed command with the same idempotency key must not apply the edit twice.

OPEN / `VALIDATE`: exact file name, page size, busy timeout, checkpoint policy, and whether a separate device-level catalogue database exists. Do not invent those values in implementation.

D49 remains unvalidated until crash, power-loss, and migration tests exist.

## 7. Filesystem and database transaction boundary

SQLite cannot atomically commit filesystem creates, moves, or deletes. Later D19/D49/D50 direction requires a staged-operation protocol. Numbered D19 and D20 approvals remain `TRACEABILITY REQUIRED`. Later D49, D50, and D51 stand.

Specified protocol for any later operation that touches both SQLite and the filesystem, inherited from blueprint §5.6:

1. Allocate `operationId` and record durable intent `STARTED` with temp paths and expected hashes.
2. Write filesystem outputs to temporary names on the same volume where possible.
3. Validate size, hash, probe, and readability.
4. Commit logical database metadata in one SQLite transaction: `DB_COMMITTED`.
5. Finalise filesystem names. Prefer same-volume atomic rename. Do not assume cross-volume rename.
6. Mark `COMPLETED`.

Recovery rules:

- Before DB commit: leave originals untouched and delete temps.
- After DB commit: do not claim to roll back the committed transaction. Retry finalisation, compensate, or enter `RECOVERY_REQUIRED`.
- Never delete externally owned original media.
- D50 `APPROVED`: `copy → validate → commit → release`.

This protocol later applies to managed-copy import, proxy creation, asset move/delete, packaging, export generation, and relink. M2 does not implement those operations.

Interim JSON already uses staged content/journal writes and fail-closed corrupt-file handling. That is compatibility evidence, not SQLite staged-operation evidence.

## 8. Crash consistency and recovery

| Failure | Required behaviour |
|---|---|
| Interrupted local command | Recover to last committed revision. Do not publish a partial edit. |
| Interrupted checkpoint or snapshot | Ignore incomplete snapshot. Open last committed state. |
| Missing referenced media | Offline placeholder. Hash-verified relink. |
| Corrupt binding or project file | Fail closed for that object. Do not invent a path or rewrite the file as valid. |
| SQLite corruption, after SQLite exists | Fail closed. Restore only from a validated backup or package. A journal cannot repair arbitrary SQLite corruption. |
| Interrupted schema migration | Keep pre-migration backup. Do not open a half-migrated database as current. |
| Backup restore | Restore aside first. Verify schema, integrity, journal continuity, and media hashes. Never silently overwrite a healthy project. |
| Incomplete export | Fail or cancel. Quarantine partial output. Never present as success. |

D51 strategy is `APPROVED` / `VALIDATE`. Cadence and retention numbers remain unspecified. This document does not invent them.

D20 later-standing rule: an operation journal cannot repair arbitrary SQLite corruption.

## 9. Managed-media layout options

Approved managed-media direction, not implemented as the working-tree default:

- Project-owned managed media and assets reside in the project folder.
- Proxies, caches, and temporary renders reside in application-managed storage.
- Import defaults to referencing media in place.
- Users may optionally copy media into managed project storage.
- Originals are preserved.
- Relinking is hash-verified.

Current working-tree layout, interim only:

- Project JSON lives in `userData/Projects/<uuid>/`.
- Bindings live in device-level `userData/local-media/<projectId>.json`.
- Proxies and indexes live in `userData/local-media-cache`.
- Import currently references media in place.

Layout options that remain OPEN. This specification does not choose among them:

1. Keep the current device-level binding files as the interim layout until a later authorised media milestone.
2. Place future SQLite and managed copies under `userData/Projects/<uuid>/`, with bindings stored as host-private records rather than renderer-visible paths.
3. Keep referenced originals outside the project folder, and copy only optional managed assets into a project-folder media directory.
4. Keep proxies, caches, and temporary renders in application-managed storage even if managed copies move into the project folder.

Required properties for whichever layout is later chosen:

- Absolute paths remain host-private.
- Referenced versus managed assets remain distinguishable.
- Deleting a project or unbinding an asset must not delete externally owned originals.
- Referenced-only projects require relink on another machine.
- Local-only media does not count against cloud storage quota.
- Exact folder names, except the current interim paths recorded above, remain unspecified.

## 10. Domain package boundary

D52 is `OWNER_DIRECTION_SELECTED` / `VALIDATE`. ADR-033 records that package boundaries remain unspecified. This section proposes a boundary for owner review. It does not extract a package.

Proposed ownership:

| Concern | Owner | Must not own |
|---|---|---|
| Command payload schemas, enums, error codes | `packages/contracts` | Apply/inverse logic |
| Editing rules, preconditions, apply, inverse, revision, idempotency | Future framework-independent TypeScript domain package | Filesystem paths, SQLite, HTTP, leases, provider keys |
| Cloud command adapter | NestJS | Independent reimplementation of apply rules after extraction |
| Local command adapter | Local project service in Electron main | Independent reimplementation of apply rules after extraction |
| Immutable snapshot consumption | Rust engine, later | Edit-command application |
| UI | `@acp/ui` | Journal commits, absolute paths |

Until extraction is separately authorised, the interim JSON apply path and the NestJS apply path remain the current implementations. They must not be treated as the accepted D52 package.

D18 numbered approval remains `TRACEABILITY REQUIRED`. D52 is later authority for domain-package ownership. Remaining local-project-service process-boundary detail is specification or validation. Blueprint §5.4 says not to put domain apply-logic in both TypeScript and Rust.

Conformance requirement for later M5: the same command fixture must produce the same domain result through local and cloud adapters.

OPEN: exact package name, folder layout, and whether cloud-only commands such as `GenerateImage` live in the domain package or remain cloud-adapter commands. Editing commands that change timeline state belong in the shared domain package. Cloud billing and generation orchestration remain cloud concerns.

## 11. Command and event ownership

### 11.1 Command catalogue

Durable project mutations remain versioned commands. One command catalogue remains the mutation language. After local cutover, the local adapter applies that catalogue for a local-authoritative project.

Local envelope, after local authority: `type`, `version`, `idempotencyKey`, `expectedRevision`, `confirmed`, `payload`. `leaseToken` is not required for ordinary local edits.

Cloud envelope remains the current product envelope, including lease checks for current cloud editing.

Command ownership proposal:

| Class | Examples | Owner after D52 |
|---|---|---|
| Shared timeline edits | `AddClip`, `MoveClip`, `TrimClip`, `SplitClip`, `RemoveClip`, and later shared track/link commands once the catalogue is aligned | Domain package |
| Local-only interim commands | `RecordLocalAssets`, local track/link commands, local `Undo`/`Redo` | Local adapter now; domain/local journal later if retained |
| Cloud collaboration / brief / generation | `UpdateBrief`, `GenerateImage`, proposal commands | Cloud adapter; generation does not take local timeline authority |
| Cloud-only timeline commands | `RippleDeleteRange`, `SetJCut`, `SetLCut`, `SetClipEffects`, `ApplyPrimitive`, `ReorderClips`, `RestoreTrackSnapshot` | Remain cloud commands until a later authorised catalogue alignment |
| Undo | Cloud `UndoOperation` is latest-only today. Interim local undo/redo is durable in the JSON journal. Target durable undo remains later work. | Domain package plus adapter journal |

M2 does not add commands and does not require the interim local journal to adopt cloud-only commands.

### 11.2 Events

No separate local domain-event log exists today beyond the local journal and cloud `ProjectOperation` history.

Specification:

- The accepted command journal is the local mutation record.
- Cloud operation history remains the cloud mutation record.
- A future sync/projection event format is OPEN and belongs to later sync specification, not M2 implementation.
- Events must not become a second writer.

### 11.3 Versioning

- Command `version` remains required on the cloud envelope. The interim local journal currently stores `commandType` without a command `version` field. That is a compatibility gap for later migration, not a silent rewrite of existing journals.
- JSON `schemaVersion` remains required for interim files.
- Future SQLite schema version must be explicit and fail closed on unsupported versions.
- Domain package version and snapshot version must be recorded before engine consumption.
- Unsupported versions fail closed. No silent rewrite.
- D53 `APPROVED`: rational time remains the authority for frame/time calculations. Drop-frame handling remains unspecified.

## 12. Cloud projection and synchronization boundary

Exact cloud projection contents remain unspecified. That gap does not reopen local authority.

Boundaries:

- Sync is optional and later. M14 is not authorised.
- Local authority remains the writer for a local-authoritative project.
- Cloud may hold metadata or a read-only projection. It must not accept competing timeline writes.
- D27 `APPROVED`: preserve both versions as conflict copies. Detailed algorithms remain unspecified. Do not invent last-write-wins.
- Device absolute paths must not enter cloud sync payloads.
- Local-only media does not count against cloud storage quota. Exact plan quotas remain deferred.

## 13. Backup, restore, compatibility, and migration

Backup requirements inherited from D51, without invented numbers:

- Automatic backups separate from the active project store.
- Application-managed default location, plus user-chosen alternate location.
- Multiple recovery points.
- Manual backup and restore.
- Validate before trust.
- Safe checkpoints before risky operations.
- Configurable retention and storage limits, with the actual numbers left OPEN.

Compatibility:

- Interim JSON schema version 1 is a supported input to any later authorised migration.
- Cloud PostgreSQL projects remain readable by the current cloud path.
- No automatic conversion of cloud projects to local projects.

Migration strategies that remain OPEN for owner choice:

1. Keep JSON and SQLite as sequential stores, with JSON retained as backup until retirement.
2. Import JSON into SQLite beside the original JSON directory.
3. Defer JSON-to-SQLite migration until M6 planning after durability evidence.

M2 does not choose among those strategies.

D48 cutover rules apply to cloud-to-local migration, not to silent JSON replacement. D48 remains `APPROVED`, with migration specification outstanding.

## 14. Failure modes and acceptance criteria

M2 specification acceptance, when the owner reviews this document:

- Local and cloud authority boundaries are explicit.
- Identity classes are distinct.
- Local permission boundary is specified without inventing a local role catalogue.
- Interim JSON is identified as a compatibility input, including schema version 1 files and command/payload differences.
- SQLite semantics are specified without claiming D49 validation.
- Filesystem/database staging is specified.
- Managed-media layout options are listed without choosing a permanent layout.
- Current local and cloud command inventories are recorded.
- Domain, command, and adapter ownership is proposed without extracting a package.
- Unresolved owner decisions remain marked OPEN or `VALIDATE`.
- No application code, schema, or dependency changed.

Later implementation acceptance is not granted by this document.

## 15. Proposed decision records

These are proposals for owner review. They are not new accepted ADRs. Existing ADR-029 through ADR-038 are not rewritten.

| Proposed record | Proposal | Status if unreviewed |
|---|---|---|
| P-M2-01 Authority classes | Cloud projects, interim JSON local projects, and future SQLite local projects are distinct authority classes. | Proposed |
| P-M2-02 Identity separation | Local UUID and cloud UUID remain unlinked until an explicit linking decision. | Proposed |
| P-M2-03 JSON compatibility | Interim JSON schema version 1 is a required future migration input. | Proposed |
| P-M2-04 SQLite writer | After later SQLite authorisation, only the local project service writes the project database. | Proposed |
| P-M2-05 Domain package | Shared timeline apply/inverse/revision rules move to one TypeScript domain package; NestJS and local storage become adapters. | Proposed; D52 remains `VALIDATE` |
| P-M2-06 Path privacy | Absolute media paths remain host-private and are excluded from cloud payloads. | Proposed |
| P-M2-07 Fail closed | Corrupt, unsupported, or half-migrated stores do not open as current. | Proposed |
| P-M2-08 Layout options | Permanent managed-media folder layout remains an owner choice among the options in Section 9. | Proposed; layout remains OPEN |
| P-M2-09 Catalogue split | Current local and cloud catalogues remain distinct until a later authorised alignment. | Proposed |

## 16. Implementation dependency map

```mermaid
flowchart TB
  M1["M1 accepted with qualifications"] --> M2["M2 specification review"]
  M2 --> M3["M3 local PM / export, if authorised"]
  M2 --> M4["M4 D07 baseline, if authorised"]
  M2 --> M5["M5 domain package, if authorised"]
  M2 --> M6["M6 SQLite, after durability decisions"]
  M5 --> M6
  M5 --> M8["M8 timeline semantics"]
  M4 --> M7["M7 native engine"]
  M7 --> M8
  M6 --> M9["M9 media lifecycle"]
  M8 --> M10["M10-M12 workspaces"]
  M3 --> M13["M13 AI Studio"]
  M6 --> M14["M14 optional sync"]
  M8 --> M15["M15 Tauri evaluation"]
  M10 --> M16["M16 release gates"]
```

No edge in this map is implementation authorisation.

M6 still depends on later D49 durability evidence and a JSON migration strategy. M3 still depends on a separate owner authorisation and does not follow automatically from M2 review.

## 17. Traceability

| Topic | Controlling record | Current evidence |
|---|---|---|
| Cloud authority | Register D13 | PostgreSQL present; HEAD edit authority remains cloud |
| Local authority | Register D14; ADR-029; ADR-031 | SQLite absent; interim JSON working tree |
| Single writer | Register D15, D47 | One cloud writer today; interim local writer is separate |
| Offline / no cached cloud permission | Register D16, D17; ADR-036; ADR-038 | HEAD cloud edit still lease-gated; working-tree local path exists |
| Staged filesystem | Register D19, D49, D50; blueprint §5.6 | Interim JSON staged writes only |
| Crash recovery | Register D20, D51; blueprint §5.7 | Local backup store absent |
| Identity / local launch | Register D57, D58; ADR-034; ADR-035 | Working-tree local UUID; HEAD signed-out `AuthScreen` |
| Domain package | Register D52; ADR-033 | Package absent; apply logic duplicated |
| Command catalogue | Register D52; ADR-038; `packages/contracts` | Cloud catalogue wider than local journal |
| Managed media | Register §7.1; blueprint §5.5 | Working-tree reference-in-place; device-level bindings |
| Sync / conflicts / handoff | Register D27, D28 | Algorithms and protocol unspecified |
| Encryption | Register D32 | Unproven; not specified here |
| Timebase | Register D53 | Contracts rational; drop-frame unspecified |

## 18. Open owner decisions

These remain open. This specification does not close them.

1. This M2 specification was accepted as written on 21 December 2026. That acceptance does not close the remaining items below.
2. Local installation identity format and whether local projects may later link to a cloud account.
3. JSON-to-SQLite migration strategy and JSON retirement rule.
4. SQLite file layout and catalogue-database choice.
5. Domain-package name, layout, and whether cloud-only commands sit inside it.
6. Whether and when the local and cloud command catalogues are aligned.
7. Permanent managed-media folder layout.
8. D27 conflict-copy algorithm details.
9. D28 collaboration handoff protocol.
10. D47 transition-guard specification beyond the proposed table in Section 3.4.
11. D51 backup cadence and retention numbers.
12. D32 local project encryption.
13. D48 migration specification details.
14. D53 drop-frame handling.
15. Whether M3 export proceeds after M2 acceptance.

`TRACEABILITY REQUIRED`, `VALIDATE`, deferred, and commercial-deferral statuses remain unchanged.

## 19. Verification plan for this specification

- Owner review of this document. That review is complete: the owner accepted this specification as written.
- Trace each proposed boundary to the register, accepted ADR, blueprint, or current-state evidence.
- Confirm no invented numerical durability, backup, quota, or performance values.
- Confirm no application-code or schema change.

No runtime test is required to accept a specification. Later milestones must not treat this document as runtime proof.

## 20. Stop

This M2 specification is accepted as written. Acceptance is architectural/specification only. It does not authorise M3, SQLite, package extraction, ADR rewrites, or application-code changes. Open owner decisions remain open. Proposed records P-M2-01 through P-M2-09 remain proposals. They are not accepted ADRs.
