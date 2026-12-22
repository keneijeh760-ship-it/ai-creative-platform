# ADR-037: Project graph qualification

**Record type:** Stage 5 Batch 2 ADR  
**Record status:** `ACCEPTED` — the product owner accepted this reviewed record, including its existing qualifications and outstanding validation requirements. Acceptance documents already-approved or later-selected owner direction. It is not a new owner decision. Acceptance does not complete technical validation, resolve `OWNER_DIRECTION_SELECTED`, `TRACEABILITY REQUIRED`, or `VALIDATE` items, or authorise implementation.  
**Intended to qualify:** historical ADR-012.  
**Preserves:** historical ADR-012 in `docs/ARCHITECTURE_DECISIONS.md`. This record does not rewrite that text.  
**Authorisation:** Stage 5 Batch 2 ADR documentation only. This record is not implementation authorisation.  
**Date:** 21 December 2026

## Historical claim requiring qualification

ADR-012 records a relational Creative Project Graph, stable UUIDs, revision increments, and `graph_schema_version` currently `1`. It rejects a graph database and an opaque JSON document as the source of truth. It describes views as projections.

The relational-graph direction remains useful. ADR-012 does not record later approved model requirements, and it still describes the current one-composition product.

## Registered owner direction

- D24 `APPROVED`: support multiple independent sequences. Each sequence can have its own resolution, frame rate, and tracks. The UI may begin with a simpler presentation. The underlying project model must support multiple sequences. Sequence-model specification remains outstanding.
- D35 `APPROVED`: linked audio/video by default, with unlink/relink and a default setting.
- D53 `APPROVED`: exact rational frame rates and timebases; preserve variable-frame-rate presentation timestamps. Drop-frame handling may require additional specification.
- D56 `APPROVED` / `VALIDATE`: first-class composite project objects; one level of nesting initially; cycle detection. Exact schema, units, and serialization remain to be specified.
- D14: SQLite and filesystem become the eventual authoritative local editing store. Underlying direction selected. Original numbered D14 approval remains `TRACEABILITY REQUIRED`.
- Accepted ADR-029 records that PostgreSQL is not universal project-edit authority after the later local cutover.

## What remains valid from ADR-012

- Relational typed records with stable identifiers remain the preferred graph shape.
- A graph database and an opaque JSON document remain rejected as the source of truth.
- Views remain projections.
- Revision tracking remains a current-product integrity practice.

## Qualification recorded by this accepted record

- The project model must support multiple sequences, even if the UI begins more simply.
- Fusion composites are first-class project objects under D56. Schema, units, and serialization remain unspecified here.
- Linked A/V default and rational timebases are later approved model rules. This record does not invent their schemas.
- ADR-012’s statement that `graph_schema_version` is currently `1` remains historical current-product text. Stage 3 records that the Prisma composition comment says `graph_schema_version 2` while the project default remains `1`. That is a documentation and schema-comment inconsistency, not a new owner decision and not a completed local-store design.
- After local cutover, local graph persistence follows accepted ADR-029. This record does not invent a SQLite schema.

## Stage 3 current-state evidence

Prisma `Project` has one optional `Composition`. Fusion composites are absent. Linked A/V default is absent. Current graph persistence is PostgreSQL.

## Unresolved or requiring validation

- D24 sequence-model specification.
- D53 drop-frame specification.
- D56 schema, units, and serialization.
- D14 local transaction semantics and recovery prototype.
- This record does not invent those specifications.

## Traceability

| Source | Use |
|---|---|
| Register D24, D35, D53 | `APPROVED` |
| Register D56 | `APPROVED` / `VALIDATE` |
| Register D14 | Underlying direction selected; numbered approval `TRACEABILITY REQUIRED` |
| Blueprint §§5.1, 7.3 | Architectural expression |
| Stage 3 audit §§3.7, S3.2, S3.4 | One composition; schema-comment mismatch; missing Fusion |
| Historical ADR-012 | Preserved relational-graph record |
| Accepted ADR-029 | Later local authority |

This accepted record does not authorise graph or schema implementation.
