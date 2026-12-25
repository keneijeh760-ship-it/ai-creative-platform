# ADR-040: Workspaces, engine, and branding

**Record type:** Stage 5 Batch 2 ADR  
**Record status:** `ACCEPTED` — the product owner accepted this reviewed record, including its existing qualifications and outstanding validation requirements. Acceptance documents already-approved or later-selected owner direction. It is not a new owner decision. Acceptance does not complete technical validation, resolve `OWNER_DIRECTION_SELECTED`, `TRACEABILITY REQUIRED`, or `VALIDATE` items, or authorise implementation.  
**Intended to supersede:** historical ADR-027 non-goals that forbid a Rust rewrite and defer Color, Fusion, and Fairlight, and the first-slice limitation to Media, Edit, and Deliver.  
**Preserves:** historical ADR-027 in `docs/ARCHITECTURE_DECISIONS.md`. This record does not rewrite that text.  
**Authorisation:** Stage 5 Batch 2 ADR documentation only. This record is not implementation authorisation.  
**Date:** 21 December 2026

## Historical claims requiring supersession

ADR-027 records the owner switch to a Resolve-like desktop shell: Media, Edit, and Deliver pages, dual viewers, a media pool, a multi-track timeline, a clip inspector, and a docked agent. It preserves original branding, forbids Blackmagic assets, and keeps GPL layout references study-only.

Its non-goals include rewriting in Qt/Rust. Its body states that Color, Fusion, and Fairlight pages stay later. Those claims conflict with later owner direction. The register records that the ADR-027 non-goal “rewriting in Qt/Rust” is historical and does not override later Rust direction.

## Registered owner direction

- D04: proprietary Rust-native media engine. Rust owns playback clocks, seeking, scheduling, and A/V sync. A CLI-only prototype is not a native engine. Underlying direction selected. Original numbered D04 approval remains `TRACEABILITY REQUIRED`.
- D05: FFmpeg remains the codec foundation. Libraries are required for actual native decode. Register status: underlying direction selected, subject to licensing review. Numbered D05 approval remains `TRACEABILITY REQUIRED`. Later D22 and D30 qualify export and licensing.
- D08 `OWNER_DIRECTION_SELECTED` / `VALIDATE`: prefer a separate Rust engine process.
- D22 `OWNER_DIRECTION_SELECTED` / `VALIDATE`: Rust owns composition evaluation. FFmpeg CLI may encode only if it passes shared rendering-conformance tests.
- D30 `OWNER_DIRECTION_SELECTED` / `VALIDATE`: FFmpeg licensing and patent clearance is a release gate.
- D40: original product branding; do not copy proprietary UI, code, or assets. Underlying direction selected. Original numbered D40 approval remains `TRACEABILITY REQUIRED`. ADR-027 is historical branding evidence.
- D56 `APPROVED` / `VALIDATE`: first-class Fusion composites.
- D62 `APPROVED`: seven workspaces plus Project Management and AI Studio must have meaningful tested workflows before stable public release.
- D38 numbered approval remains `TRACEABILITY REQUIRED`. Later D62 is current release-gate authority.

Accepted ADR-039 addresses separate AI Studio and Project Management surfaces. Accepted ADR-031 preserves local-first media. This record does not reopen those topics.

## What remains valid from ADR-027

- Original icons and product name.
- No Blackmagic assets, icons, or trademarks.
- No pixel-perfect proprietary clone.
- GPL layout references remain study-only and are not vendored into product code.
- The command catalogue remains. This record does not authorise replacing command governance.
- Local masters are not uploaded by default.
- Resolve-like professional chrome remains historical product direction, subject to original branding.

## Successor direction recorded by this accepted record

- A proprietary Rust media engine is the later native-engine direction. The historical “no Rust rewrite” non-goal is superseded by this accepted record. Historical ADR-027 text remains intact.
- Qt is not selected by later owner direction. This record does not introduce Qt.
- Color, Fusion, and Fairlight are required professional workspaces before stable public release, together with Media, Cut, Edit, and Deliver.
- The historical first slice limited to Media, Edit, and Deliver remains historical evidence. It is not the stable-release target.
- Cut remains a required workspace even though ADR-027’s first slice did not name it.

## Blueprint elaboration, not extra owner requirements

Blueprint §§6 and 8 describe engine roles and workspace workflows. Those passages are architectural expression. They do not invent performance thresholds, engine APIs, or workspace layouts as new owner decisions.

## Stage 3 current-state evidence

- Current media path is TypeScript FFmpeg CLI, not a Rust native engine.
- Color page exists and is partial. Lift/Gamma/Gain currently write brightness, contrast, and saturation.
- Cut, Fusion, and Fairlight are missing or disabled.
- Media, Edit, and Deliver are enabled and incomplete relative to the later target.
- No Tauri, wgpu, or GStreamer product tree was found.

## Unresolved or requiring validation

- Native-engine prototype under D04 and D05.
- D08 process-model validation.
- D22 CLI-encode conformance.
- D30 licensing and patent clearance.
- D56 Fusion schema, units, and serialization.
- D62 workspace acceptance tests.
- Original numbered D04, D05, D38, and D40 approval remains `TRACEABILITY REQUIRED`.

## Traceability

| Source | Use |
|---|---|
| Register D04, D05, D38, D40 | Selected or later-standing direction; numbered approval `TRACEABILITY REQUIRED` |
| Register D08, D22, D30 | `OWNER_DIRECTION_SELECTED` / `VALIDATE` |
| Register D56 | `APPROVED` / `VALIDATE` |
| Register D62 | `APPROVED` |
| Blueprint §§6, 8, 12.2, 15 | Architectural expression |
| Stage 3 audit §§S3.2, S3.5 | Current workspace and CLI-engine evidence |
| Historical ADR-027 | Preserved Resolve-like shell and branding record |
| Accepted ADR-039 | Companion surface record for AI Studio and Project Management |
| Accepted ADR-031 | Local-first media preserved |

This accepted record does not authorise engine, workspace, or branding implementation.
