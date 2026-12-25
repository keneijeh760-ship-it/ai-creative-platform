# ADR-030: Editing authority and collaboration leases

**Record type:** Stage 5 Batch 1 ADR  
**Record status:** `ACCEPTED` — the product owner accepted this reviewed record. Acceptance documents already-approved owner direction. It is not a new owner decision. Acceptance does not complete technical validation or authorise implementation.  
**Supersedes:** the universal ordinary-edit lease rule in historical ADR-015.  
**Preserves:** historical ADR-015 in `docs/ARCHITECTURE_DECISIONS.md`. ADR-015 remains intact as current-product history.  
**Authorisation:** Stage 5 Batch 1 ADR documentation only. Implementation is not authorised.  
**Date:** 21 December 2026

## Historical reasoning preserved from ADR-015

ADR-015 remains valuable current-product history and a future collaboration primitive:

- The current product uses one editing session per project (`project_edit_leases`).
- Heartbeat and expiry behaviour exists in the current lease service. Stage 3 records a 30-second heartbeat and a 90-second expiry.
- Other current sessions are treated as read-only while a lease is held.
- Stale or expired tokens are rejected.
- Expired leases may be taken over.

Those concurrency safeguards remain relevant to shared writable authority. This record does not remove them. It distinguishes them from ordinary local editing.

## Current-product fact

Stage 3 records that ordinary edit and image generation currently require a held lease:

- `ProjectScreen.tsx` `canEdit` requires `lease.status === 'held'`.
- `GenerateImageCommand.requiresLease = true`.
- Signed-out users currently see `AuthScreen` only.

ADR-015 still describes that current product. This record documents the later target direction. It does not claim that lease-free local editing or generation is implemented.

## Ordinary local editing

Selected and approved direction:

- Ordinary local editing does not require a cloud lease. D16 later directions stand. Original numbered D16 approval remains `TRACEABILITY REQUIRED`. D28 `APPROVED` states that ordinary local editing remains independent of collaboration.
- Local project create, edit, save, and export remain available without cloud authentication. D57 `APPROVED`: local editing remains independent of cloud authentication. D58 `APPROVED`: users can create, edit, save, and export projects without an account. Cloud-dependent features require authentication.
- Ordinary editing must not require cached cloud permission checks. Cloud features remain cloud-gated. D17 later directions support this; original numbered D17 approval remains `TRACEABILITY REQUIRED`.
- Cloud collaboration leases govern shared writable authority. They do not govern the user’s local ability to edit a local-authoritative project.

Offline entitlement grace, D29 `APPROVED`, remains separate: expiry must not lock projects or prevent ordinary editing, saving, or exporting. Cloud AI features still require internet access. This record does not change D29.

## Collaboration writer

D28 `APPROVED` is preserved:

- Single active writer.
- Explicit release and handoff.
- Controlled takeover after a crash through a recovery protocol.
- Other collaborators remain read-only while another writer holds authority.
- Ordinary local editing remains independent of collaboration.

D47 `APPROVED` includes `COLLAB_HANDOFF` among the registered authority states and requires one writable authority. The phrase “exactly one designated writer” is blueprint §5.2 elaboration of that state. It is not additional D47 register wording. D28 `APPROVED` separately requires a single active writer. The D28 handoff protocol itself still requires specification. That specification need does not reopen D28. D47 does not independently approve a specific handoff mechanism.

This record does not invent a new collaboration protocol, timeout, or takeover algorithm. Historical ADR-015 heartbeat and expiry values describe current product behaviour. They are not restated here as a newly approved collaboration protocol.

## Command governance

D16, as recorded in the Owner Decision Register, is offline ordinary editing: ordinary editing must work offline, and cloud leases must not be required for ordinary local editing. The Stage 5 Batch 1 prompt listed “D16 command governance.” This record follows the register. Command governance remains the historical ADR-013 rule and the later D52 direction:

- Durable project mutations go through versioned commands.
- D52 status is `OWNER_DIRECTION_SELECTED` / `VALIDATE`. D52 selects one framework-independent TypeScript domain package as the canonical source for editing rules, validation, revisions, idempotency, and reversible operations. Desktop and cloud share these rules. Package boundaries remain to be specified. Validation is not complete.

