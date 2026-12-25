# Desktop host

Page status: `secondary-note`.

## Selected direction

D02: Electron remains the desktop host until native-engine and host parity are proven. Register status: underlying direction selected; numbered D02 unverified. The register says release of a Tauri host is not authorised by the register.

D03: Tauri 2 is the long-term host direction. Register status: underlying direction selected; numbered D03 unverified; timing remains evidence-dependent.

Source: SRC-REGISTER D02 and D03.

## Accepted ADR

ADR-032 is `ACCEPTED`. The register records that acceptance on 21 December 2026. The record says Electron remains the desktop host until parity is proven, and that Tauri host release is not authorised by the register. Acceptance does not complete Electron-to-Tauri parity validation and does not authorise Tauri migration.

The 21 December 2026 ingest recorded the ADR-032 file header as `PROPOSED`. That ingest hash is preserved in the source catalog. The current file header records `ACCEPTED`. A later documentation-closure pass corrected leftover present-tense acceptance wording. Acceptance does not authorise Tauri migration.

Source: SRC-REGISTER Batch 2 acceptance; SRC-ADR-032.

## Audit fact

`VERIFIED_IMPLEMENTATION` as of the Stage 3 audit: local render, index, and export run in Electron main via `@acp/media-local`.

Source: SRC-AUDIT section 3.10.

The integration instruction for this wiki also requires that Electron main process ownership of local filesystem operations be preserved. That instruction is an owner task constraint for the integration, not a new architecture decision.

Related: [current editing path](current-editing-path.md), [ADR records](../decisions/adr-records.md).
