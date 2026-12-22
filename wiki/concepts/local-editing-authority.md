# Local editing authority

Page status: `secondary-note`. This page points at decisions. It does not restate the full register.

## Target direction recorded by the register

- D13: PostgreSQL remains authoritative for cloud accounts, billing, and cloud metadata. Register status: underlying direction selected; numbered D13 unverified.
- D14: SQLite and filesystem become the eventual authoritative local editing store. Register status: underlying direction selected; numbered D14 unverified.
- D15: one live writer. SQLite and PostgreSQL must not both accept competing authoritative writes to the same project. Register status: later single-writer directions stand; numbered D15 unverified.
- D47 `APPROVED`: named authority states and one writable authority. Reconnection must not silently transfer authority. Migration must fail closed.
- D48 `APPROVED`: migration cutover sequence, including preservation of the original cloud project as a recoverable source.
- D49 `OWNER_DIRECTION_SELECTED` / `VALIDATE`: SQLite WAL and `synchronous=FULL`, staged operations, and outstanding crash, power-loss, and migration validation.
- D57 `APPROVED`: local editing remains independent of cloud authentication.
- D58 `APPROVED`: users can create, edit, save, and export projects without an account. Cloud-dependent features require authentication.

Source: SRC-REGISTER. Decision text remains in that file.

## What accepted ADRs say about implementation

ADR-029 and ADR-031 say they document later approved direction and do not claim that local project authority is implemented. ADR-029 records the Stage 3 fact that committed edits currently go through the command bus to PostgreSQL.

Sources: SRC-ADR-029, SRC-ADR-031, SRC-AUDIT section 3.10.

## Current-state evidence from the Stage 3 audit

`VERIFIED_IMPLEMENTATION` only as of the Stage 3 audit dated 21 December 2026, against HEAD `647b391e65b57ac5c3b93c6f2e873641c57e2f89`:

- Imported masters are `LOCAL_ONLY` graph assets. Device paths stay in Electron `userData` JSON.
- Local render, index, and export run in Electron main via `@acp/media-local`.
- Ordinary timeline mutation still goes to the API command bus.
- There is no SQLite project database and no portable local project package.

Source: SRC-AUDIT sections 3.10 and the Stage 3 verified paragraph.

Later untracked working-tree files exist. Later M1 verification exercised that JSON local-editing path and was accepted with qualifications. The owner retained that JSON path as the interim implementation. D14 SQLite remains the selected eventual local-authority direction. JSON retention is not approval of JSON as the permanent architecture, and no SQLite migration is authorised. The owner later authorised M2 specification/planning only. The owner later accepted the M2 specification as written. Open M2 decisions remain open. That acceptance is not implementation authorisation. The owner later authorised M3 specification/planning only, accepted the M3 specification, and authorised bounded M3 implementation including local MP4 export on the interim JSON path. See [working tree](../investigations/working-tree-local-editing.md) and SRC-REGISTER Section 11.

## Not authorised by the wiki

SQLite migration, cloud synchronisation, and collaboration are not authorised by the wiki or by the integration task that created it.

Related: [current editing path](../systems/current-editing-path.md), [desktop host](../systems/desktop-host.md).
