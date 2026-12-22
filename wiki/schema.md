# Wiki schema

This wiki is a secondary knowledge layer for `ai-creative-platform`. It accumulates source-backed understanding. It does not approve architecture, authorise implementation, or override owner decisions.

Pattern source: [Karpathy llm-wiki.md](sources/karpathy-llm-wiki.md), preserved verbatim. This schema is the project adaptation.

## Authority

1. Owner instructions for the current task.
2. [`docs/architecture/OWNER_DECISION_REGISTER.md`](../docs/architecture/OWNER_DECISION_REGISTER.md) for owner decision status and target direction.
3. Accepted ADRs and the reconciled blueprint, only within the roles those documents claim.
4. Stage 3 audit, for inspected current-state evidence as of that audit.
5. This wiki, for navigation and accumulated notes.

If a wiki page disagrees with the register, the register wins. Correct the wiki. Do not edit the register to match the wiki.

The register header records Checkpoint B as accepted, with the qualifications in register Section 11. Stage 2 is accepted as architectural direction, subject to the Stage 2 qualifications in register Section 11. Stage 4 planning is authorized and completed. The Stage 4 planning package is accepted by the owner, subject to the Stage 4 qualifications in register Section 11. M1 verification is accepted and completed with qualifications. The existing JSON local-editing path is retained as the interim implementation. M2 specification/planning is authorized and completed. The M2 specification is accepted as written. Open M2 decisions remain open. M3 specification/planning is authorized and completed. The M3 specification is accepted as written. M3 implementation is authorized and completed for the bounded accepted scope recorded in the register. This wiki records those headers. M1 acceptance and interim JSON retention did not authorise M2. M2 specification acceptance did not authorise M3. M3 implementation authorisation does not authorise M4, Stage 5 implementation, SQLite migration, or application-code changes.

M2 implementation is not authorized. Bounded M3 implementation is authorized and completed per the register. M4 and Stage 5 implementation are not authorized. See the [wiki index](index.md).

Historical `Accepted` ADRs record current-product history. They are not, by themselves, approval of the target architecture.

## Layers

| Layer | Location | Rule |
|---|---|---|
| Raw sources | Original repository documents, plus preserved external copies under `wiki/sources/` | Immutable. The wiki reads them and does not rewrite them. |
| Wiki | `wiki/concepts/`, `wiki/decisions/`, `wiki/systems/`, `wiki/investigations/` | LLM-maintained summaries with citations. |
| Schema | this file | Governs ingest, query, and lint. |
| Index | [`index.md`](index.md) | Catalog. Read this first when answering a question. |
| Log | [`log.md`](log.md) | Append-only chronology. |

Repository architecture documents stay in `docs/`. The wiki stores provenance records, not duplicate copies of those documents.

## Status labels

Every factual claim on a wiki page must carry one status and at least one source.

| Status | Meaning |
|---|---|
| `OWNER_APPROVED` | The controlling source records owner approval. Quote or cite the source label. |
| `OWNER_DIRECTION_SELECTED` | The register records selected direction. This is not the same as numbered `APPROVED` where the register says otherwise. |
| `PROPOSED` | A proposal exists and the controlling source does not record owner approval. |
| `REJECTED` | The controlling source records an owner rejection. Absence of approval is not rejection. |
| `DEFERRED` | Postponed. Deferral is not rejection. |
| `HISTORICAL` | A past record kept for traceability. Not current authority. |
| `VERIFIED_IMPLEMENTATION` | A current-state fact established by cited inspection evidence. Name the inspection and its date. |
| `UNVERIFIED` | An assumption, a stale status note, or a working-tree observation that this wiki has not re-verified. |
| `OPEN_QUESTION` | A question the sources leave unresolved. |

A sentence that appears only on a wiki page is not verified.

`VALIDATE` means technical evidence is still required. It does not mean the owner direction is unapproved.

## Page contract

Each wiki page other than the preserved raw source includes:

- Status of the page itself: `secondary-note`.
- Sources, with path and SHA-256 from [`sources/catalog.md`](sources/catalog.md) when the source is catalogued.
- Links to related pages.
- No secrets, credentials, private keys, or personal data.

## Ingest

1. Select a source deliberately. Do not ingest the whole Git history, `.env` files, or credential stores.
2. Hash the source. If a catalogued hash changed, treat the source as new evidence and re-read it. Do not silently rewrite the old provenance record; append the new hash and date in the catalog and log.
3. Read the source. Do not modify it.
4. Update affected concept, decision, system, and investigation pages. Flag contradictions instead of flattening them.
5. Update [`index.md`](index.md).
6. Append to [`log.md`](log.md) using `## [YYYY-MM-DD] ingest | Title`.

## Query

1. Read [`index.md`](index.md).
2. Open the linked wiki pages.
3. Open the cited raw sources before treating a claim as current.
4. Answer with citations and status labels.
5. If the answer is durable, file it as a wiki page and log `## [YYYY-MM-DD] query | Title`.

## Lint

Periodically check:

- Claims without a source or status.
- Wiki claims that contradict the register, an accepted ADR, or a newer source hash.
- Pages missing from the index, or index entries whose files are missing.
- Broken relative links.
- `VERIFIED_IMPLEMENTATION` claims whose cited inspection is older than later working-tree changes and has not been rechecked.
- Accidental copies of architecture documents.
- Secrets.

Log the pass as `## [YYYY-MM-DD] lint | Title`.

## Out of scope for this wiki

This wiki does not authorise SQLite migration, cloud sync, collaboration, AI-generation redesign, export redesign, staging, committing, or pushing.
