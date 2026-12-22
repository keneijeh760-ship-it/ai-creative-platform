# ADR-036: Permissions and local editing

**Record type:** Stage 5 Batch 2 ADR  
**Record status:** `ACCEPTED` — the product owner accepted this reviewed record, including its existing qualifications and outstanding validation requirements. Acceptance documents already-approved or later-selected owner direction. It is not a new owner decision. Acceptance does not complete technical validation, resolve `OWNER_DIRECTION_SELECTED`, `TRACEABILITY REQUIRED`, or `VALIDATE` items, or authorise implementation.  
**Intended to qualify:** historical ADR-011.  
**Preserves:** historical ADR-011 in `docs/ARCHITECTURE_DECISIONS.md`. This record does not rewrite that text.  
**Authorisation:** Stage 5 Batch 2 ADR documentation only. This record is not implementation authorisation.  
**Date:** 21 December 2026

## Historical claim requiring qualification

ADR-011 records a fixed permission catalogue, organisation and project share roles, and server-side resolution of effective permissions. Invitations, sharing UI, and comments remain deferred.

Those cloud permission rules remain useful for cloud features. ADR-011 does not record that ordinary local editing must not require cached cloud permission checks.

## Registered owner direction

- D17: ordinary editing must not require cached cloud permission checks. Cloud features remain cloud-gated. Later D57 and D58 support local-edit independence. Original numbered D17 approval remains `TRACEABILITY REQUIRED`. Local permission-model specification remains outstanding.
- D57 `APPROVED`: server revalidates authentication, permissions, billing, and entitlements. Local editing remains independent of cloud authentication.
- D58 `APPROVED`: local create, edit, save, and export without an account. Cloud-dependent features require authentication.

Accepted ADR-030 records that ordinary local editing does not require a cloud lease. This record addresses permission checks, not lease mechanics.

## What remains valid from ADR-011

- The cloud permission catalogue and server-side cloud permission resolution remain applicable to cloud features.
- Custom-role UI remains provisional historical status.
- Invitations, sharing UI, and comments remain deferred historical status.

## Qualification recorded by this accepted record

- Register D17: ordinary editing must not require cached cloud permission checks. Blueprint §5.1 also says ordinary local editing must not require live or cached cloud permission checks. That blueprint sentence is architectural expression, not additional D17 register wording.
- Cloud features remain cloud-gated and server-revalidated.
- This record does not invent a local permission catalogue, role model, or sharing protocol.

## Blueprint elaboration, not extra owner requirements

Blueprint §5.1 expresses the additional architectural requirement that ordinary local editing must not require live or cached cloud permission checks. This is architectural expression, not additional D17 register wording. It does not complete the outstanding local permission-model specification.

## Stage 3 current-state evidence

`AccessService` resolves cloud permissions. Signed-out users currently cannot reach local editing. Local edit without cached cloud permission checks is absent.

## Unresolved or requiring validation

- Local permission-model specification.
- Original numbered D17 approval remains `TRACEABILITY REQUIRED`.

## Traceability

| Source | Use |
|---|---|
| Register D17 | Later directions stand; numbered approval `TRACEABILITY REQUIRED` |
| Register D57, D58 | `APPROVED` |
| Blueprint §5.1, §15 | Architectural expression |
| Stage 3 audit §§S3.3, S3.4 | Current cloud permission resolution |
| Historical ADR-011 | Preserved cloud-permission record |
| Accepted ADR-030 | Lease independence for ordinary local editing |

This accepted record does not authorise permission-model implementation.
