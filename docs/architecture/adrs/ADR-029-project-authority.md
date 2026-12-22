# ADR-029: Project authority

**Record type:** Stage 5 Batch 1 ADR  
**Record status:** `ACCEPTED` — the product owner accepted this reviewed record. Acceptance documents already-approved owner direction. It is not a new owner decision. Acceptance does not complete technical validation or authorise implementation.  
**Supersedes:** the all-state claim in historical ADR-004.  
**Preserves:** historical ADR-004 in `docs/ARCHITECTURE_DECISIONS.md`. ADR-004 remains intact as current-product history.  
**Authorisation:** Stage 5 Batch 1 ADR documentation only. Implementation is not authorised.  
**Date:** 21 December 2026

## Historical reasoning preserved from ADR-004

ADR-004 remains valuable current-product history:

- PostgreSQL, managed by Prisma migrations, is the current cloud control-plane database.
- `infra/local/schema.sql` is already superseded and kept only as historical reference.
- Integrity rules Prisma cannot express, including exactly-one-owner checks and the append-only ledger, belong in the database that owns that state.

Those cloud integrity rules remain applicable to cloud-authoritative state. They do not extend PostgreSQL into universal project-edit authority.

## Current-product fact

Stage 3 records that committed edits currently go through the command bus to PostgreSQL. ADR-004 still describes that current product. This record documents the later target direction. It does not claim that local authority is implemented.

## Cloud authority

Approved and selected cloud direction:

- Accounts, billing, entitlement, and cloud metadata remain cloud-side concerns.
- PostgreSQL remains the cloud control-plane database.
- Cloud-hosted assets and cloud services remain subject to their approved policies.

Register citations:

- D13: PostgreSQL remains authoritative for cloud accounts, billing, and cloud metadata. Underlying direction selected. Original numbered D13 approval remains `TRACEABILITY REQUIRED`.
- D10: NestJS modular monolith remains the cloud control plane initially. Original numbered D10 approval remains `TRACEABILITY REQUIRED`.
- ADR-001, ADR-002, ADR-003, ADR-016, and ADR-019 remain historical current-product records for the NestJS, Python, Temporal, credit-ledger, and outbox boundaries. This batch does not rewrite them.

Cloud-hosted bytes remain an S3-compatible concern. Historical ADR-005 is not rewritten in this batch. Local imported masters are addressed by ADR-031.

## Local project authority

Selected and approved local direction:

- Local projects must be usable independently of cloud authentication. D57 `APPROVED`: local editing remains independent of cloud authentication. D58 `APPROVED`: users can create, edit, save, and export projects without an account. Cloud-dependent features require authentication.
- SQLite and local project storage are the intended local authority. D14: SQLite and filesystem become the eventual authoritative local editing store. Underlying direction selected. Original numbered D14 approval remains `TRACEABILITY REQUIRED`. Recovery prototype and local transaction semantics remain outstanding.
- Local edits, saves, and exports must remain available without a cloud lease. D16: ordinary editing must work offline, and cloud leases must not be required for ordinary local editing. Later D28, D58, and D60 stand. Original numbered D16 approval remains `TRACEABILITY REQUIRED`. ADR-030 records the lease distinction.
- Authority transitions must follow D47 and D48. Both are `APPROVED`. Their registered owner requirements are recorded separately below from later blueprint elaboration.
- Local persistence and recovery must respect D49. D49 is `OWNER_DIRECTION_SELECTED` / `VALIDATE`. Crash, power-loss, and migration tests remain outstanding. This record does not close that validation.
- There must be one writable authority. D47 `APPROVED` is the later numbered owner requirement for one writable authority. D15 underlying single-writer direction stands; original numbered D15 approval remains `TRACEABILITY REQUIRED`. The related statement that SQLite and PostgreSQL must not both accept competing authoritative writes is the later selected single-writer direction and the blueprint’s expression of that rule. It is not additional D47 wording beyond “one writable authority.”

## D47 authority states

