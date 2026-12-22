# Current editing path

Page status: `secondary-note`.

## Stage 3 audit facts

`VERIFIED_IMPLEMENTATION` as recorded by the Stage 3 audit on 21 December 2026, repository HEAD `647b391e65b57ac5c3b93c6f2e873641c57e2f89`:

- Committed edits go through the command bus to PostgreSQL.
- Ordinary timeline mutation goes to the API command bus.
- `ProjectScreen.tsx` cannot edit without a held cloud lease.
- Local render, index, and export run in Electron main through `@acp/media-local`.
- No SQLite project database exists.

Source: SRC-AUDIT Stage 3 verified paragraphs and section 3.10. SRC-ADR-029 repeats the command-bus fact and says the ADR does not claim local authority is implemented.

## Register implementation notes

The register records implementation status beside each decision and says those statuses are preliminary findings, not a complete implementation audit. Examples recorded there include D58 implementation absent, with signed-out users seeing `AuthScreen` only, and D47 implementation absent.

Source: SRC-REGISTER, including the implementation-status limitation and the D47 and D58 entries.

## Later working tree

`UNVERIFIED` at wiki ingest: the working tree contained modified and untracked local-editing files that the Stage 3 audit, written against the same HEAD, does not describe as the current product. Later M1 verification is recorded separately below and in SRC-REGISTER Section 11.

See [working tree](../investigations/working-tree-local-editing.md). Accepted Stage 4 planning inventory: [`STAGE_4_REPOSITORY_INVENTORY.md`](../../docs/architecture/STAGE_4_REPOSITORY_INVENTORY.md). That inventory does not itself mark working-tree behaviour as runtime-verified. Later M1 verification applied to the current working tree and was accepted with qualifications. Those results and limitations are recorded in SRC-REGISTER Section 11. The JSON path is retained only as the interim implementation. Later M2 specification acceptance does not change this current-state page into an implementation record. Later bounded M3 implementation adds local MP4 export and rename on the interim JSON path. Cloud Deliver remains separate.

Related: [local editing authority](../concepts/local-editing-authority.md).