Historical ADR-013 remains the current-product command-bus record. It currently requires an edit-lease token for user sessions. That wording is historical current-product text. This batch does not rewrite ADR-013.

After local cutover, blueprint §7.4 and §9.2 express that `leaseToken` is collaboration-oriented and that ordinary local edits do not require it. That is architectural expression of D16, D28, D58, and D60. It is not a new owner decision.

## AI generation and the editing lease

D60 `APPROVED`:

- AI generation does not require the editing/collaboration lease.
- It still requires cloud authentication, entitlement, credit reservation/settlement, and permissions.
- The local project remains authoritative.

D59 status is `APPROVED` / `VALIDATE`. D59 remains the generation-reconciliation direction. Validation is not complete. This record does not claim that a dedicated reconciler exists.

Permission-enforced agents, historical ADR-014, remain relevant to cloud and agent apply paths. This batch does not rewrite ADR-014.

## Approved direction versus specification still requiring validation

| Topic | Owner status | Still requiring specification or validation |
|---|---|---|
| Ordinary local edit without cloud lease | D16 later directions stand; numbered approval `TRACEABILITY REQUIRED`; D28, D58, D60 `APPROVED` | Offline end-to-end proof |
| Account-independent local create/edit/save/export | D58 `APPROVED` | Local identity specification |
| Local edit independent of cloud authentication | D57 `APPROVED` | Tauri secure storage later |
| Local edit without cached cloud permission checks | D17 later directions stand; numbered approval `TRACEABILITY REQUIRED` | Local permission-model specification |
| Collaboration writer, handoff, crash takeover | D28 `APPROVED` | Handoff protocol specification |
| Collaboration authority state | D47 `APPROVED`: `COLLAB_HANDOFF` is a registered state; one writable authority | Transition-guard specification. Blueprint “designated writer” wording is elaboration, not extra D47 text |
| Generation without editing lease | D60 `APPROVED` | Post-cutover command path |
| Generation reconciliation | D59 `APPROVED` / `VALIDATE` | Failure-case verification. Dedicated reconciler not verified |
| Shared command rules | D52 `OWNER_DIRECTION_SELECTED` / `VALIDATE` | Package boundaries and conformance tests. Validation is not complete |

## What this record does not do

- It does not remove concurrency safeguards for shared writable authority.
- It does not invent a new collaboration protocol.
- It does not authorise removal of the current lease implementation.
- It does not rewrite ADR-013, ADR-014, or ADR-015.
- It does not invent schemas, timeouts, or performance thresholds.

## Relationship to historical ADRs

| Historical ADR | Treatment in this record |
|---|---|
| ADR-015 | Superseded as a universal ordinary-edit and generation gate. Lease reasoning remains useful for collaboration. Historical ADR-015 text is preserved. |
| ADR-013 | Current command-bus record preserved. Lease-token wording remains historical current-product text pending a later authorised batch. |
| ADR-009 / ADR-011 | Cloud identity and permission checks remain cloud-gated. This batch does not rewrite them. |
| ADR-029 | Project-authority split is recorded separately. |

## Traceability

| ID / source | Use in this record |
|---|---|
| D28, D47, D57, D58, D60 | `APPROVED` |
| D16, D17 | Later directions stand; numbered approval remains `TRACEABILITY REQUIRED` |
| D29 | Offline grace; `APPROVED` |
| D52 | `OWNER_DIRECTION_SELECTED` / `VALIDATE`. Not shortened to `APPROVED`. Validation is not complete. |
| D59 | `APPROVED` / `VALIDATE`. Not shortened to `APPROVED` alone. Validation is not complete. |
| Blueprint §§5.1, 5.9, 7.4, 9.2, 9.6, 9.8, 15 | Architectural expression |
| Stage 3 audit §§3.3, 3.11, S3.4, S3.5 | Current lease gates |
| Historical ADR-015 | Preserved current-product record |

**Owner acceptance recorded.** Acceptance does not complete technical validation or authorise implementation. This record does not change current runtime behaviour. Batch 2 is not authorised by this record.
