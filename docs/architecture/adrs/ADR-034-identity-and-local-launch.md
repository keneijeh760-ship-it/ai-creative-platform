# ADR-034: Identity and local-only launch

**Record type:** Stage 5 Batch 2 ADR  
**Record status:** `ACCEPTED` — the product owner accepted this reviewed record, including its existing qualifications and outstanding validation requirements. Acceptance documents already-approved or later-selected owner direction. It is not a new owner decision. Acceptance does not complete technical validation, resolve `OWNER_DIRECTION_SELECTED`, `TRACEABILITY REQUIRED`, or `VALIDATE` items, or authorise implementation.  
**Intended to qualify:** historical ADR-009.  
**Preserves:** historical ADR-009 in `docs/ARCHITECTURE_DECISIONS.md`. This record does not rewrite that text.  
**Authorisation:** Stage 5 Batch 2 ADR documentation only. This record is not implementation authorisation.  
**Date:** 21 December 2026

## Historical claim requiring qualification

ADR-009 records cloud identity mechanics: email and password, Argon2id, short-lived JWT access tokens, rotating refresh tokens with reuse detection, email verification, and rate-limited auth endpoints. Unverified users may sign in and organise projects but cannot start AI jobs. TOTP remains deferred.

Those cloud identity rules remain historical current-product direction. ADR-009 does not record that local editing is independent of cloud authentication, or that local create, edit, save, and export must work without an account.

## Registered owner direction

- D57 `APPROVED`: host-only refresh tokens, memory-only access tokens, preferred host-mediated cloud requests, sandboxed renderer and narrow IPC, server revalidation, and local editing independent of cloud authentication.
- D58 `APPROVED`: users can create, edit, save, and export projects without an account. Cloud-dependent features require authentication.
- D29 `APPROVED`: 30-day entitlement grace. Expiry must not lock projects or prevent ordinary editing, saving, or exporting. Cloud AI features still require internet access.

Register §7.4: owner direction approved. A 30-day recovery window applies after an account deletion request. The detailed deletion workflow and specification remain outstanding.

Register §7.5: owner direction approved. Projects and local files must not be automatically deleted solely because a free account is inactive. Inactivity thresholds, warning schedule, and cloud retention remain unresolved.

This batch does not rewrite the historical ADR open-decision list. Missing implementation does not invalidate these approved owner directions.

## What remains valid from ADR-009

- Cloud identity mechanics remain applicable to cloud accounts and cloud-dependent features.
- Unverified users remain unable to start AI jobs under the historical ADR-009 rule, unless a later authorised record changes that cloud rule.
- TOTP remains deferred.
- Server-side authentication remains required for cloud features.

## Qualification recorded by this accepted record

- Local create, edit, save, and export do not require cloud authentication.
- Cloud AI, billing, sharing, and other cloud-dependent features remain authentication-gated.
- Accepted ADR-032 records the host-token rules. This record does not depend on ADR-032 to preserve D57 and D58.
- This record does not invent a local identity schema, account-deletion API, or inactivity workflow.

## Stage 3 current-state evidence

Signed-out users currently see `AuthScreen` only. Local-only first launch is absent. Electron `SessionStore` keeps the refresh token in the main process. Stage 3 audit §S3.3: no account-deletion endpoint and no 30-day recovery workflow were found; no free-account inactivity policy was found. Missing implementation is not missing approval, and it does not invalidate the approved §7.4 and §7.5 owner directions.

## Unresolved or requiring validation

- Local identity specification under D58.
- Tauri secure storage later under D57.
- Account-deletion detailed workflow and specification remain outstanding under §7.4.
- Inactivity thresholds, warning schedule, and cloud retention remain unresolved under §7.5.
- This record does not invent those workflows.

## Traceability

| Source | Use |
|---|---|
| Register D57, D58, D29 | `APPROVED` |
| Register §§7.4–7.5 | Unnumbered deletion and inactivity directions; specification outstanding where recorded |
| Blueprint §§5.1, 9.8, 12.4 | Architectural expression |
| Stage 3 audit §§S3.2, S3.3 | Signed-out launch and session storage |
| Historical ADR-009 | Preserved cloud-identity record |
| Accepted ADR-029, ADR-030 | Local authority and account-independent local editing |

This accepted record does not authorise identity or launch implementation.
