# ADR record status

Page status: `secondary-note`.

This page records documentary status from the Owner Decision Register and the ADR files. It is not architecture authority.

## Accepted records

These files record `ACCEPTED`. Acceptance does not complete technical validation or authorise implementation.

| Record | Source | Note from the record header |
|---|---|---|
| ADR-028 Decision governance | SRC-ADR-028 | Formalises D46. |
| ADR-029 Project authority | SRC-ADR-029 | Supersedes the all-state claim in historical ADR-004. Does not claim local authority is implemented. |
| ADR-030 Editing authority and collaboration leases | SRC-ADR-030 | Supersedes the universal ordinary-edit lease rule in historical ADR-015. |
| ADR-031 Local media and project authority | SRC-ADR-031 | Supersedes the universal cloud Project Graph and command-bus authority claim in historical ADR-026 item 4. |
| ADR-032 Desktop host and client | SRC-ADR-032 | Qualifies historical ADR-007. Outstanding validation remains. |
| ADR-033 Contracts and canonical domain package | SRC-ADR-033 | Qualifies historical ADR-008. Outstanding validation remains. |
| ADR-034 Identity and local-only launch | SRC-ADR-034 | Qualifies historical ADR-009. Outstanding validation remains. |
| ADR-035 Project ownership qualification | SRC-ADR-035 | Qualifies historical ADR-010. Local-only identity remains unspecified. |
| ADR-036 Permissions and local editing | SRC-ADR-036 | Qualifies historical ADR-011. Outstanding validation remains. |
| ADR-037 Project graph qualification | SRC-ADR-037 | Qualifies historical ADR-012. Outstanding validation remains. |
| ADR-038 Command catalogue and local or cloud adapters | SRC-ADR-038 | Qualifies historical ADR-013. Outstanding validation remains. |
| ADR-039 Product surfaces | SRC-ADR-039 | Supersedes named historical ADR-025 claims. Outstanding implementation remains. |
| ADR-040 Workspaces, engine, and branding | SRC-ADR-040 | Supersedes named historical ADR-027 claims. Outstanding validation remains. |

`OWNER_APPROVED` documentary status for ADR-032 through ADR-040: the register records that the product owner accepted those records on 21 December 2026, including their existing qualifications and outstanding validation requirements. Acceptance does not complete technical validation, does not change any `OWNER_DIRECTION_SELECTED`, `TRACEABILITY REQUIRED`, or `VALIDATE` status, and does not authorise implementation.

Sources: SRC-REGISTER Stage 5 Batch 2 acceptance table; SRC-ADR-INDEX Batch 2 section.

## Historical proposed headers

The 21 December 2026 wiki ingest recorded ADR-032 through ADR-040 file headers as `PROPOSED`. That ingest hash is preserved in [the source catalog](../sources/catalog.md). On 21 December 2026 the owner authorised alignment of those status headers to the already-recorded `ACCEPTED` register status. The current file headers now record `ACCEPTED`.

A later authorised documentation-closure pass corrected demonstrably stale present-tense acceptance wording in ADR-032 through ADR-040, including `Pending owner review.` and leftover proposed-record phrases. Qualifications, validation requirements, and the distinction between accepted status and implementation authorisation remain. The register and ADR index remain the controlling status records.

## Historical index

`docs/ARCHITECTURE_DECISIONS.md` remains the historical ADR log. Its current header says a historical ADR marked Accepted records current-product history and is not, by itself, approval of the current target architecture.

Source: SRC-ADR-INDEX. The file was modified and unstaged at ingest. The wiki did not edit it.

Related: [document authority](../concepts/document-authority.md).
