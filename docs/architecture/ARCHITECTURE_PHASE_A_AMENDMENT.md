# Architecture Phase A Amendment

**Status:** Historical Phase A proposal evidence. Stage 2 did not rewrite the body labels below. Documentation only.  
**Authority hierarchy:**
1. [`OWNER_DECISION_REGISTER.md`](OWNER_DECISION_REGISTER.md) controls owner decisions and decision status.
2. [`TARGET_ARCHITECTURE_BLUEPRINT.md`](TARGET_ARCHITECTURE_BLUEPRINT.md) expresses the reconciled target architecture and cannot override the register.
3. This amendment remains historical proposal evidence and cannot override either current document.
4. Any future ADR rewrite, further documentation change, or implementation requires its own explicit authorisation.  
**This document does not approve the architecture, rewrite ADRs, or authorise runtime implementation.**  
**Companion documents:**
- Owner decision register: [`OWNER_DECISION_REGISTER.md`](OWNER_DECISION_REGISTER.md)
- Current-state audit: [`ARCHITECTURE_TRANSITION_AUDIT.md`](ARCHITECTURE_TRANSITION_AUDIT.md)
- Target blueprint: [`TARGET_ARCHITECTURE_BLUEPRINT.md`](TARGET_ARCHITECTURE_BLUEPRINT.md)

> **Stage 2 status notice.** This file preserves the original Phase A proposal wording, including historical `PROPOSAL`, `VALIDATE`, and `OWNER_PENDING` labels. Those labels are not current decision status. Where this file reopens a decision that the Owner Decision Register has selected, the register controls decision status and the reconciled blueprint is the current architectural expression of that register. This amendment does not take precedence over either current document. In the Owner Decision Register, D07 means performance benchmarking. Historical references in this file that group D07 with wgpu follow the older assistant-assigned blueprint numbering. wgpu belongs under D31. Section 11 remains the original unresolved-question list and is not a current reopen of D08, D09, D22–D24, D27–D33, D35, or D46–D62. Stage 2 did not modify ADRs, source code, or the Owner Decision Register.

**Repository context at inspection:**
- Branch: `architecture/transition-dec-2026`
- HEAD: `647b391e65b57ac5c3b93c6f2e873641c57e2f89`
- Working tree: ` M apps/api/src/projects/projects.module.ts` (untouched) and untracked `docs/architecture/`

Existing ADRs (`docs/ARCHITECTURE_DECISIONS.md`) remain the historical decision log until a separately authorised ADR rewrite. Where this amendment conflicts with ADR-004, ADR-007, ADR-015, or ADR-026, those ADRs are **not yet superseded**. Historical wording from this amendment treated approved transition direction as living in the audit and blueprint. Current authority: the Owner Decision Register controls owner decisions and decision status; the reconciled Target Architecture Blueprint expresses the current architecture; the audit records inspected current-state evidence. ADR files still describe the Electron/Postgres editor.

Decision labels used here:

| Label | Meaning |
|---|---|
| `APPROVED` | Directionally accepted by earlier owner-approved transition decisions. Not the same as “already implemented.” |
| `PROPOSAL` | Recommended Phase A design, not yet owner-approved. |
| `VALIDATE` | Requires prototype, benchmark, legal review, or a further product decision. |
| `DEFERRED` | Deliberately postponed. |
| `OWNER_PENDING` | Needs an explicit owner decision before Phase A can close. |

Do not convert `PROPOSAL` or `VALIDATE` items to `APPROVED` without an explicit owner decision.

---

## 0. Scope of this amendment

This amendment responds to a documentation review of the audit and blueprint. It addresses nine areas:

1. Approval status definitions and ownership of D01–D45.
2. Project authority state machine.
3. SQLite/filesystem durability, WAL, backups, migrations, cross-volume operations.
4. Canonical TypeScript domain logic shared by local and cloud execution.
5. Detailed rendering semantics.
6. Fusion composite object and composition graph architecture.
7. Desktop authentication, token handling, renderer security, cloud request boundaries.
8. AI generation failure handling, retries, asset registration, credit settlement, reconciliation.
9. Hardware acceptance, proxy strategy, adaptive playback, seven-workspace release gates.

Historical process wording, retained from the original amendment: the blueprint was **not rewritten wholesale** when this amendment was written. Existing `APPROVED` directions then recorded in the blueprint were preserved. This amendment added missing specification and new decision IDs. After owner review, the blueprint register was to be updated to match. Until that review, if the then-current blueprint and this amendment disagreed on a *new* Phase A proposal, this amendment was the proposal under review, not an approved change.

