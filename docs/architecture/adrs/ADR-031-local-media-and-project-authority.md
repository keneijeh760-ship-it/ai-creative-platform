# ADR-031: Local media and project authority

**Record type:** Stage 5 Batch 1 ADR  
**Record status:** `ACCEPTED` — the product owner accepted this reviewed record. Acceptance documents already-approved owner direction. It is not a new owner decision. Acceptance does not complete technical validation or authorise implementation.  
**Supersedes:** the universal cloud Project Graph and command-bus authority claim in historical ADR-026 item 4.  
**Preserves:** historical ADR-026 in `docs/ARCHITECTURE_DECISIONS.md`. ADR-026 remains intact as historical evidence. This batch does not silently rewrite its original accepted decision.  
**Authorisation:** Stage 5 Batch 1 ADR documentation only. Implementation is not authorised.  
**Date:** 21 December 2026

## Historical reasoning preserved from ADR-026

ADR-026 remains valuable historical evidence. The following accepted direction is preserved:

- Local-first media execution for imports.
- Imported camera and roll footage defaults to staying on device.
- The AI may receive a media index and request surgical frame packs. Full master upload is opt-in.
- Two-stage multimodal agent loop and rich local engine primitives remain historical product direction unless a later authorised record changes them.
- Generated provider outputs may remain cloud-stored.
- Imported masters default local-only.
- Native mobile applications stay deferred until a desktop spike proves the loop. D44 historical status is preserved: deferred, not rejected. Original numbered D44 approval remains `TRACEABILITY REQUIRED`.
- ADR-026 non-goals that remain compatible with later authority, including not claiming a commercial model before ADR-024 economics, remain historical context.

ADR-026 item 4 is the obsolete claim resolved by this record:

> Same Project Graph + command bus remain authoritative for committed timeline state (desktop/mobile/web). Local caches and indexes are not a second source of truth.

That claim described the current cloud-authoritative product. It is not the approved target for project authority after local cutover.

## Current-product fact

Stage 3 records:

- Imported masters register as `LOCAL_ONLY` graph assets.
- Device paths stay in Electron `userData` JSON.
- Local render, index, and export run in Electron main through `@acp/media-local`.
- Ordinary timeline mutation still goes to the API command bus.
- There is no SQLite project database and no managed project-folder copy path.
- Reference import and hash relink exist in `apps/desktop/src/main/local-media.ts`.

This record documents later approved direction. It does not claim that local project authority or managed-folder storage is implemented.

## Preserved and later-approved media direction

D23 `APPROVED`:

- Hybrid import.
- Default to referencing media in place.
- Offer optional copy into managed project storage.
- Preserve original source files.
- Support hash-verified relinking.

21 December 2026 managed media storage, unnumbered, `APPROVED`:

- Project-owned managed media and assets reside in the project folder.
- Proxies, caches, and temporary renders reside in application-managed storage.
- Import defaults to referencing media in place.
- Users may optionally copy media into managed project storage.
- Originals are preserved.
- Relinking is hash-verified.

Related approved direction:

- D50 `APPROVED` governs cross-volume transfer. The registered sequence is `copy → validate → commit → release`: copy first, validate hashes and metadata, commit database pointers, and only then release the old copy if it is application-owned and the validated transfer permits that release.
- D50 does not require ordinary reference-in-place import to copy media.
- D50 does not require every media import to follow the cross-volume transfer sequence.
- External original media must never be deleted. D23 and the 21 December managed-media decision separately require originals to be preserved.
- An old copy may be released only when it is application-owned and the validated transfer permits that release.
- D54 `APPROVED`: original master media remains authoritative. Proxies are disposable playback and editing substitutes. Final export uses masters by default. Proxy export is an explicit option.
- 21 December 2026 storage-quota policy `APPROVED`; exact plan quotas `DEFERRED`: cloud-hosted assets count against subscription storage; local-only project media does not count; local proxies, caches, and temporary renders do not count; cloud-generated assets retained in managed cloud storage count.

This record does not invent project-folder layout, storage paths, package format, or media-lifecycle implementation details. Managed-copy packaging and project-folder layout details remain specification work. The default import policy itself is selected.

## Project authority

The obsolete ADR-026 item 4 claim is replaced, in this record, by the split-authority direction documented in ADR-029:

