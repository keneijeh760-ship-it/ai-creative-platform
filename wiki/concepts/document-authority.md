# Document authority

Page status: `secondary-note`.

## Controlling rule

`OWNER_APPROVED` process rule from ADR-028, which says it formalises register decision D46: only the product owner may approve or reject architecture decisions. ADR rewrites, supersession, or changes to approved architectural decisions require explicit owner authorisation.

Source: SRC-ADR-028, SRC-REGISTER.

## Recorded roles

The register and ADR-028 record these roles:

- The Owner Decision Register controls owner decisions and decision status.
- The Target Architecture Blueprint expresses the reconciled architecture and cannot override the register.
- The Stage 3 audit supplies current-state evidence. It does not approve target direction.
- The Phase A Amendment is historical proposal evidence.
- ADRs document decisions and cannot silently override the register.

Sources: SRC-REGISTER sections 1 and 2; SRC-ADR-028; SRC-ADR-INDEX header; SRC-BLUEPRINT header; SRC-AMENDMENT header; SRC-AUDIT header.

## Review status

`OWNER_APPROVED`: the register header records Checkpoint B as accepted, with the qualifications in register Section 11.

`OWNER_APPROVED`: the register and blueprint record Stage 2 as accepted architectural direction, subject to outstanding validation and specification gaps. That acceptance does not authorise implementation, migrations, or application-code changes. `VALIDATE` items, missing specifications, `TRACEABILITY REQUIRED` statuses, deferred decisions, and commercial economics remain as recorded.

Sources: SRC-REGISTER header, section 1, and Section 11; SRC-BLUEPRINT header.

`OWNER_APPROVED`: the register records Stage 4 planning as authorized and completed, and records the Stage 4 planning package as accepted by the owner. Acceptance is subject to existing verification limitations, unresolved validation and specification gaps, existing `TRACEABILITY REQUIRED`, `VALIDATE`, and deferred statuses, the distinction between source-inspected and runtime-verified functionality, and separate owner authorization for every implementation milestone.

`OWNER_APPROVED`: the register records M1 verification as accepted and completed with qualifications. Verification applies to the current working tree, not necessarily the checked-out Git commit. Qualifications remain open, including the `prisma migrate deploy` authorization-boundary deviation, overwritten generated artifacts whose previous contents are not confirmed recoverable, the Python formatting failure on existing `contracts.py`, incomplete root Turbo checks, and the other M1 limitations recorded in the register.

`OWNER_APPROVED`: the register records that the existing JSON local-editing path is retained as the interim implementation. This is not approval of JSON as the permanent architecture. Its status remains subject to M2 specifications and validation. No SQLite migration or implementation is authorized.

`OWNER_APPROVED`: the register records M2 specification/planning as authorized and completed. The M2 specification is accepted as written. Open M2 decisions remain open. That acceptance does not authorise M2 implementation, Stage 5, or SQLite migration.

`OWNER_APPROVED`: the register records M3 specification acceptance and bounded M3 implementation as authorized and completed. That authorisation does not authorise M4, Stage 5, or SQLite migration.

Sources: SRC-REGISTER Section 11; SRC-STAGE4-INVENTORY; SRC-STAGE4-GAP; SRC-STAGE4-ROADMAP. Stage 4 planning artifacts are listed from the [wiki index](../index.md).

## Wiki limit

This wiki is below every document above. See [schema](../schema.md).

Related: [decision status](../decisions/status-index.md), [ADR records](../decisions/adr-records.md).