Current status: Stage 2 has completed that blueprint reconciliation. This amendment does not take precedence over the Owner Decision Register or the reconciled Target Architecture Blueprint. If this amendment disagrees with either current document, the register controls owner decisions and decision status, and the reconciled blueprint is the current architectural expression of that register. This amendment cannot override either current document.

---

## 1. Approval status definitions and ownership of D01–D45

### 1.1 Problem

The blueprint labels decisions `APPROVED` / `PROPOSAL` / `VALIDATE` / `DEFERRED`, but does not state:

- who may change a label,
- what `APPROVED` means when the feature does not exist,
- which decisions block Phase A documentation versus later implementation,
- that ADR files are still unsuperseded.

This created a risk of treating documentation completeness as architectural approval.

### 1.2 Proposed status rules (`PROPOSAL`)

| Label | Who may set it | What it authorises now | What it does not authorise |
|---|---|---|---|
| `APPROVED` | Owner | Planning and Phase A specification against that direction | Runtime implementation, ADR rewrite, shipping |
| `PROPOSAL` | Architecture author | Discussion and Phase A drafting | Treating the proposal as settled |
| `VALIDATE` | Architecture author | Prototypes, measurements, legal review | Choosing a winner without evidence |
| `DEFERRED` | Owner | Leaving the item out of the current transition | Silent revival during implementation |
| `OWNER_PENDING` | Architecture author | Recording that a product call is required | Guessing the owner’s choice |

Rules:

1. `APPROVED` means “direction accepted for transition planning.” It does **not** mean the repository already implements the target.
2. Implementation of any target runtime still requires a later explicit authorisation.
3. ADR files stay unchanged until an owner-approved ADR update task.
4. Only the owner may move a decision to `APPROVED` or `DEFERRED`.
5. A `VALIDATE` item stays open even if a recommendation exists.
6. Blueprint D01–D45 remain the baseline register. This amendment adds D46–D62.

### 1.3 Ownership of D01–D45

| Class | IDs | Owner of the next action |
|---|---|---|
| Direction `APPROVED` for planning | D01–D06, D10–D16, D36–D41 | Owner, if the direction is later reversed |
| `PROPOSAL` awaiting owner | D17, D19–D21, D25, D42 | Owner review in Phase A |
| Mixed `PROPOSAL` / `VALIDATE` | D18, D22, D23 | Owner for policy; engineering for evidence |
| `VALIDATE` | D07–D09, D24, D26–D33, D35 | Engineering / legal / measurement |
| `DEFERRED` | D34, D43–D45 | Owner, if revived |

### 1.4 Contradictions and missing ownership

| Issue | Finding | Amendment stance |
|---|---|---|
| Blueprint §1 says “Not fully approved” while many rows say `APPROVED` | Not a contradiction if §1.2 is adopted | Clarify labels; do not silently un-approve earlier directions |
| ADR-004 still says Postgres is the system of record for all state | Conflicts with D13/D14 | Record as unresolved ADR supersession (`OWNER_PENDING`) |
| ADR-007 still names Electron as the host | Conflicts with D02/D03 | Same |
| ADR-015 still requires whole-project lease | Conflicts with D16 | Same |
| D17 is `PROPOSAL` while D16 is `APPROVED` | Offline editing is approved; the exact local permission model is not | Keep D17 as `PROPOSAL` |
| Hardware class “8 GB / iGPU / 1080p / 4K” is approved as a *target class*, not as measured pass/fail | D33 remains `VALIDATE` | Do not invent thresholds |

**New decision:** D46 — Approval-status ownership and ADR supersession process. Status: `PROPOSAL`.

---

## 2. Project authority state machine

### 2.1 Problem

The blueprint states single-writer authority (D15) and optional later sync (D36), but does not define legal states or transitions for:

- migrating a current PostgreSQL-authoritative project,
- local ownership,
- offline editing,
- reconnection,
- optional synchronisation,
- collaboration.

Without a state machine, reconnection can accidentally dual-write.

### 2.2 Current verified facts

- Committed edits currently live in PostgreSQL via `CommandBus.execute` (`apps/api/src/commands/command-bus.service.ts`).
- `ProjectScreen.tsx` requires `lease.status === 'held'` for `canEdit`.
- No SQLite project store exists.
- No edit-sync protocol exists.

### 2.3 Proposed states (`PROPOSAL`)

