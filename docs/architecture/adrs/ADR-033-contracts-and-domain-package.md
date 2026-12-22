# ADR-033: Contracts and canonical domain package

**Record type:** Stage 5 Batch 2 ADR  
**Record status:** `ACCEPTED` — the product owner accepted this reviewed record, including its existing qualifications and outstanding validation requirements. Acceptance documents already-approved or later-selected owner direction. It is not a new owner decision. Acceptance does not complete technical validation, resolve `OWNER_DIRECTION_SELECTED`, `TRACEABILITY REQUIRED`, or `VALIDATE` items, or authorise implementation.  
**Intended to qualify:** historical ADR-008.  
**Preserves:** historical ADR-008 in `docs/ARCHITECTURE_DECISIONS.md`. This record does not rewrite that text.  
**Authorisation:** Stage 5 Batch 2 ADR documentation only. This record is not implementation authorisation.  
**Date:** 21 December 2026

## Historical claim requiring qualification

ADR-008 records zod schemas in `packages/contracts` as the canonical definition of request DTOs, command payloads, enums, error codes, and worker activity payloads.

That contract role remains useful. Later D52 selects a different canonical source for editing rules and commands. ADR-008 does not record that later distinction.

## Registered owner direction

D52 `OWNER_DIRECTION_SELECTED` / `VALIDATE`: one framework-independent TypeScript domain package is the canonical source for editing rules and commands, validation and preconditions, revisions and idempotency, and reversible operations. Desktop and cloud share these rules. NestJS and local storage remain adapters. Rust consumes validated immutable snapshots. Package boundaries and conformance testing remain to be specified.

D18 numbered approval remains `TRACEABILITY REQUIRED`. The register records D52 as later authority for domain-package ownership. Remaining service-boundary detail is specification or validation.

## What remains valid from ADR-008

- Shared zod contracts remain the schema source for DTOs, command payloads, enums, error codes, and worker activity payloads.
- The API continues to validate external input with those contracts in the current product.
- JSON Schema generation and the Python contract test remain historical current-product practice.

## Qualification recorded by this accepted record

Contracts and the later domain package are distinct:

Historical ADR-008 remains the schema-source record for `packages/contracts`. D52 does not replace that schema role. D52 selects a later canonical source for editing rules and commands. Package boundaries remain unspecified.

- `packages/contracts` remains the shared schema source.
- D52 selects one TypeScript domain package as the later canonical source for editing rules and commands.
- NestJS and local storage are adapters. They are not independent reimplementations of domain apply-logic.
- This record does not invent the domain-package boundary, file layout, or conformance suite.

Accepted ADR-029 records the same D52 status. This record does not close D52 validation.

## Blueprint elaboration, not extra owner requirements

Blueprint §§3.1 and 5.4 express the adapter split and the prohibition on duplicating apply-logic in TypeScript and Rust. Those passages are architectural expression of D52. They do not complete the outstanding package-boundary specification.

## Stage 3 current-state evidence

Apply logic currently lives in NestJS command classes. The D52 domain package is absent. That implementation gap does not reopen the selected D52 direction.

## Unresolved or requiring validation

- D52 package boundaries and desktop/cloud conformance tests.
- D18 numbered traceability remains required.
- This record does not invent schemas.

## Traceability

| Source | Use |
|---|---|
| Register D52 | `OWNER_DIRECTION_SELECTED` / `VALIDATE` |
| Register D18 | Numbered approval `TRACEABILITY REQUIRED`; D52 is later authority |
| Blueprint §§3.1, 5.4, 7.4, 9.2 | Architectural expression |
| Stage 3 audit §§S3.3, S3.4 | Current NestJS apply path |
| Historical ADR-008 | Preserved contract record |
| Accepted ADR-029 | Local authority and D52 status |

This accepted record does not authorise package extraction or other implementation.
