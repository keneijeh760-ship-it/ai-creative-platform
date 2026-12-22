# ADR-038: Command catalogue and local or cloud adapters

**Record type:** Stage 5 Batch 2 ADR  
**Record status:** `ACCEPTED` — the product owner accepted this reviewed record, including its existing qualifications and outstanding validation requirements. Acceptance documents already-approved or later-selected owner direction. It is not a new owner decision. Acceptance does not complete technical validation, resolve `OWNER_DIRECTION_SELECTED`, `TRACEABILITY REQUIRED`, or `VALIDATE` items, or authorise implementation.  
**Intended to qualify:** historical ADR-013.  
**Preserves:** historical ADR-013 in `docs/ARCHITECTURE_DECISIONS.md`. This record does not rewrite that text.  
**Authorisation:** Stage 5 Batch 2 ADR documentation only. This record is not implementation authorisation.  
**Date:** 21 December 2026

## Historical claim requiring qualification

ADR-013 records that every project mutation is a versioned command submitted to `POST /v1/projects/:id/commands` with an idempotency key, expected revision, and, for user sessions, the edit-lease token. The bus resolves permissions, checks the lease, checks revision, classifies risk, applies the command, and increments the revision.

The single command-catalogue rule remains valuable. The current HTTP endpoint and universal lease-token requirement are current-product text. They are not the later local-cutover target.

## Registered owner direction

- D16: ordinary editing must work offline, and cloud leases must not be required for ordinary local editing. Later D28, D58, and D60 stand. Original numbered D16 approval remains `TRACEABILITY REQUIRED`.
- D17: ordinary editing must not require cached cloud permission checks. Original numbered D17 approval remains `TRACEABILITY REQUIRED`.
- D52 `OWNER_DIRECTION_SELECTED` / `VALIDATE`: desktop and cloud share one TypeScript domain package for editing rules and commands. NestJS and local storage remain adapters.
- D60 `APPROVED`: AI generation does not require the editing/collaboration lease. Cloud authentication, entitlement, credits, and permissions still apply.
- Accepted ADR-029 records one writable authority and later local adapters.
- Accepted ADR-030 records that, after local cutover, blueprint §§7.4 and 9.2 express `leaseToken` as collaboration-oriented. That is architectural expression of D16, D28, D58, and D60, not a new owner decision. Accepted ADR-030 also records that ordinary local edits do not require a cloud lease.

## What remains valid from ADR-013

- Durable project mutations go through versioned commands.
- Commands remain typed, versioned, idempotent, and revision-checked.
- Agent and system actors remain limited to whitelisted commands.
- Historical ADR-014 risk classification remains the current-product cloud and agent rule. This batch does not rewrite ADR-014.

## Qualification recorded by this accepted record

- One command catalogue remains the mutation language.
- After local cutover, the local adapter applies that catalogue for a local-authoritative project. The cloud command endpoint remains the current-product path and a later cloud adapter.
- Ordinary local edits do not require a cloud lease token or cached cloud permission checks.
- Cloud collaboration, cloud generation, and other cloud features remain subject to their approved cloud checks.
- This record does not invent a local command API, envelope schema, or adapter implementation.

## Blueprint elaboration, not extra owner requirements

Blueprint §§7.4 and 9.2 describe the local command envelope and adapter architecture as architectural expression of D52, alongside the relevant local command direction. Their description of the post-cutover collaboration role of `leaseToken` is architectural expression of D16, D28, D58, and D60. These passages do not establish a separately approved local API, command-envelope schema, or new owner decision.

## Stage 3 current-state evidence

Committed edits currently go through the NestJS command bus to PostgreSQL. User edit commands currently require a lease. Generation currently requires a lease. Those facts describe the current product. They do not override accepted ADR-030 or the later target.

## Unresolved or requiring validation

- D52 package boundaries and conformance tests.
- Offline end-to-end proof.
- Post-cutover generation command path under D60.
- Original numbered D16 and D17 approval remains `TRACEABILITY REQUIRED`.

## Traceability

| Source | Use |
|---|---|
| Register D16, D17 | Later directions stand; numbered approval `TRACEABILITY REQUIRED` |
| Register D52 | `OWNER_DIRECTION_SELECTED` / `VALIDATE` |
| Register D60 | `APPROVED` |
| Blueprint §§7.4, 9.2 | Architectural expression |
| Stage 3 audit §§S3.3, S3.4 | Current bus, lease, and generation gates |
| Historical ADR-013 | Preserved current-product command-bus record |
| Accepted ADR-029, ADR-030 | Local authority and lease independence |

This accepted record does not authorise command-bus or adapter implementation.
