# Decision status index

Page status: `secondary-note`. The register remains the decision text. This page only groups the register's own status lines from the 21 December 2026 ingest.

Source: SRC-REGISTER section 6. If this index and the register disagree, the register wins.

## `APPROVED`

D23, D24, D27, D28, D29, D35, D46, D47, D48, D50, D53, D54, D57, D58, D60, D62.

## `APPROVED` / `VALIDATE`

D33, D51, D55, D56, D59.

## `OWNER_DIRECTION_SELECTED` / `VALIDATE`

D07, D08, D09, D22, D30, D31, D32, D49, D52, D61.

## Underlying direction selected, numbered identifier unverified

D01, D02, D03, D04, D05, D06, D10, D11, D12, D13, D14, D39, D40.

The register also records later authority or supporting direction for D15, D16, D17, D18, D19, D20, D21, D25, D26, D34, D36, D37, D38, D41, D42, and D45, while leaving the original numbered identifier unverified. Read the register entry before using any of those identifiers.

## Deferred, not rejected

D43 Next.js web client: deferred from the current transition, not rejected. Numbered D43 unverified.

D44 native mobile applications: explicitly deferred until the desktop spike proves the loop, not rejected. Numbered D44 unverified.

Source: SRC-REGISTER sections 5.5 and 8.1.

## Rejected

This ingest found no decision in SRC-REGISTER sections 5.5, 6, or 8 labelled as an owner rejection. That absence is not a finding that no rejection exists elsewhere.

## Additional 21 December 2026 decisions

SRC-REGISTER section 7 records unnumbered owner decisions, including managed media storage, subscription structure, non-generation AI credit policy, account deletion, free-account inactivity, and storage quota. Several of those entries leave specification or commercial numbers unresolved. Do not invent prices, quotas, or thresholds.

## Accepted Batch 2 ADRs

`OWNER_APPROVED` documentary status: SRC-REGISTER records ADR-032 through ADR-040 as `ACCEPTED`. Acceptance does not complete technical validation and does not authorise implementation. This index does not restate those ADR qualifications.

## Process status recorded by the register

SRC-REGISTER Section 11 records:

- Stage 1 / Checkpoint B: accepted.
- Stage 2: accepted architectural direction, subject to qualifications.
- Stage 3: current-state audit completed.
- Stage 4 planning: authorized and completed.
- Stage 4 planning package: accepted by owner.
- M1 verification: accepted / completed with qualifications.
- Interim JSON local-editing path: retained as interim implementation; not permanent architecture.
- M2 specification/planning: authorized and completed.
- M2 specification: accepted as written; open M2 decisions remain open.
- M2 implementation: not authorized.
- M3 specification/planning: authorized and completed.
- M3 specification: accepted as written.
- M3 implementation: authorized and completed for bounded accepted scope.
- M4 and later milestones: not authorized.
- Stage 5 implementation: not authorized.

Stage 4 planning-package acceptance does not resolve `VALIDATE`, `TRACEABILITY REQUIRED`, or deferred statuses. Later M1 verification applied to the current working tree and remains qualified. M1 acceptance does not mark HEAD implementation statuses as Implemented, does not approve JSON as the permanent architecture, and does not authorise SQLite migration. Later M2 specification acceptance does not authorise M2 implementation or SQLite migration. Later M3 acceptance authorises only the bounded M3 scope recorded in the register. Open M2 decisions remain open.

Related: [ADR records](adr-records.md), [open questions](../investigations/open-questions.md), [Stage 4 roadmap](../../docs/architecture/STAGE_4_IMPLEMENTATION_ROADMAP.md).