| State | Live editor | PostgreSQL role | Network required for ordinary edit |
|---|---|---|---|
| `CLOUD_AUTHORITATIVE` | NestJS command bus | Live edit store (current product) | Yes |
| `MIGRATING_TO_LOCAL` | Neither, fail closed for edits | Source snapshot being imported | Yes for download of metadata; no live dual write |
| `LOCAL_AUTHORITATIVE` | Local SQLite journal | Cloud metadata / read-only projection at most | No |
| `LOCAL_OFFLINE` | Local SQLite journal | Unreachable | No |
| `RECONNECTING` | Local SQLite journal | Re-auth and metadata refresh only | No for ordinary edit |
| `SYNC_OPTIONAL` | Local SQLite journal | Sync records / packages | No for ordinary edit |
| `COLLAB_HANDOFF` | Exactly one designated writer | Collaboration metadata and leases | Depends on session, `VALIDATE` (D28) |
| `RECOVERY_REQUIRED` | No edits | Unchanged | N/A |

Illegal transitions:

- `LOCAL_AUTHORITATIVE` and PostgreSQL both accepting timeline commands.
- `MIGRATING_TO_LOCAL` allowing edits on either side before cutover completes.
- Reconnection promoting a cloud copy to live editor without an explicit ownership transfer.
- Sync applying a remote package over a local journal without conflict handling (D27).

### 2.4 Proposed transitions (`PROPOSAL`)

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

### 2.5 Migration cutover rules (`PROPOSAL`)

1. Export a versioned snapshot of the Postgres project graph, assets metadata, and operation history needed for local edit.
2. Import into SQLite under staged operations; device bindings remain private.
3. Validate revision, hashes, and journal continuity.
4. Write a cutover record: project identity, new local authority, cloud role reduced to metadata.
5. After cutover, cloud command endpoints must reject ordinary timeline mutations for that project.
6. If validation fails before cutover, remain `CLOUD_AUTHORITATIVE`. Do not leave both sides writable.

Exact cloud projection contents remain `OWNER_PENDING` / D13 notes.

### 2.6 Offline, reconnect, sync

- Ordinary edit/play/local export in `LOCAL_OFFLINE` does not call NestJS (`APPROVED` D16).
- Reconnection restores cloud session for generation, billing, sharing, and optional sync. It does **not** replay local edits into Postgres as live writes.
- Optional sync, when built, ships journal/packages from local authority (D36). Algorithm remains `VALIDATE` (D27).

### 2.7 Unresolved

- Collaboration handoff protocol (D28).
- Whether a never-signed-in user may create local projects (`OWNER_PENDING`).
- Whether cloud metadata may store a read-only composition projection (D13).

**New decisions:**
- D47 — Project authority state machine. Status: `PROPOSAL`.
- D48 — Migration cutover fail-closed rule. Status: `PROPOSAL`.

---

## 3. SQLite / filesystem durability, idempotency, crash recovery

### 3.1 Problem

The blueprint requires staged operations and forbids fake rollback after DB commit. It does not specify:

- WAL / synchronous mode,
- idempotent retries of the same `operationId`,
- backup cadence and validation,
- schema migration recovery,
- cross-volume import/export/move.

Current local persistence is JSON bindings in `LocalMediaStore.saveProject` (`apps/desktop/src/main/local-media.ts`). There is no SQLite, WAL, or staged-operation log.

### 3.2 Proposed durability model (`PROPOSAL`)

| Topic | Proposal |
|---|---|
| Journal mode | SQLite WAL (`VALIDATE` exact `synchronous` setting after crash tests) |
| Command idempotency | Same `idempotencyKey` + command type + actor returns the original result, matching current cloud `findReplay` behaviour |
| Staged-op idempotency | Retrying the same `operationId` resumes from the recorded state; it does not start a second copy |
| Crash before `DB_COMMITTED` | Delete temps; keep originals; mark op `ABORTED` or leave `STARTED` for cleanup |
| Crash after `DB_COMMITTED` | Retry finalisation, compensate, or enter `RECOVERY_REQUIRED`. Do **not** claim the committed transaction was rolled back |
| WAL checkpoint | Checkpoint after durable command batches; never as a substitute for backup |
| Backup | Consistent backup via SQLite backup API or equivalent; include schema version, journal head, asset manifest hashes |
| Restore | Restore aside; `PRAGMA integrity_check`; verify schema, journal continuity, media hashes; then open |
| Schema migration | Pre-migration backup; recorded migration step; fail closed if interrupted |
| Corruption | Journal cannot repair arbitrary corruption (D20) |

### 3.3 Cross-volume operations (`PROPOSAL`)

Atomic rename is **not** assumed across volumes, network shares, or some removable media.