- D14: SQLite and filesystem become the eventual authoritative local editing store. Underlying direction selected. Original numbered D14 approval remains `TRACEABILITY REQUIRED`.
- D13: PostgreSQL remains authoritative for cloud accounts, billing, and cloud metadata. Underlying direction selected. Original numbered D13 approval remains `TRACEABILITY REQUIRED`.
- D47 `APPROVED`: named authority states; one writable authority; reconnection must not silently transfer authority; migration must fail closed.
- D48 `APPROVED`: validate, snapshot, transfer, verify, prepare locally without premature authority, explicit cutover after mandatory checks, preserve the original cloud project as a recoverable source.
- D49 `OWNER_DIRECTION_SELECTED` / `VALIDATE`: SQLite WAL and `synchronous=FULL`; staged operation records and idempotent recovery; crash, power-loss, and migration validation outstanding.
- D52 `OWNER_DIRECTION_SELECTED` / `VALIDATE`: one framework-independent TypeScript domain package is the canonical source for editing rules and commands. Desktop and cloud share these rules. NestJS and local storage remain adapters. Rust consumes validated immutable snapshots.

Local caches, indexes, proxies, and temporary renders remain non-authoritative playback and analysis artefacts. They are not a second writable project authority.

A shared command catalogue remains the mutation language. After local cutover, that catalogue is applied through the local authority for local-authoritative projects. The cloud command bus remains the current-product mutation path and a later cloud adapter. Historical ADR-013 is not rewritten in this batch.

Generated cloud assets and opted-in cloud masters remain subject to approved cloud policies. Historical ADR-005 remains the current-product S3 record and is not rewritten in this batch.

## Optional sync and collaboration

- Optional cloud sync remains later work. D36 underlying optional-later sync direction is selected; original numbered D36 approval remains `TRACEABILITY REQUIRED`. Local journal remains authority.
- D27 `APPROVED`: preserve both versions as conflict copies and let the user resolve the conflict. Conflict algorithms are not invented here.
- D28 `APPROVED` and ADR-030 govern collaboration leases. Ordinary local editing remains independent of collaboration.

## Approved direction versus specification still requiring validation

| Topic | Owner status | Still requiring specification or validation |
|---|---|---|
| Hybrid import, reference default, hash relink | D23 `APPROVED` | Managed-copy and packaging specification |
| Project-folder managed media; app-managed proxies, caches, temporary renders | 21 December managed-media storage `APPROVED` | Project-folder layout details |
| Cross-volume transfer | D50 `APPROVED` | Transfer specification |
| Masters and proxies | D54 `APPROVED` | Proxy-export specification |
| Local SQLite + filesystem authority | D14 underlying direction selected; numbered approval `TRACEABILITY REQUIRED` | Recovery prototype; local transaction semantics |
| Authority states and cutover | D47, D48 `APPROVED` | Transition-guard and migration specification |
| SQLite durability | D49 `OWNER_DIRECTION_SELECTED` / `VALIDATE` | Crash, power-loss, and migration tests |
| Shared domain package | D52 `OWNER_DIRECTION_SELECTED` / `VALIDATE` | Package boundaries and conformance tests |
| Native mobile | D44 historical deferral preserved; numbered approval `TRACEABILITY REQUIRED` | Desktop proof remains the historical condition |

## What this record does not invent

- Storage paths or project-folder layout
- SQLite or media schemas
- Media lifecycle implementation details
- Conflict algorithms
- Performance thresholds
- A silent rewrite of ADR-026

## Relationship to historical ADRs

| Historical ADR | Treatment in this record |
|---|---|
| ADR-026 | Preserved intact. Item 4 universal cloud-authority claim is superseded. Local-first media direction is preserved. |
| ADR-005 | Remains the current-product cloud-byte record. Local imports are not S3-first. This batch does not rewrite ADR-005. |
| ADR-025 / ADR-027 | Product-surface history preserved. This batch does not rewrite them. |
| ADR-029 / ADR-030 | Companion accepted records for project authority and collaboration leases. |

## Traceability

| ID / source | Use in this record |
|---|---|
| D23, D27, D47, D48, D50, D54 | `APPROVED` |
| 21 December managed media storage | Unnumbered `APPROVED` |
| 21 December storage quota | Policy `APPROVED`; exact plan quotas `DEFERRED` |
| D13, D14, D36, D44 | Selected or historically preserved direction; numbered approval remains `TRACEABILITY REQUIRED` |
| D49, D52 | `OWNER_DIRECTION_SELECTED` / `VALIDATE` |
| Blueprint §§3, 5.1–5.5, 5.6, 10, 15, 15.1 | Architectural expression |
| Stage 3 audit §§3.10, S3.4 | Current local-media and cloud-edit facts |
| Historical ADR-026 | Preserved original decision text |

**Owner acceptance recorded.** Acceptance does not complete technical validation or authorise implementation. This record does not change current runtime behaviour. Batch 2 is not authorised by this record.
