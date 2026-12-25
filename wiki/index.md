# Wiki index

Secondary knowledge catalog for `ai-creative-platform`. Read [schema](schema.md) before using any page as evidence. The [Owner Decision Register](../docs/architecture/OWNER_DECISION_REGISTER.md) remains authoritative for decision status.

## Schema, index, log

| Page | Summary |
|---|---|
| [schema.md](schema.md) | Authority, status labels, ingest, query, and lint. |
| [index.md](index.md) | This catalog. |
| [log.md](log.md) | Append-only ingest, query, and lint history. |

## Sources

| Page | Summary |
|---|---|
| [sources/catalog.md](sources/catalog.md) | Paths, SHA-256 hashes, and roles for ingested sources. |
| [sources/karpathy-llm-wiki.md](sources/karpathy-llm-wiki.md) | Preserved original llm-wiki pattern. |

## Concepts

| Page | Summary |
|---|---|
| [concepts/document-authority.md](concepts/document-authority.md) | Which documents control decisions, and what this wiki cannot override. |
| [concepts/local-editing-authority.md](concepts/local-editing-authority.md) | Local versus cloud authority, with register and audit citations. |

## Decisions

| Page | Summary |
|---|---|
| [decisions/status-index.md](decisions/status-index.md) | Register status groups: approved, selected, deferred, rejected, unverified identifiers. |
| [decisions/adr-records.md](decisions/adr-records.md) | Accepted ADR-028 through ADR-040, with remaining validation and implementation limits. |

## Systems

| Page | Summary |
|---|---|
| [systems/current-editing-path.md](systems/current-editing-path.md) | Stage 3 editing path, kept separate from later working-tree files. M1 working-tree verification is recorded with qualifications. |
| [systems/desktop-host.md](systems/desktop-host.md) | Electron host direction and accepted ADR-032, with outstanding parity validation. |

## Investigations

| Page | Summary |
|---|---|
| [investigations/working-tree-local-editing.md](investigations/working-tree-local-editing.md) | Working-tree local-editing files, later M1 verification with qualifications, and interim JSON retention. |
| [investigations/open-questions.md](investigations/open-questions.md) | Checkpoint B and Stage 2 accepted; Stage 4 planning package accepted; M1 accepted with qualifications; JSON retained as interim implementation; M2 specification accepted as written; M3 specification accepted and bounded implementation completed; M2 implementation, M4, and Stage 5 remain unauthorized; ADR validation, specification gaps, and unresolved parameters remain open. |

## Stage 4 planning artifacts

The owner accepted these documents as the approved basis for subsequent engineering planning. They are not decision authority over the register. Later M1 verification and interim JSON retention are recorded in the register. Later M2 planning authorisation is also recorded in the register. These planning documents do not authorise implementation. The M2 specification is accepted as written. Open M2 decisions remain open. The M3 specification is accepted as written. Bounded M3 implementation is recorded in the register.

| Document | Summary |
|---|---|
| [STAGE_4_REPOSITORY_INVENTORY.md](../docs/architecture/STAGE_4_REPOSITORY_INVENTORY.md) | Accepted Stage 4 working-tree implementation inventory. Stage 4 pass was source-inspected. Later M1 runtime evidence is recorded in the register. |
| [STAGE_4_GAP_AND_VALIDATION.md](../docs/architecture/STAGE_4_GAP_AND_VALIDATION.md) | Accepted Stage 4 architecture-to-code reconciliation and outstanding validation register. |
| [STAGE_4_IMPLEMENTATION_ROADMAP.md](../docs/architecture/STAGE_4_IMPLEMENTATION_ROADMAP.md) | Accepted Stage 4 dependency-ordered milestone proposals. M1 was later accepted with qualifications. M2 specification was later accepted as written. |
| [M2_LOCAL_AUTHORITY_IDENTITY_DOMAIN_SPEC.md](../docs/architecture/M2_LOCAL_AUTHORITY_IDENTITY_DOMAIN_SPEC.md) | Accepted M2 specification. Open M2 decisions remain open. Not implementation authorisation. |
| [M3_LOCAL_PROJECT_MANAGEMENT_EXPORT_SPEC.md](../docs/architecture/M3_LOCAL_PROJECT_MANAGEMENT_EXPORT_SPEC.md) | Accepted M3 specification. Bounded M3 implementation authorised and completed per register Section 11. |