If source and destination are not on the same volume:

1. Copy to destination temp.
2. Validate hash.
3. Commit DB pointer to destination.
4. Only then remove or unbind the source, and only if the product owns that file.
5. Externally owned originals are never deleted.

Import from a user path on another volume follows the hybrid import policy (D23): reference in place, or copy into managed storage. Exact default remains `VALIDATE`.

### 3.4 Idempotency across DB and filesystem

A staged operation is complete only when:

- DB metadata is committed, **and**
- filesystem finalisation is observed, **or**
- the operation is explicitly `RECOVERY_REQUIRED`.

A command journal entry must not point at a final path that was never validated.

### 3.5 Unresolved

- Exact WAL `synchronous` mode (`VALIDATE`).
- Backup location: same disk vs user-chosen vs both (`OWNER_PENDING`).
- Whether managed project storage lives under app data or a user-visible project folder (`OWNER_PENDING`, related to D23).

**New decisions:**
- D49 — SQLite WAL and durability settings. Status: `VALIDATE`.
- D50 — Cross-volume copy-validate-commit-release protocol. Status: `PROPOSAL`.
- D51 — Backup location and cadence. Status: `OWNER_PENDING` / `VALIDATE`.

---

## 4. Canonical TypeScript domain logic

### 4.1 Problem

Today, domain apply lives in NestJS command classes (`timeline.commands.ts`, `undo.commands.ts`, and others) against Prisma. The blueprint proposes a TypeScript local project service (D18) but does not name the shared library boundary. Without that boundary, NestJS and the local service will fork `AddClip`, undo, and risk rules.

### 4.2 Current verified facts

- Command payloads and envelopes are defined in `packages/contracts/src/commands.ts`.
- Apply logic is in `apps/api/src/commands/definitions/*.ts`, not in a store-agnostic domain package.
- `packages/contracts` is the zod source of truth (ADR-008), but it does not contain apply/inverse implementations.

### 4.3 Proposed boundary (`PROPOSAL`)

| Layer | Responsibility |
|---|---|
| `packages/contracts` | Schemas, command names, views, errors |
| New canonical domain package (`PROPOSAL`, name open) | Pure apply/precondition/inverse/risk evaluation against an abstract project store |
| NestJS command classes | Cloud adapter: auth, lease, Prisma transaction, outbox |
| Local project service | Local adapter: SQLite transaction, staged ops, no cloud lease for ordinary edits |
| Rust engine | Consumes snapshots; does not apply `AddClip` |

Rules:

- One apply implementation per command type and version.
- Store adapters persist results; they do not redefine clip math.
- Conformance tests run the same command fixtures against both adapters.
- Cloud-only commands (`GenerateImage`, billing-affecting commands) stay cloud-adapter-only but still use shared contracts.
- Do not reimplement domain apply in Rust unless D18 evidence requires it.

### 4.4 Dependencies

- Phase A must inventory current command behaviour before extracting it (audit Phase D still captures golden cases; extraction planning belongs in Phase A).
- Extracting domain code is **not** authorised by this amendment.

### 4.5 Unresolved

- Package name and whether extraction happens in Phase A docs only or a later refactor task (`OWNER_PENDING`).
- Whether NestJS keeps thin wrappers or the command classes move wholesale (`PROPOSAL`: thin adapters).

**New decision:** D52 — Canonical TypeScript domain package shared by local and cloud adapters. Status: `PROPOSAL`.

---

## 5. Detailed rendering semantics

### 5.1 Problem

The blueprint requires a shared rendering-semantics specification but does not define the timebase, VFR mapping, audio clock inputs, nested compositions, proxy substitution, or determinism class.

Current verified gaps:

- Timeline contracts use `RationalTime` (`packages/contracts/src/timeline.ts`).
- Export snapshot converts to float seconds (`CompositionRenderSnapshot` in `compile-composition.ts`).
- Preview clock is `requestAnimationFrame` in `DualViewers.tsx`.
- Composition default fps is 30/1.

### 5.2 Proposed timebase (`PROPOSAL`)

- **Canonical timeline time** is rational seconds, not IEEE floats.
- Composition frame index is derived from rational time and composition fps.
- Source media with container timestamps maps PTS → timeline time through clip in-point, duration, and any future speed change.
- VFR sources keep original timestamps; they are not silently rewritten to composition fps except at presentation/export sampling points defined by the spec.
- UI display timecode is a projection of rational time; drop-frame remains `VALIDATE`.

### 5.3 Proposed semantics outline (`PROPOSAL`)

