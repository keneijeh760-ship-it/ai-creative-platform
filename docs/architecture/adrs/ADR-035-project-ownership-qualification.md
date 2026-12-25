# ADR-035: Project ownership qualification

**Record type:** Stage 5 Batch 2 ADR  
**Record status:** `ACCEPTED` — the product owner accepted this reviewed record, including its existing qualifications and outstanding validation requirements. Acceptance documents already-approved or later-selected owner direction. It is not a new owner decision. Acceptance does not complete technical validation, resolve `OWNER_DIRECTION_SELECTED`, `TRACEABILITY REQUIRED`, or `VALIDATE` items, or authorise implementation.  
**Intended to qualify:** historical ADR-010.  
**Preserves:** historical ADR-010 in `docs/ARCHITECTURE_DECISIONS.md`. This record does not rewrite that text.  
**Authorisation:** Stage 5 Batch 2 ADR documentation only. This record is not implementation authorisation.  
**Date:** 21 December 2026

## Historical claim requiring qualification

ADR-010 records that a cloud project is owned by exactly one of a user or an organisation, enforced by a CHECK constraint. Individual ownership is the default. Organisations are optional.

That cloud ownership rule remains useful for cloud projects. It does not by itself specify identity or ownership for a local-only project created without an account.

## Registered owner direction

- D58 `APPROVED`: users can create, edit, save, and export projects without an account. Cloud-dependent features require authentication. The register records local identity specification as outstanding technical validation.
- D13: PostgreSQL remains authoritative for cloud accounts, billing, and cloud metadata. Underlying direction selected. Original numbered D13 approval remains `TRACEABILITY REQUIRED`.
- Accepted ADR-029 records split project authority. It does not invent a local project identity model.

## What remains valid from ADR-010

- A cloud project remains owned by exactly one user or one organisation.
- Individual cloud ownership remains the default.
- Organisations remain optional for cloud projects.

## Qualification recorded by this accepted record

- ADR-010 continues to describe cloud project ownership.
- Local-only projects selected by D58 require a later local identity model.
- This record does not invent that model, a local owner identifier, or a schema.
- Cloud ownership rules must not be treated as a requirement that every local project first exist as a cloud-authenticated project.

## Stage 3 current-state evidence

Project management currently lists, creates, and archives against the cloud API. Signed-out users see `AuthScreen` only. Account-independent local project identity is absent.

## Unresolved or requiring validation

- Local identity specification under D58.
- This record does not invent ownership fields, schemas, or migration rules for local-only projects.

## Traceability

| Source | Use |
|---|---|
| Register D58 | `APPROVED`; local identity specification outstanding |
| Register D13 | Underlying direction selected; numbered approval `TRACEABILITY REQUIRED` |
| Blueprint §§5.1, 8.8 | Local authority and Project Management expression |
| Stage 3 audit §S3.2 | Current cloud project list and signed-out launch |
| Historical ADR-010 | Preserved cloud-ownership record |
| Accepted ADR-029 | Split authority; no invented local identity |

This accepted record does not authorise ownership or identity implementation.
