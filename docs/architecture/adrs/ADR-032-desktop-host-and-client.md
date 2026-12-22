# ADR-032: Desktop host and client

**Record type:** Stage 5 Batch 2 ADR  
**Record status:** `ACCEPTED` — the product owner accepted this reviewed record, including its existing qualifications and outstanding validation requirements. Acceptance documents already-approved or later-selected owner direction. It is not a new owner decision. Acceptance does not complete technical validation, resolve `OWNER_DIRECTION_SELECTED`, `TRACEABILITY REQUIRED`, or `VALIDATE` items, or authorise implementation.  
**Intended to qualify:** historical ADR-007.  
**Preserves:** historical ADR-007 in `docs/ARCHITECTURE_DECISIONS.md`. This record does not rewrite that text.  
**Authorisation:** Stage 5 Batch 2 ADR documentation only. This record is not implementation authorisation.  
**Date:** 21 December 2026

## Historical claim requiring qualification

ADR-007 records Electron as the desktop client, a shared React UI package, a future Next.js consumer of that package, host-stored refresh tokens, and server-side revalidation of permission, cost, and lock decisions.

That text remains current-product history. It does not by itself record the later host transition, local-edit independence, or the deferred status of Next.js.

## Registered owner direction

- D01: React and TypeScript remain the desktop UI foundation. Underlying direction selected. Original numbered D01 approval remains `TRACEABILITY REQUIRED`.
- D02: Electron remains the desktop host until native-engine and host parity are proven. Underlying direction selected. Original numbered D02 approval remains `TRACEABILITY REQUIRED`. Tauri host release is not authorised by the register.
- D03: Tauri 2 is the long-term desktop host after measured parity. Underlying direction selected. Original numbered D03 approval remains `TRACEABILITY REQUIRED`. Timing remains evidence-dependent.
- D43: Next.js web client is deferred from the current transition. It is not rejected. Original numbered D43 approval remains `TRACEABILITY REQUIRED`.
- D57 `APPROVED`: refresh tokens stored exclusively in native-host secure storage; access tokens short-lived and memory-only; prefer host-mediated cloud requests; sandboxed renderer and narrow IPC; server revalidates authentication, permissions, billing, and entitlements; local editing remains independent of cloud authentication.
- D58 `APPROVED`: users can create, edit, save, and export projects without an account. Cloud-dependent features require authentication.

Accepted ADR-028 records that historical ADR `Accepted` status is current-product history. Accepted ADR-029 and ADR-030 record local project authority and lease independence. This record does not reopen those accepted records.

## What remains valid from ADR-007

- Current Electron host security properties recorded by Stage 3 remain the current-product baseline: sandbox, trusted IPC, CSP, and `safeStorage` for the refresh token.
- `packages/ui` remains the shared product UI package.
- `PlatformAdapter` remains the host boundary for platform-specific services.
- The client remains untrusted for cloud permission, cost, billing, and entitlement decisions. Those decisions remain server-revalidated.

## Qualifications recorded by this accepted record

- Electron is the current host until native-engine and host parity are proven. It is not recorded here as the permanent long-term host.
- Tauri 2 is the later host after measured parity. Migration timing is not fixed by this record.
- Next.js remains deferred from the current transition and is not rejected.
- Local create, edit, save, and export must remain available without cloud authentication. ADR-007’s server-revalidation rule applies to cloud decisions. It does not require cloud authentication for ordinary local editing.
- Accepted ADR-030 records that ordinary local editing does not require a cloud collaboration lease.

## Blueprint elaboration, not extra owner requirements

Blueprint §§4.1–4.3 describe current Electron strengths, a later Tauri parity list, and a PlatformAdapter contract-family split. Those passages are architectural expression. The PlatformAdapter split is recorded in the blueprint as specification detail, not a separately numbered owner approval. This record does not adopt a new IPC schema or host-migration protocol.

## Stage 3 current-state evidence

- Electron host security properties are present.
- Tauri is absent from product trees.
- Signed-out users currently see `AuthScreen` only.
- Local-edit independence from cloud authentication is absent.

Missing implementation is not missing approval.

## Unresolved or requiring validation

- Measured Electron-to-Tauri parity, Windows then macOS.
- Tauri secure-storage validation under D57.
- Local identity specification under D58.
- Original numbered approval for D01, D02, D03, and D43 remains `TRACEABILITY REQUIRED`.

## Traceability

| Source | Use |
|---|---|
| Register D01, D02, D03, D43 | Selected or historically preserved direction; numbered approval `TRACEABILITY REQUIRED` |
| Register D57, D58 | `APPROVED` |
| Blueprint §§4.1–4.3, 9.8, 15 | Architectural expression |
| Stage 3 audit §§S3.2, S3.3, S3.5 | Current host and launch evidence |
| Historical ADR-007 | Preserved current-product record |
| Accepted ADR-028, ADR-029, ADR-030 | Governance, local authority, and lease independence |

This accepted record does not change current runtime behaviour and does not authorise Tauri migration or other implementation.