D47 `APPROVED` owner requirements, as registered, are limited to:

- Use these states: `CLOUD_AUTHORITATIVE`, `MIGRATING_TO_LOCAL`, `LOCAL_AUTHORITATIVE`, `LOCAL_OFFLINE`, `RECONNECTING`, `SYNC_OPTIONAL`, `COLLAB_HANDOFF`, and `RECOVERY_REQUIRED`.
- There must be one writable authority.
- Reconnection must not silently transfer authority.
- Migration must fail closed.

The register records D47 technical validation as transition-guard specification. That specification remains outstanding. D47 does not independently approve a specific transition guard, API endpoint behaviour, or implementation mechanism.

Blueprint §5.2 restates the registered D47 requirements and then elaborates a state table, per-state editor and database roles, illegal-transition examples, and a state diagram. Those elaborations are blueprint expressions. They are not separate owner-approved D47 requirements. This record does not invent additional states or silent transfer rules.

## D48 migration cutover

D48 `APPROVED` owner requirements, as registered, are:

- Validate source and dependencies.
- Create a consistent snapshot.
- Transfer required data.
- Verify hashes, metadata, structure, and database integrity.
- Prepare the local project without granting authority prematurely.
- Permit explicit cutover only after mandatory checks pass.
- Preserve the original cloud project as a recoverable source.

The register records D48 technical validation as migration specification. That specification remains outstanding. D48 does not independently approve a specific API endpoint behaviour, transition guard, or implementation mechanism.

Blueprint §5.3 restates the registered D48 direction and then adds further sentences: if validation fails before cutover, do not leave both sides writable; after cutover, cloud command endpoints must reject ordinary timeline mutations for that project. Those added sentences are blueprint elaborations. They are not additional D48 owner-approved requirements. The “both sides writable” sentence is a blueprint expression related to the separately registered one-writable-authority rule. The endpoint sentence is a blueprint expression of post-cutover cloud command behaviour. This record does not invent a migration protocol.

## D49 persistence and recovery

D49 `OWNER_DIRECTION_SELECTED` / `VALIDATE`:

- SQLite WAL mode and `synchronous=FULL` for the authoritative project database.
- Staged operation records and idempotent recovery.
- Validate crash, power-loss, and migration behaviour.
- Backups must include WAL state or use an appropriate SQLite backup mechanism.

Related register direction that remains separately labelled:

- D19 staged filesystem operations: numbered approval `TRACEABILITY REQUIRED`; later D49 and D50 stand.
- D20 crash-recovery limits: numbered approval `TRACEABILITY REQUIRED`; later D51 stands.
- D51 backup strategy: `APPROVED` / `VALIDATE`. Exact cadence and retention remain subject to validation. D51 is related recovery direction and is not expanded here.

Blueprint §5.6 and §5.7 describe candidate staged-operation and recovery flows. Those flows remain specification and validation work. This record does not adopt an invented schema, crash protocol, or performance threshold.

## Domain rules versus storage adapters

D52 `OWNER_DIRECTION_SELECTED` / `VALIDATE`: one framework-independent TypeScript domain package is the canonical source for editing rules and commands, validation and preconditions, revisions and idempotency, and reversible operations. Desktop and cloud share these rules. NestJS and local storage remain adapters. Rust consumes validated immutable snapshots. Package boundaries and conformance testing remain to be specified.

This record does not place domain apply-logic in both TypeScript and Rust, and it does not invent the package boundary.

## Dual-write prohibition

D47 `APPROVED` requires one writable authority.

Related directions, kept distinct from D47 wording:

- D15 underlying single-writer direction stands. Original numbered D15 approval remains `TRACEABILITY REQUIRED`. Uncontrolled dual-writes and two simultaneous writable authorities would conflict with that selected direction.
- D47 separately requires that reconnection must not silently transfer authority.
- D60 `APPROVED`: after local cutover, generation does not take editing authority away from the local project.
- Optional cloud sync remains later work. D36 underlying optional-later sync direction is selected; original numbered D36 approval remains `TRACEABILITY REQUIRED`.
- D27 `APPROVED` requires conflict copies rather than silent last-write-wins. Conflict algorithms are not invented here.

