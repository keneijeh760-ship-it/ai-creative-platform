# ADR-028: Decision governance

**Record type:** Stage 5 Batch 1 ADR  
**Record status:** `ACCEPTED` — the product owner accepted this reviewed record. Acceptance documents already-approved owner direction. It is not a new owner decision. Acceptance does not complete technical validation or authorise implementation.  
**Authorisation:** Stage 5 Batch 1 ADR documentation only. Implementation is not authorised.  
**Date:** 21 December 2026  
**Register authority:** D46 `APPROVED`  
**Blueprint expression:** `docs/architecture/TARGET_ARCHITECTURE_BLUEPRINT.md` §16  
**Historical records:** `docs/ARCHITECTURE_DECISIONS.md` header precedence wording; amendment D46 body label `PROPOSAL` is historical and is not current authority.

This record formalises D46. It does not add governance powers beyond D46 and the Stage 5 Batch 1 documentation instruction.

## Approved owner direction (D46)

Only the product owner may approve or reject architecture decisions.

`PROPOSAL`, `VALIDATE`, and `APPROVED` remain distinct. `VALIDATE` means technical evidence is still required. It does not mean the owner direction is unapproved. `PROPOSAL` is not approval.

ADR rewrites, supersession, or changes to approved architectural decisions require explicit owner authorisation.

## Document roles recorded by this batch

These roles are taken from the Stage 5 Batch 1 instruction and from the Owner Decision Register. They do not change D46.

1. The Owner Decision Register controls owner decisions and decision status.
2. The Target Architecture Blueprint expresses the reconciled architecture and cannot override the register.
3. The Stage 3 audit supplies source-level current-state evidence. It does not approve target direction.
4. The Phase A Amendment is historical proposal evidence. Its body labels are not current authority.
5. ADRs document decisions. They cannot silently override the register.
6. Historical records remain historical unless the owner explicitly supersedes them.
7. Any future ADR rewrite, supersession, or architecture change requires explicit owner authorisation.

## Status rules for later ADR work

- A historical ADR marked `Accepted` records current-product history. It is not, by itself, approval of the current target architecture.
- A new ADR that documents already-approved owner direction remains `PROPOSED` until the owner accepts that ADR text.
- Unapproved new technical specification must not be labelled `Accepted`.
- Missing implementation is not missing approval.
- Original numbered approval remains `TRACEABILITY REQUIRED` wherever the register says the original numbered identifier is unverified.
- Unresolved and deferred commercial or product parameters remain unresolved or deferred.

## What this record does not do

- It does not rewrite ADR-001 through ADR-027.
- Owner acceptance of ADR-028 does not itself accept later records. ADR-029, ADR-030, and ADR-031 were accepted separately by the product owner.
- It does not authorise SQLite, Rust, sync, migration, collaboration, or other implementation work.
- It does not invent numerical thresholds, schemas, migration protocols, or conflict algorithms.

## Traceability

| Source | Role |
|---|---|
| Owner Decision Register D46 | Controlling owner decision |
| Register §§1–4 | Authority, hierarchy, status labels, and traceability rules |
| Blueprint §16 | Reconciled document-role expression |
| `docs/ARCHITECTURE_DECISIONS.md` | Historical ADR index; original ADR text preserved |

**Owner acceptance recorded.** Acceptance does not complete technical validation or authorise implementation. Batch 2 is not authorised by this record.