| Area | Required spec content |
|---|---|
| Track order | Video tracks by `sortIndex`; muted excluded; overlay order explicit |
| Nested compositions | A Fusion composite or nested sequence evaluates as a subgraph; Edit sees a single reference clip |
| Transforms | Current scale/x/y punch-in; Fusion adds rotation/opacity/mask when D26 lands |
| Alpha | Premultiply rule and missing-alpha default |
| Colour / effect order | One published order for preview and export |
| Audio | Gain, duck, mix law, channel layout, sample-rate conversion |
| Audio clock | Presentation uses mapped device time; user timeline time remains authority (D09 still `VALIDATE`) |
| Proxies | Preview may decode proxies; export uses masters unless the user chooses otherwise |
| Adaptive playback | May drop preview quality or frames under load; must not change committed timeline time or export output |
| Determinism | Same snapshot + same media + same settings → equivalent output within documented tolerances |
| GPU vs CPU | Numerical differences allowed if within tolerances; not assumed bit-identical |

### 5.4 Proxy and export relationship

- Proxies are disposable caches keyed by asset hash and proxy settings.
- Current `ensureProxy` writes a long-edge proxy (default 960) via CLI `libx264`. That is current behaviour, not the target playback engine.
- Conformance tests must state whether a fixture used masters or proxies.

### 5.5 Unresolved

- Exact effect-order list (`PROPOSAL` in Phase A spec).
- Drop-frame timecode (`VALIDATE`).
- Whether export stays CLI after conformance (D22).

**New decisions:**
- D53 — Rational timebase for rendering and engine snapshots. Status: `PROPOSAL`.
- D54 — Preview may use proxies; export defaults to masters. Status: `PROPOSAL`.
- D55 — Determinism class: equivalent semantics within tolerances, not bit-identity by default. Status: `PROPOSAL`.

---

## 6. Fusion composite object and composition graph

### 6.1 Problem

D25 defines Fusion MVP scope. D26 leaves exact contract fields open. The blueprint does not define the object model or how a composite appears on the Edit timeline.

Current facts:

- No Fusion page; Composite tab disabled (`PageBar.tsx`).
- No composite object, rotation, opacity, or mask in `ClipEffects`.
- One composition per project.

### 6.2 Proposed object model (`PROPOSAL`)

```text
Project
  └── Sequence (one until D24 changes)
        ├── Tracks / Clips          ← Edit ordinary stacking
        └── Composites[]            ← Fusion objects
              ├── CompositeId
              ├── Canvas size / fps (defaults from parent sequence)
              └── Layers[] (ordered)
                    ├── source: asset | nested composite | sequence clip range
                    ├── position, scale, rotation, opacity
                    └── optional basic mask
```

Edit timeline clip may reference `compositeId` instead of a media `assetId`. That reference is a first-class domain object, not a baked export, until the user explicitly renders it.

### 6.3 Composition graph rules (`PROPOSAL`)

- Fusion edits mutate the composite graph through the same command/journal path.
- Applying a composite to the timeline is reversible.
- Nested composites are allowed only if cycle detection exists. Cycles are rejected.
- Advanced node graphs, tracking, and keying remain `DEFERRED` unless separately justified.
- Live preview uses the shared engine path and rendering-semantics spec.
- Edit multi-track overlay remains Edit’s job. Fusion is additional.

### 6.4 MVP versus later

| MVP | Later |
|---|---|
| Create/manage composites | Node graphs |
| Layer order | Tracking |
| Position, scale, rotation, opacity | Keying |
| Basic mask | Sophisticated effects |
| FG/BG compose + live preview | 3D / particles |
| Reversible timeline application | Shared composite libraries |

### 6.5 Unresolved

- Exact schema fields, units, and mask representation (D26, `VALIDATE`).
- Whether a composite has its own fps independent of the parent sequence (`OWNER_PENDING`).
- Whether Fusion MVP includes nested composites or only asset layers (`OWNER_PENDING`; recommendation: asset layers plus one nesting level if cycle checks exist).

**New decision:** D56 — Fusion composite object and acyclic composition graph. Status: `PROPOSAL`; fields remain D26 `VALIDATE`.

---

## 7. Desktop authentication, tokens, renderer security, cloud boundaries

### 7.1 Current verified facts