Blueprint §§5.2 and 10 express dual-write, reconnect, and sync rules. Those expressions are not additional D47 or D48 owner-approved requirements beyond the register text recorded above.

## Approved direction versus specification still requiring validation

| Topic | Owner status | Still requiring specification or validation |
|---|---|---|
| PostgreSQL cloud control plane | D13 underlying direction selected; numbered approval `TRACEABILITY REQUIRED` | Cutover and projection specification |
| SQLite + filesystem local authority | D14 underlying direction selected; numbered approval `TRACEABILITY REQUIRED` | Recovery prototype; local transaction semantics |
| Local edit independent of cloud auth | D57, D58 `APPROVED` | Local identity specification |
| Local edit without cloud lease | D16 later directions stand; numbered approval `TRACEABILITY REQUIRED`; D28, D58, D60 `APPROVED` | Offline end-to-end proof |
| Authority states | D47 `APPROVED`: registered states, one writable authority, no silent reconnect transfer, fail-closed migration | Transition-guard specification; blueprint §5.2 elaborations remain expressions, not extra D47 requirements |
| Migration cutover | D48 `APPROVED`: registered validate, snapshot, transfer, verify, prepare, explicit cutover, and recoverable cloud source | Migration specification; blueprint §5.3 endpoint and both-sides-writable sentences remain expressions, not extra D48 requirements |
| SQLite durability | D49 `OWNER_DIRECTION_SELECTED` / `VALIDATE` | Crash, power-loss, and migration tests |
| Shared domain package | D52 `OWNER_DIRECTION_SELECTED` / `VALIDATE` | Package boundaries and conformance tests |

## What this record does not invent

- SQLite schema, file layout, or journal format
- Migration protocol beyond D48 substance
- Conflict-resolution algorithm
- Performance thresholds
- Exact cloud projection contents
- Implementation of local authority

## Relationship to historical ADRs

| Historical ADR | Treatment in this record |
|---|---|
| ADR-004 | Superseded as universal all-state authority. Cloud PostgreSQL reasoning remains. Historical ADR-004 text is preserved. |
| ADR-013 | Command governance remains valuable. Current lease-token wording is historical current-product text. Later batches may address ADR-013. This batch does not rewrite it. |
| ADR-015 | Collaboration-lease distinction is recorded in ADR-030. |
| ADR-026 | Local media and the obsolete universal cloud-authority claim are recorded in ADR-031. |

## Traceability

| ID / source | Use in this record |
|---|---|
| D13, D14, D15, D16 | Selected underlying or later-standing direction; numbered approval remains `TRACEABILITY REQUIRED` |
| D47 | `APPROVED`. Registered requirements only: named authority states; one writable authority; reconnection must not silently transfer authority; migration must fail closed. Blueprint §5.2 elaborations are expressions. |
| D48 | `APPROVED`. Registered migration and cutover direction only. Blueprint §5.3 added sentences are expressions, not extra owner-approved D48 requirements. |
| D57, D58 | `APPROVED` |
| D49, D52 | `OWNER_DIRECTION_SELECTED` / `VALIDATE` |
| D19, D20, D36 | Related; numbered approval remains `TRACEABILITY REQUIRED` |
| D27 | Conflict preservation; `APPROVED` |
| D51 | Related backup direction; `APPROVED` / `VALIDATE`; not expanded here |
| Blueprint §§3, 5.1–5.4, 5.6–5.7, 9.8, 10, 15 | Architectural expression |
| Stage 3 audit §§3.10, S3.3, S3.5 | Current PostgreSQL edit authority and missing SQLite |
| Historical ADR-004 | Preserved current-product record |

**Owner acceptance recorded.** Acceptance does not complete technical validation or authorise implementation. This record does not change current runtime behaviour. Batch 2 is not authorised by this record.
