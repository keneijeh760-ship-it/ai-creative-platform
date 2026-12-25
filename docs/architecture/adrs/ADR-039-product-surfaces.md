# ADR-039: Product surfaces

**Record type:** Stage 5 Batch 2 ADR  
**Record status:** `ACCEPTED` — the product owner accepted this reviewed record, including its existing qualifications and outstanding validation requirements. Acceptance documents already-approved or later-selected owner direction. It is not a new owner decision. Acceptance does not complete technical validation, resolve `OWNER_DIRECTION_SELECTED`, `TRACEABILITY REQUIRED`, or `VALIDATE` items, or authorise implementation.  
**Intended to supersede:** historical ADR-025 claims that there is no separate Studio surface, that the Agent tab is the persistent AI surface, and that Adobe-style canvas compositing remains later.  
**Preserves:** historical ADR-025 in `docs/ARCHITECTURE_DECISIONS.md`. This record does not rewrite that text.  
**Authorisation:** Stage 5 Batch 2 ADR documentation only. This record is not implementation authorisation.  
**Date:** 21 December 2026

## Historical claims requiring supersession

ADR-025 records an editor-first hybrid surface after the owner rejected AI-Studio-as-home. It states that the Agent tab is the persistent AI surface, that brief, directions, and generate live under Tools, and that there is no separate Studio modal. It also states that Adobe-style canvas compositing remains later.

ADR-027 later superseded the CapCut-like chrome while affirming editor-first. ADR-025 remains historical evidence of the 4 December 2026 owner choice. Several of its remaining surface claims conflict with later owner direction.

## Registered owner direction

- D39: AI generation and professional editing are equally important product pillars. Keep the existing generation stack. Add AI Studio. Underlying direction selected. Original numbered D39 approval remains `TRACEABILITY REQUIRED`.
- D62 `APPROVED`: before stable public release, Project Management, Media, Cut, Edit, Fusion, Color, Fairlight, Deliver, and AI Studio must have meaningful, tested end-to-end workflows. Private alpha and beta may contain unfinished capabilities if those limitations are clearly identified.
- D56 `APPROVED` / `VALIDATE`: Fusion is first-class composite project work. Advanced node graphs, tracking, and keying remain deferred. Schema, units, and serialization remain to be specified.
- D25 numbered approval remains `TRACEABILITY REQUIRED`. The register records later D56 as current Fusion scope authority.
- D38 numbered approval remains `TRACEABILITY REQUIRED`. Later D62 is current release-gate authority.

## What remains valid from ADR-025

- The in-app editor remains a primary product surface.
- Foundation services from the earlier control plane remain. The later transition is not a rewrite of NestJS, Temporal, credits, or labelled mock generation.
- CapCut and Adobe remain possible interchange targets rather than required host applications.
- Export-package work remains later than basic local edit and export in the historical sequence. This record does not invent interchange formats.

## Successor direction recorded by this accepted record

- Editing and AI generation are equal pillars.
- D39 underlying direction is to add AI Studio; numbered D39 approval remains `TRACEABILITY REQUIRED`. Blueprint §8.9 describes AI Studio as brief, directions, generation, provenance, and cost confirmation. That workflow list is blueprint expression. AI Studio does not replace timeline craft.
- The Edit agent dock may remain on Edit. That docking does not remove the separate AI Studio surface.
- Project Management is a separate surface.
- D25 substance describes Fusion as a distinct compositing workspace; numbered D25 approval remains `TRACEABILITY REQUIRED`. Later D56 `APPROVED` / `VALIDATE` is current Fusion composite authority. Schema, units, and serialization remain unspecified. This record does not invent Fusion schema.
- Historical “no separate Studio modal” and “Agent tab is the persistent AI surface” claims are superseded by this accepted record. Historical ADR-025 text remains intact.

## Blueprint elaboration, not extra owner requirements

Blueprint §§8.8 and 8.9 describe Project Management and AI Studio workflows. Those passages are architectural expression of D39, D58, and D62. They do not invent screen layouts or authorise UI implementation.

## Stage 3 current-state evidence

There is no dedicated AI Studio screen. Brief, generation, and edit-agent tools live in the editor agent dock. Project Management currently lists, creates, and archives against the cloud API. Fusion is missing. These are implementation findings, not missing owner direction.

## Unresolved or requiring validation

- AI Studio surface specification and acceptance tests.
- D56 schema, units, and serialization.
- Original numbered D39, D25, and D38 approval remains `TRACEABILITY REQUIRED`.
- D62 acceptance tests remain outstanding. Current product does not meet the stable-release gates.

## Traceability

| Source | Use |
|---|---|
| Register D39 | Underlying direction selected; numbered approval `TRACEABILITY REQUIRED` |
| Register D62 | `APPROVED` |
| Register D56 | `APPROVED` / `VALIDATE` |
| Register D25, D38 | Numbered approval `TRACEABILITY REQUIRED`; later D56 and D62 stand |
| Blueprint §§8.4, 8.8–8.10 | Architectural expression |
| Stage 3 audit §§S3.2, S3.5 | Missing AI Studio and Fusion; editor-docked generation tools |
| Historical ADR-025 | Preserved 4 December 2026 surface record |
| Historical ADR-027 | Later Resolve-like chrome; separately addressed by accepted ADR-040 |
| Accepted ADR-028 | Historical ADR text remains historical unless superseded |

This accepted record does not authorise workspace or AI Studio implementation.