- ADR-007 / ADR-009: refresh token in Electron main via `safeStorage`; renderer holds short-lived access token in memory; 15-minute JWT; refresh rotation with reuse detection.
- `SessionStore` (`apps/desktop/src/main/session-store.ts`): if OS encryption is unavailable, the token is never written to disk.
- `packages/ui/src/api/client.ts` sends `Authorization: Bearer` for API calls and refreshes via the platform adapter.
- `AuthGuard` (`apps/api/src/common/auth.ts`) verifies JWT and reloads the user on every request.
- Renderer is sandboxed; IPC is trusted-sender checked (`main.ts`).

### 7.2 Target boundary (`PROPOSAL`, preserving current security properties)

| Concern | Target rule |
|---|---|
| Refresh token | Remains host-only. Never stored in renderer persistent storage. |
| Access token | Memory only. |
| Cloud requests | Renderer may request cloud operations through the API client; host does not become a second policy engine. Server re-validates every cloud permission, cost, and lock (ADR-007). |
| Local ordinary edits | Do not require a cloud access token after local authority exists (D16/D17). |
| Cloud features | Still require authenticated cloud session: generation, billing, sharing, sync. |
| Unverified email | May continue to block AI jobs (ADR-009) without blocking local edit. |
| Offline | Local edit continues; cloud calls fail closed with a typed offline error. |
| Reconnect | Refresh/rotate session; do not upload local masters by default. |
| Tauri | Must preserve equivalent token, sandbox/CSP, and IPC trust properties (D03). |

### 7.3 Renderer security

- No provider API keys in the renderer.
- No absolute path round-trip except user-facing relink UI if required.
- Local media URLs remain host-mediated (`acplocal://` or successor).
- Versioned IPC fails closed on unknown contracts.

### 7.4 Unresolved

- Whether a local-only first launch without cloud account is allowed (`OWNER_PENDING`, related to D17).
- Tauri secure-storage implementation (`VALIDATE` at Phase H).
- Local DB encryption (D32).

**New decisions:**
- D57 — Host-only refresh token and memory-only access token on every desktop host. Status: `PROPOSAL` (preserves ADR-007 properties under new hosts).
- D58 — Local-only first launch without cloud account. Status: `OWNER_PENDING`.

---

## 8. AI generation failure handling, retries, assets, credits, reconciliation

### 8.1 Current verified facts

`generateImageWorkflow` (`apps/api/src/temporal/workflows/generate-image.workflow.ts`):

- Per variation: bounded retries on the assigned model, then fallback to the next authorised candidate.
- Locked model: no fallback.
- Non-retryable: `InvalidRequest`, `ContentPolicy`, `ProviderNotConfigured`.
- Cancellation checked before each variation.
- Outcomes: `SUCCEEDED`, `PARTIALLY_SUCCEEDED`, `FAILED`, `CANCELED`.

`recordGeneratedAsset` is idempotent per `(generationId, variationIndex)` and rejects worker output that does not match the assigned object key / candidate model.

`finishGeneration` sums `provenance.creditsCharged` from registered assets and calls `BillingService.finalize`.

`BillingService.finalize` is idempotent: a second call is a no-op if the reservation is already `SETTLED`. Settle/release use unique idempotency keys.

`GenerateImageCommand` currently requires lease and verified email.

### 8.2 Target preservation (`PROPOSAL`: retain current cloud invariants)

These current behaviours should remain the cloud generation contract unless an owner ADR changes them:

1. Reserve credits in the same transaction as generation start.
2. Python worker writes only to the assigned object key.
3. Asset registration is idempotent per variation.
4. Charge only delivered, registered outputs.
5. Release unused reservation.
6. Finalisation is idempotent.
7. Partial success keeps delivered assets and settles only those.
8. Cancel keeps already delivered outputs and releases the rest.
9. Mock outputs remain labelled.
10. HTTP requests do not wait on provider work.

### 8.3 Reconciliation cases the blueprint did not spell out (`PROPOSAL`)

| Case | Required behaviour |
|---|---|
| Worker wrote object, registration failed | Retry registration; do not settle until asset exists; orphan objects cleaned by reconciliation job |
| Registration succeeded, finishGeneration crashed | Restart finalisation; `finalize` idempotency prevents double settle |
| Provider success, object missing | Treat as failure; do not register; do not charge |
| Duplicate workflow start | Temporal workflow ID `generation-<id>` remains idempotent (ADR-003) |
| Local project references a generated cloud asset | Local project stores asset ID + locality; bytes remain cloud unless user downloads |
| Credit reservation expired / process crash after reserve, before workflow start | Outbox/dispatcher retry; if generation never starts, compensate/release |

A periodic reconciliation report (generation vs assets vs reservation vs ledger) is `PROPOSAL`. No such dedicated reconciler was verified as a separate product feature in this pass.

### 8.4 Local-first interaction

- Generation remains a cloud feature and still requires cloud identity, verified email, entitlements, and credits.
- After local cutover, generated assets may be referenced by a local project. That reference must not make PostgreSQL the live editor.
- Do not assume consumer AI subscriptions include API access (D41).

### 8.5 Unresolved

- Whether generation still requires an edit lease after local cutover (`OWNER_PENDING`; current code requires lease).
- Credit weights remain provisional (ADR-016 / open ADR decisions).
- Live OpenAI quality remains unverified (audit assumption).

**New decisions:**
- D59 — Generation reconciliation cases and orphan-object handling. Status: `PROPOSAL`.
- D60 — Whether `GenerateImage` still requires a collaboration lease after local cutover. Status: `OWNER_PENDING`.

---

## 9. Hardware acceptance, proxies, adaptive playback, workspace release gates

### 9.1 Problem

The approved target names 8 GB RAM, integrated graphics, 1080p primary, and genuine 4K support. D33 correctly leaves numeric thresholds open. The blueprint does not define:

- how acceptance criteria will be derived,
- proxy ladder,
- adaptive playback rules that cannot corrupt timeline time,
- per-workspace release gates.

No playback benchmarks exist in the repository. This amendment invents none.

### 9.2 Hardware acceptance process (`PROPOSAL`; numbers `VALIDATE`)

1. Phase B measures the **current** Electron/FFmpeg product on representative machines, including at least one 8 GB / integrated-graphics class if available. If that class is unavailable, record the gap; do not substitute a high-end GPU result as the minimum-class result.
2. Phase C/F re-run the same harness on the engine path.
3. Owner sets pass/fail thresholds **after** reviewing baselines. Until then, reports contain raw measurements only.
4. 4K support means import, edit, and export are genuine on the measured matrix, not merely “file opens.”
5. Windows evidence first; macOS evidence required before claiming macOS launch readiness.

### 9.3 Proxy strategy (`PROPOSAL`)

- Proxies are optional playback caches, not project authority.
- Default proxy size remains unset until measurement. Current default 960 is an implementation detail, not an approved target default.
- Proxy generation uses staged operations (D19/D50).
- Missing proxy falls back to master or a lower available proxy; it does not fail the project.
- Export uses masters by default (D54).

### 9.4 Adaptive playback (`PROPOSAL`)

Adaptive playback may:

- switch to a lower proxy,
- drop preview frames,
- reduce preview resolution,
- pause with an underrun notice.

Adaptive playback must not:

- move the user playhead to hide drift,
- change committed clip timing,
- change export output,
- mark an incomplete preview as a successful Deliver render.

Exact drop/hold policy remains `VALIDATE` with D09.

### 9.5 Seven-workspace release gates (`PROPOSAL`)

Stable public release requires meaningful functionality, not enabled tabs. Proposed gates:

| Surface | Minimum gate |
|---|---|
| Media | Import, pool, metadata, offline/relink, probe |
| Cut | Source mark in/out and insert/overwrite on the shared composition with genuine source playback |
| Edit | Multi-track edit, trim/split/ripple, inspector, audible/synced program playback |
| Fusion | MVP composite object, layers, transform/opacity/mask, live preview, reversible timeline apply |
| Color | Deterministic grade controls with preview matching rendering semantics |
| Fairlight | Hear timeline in sync; gain/duck; basic meters |
| Deliver | Export using shared rendering semantics; conformance tests |
| Project Management | Local create/open/recover/package |
| AI Studio | Brief/direction/generate/provenance/cost on existing cloud workflows |

Disabled tabs fail the gate. Chrome-only pages fail the gate. Current product does **not** meet these gates (audit).

### 9.6 Unresolved

- Numeric fps, seek, memory, and export-time thresholds (D33).
- Proxy ladder sizes (D61).
- Whether all seven workspace MVPs must land before private alpha or only before stable public release (`OWNER_PENDING`; approved target says stable public release).

**New decisions:**
- D61 — Proxy ladder sizes and adaptive preview policy. Status: `VALIDATE`.
- D62 — Seven-workspace and studio/PM release-gate checklist. Status: `PROPOSAL`.

---

## 10. Decisions added by this amendment

| ID | Decision | Status | Recommended direction | Depends on |
|---|---|---|---|---|
| D46 | Approval-status ownership and ADR supersession process | `PROPOSAL` | Owner changes labels; ADRs unchanged until authorised | D01–D45 |
| D47 | Project authority state machine | `PROPOSAL` | Fail-closed states in §2 | D14–D16, D36 |
| D48 | Migration cutover fail-closed | `PROPOSAL` | No dual write during import | D15, D47 |
| D49 | SQLite WAL / durability settings | `VALIDATE` | Choose after crash tests | D14, D19 |
| D50 | Cross-volume copy-validate-commit-release | `PROPOSAL` | No cross-volume atomic-rename assumption | D19, D23 |
| D51 | Backup location and cadence | `OWNER_PENDING` / `VALIDATE` | Validate restore before use | D20 |
| D52 | Canonical TypeScript domain package | `PROPOSAL` | Shared apply logic; adapters persist | D18, contracts |
| D53 | Rational timebase for rendering snapshots | `PROPOSAL` | Replace float-seconds snapshots | D21 |
| D54 | Preview proxies; export masters by default | `PROPOSAL` | Proxies disposable | D21, D23 |
| D55 | Determinism = tolerances, not bit-identity | `PROPOSAL` | Document CPU/GPU deltas | D21 |
| D56 | Fusion composite object + acyclic graph | `PROPOSAL` | Edit references composite IDs | D25, D26 |
| D57 | Host-only refresh token on every desktop host | `PROPOSAL` | Preserve ADR-007 properties | D02, D03 |
| D58 | Local-only first launch without cloud account | `OWNER_PENDING` | Do not guess | D17 |
| D59 | Generation reconciliation and orphan objects | `PROPOSAL` | Idempotent register/settle; reconcile leftovers | D11, D12 |
| D60 | Generation lease after local cutover | `OWNER_PENDING` | Current code requires lease | D16, D28 |
| D61 | Proxy ladder and adaptive preview policy | `VALIDATE` | Measure first | D09, D33 |
| D62 | Workspace / PM / AI Studio release gates | `PROPOSAL` | Meaningful workflows, not enabled tabs | D38 |

No D01–D45 label was silently changed in the blueprint by this pass. Historical process status: blueprint register update was deferred until owner review of this amendment. Stage 2 has since completed the blueprint reconciliation against the Owner Decision Register.

---

## 11. Remaining unresolved questions

> **Historical list.** The questions below are the original Phase A amendment list. They are retained as evidence. They do not reopen decisions that the Owner Decision Register has selected. Current deferred, unresolved, and `VALIDATE` items are recorded in the register and the reconciled blueprint. In current authority, D07 is performance benchmarking and wgpu belongs under D31.

1. Who is the named owner for D46 label changes, and when are ADR-004/007/015/026 superseded?
2. May a user create and edit a local project without ever signing in (D58)?
3. After cutover, does generation still require an edit lease (D60)?
4. Default import policy: reference, managed copy, or user choice (D23)?
5. Backup location and cadence (D51)?
6. Managed storage location: app data vs user-visible project folder?
7. Collaboration writer handoff (D28)?
8. Sync conflict algorithm (D27)?
9. Offline paid-feature grace period (D29)?
10. Clock-master strategy (D09) and engine process model (D08)?
11. Fusion field schema (D26) and whether MVP includes nested composites?
12. Multiple sequences (D24)?
13. Linked A/V default on `AddClip` (D35)?
14. FFmpeg distribution and codec patents (D30)?
15. Hardware decode, wgpu, WAL settings, proxy ladder, performance thresholds (D31, D07, D49, D61, D33)?
16. Export CLI vs engine after conformance (D22)?
17. Local DB encryption (D32)?
18. macOS evidence still absent.
19. Credit weights and provider commercial terms remain open in the ADR register.
20. Whether desktop E2E joins CI.

---

## 12. What this amendment does not do

- It does not approve the architecture.
- It does not modify ADR files.
- It does not change runtime code, schemas, tests, or package manifests.
- It does not invent benchmark numbers.
- It does not begin Phase A implementation.
- It does not claim current product behaviour matches the target state machine, Fusion graph, or SQLite recovery model.

Historical/proposed process language, retained from the original amendment: after owner review, authorised follow-ups were proposed to update the blueprint register, rewrite ADRs, and then start Phase A specification work. Implementation remained a separate decision.

Current status: Stage 2 has reconciled the target blueprint against the Owner Decision Register. The historical follow-up sentence above is not current authorisation to rewrite ADRs, modify the blueprint, or begin Phase A implementation or specification work. This amendment remains historical proposal evidence and cannot override the register or the reconciled blueprint. The register controls owner decisions and decision status. The reconciled blueprint expresses that register and cannot override it. Any future ADR rewrite, further documentation change, or implementation requires its own explicit authorisation.
