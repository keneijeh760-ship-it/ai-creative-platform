# Owner Decision Register

**Repository:** `ai-creative-platform`  
**Branch:** `architecture/transition-dec-2026`  
**HEAD at creation:** `647b391e65b57ac5c3b93c6f2e873641c57e2f89`  
**Document status:** Checkpoint B accepted. Authoritative record of approved target direction, with the qualifications recorded in Section 11. Stage 4 planning is authorized and completed. The Stage 4 planning package is accepted by the owner. M1 verification is accepted and completed with qualifications. The existing JSON local-editing path is retained as the interim implementation. M2 specification/planning is authorized. The M2 specification is accepted as written. M3 specification/planning is authorized. The M3 specification is accepted as written. M3 implementation is authorized and completed for the bounded accepted scope, subject to the verification results in Section 11. M4 specification/planning is authorized. The M4 specification is accepted as written.  
**This register does not authorise unbounded runtime implementation.** Stage 2 is accepted as architectural direction, subject to the qualifications in Section 11. Stage 4 planning acceptance did not authorise M1 verification. Later separate owner authorisation allowed M1 verification execution. M1 acceptance and interim JSON retention did not authorise M2. Later separate owner authorisation allowed M2 specification/planning only. Later owner acceptance of the M2 specification as written did not authorise M3. Later separate owner authorisation allowed M3 specification/planning only. Later owner acceptance of the M3 specification and separate M3 implementation authorisation allowed only the bounded M3 work recorded in Section 11. Later separate owner authorisation allowed M4 specification/planning only. Later owner acceptance of the M4 specification as written does not authorise M4 implementation, Stage 5 implementation, SQLite migration, further migrations, interchange export, delete/archive/duplicate/package, or unrelated application-code changes.

> **Implementation-status limitation.** Implementation statuses are preliminary findings from the cited review evidence. The Stage 3 source-level audit later completed against HEAD `647b391e65b57ac5c3b93c6f2e873641c57e2f89`. That audit completion is current-state inspection evidence. It is not itself Checkpoint B acceptance, Stage 2 acceptance, or implementation authorisation, and it is not a complete verification of later dirty or untracked working-tree changes. Billing, deletion, credit, quota, and generation-reconciliation behaviour still require further source-level verification where the Stage 3 audit left them unverified. Existing implementation findings in this register remain in force and are not weakened by this notice.

---

## 1. Purpose and authority

This register is the Stage 1 record of owner architecture direction for the December 2026 transition.

It exists to:

- Record owner-selected target direction separately from repository labels.
- Preserve original numbered approval separately from later supporting direction.
- Keep technical validation, implementation status, and deferred commercial parameters distinct from owner approval.
- Give later documentation work one place to audit each decision.

Authority rules:

1. Owner-supplied decision wording is the source of target direction.
2. Blueprint, amendment, audit, ADR, PRD, and roadmap text are evidence. They are not automatic approval.
3. An assistant-assigned identifier is not original numbered owner approval.
4. A later numbered owner decision can support or supersede a topic. It does not prove that an earlier assistant-assigned identifier was originally approved.
5. A historical ADR marked `Accepted` records current-product history. It is not, by itself, approval of the current target architecture.
6. Missing implementation is not missing approval.
7. `VALIDATE` means technical evidence is still required. It does not mean the owner decision is unapproved.
8. Deferred commercial economics remain deferred.

This file was created under explicit Stage 1 authorisation. The owner accepted this register at Checkpoint B, with the qualifications recorded in Section 11. The owner later accepted the Stage 2 blueprint as architectural direction, subject to the Stage 2 qualifications in Section 11. The owner later authorised and completed Stage 4 planning, and accepted the Stage 4 planning package, subject to the Stage 4 qualifications in Section 11. Those planning acceptances did not authorise M1 verification or implementation. The owner later authorised M1 verification execution, accepted M1 as completed with qualifications, and retained the existing JSON local-editing path as the interim implementation. That later acceptance did not authorise M2, Stage 5, SQLite migration, or application-code changes. The owner later authorised M2 specification/planning only. The owner later accepted the M2 specification as written. That specification acceptance did not authorise implementation. The owner later authorised M3 specification/planning only. The owner later accepted the M3 specification as written and separately authorised bounded M3 implementation. That M3 implementation authorisation does not authorise M4 implementation, Stage 5, or SQLite. The owner later authorised M4 specification/planning only. The owner later accepted the M4 specification as written. That M4 specification acceptance does not authorise M4 implementation, Stage 5, or SQLite.

---

## 2. Document hierarchy and precedence

After owner approval of this register, documentation precedence is:

1. This owner decision register, for target direction and decision status.
2. Canonical target architecture, currently `TARGET_ARCHITECTURE_BLUEPRINT.md`, after Stage 2 reconciliation.
3. ADR index and qualified or superseding ADRs, after authorised ADR work.
4. `ARCHITECTURE_TRANSITION_AUDIT.md`, for verified current implementation facts.
5. Historical specs, PRD, research, plans, and status documents.

Current repository documents after later authorised documentation stages:

| Document | Current role | Remaining lag or limitation |
|---|---|---|
| `docs/architecture/TARGET_ARCHITECTURE_BLUEPRINT.md` | Accepted Stage 2 architectural direction, subject to outstanding validation and specification gaps. | Cannot override this register. Acceptance does not authorise implementation. |
| `docs/architecture/ARCHITECTURE_PHASE_A_AMENDMENT.md` | Historical Phase A proposal evidence | Body labels remain historical. A Stage 2 status notice says those labels are not current authority. |
| `docs/architecture/ARCHITECTURE_TRANSITION_AUDIT.md` | Stage 3 source-level current-state audit | Historical sections 1–11 retain earlier outstanding-decision wording. Stage 3 findings control current-state facts. Later dirty working-tree local-editing files were not Stage 3 verified. |
| `docs/architecture/STAGE_4_REPOSITORY_INVENTORY.md` | Accepted Stage 4 planning inventory | Source-inspected planning evidence from the Stage 4 pass. Later M1 verification is recorded in Section 11. Not implementation authorisation. |
| `docs/architecture/STAGE_4_GAP_AND_VALIDATION.md` | Accepted Stage 4 gap and validation register | Planning reconciliation. Does not resolve `VALIDATE`, `TRACEABILITY REQUIRED`, or deferred items. |
| `docs/architecture/STAGE_4_IMPLEMENTATION_ROADMAP.md` | Accepted Stage 4 planning roadmap | Approved basis for subsequent engineering planning. Later milestones still require separate owner authorisation. |
| `docs/architecture/M2_LOCAL_AUTHORITY_IDENTITY_DOMAIN_SPEC.md` | Accepted M2 specification | Accepted as written. Open M2 decisions remain open. Not implementation authorisation. |
| `docs/architecture/M3_LOCAL_PROJECT_MANAGEMENT_EXPORT_SPEC.md` | Accepted M3 specification | Accepted as written with owner-selected implementation choices recorded in Section 11. Not authorisation for M4 implementation or SQLite. |
| `docs/architecture/M4_D07_BASELINE_HARNESS_SPEC.md` | Accepted M4 specification | Accepted as written. Open M4 decisions remain open. Not implementation authorisation. |
| `docs/ARCHITECTURE_DECISIONS.md` | Historical ADR log plus accepted Stage 5 records | Historical ADR-001 through ADR-027 remain preserved. Several historical `Accepted` ADRs still describe current-product Postgres/Electron/lease authority. |

If the audit and blueprint disagree on current behaviour, the audit wins. If any document disagrees with this register on target direction, this register wins.

Stage 2 documentation was later authorised and produced. The owner later accepted that Stage 2 text as architectural direction, subject to outstanding validation and specification gaps. Stage 3 source-level audit was later authorised and completed. Stage 3 completion is evidence of current-state inspection. It is not itself Stage 2 acceptance and it is not implementation authorisation. Stage 4 planning was later authorised and completed. The owner later accepted the Stage 4 planning package as the approved basis for subsequent engineering planning, subject to the Stage 4 qualifications in Section 11. The owner later authorised M1 verification execution. M1 verification is accepted and completed with qualifications. The existing JSON local-editing path is retained as the interim implementation, not as the permanent architecture. The owner later authorised M2 specification/planning only. The owner later accepted the M2 specification as written. Open M2 decisions remain open. The owner later authorised M3 specification/planning only. The owner later accepted the M3 specification as written and authorised bounded M3 implementation. Open M1 qualifications and open M2 decisions remain open. The owner later authorised M4 specification/planning only. The owner later accepted the M4 specification as written. Open M4 decisions remain open. M4 implementation, Stage 5 implementation, SQLite migration, and further migrations remain unauthorised.

---

## 3. Decision-status definitions

These labels are independent. A decision may carry more than one.

| Label | Meaning |
|---|---|
| `OWNER_DIRECTION_SELECTED` | The owner explicitly selected the direction. The owner is not asked to select it again. |
| `APPROVED` | The owner approved the direction. Implementation is not automatically authorised. |
| `VALIDATE` | Direction is selected; prototype, benchmark, legal review, or technical verification remains outstanding. |
| `PROPOSAL` | A suggestion exists and has not been approved by the owner. |
| `DEFERRED` | The owner, or a preserved historical owner/ADR record, postponed the item. Deferral is not rejection. |
| `TRACEABILITY REQUIRED` | Original numbered wording or approval cannot be established from owner evidence. |
| `PARTIALLY APPROVED` | Part of the decision is selected; named remainder stays deferred or unspecified. |
| `COMMERCIAL ECONOMICS DEFERRED` | Prices, allowances, quotas, or commercial terms are postponed pending modelling. |
| `UNRESOLVED` | A genuine owner choice remains outstanding. |
| Historical ADR `Accepted` | Current-product historical status only. |

Implementation labels used in this register:

| Label | Meaning |
|---|---|
| Implemented | Present in current product code for the current architecture. |
| Partial | Some required behaviour exists; target behaviour is incomplete or contrary. |
| Absent | Target behaviour is not present. |
| Not started | Target component does not exist. |
| Unverified | Not established by this Stage 1 source review. |

---

## 4. Traceability rules

1. Record original owner direction where owner wording exists.
2. Record original numbered approval only where the owner approved that numbered identifier.
3. If original numbered approval cannot be established, mark `TRACEABILITY REQUIRED`.
4. Record later supporting or superseding owner direction separately.
5. Do not treat Final Architecture Review `R1`–`R6` as original `D01`–`D06` approvals. Those review IDs were assistant-assigned and used a different numbering set.
6. Do not treat later numbered owner decisions as retroactive proof of earlier assistant-assigned identifiers.
7. Preserve D43 and D44 historical status. Do not invent a new numbered owner decision for them.
8. Distinguish direct owner evidence from later supporting evidence and from document labels.
9. Keep owner decision status, historical traceability status, technical validation status, and implementation status in separate fields.
10. Do not invent numerical thresholds, prices, quotas, or benchmark results.

---

## 5. Original numbered decision traceability

### 5.1 How identifiers were assigned

| Identifier set | Who assigned it | Owner numbered approval |
|---|---|---|
| Final Architecture Review `R1`–`R38` | Assistant review register | No. Review IDs were not later adopted as owner-numbered approvals. |
| Early Checkpoint 2 blueprint `D` set | Assistant continuation | No. Those early IDs do not match later blueprint IDs. |
| Blueprint `D01`–`D45` | Assistant-authored `TARGET_ARCHITECTURE_BLUEPRINT.md` §15 | Not as a numbered set. Later owner registers began at selected IDs and omitted many of these numbers. |
| Amendment `D46`–`D62` | Assistant-authored `ARCHITECTURE_PHASE_A_AMENDMENT.md` | Later numbered owner register selected D46–D62 substance. Original amendment labels remain `PROPOSAL` / `VALIDATE` / `OWNER_PENDING`. |
| Later numbered owner register | Owner prompts on 21 December 2026 | Explicit for D07, D08, D09, D22, D23, D24, D27–D33, D35, D46–D62. |

The first numbered owner reconciliation list included D07, D08, D09, D22, D23, D24, D26, D27, D28, D29, D30, D31, D32, D33, D35, D46–D62. That list said the owner had selected the directions discussed for those decisions and that some remained subject to technical validation. It did not restate each decision’s full text.

The later complete numbered owner register restated D07, D08, D09, D22, D23, D24, D27, D28, D29, D30, D31, D32, D33, D35, and D46–D62. It omitted D26 and did not include D01–D06, D10–D21, D25, D34, or D36–D45.

In this owner register, later numbered owner decision **D07 means performance benchmarking**. The older assistant-authored blueprint used D07 for wgpu. That identifier collision is historical. wgpu belongs under later numbered owner decision **D31**, hardware decoding and GPU. No owner decision adopts wgpu unconditionally. Stage 2 later reconciled current-status references so that D07 means performance benchmarking. Historical blueprint, audit, and review references to the older assistant-assigned D07 remain historical evidence and are not silently rewritten.

### 5.2 D01–D06

D01–D06 are assistant-assigned blueprint identifiers. Their underlying directions were later selected by unnumbered owner wording. Original numbered approval remains `TRACEABILITY REQUIRED`.

| ID | Underlying direction | Original numbered approval | Direct owner evidence | Later supporting direction | Current treatment |
|---|---|---|---|---|---|
| D01 | React + TypeScript desktop UI | `TRACEABILITY REQUIRED` | Checkpoint 1: “React + TypeScript.” Finalise Architecture Documentation: “React and TypeScript remain the frontend foundation.” | Later broader direction: “React and TypeScript for the desktop UI.” | Direction selected. Numbered ID unverified. Not reopened. |
| D02 | Electron until native-engine and host parity | `TRACEABILITY REQUIRED` | Checkpoint 1: “Electron retained until native-engine and host parity are proven.” Finalise Architecture Documentation: Electron remains until Tauri measured parity; do not migrate before parity. | Later broader direction: Electron remains until Tauri 2 measured feature and performance parity. | Direction selected. Numbered ID unverified. Not reopened. |
| D03 | Tauri 2 long-term host | `TRACEABILITY REQUIRED` | Checkpoint 1: “Tauri 2 as the long-term host.” | Later broader direction retains Tauri 2 after measured parity. | Direction selected. Migration timing remains evidence-dependent. Numbered ID unverified. Not reopened. |
| D04 | Proprietary Rust-native media engine | `TRACEABILITY REQUIRED` | Checkpoint 1: Rust for performance-critical native media processing; proprietary Rust-native engine. Audit amendment 1: Rust owns clocks, seeking, scheduling, and A/V sync. | Later broader direction: “Rust media engine.” Later D08 and D22 add process and export constraints. | Direction selected. Prototype still required. Numbered ID unverified. Not reopened. |
| D05 | FFmpeg codec / decode / encode / inspect foundation | `TRACEABILITY REQUIRED` | Checkpoint 1: FFmpeg for codecs, decode/encode, transcode, and inspection. Audit amendment 1: libraries for actual decode; CLI for appropriate inspect/transcode/export. | Later broader direction: FFmpeg libraries for decode, encode, transcode, and inspection. Later D22 and D30 qualify export and licensing. | Direction selected, subject to licensing review. Numbered ID unverified. Not reopened. |
| D06 | No premature GStreamer adoption | `TRACEABILITY REQUIRED` | Checkpoint 1: “No premature GStreamer adoption.” Finalise Architecture Documentation: do not introduce GStreamer without evidence. | Later broader direction: GStreamer is an optional benchmark/reference, not an adopted replacement. | Direction selected. Numbered ID unverified. Not reopened. |

Final Architecture Review `R1`–`R6` discussed related topics. They are not original D01–D06 approvals. `R2` combined Electron-until-parity and Tauri 2. `R4` and `R5` split FFmpeg library decode from CLI roles.

### 5.3 Later numbered owner decisions

Original numbered approval for the following IDs is the later numbered owner register:

D07, D08, D09, D22, D23, D24, D27, D28, D29, D30, D31, D32, D33, D35, D46, D47, D48, D49, D50, D51, D52, D53, D54, D55, D56, D57, D58, D59, D60, D61, D62.

D26 has partial numbered evidence: the first numbered owner list included D26 and said the owner had selected the directions discussed for the listed decisions, without restating D26 decision text. The later complete numbered register omitted D26. Original numbered approval for D26 remains `TRACEABILITY REQUIRED`. This register does not invent a D26 owner approval.

D56 subsequently selects the initial Fusion composite capabilities and nesting scope. Schema, units, and serialization remain specification work. Those remaining specification details do not reopen the selected Fusion direction.

### 5.4 Assistant-assigned IDs omitted from the later complete numbered register

D10–D21, D25–D26, D34, and D36–D45 remain `TRACEABILITY REQUIRED` as numbered approvals. Later supporting direction is recorded on each entry in Section 6.

### 5.5 D43 and D44 historical status

**D43 — Next.js web client.** Historical status: deferred from the current transition. Not rejected.

Evidence:

- `docs/specs/PRD.md` §12: desktop-first; web is a progressive later experience.
- `docs/specs/SYSTEM_ARCHITECTURE_SPEC.md`: Next.js progressive web client in the 4 December 2026 baseline.
- `docs/specs/IMPLEMENTATION_ROADMAP.md` §7: Phase 5 progressive web experience.
- ADR-007: “A future Next.js client consumes the same package.”
- `docs/IMPLEMENTATION_STATUS.md`: desktop-first Electron, web later on shared code.
- `docs/IMPLEMENTATION_PLAN.md`: web client listed after the current desktop path.
- Checkpoint 1 owner target list did not mention Next.js.
- Checkpoint 1 proposed audit classified “Next.js web client” as `DEFER`.
- Finalise Architecture Transition Audit approved that audit and required existing `DEFER` classifications to be kept unless an amendment changed them. No amendment changed the Next.js classification.
- Later numbered owner registers did not include D43.

Original numbered approval: `TRACEABILITY REQUIRED`.

**D44 — Native mobile applications.** Historical status: explicitly deferred until the desktop spike proves the loop. Not rejected.

Evidence:

- ADR-026 §5: “Native mobile apps stay deferred until a desktop spike proves the loop.”
- `docs/specs/PRD.md` deferred/later column includes native mobile apps.
- `docs/specs/IMPLEMENTATION_ROADMAP.md` later roadmap: Linux and native mobile applications.
- `docs/IMPLEMENTATION_PLAN.md`: native mobile after the desktop loop.
- Checkpoint 1 proposed audit classified native mobile as `DEFER`; `@acp/mobile-adapters` is a contract stub.
- Finalise Architecture Transition Audit kept that `DEFER` classification.
- Later numbered owner registers did not include D44.

Original numbered approval: `TRACEABILITY REQUIRED`.

---

## 6. Complete owner decision register, D01–D62

Numbering gaps in the later complete owner register are retained as traceability gaps. No identifier from D01 through D62 is omitted. No extra identifier is invented.

### D01 — React + TypeScript frontend

- **Substance:** React and TypeScript remain the desktop UI foundation.
- **Original owner direction:** Checkpoint 1 unnumbered “React + TypeScript.”
- **Original numbered approval:** `TRACEABILITY REQUIRED`
- **Later supporting direction:** Finalise Architecture Documentation; later broader React/TypeScript direction.
- **Current authoritative status:** Underlying direction selected. Numbered D01 unverified.
- **Technical validation:** None for direction.
- **Implementation:** Implemented in `@acp/ui` and the desktop renderer. React 19.
- **Evidence:** `packages/ui/package.json`; `apps/desktop/package.json`; audit §5.
- **Documentation:** Blueprint §15 D01; audit §4–§5; ADR-007.

### D02 — Electron until Tauri parity

- **Substance:** Electron remains the desktop host until native-engine and host parity are proven.
- **Original owner direction:** Checkpoint 1 unnumbered Electron-until-parity rule.
- **Original numbered approval:** `TRACEABILITY REQUIRED`
- **Later supporting direction:** Finalise Architecture Documentation; later broader Electron-until-Tauri-2-parity direction.
- **Current authoritative status:** Underlying direction selected. Numbered D02 unverified.
- **Technical validation:** Measured host and engine parity before migration. Release of a Tauri host is not authorised by this register.
- **Implementation:** Implemented as current host. Electron 45.
- **Evidence:** `apps/desktop/package.json`; audit §5.
- **Documentation:** Blueprint §15 D02; ADR-007 `Accepted` is current-product history.

### D03 — Tauri 2 long-term host

- **Substance:** Tauri 2 is the long-term desktop host after measured parity.
- **Original owner direction:** Checkpoint 1 unnumbered “Tauri 2 as the long-term host.”
- **Original numbered approval:** `TRACEABILITY REQUIRED`
- **Later supporting direction:** Later broader Tauri 2 direction; D57 later requires equivalent token, sandbox, and IPC properties.
- **Current authoritative status:** Underlying direction selected. Numbered D03 unverified. Timing remains evidence-dependent.
- **Technical validation:** Windows then macOS parity. Tauri secure storage later.
- **Implementation:** Not started. No Tauri product tree found.
- **Documentation:** Blueprint §15 D03; audit §5 and §7.3.

### D04 — Rust native media engine

- **Substance:** Proprietary Rust-native media engine. Rust owns playback clocks, seeking, scheduling, and A/V sync. A CLI-only prototype is not a native engine.
- **Original owner direction:** Checkpoint 1 unnumbered Rust engine direction; audit amendment 1.
- **Original numbered approval:** `TRACEABILITY REQUIRED`
- **Later supporting direction:** Later broader Rust media-engine direction; later D08 and D22.
- **Current authoritative status:** Underlying direction selected. Numbered D04 unverified.
- **Technical validation:** Native-engine prototype. Process model remains D08.
- **Implementation:** Absent. Current path is TypeScript FFmpeg CLI.
- **Evidence:** `packages/media-local/src/ffmpeg.ts`; `packages/media-local/src/native-engine.ts`; audit §3.5 and §5.
- **Documentation:** Blueprint §15 D04; ADR-027 non-goal “rewriting in Qt/Rust” is historical and does not override later Rust direction.

### D05 — FFmpeg foundation

- **Substance:** FFmpeg is the codec, decode, encode, transcode, and inspection foundation. Libraries are required for actual native decode. CLI remains appropriate for inspection, transcoding, and some export tasks, subject to later D22 and D30.
- **Original owner direction:** Checkpoint 1 unnumbered FFmpeg foundation; audit amendment 1.
- **Original numbered approval:** `TRACEABILITY REQUIRED`
- **Later supporting direction:** Later broader FFmpeg-library direction; D22; D30.
- **Current authoritative status:** Underlying direction selected, subject to licensing review. Numbered D05 unverified.
- **Technical validation:** Library-decode prototype; conformance; licence and patent review.
- **Implementation:** Partial. PATH `ffmpeg` / `ffprobe` CLI. No libav bindings.
- **Documentation:** Blueprint §15 D05; audit §3.5 and §5.

### D06 — No premature GStreamer adoption

- **Substance:** Do not adopt GStreamer without later evidence. Later broader direction allows GStreamer as an optional benchmark/reference, not an adopted replacement.
- **Original owner direction:** Checkpoint 1 unnumbered “No premature GStreamer adoption.”
- **Original numbered approval:** `TRACEABILITY REQUIRED`
- **Later supporting direction:** Finalise Architecture Documentation; later broader GStreamer reference-only direction.
- **Current authoritative status:** Underlying non-adoption direction selected. Numbered D06 unverified.
- **Technical validation:** Revisit only if later prototype evidence justifies adoption.
- **Implementation:** Absent from product code. Audit §5: aligned as a non-decision.
- **Documentation:** Blueprint §15 D06; audit §4, §5, §6.4, §7.3.

### D07 — Performance benchmarking

- **Substance:** In this owner register, D07 means performance benchmarking. Maintain a continuous benchmark suite covering startup and project opening; media import and metadata extraction; playback, seeking, and A/V sync; timeline complexity; proxy generation and switching; export performance and memory; sustained workloads and thermal stability; CPU/GPU utilisation and hardware decoding. Test representative 8 GB integrated-GPU hardware and stronger systems across Windows and macOS. Measure actual performance before defining numerical thresholds. Use the same suite when comparing the existing application with major replacements.
- **Identifier collision:** The older assistant-authored blueprint §15 used D07 for wgpu. The later numbered owner decision D07 is authoritative for this register and means performance benchmarking. wgpu belongs under D31. No owner decision adopts wgpu unconditionally. Historical references to the older assistant-assigned D07 must be reconciled in Stage 2 without silently changing historical evidence. This Stage 1 correction does not modify the blueprint.
- **Original owner direction:** Later numbered owner register D07. Earlier audit amendment 3 required continuous performance validation and forbade invented thresholds.
- **Original numbered approval:** `OWNER_DIRECTION_SELECTED` / `VALIDATE`
- **Later supporting direction:** D33. GPU-effect evaluation remains under D31.
- **Current authoritative status:** `OWNER_DIRECTION_SELECTED` / `VALIDATE`
- **Technical validation:** Harness and baselines. Numerical thresholds remain unset.
- **Implementation:** Absent. CI does not run desktop E2E or playback benchmarks. Audit §5: 8 GB / iGPU / 1080p / 4K unmeasured.
- **Documentation:** Stage 2 reconciled the current blueprint so that D07 means performance benchmarking and wgpu belongs under D31. Historical assistant-assigned D07 wgpu labels remain historical evidence. Amendment §11 historical wording is not current status.

### D08 — Engine process architecture

- **Substance:** Prefer a separate Rust engine process for playback, decoding, and rendering, with lightweight native interfaces where justified. Validate IPC overhead, playback performance, crash recovery, and resource usage. An in-process exception is permissible only where evidence demonstrates that it is the better engineering choice.
- **Original owner direction:** Later numbered owner register D08. Earlier review left process model open pending prototype evidence.
- **Original numbered approval:** `OWNER_DIRECTION_SELECTED` / `VALIDATE`
- **Current authoritative status:** `OWNER_DIRECTION_SELECTED` / `VALIDATE`
- **Technical validation:** IPC, playback, crash recovery, resources.
- **Implementation:** Absent.
- **Documentation:** Stage 2 blueprint §6.3 and §15 record the selected D08 direction. Amendment §11 historical unresolved wording is not current status.

### D09 — Playback clock master

- **Substance:** The audio device’s physical clock is the playback master. The project timeline remains the logical authority. Video presentation is scheduled against audio time. Drift correction must not move the playhead. Underrun or audio-device disconnection must pause playback and recover safely. Seeking resets synchronisation.
- **Original owner direction:** Later numbered owner register D09. Earlier review required clock-domain separation and left competing clock strategies open for prototype validation.
- **Original numbered approval:** `OWNER_DIRECTION_SELECTED` / `VALIDATE`
- **Current authoritative status:** `OWNER_DIRECTION_SELECTED` / `VALIDATE`
- **Technical validation:** Drift, underrun, device loss, seek.
- **Implementation:** Absent. Current preview is HTML / React-clocked. Audit §5.
- **Documentation:** Stage 2 blueprint §7.1 and §15 record the selected D09 direction. Competing clock-master strategies are no longer an open owner choice.

### D10 — NestJS modular monolith

- **Substance:** Retain the NestJS modular monolith initially. Do not split into microservices without scaling evidence.
- **Original owner direction:** Checkpoint 1 unnumbered “NestJS modular monolith initially.”
- **Original numbered approval:** `TRACEABILITY REQUIRED`
- **Later supporting direction:** Finalise Architecture Documentation; later broader NestJS direction.
- **Current authoritative status:** Underlying direction selected. Numbered D10 unverified.
- **Technical validation:** Scaling evidence only if a later split is proposed.
- **Implementation:** Implemented for the current cloud product. Audit §5.
- **Documentation:** Blueprint §15 D10; ADR-001 `Accepted` is current-product history.

### D11 — Temporal for durable AI workflows

- **Substance:** Retain Temporal for durable workflows.
- **Original owner direction:** Checkpoint 1 unnumbered “Temporal for durable workflows.”
- **Original numbered approval:** `TRACEABILITY REQUIRED`
- **Later supporting direction:** Later broader Temporal direction.
- **Current authoritative status:** Underlying direction selected. Numbered D11 unverified.
- **Technical validation:** None for direction.
- **Implementation:** Implemented. Audit §5.
- **Documentation:** Blueprint §15 D11; ADR-003.

### D12 — Python AI/ML workers

- **Substance:** Retain Python for AI/ML integrations and specialised processing.
- **Original owner direction:** Checkpoint 1 unnumbered Python direction.
- **Original numbered approval:** `TRACEABILITY REQUIRED`
- **Later supporting direction:** Later broader Python boundary.
- **Current authoritative status:** Underlying direction selected. Numbered D12 unverified.
- **Technical validation:** None for direction.
- **Implementation:** Implemented; provider coverage partial. Audit §5.
- **Documentation:** Blueprint §15 D12; ADR-002.

### D13 — PostgreSQL cloud authority

- **Substance:** PostgreSQL remains authoritative for cloud accounts, billing, and cloud metadata.
- **Original owner direction:** Checkpoint 1 unnumbered PostgreSQL cloud-authority direction.
- **Original numbered approval:** `TRACEABILITY REQUIRED`
- **Later supporting direction:** Later broader PostgreSQL cloud-authority direction.
- **Current authoritative status:** Underlying direction selected. Numbered D13 unverified.
- **Technical validation:** Cutover and projection specification.
- **Implementation:** Partial. PostgreSQL is present and currently also holds edit authority. Audit §5.
- **Documentation:** Blueprint §15 D13; ADR-004 all-state claim is historical current-product text.

### D14 — SQLite + filesystem local authority

- **Substance:** SQLite and filesystem become the eventual authoritative local editing store.
- **Original owner direction:** Checkpoint 1 unnumbered SQLite/filesystem direction.
- **Original numbered approval:** `TRACEABILITY REQUIRED`
- **Later supporting direction:** Later broader local-authority direction; D47–D51 later specify authority, durability, transfer, and backup.
- **Current authoritative status:** Underlying direction selected. Numbered D14 unverified.
- **Technical validation:** Recovery prototype later. Local transaction semantics must be specified before SQLite authority is implemented.
- **Implementation:** Absent. Audit §5.
- **Documentation:** Blueprint §15 D14.

### D15 — Single live writer per project

- **Substance:** One live writer. SQLite and PostgreSQL must not both accept competing authoritative writes to the same project.
- **Original owner direction:** Audit amendment 4 unnumbered prohibition on competing writes.
- **Original numbered approval:** `TRACEABILITY REQUIRED`
- **Later supporting direction:** Later D28 and D47.
- **Current authoritative status:** Later single-writer / one writable authority directions stand. Numbered D15 unverified.
- **Technical validation:** Cutover tests later.
- **Implementation:** Current product has one Postgres writer. Target local writer absent.
- **Documentation:** Blueprint §15 D15; amendment §2.

### D16 — Offline ordinary editing

- **Substance:** Ordinary editing must work offline. Cloud leases must not be required for ordinary local editing.
- **Original owner direction:** Checkpoint 1 unnumbered “Ordinary editing must work offline.” Finalise Architecture Documentation: cloud leases must not be required for ordinary local editing.
- **Original numbered approval:** `TRACEABILITY REQUIRED`
- **Later supporting direction:** Later D28, D58, D60.
- **Current authoritative status:** Later offline / local-edit directions stand. Numbered D16 unverified.
- **Technical validation:** Offline E2E later.
- **Implementation:** Absent. `ProjectScreen.tsx` requires `lease.status === 'held'` for `canEdit`. Audit §5.
- **Documentation:** Blueprint §15 D16; ADR-013; ADR-015.

### D17 — Local edit without cached cloud permission checks

- **Substance:** Ordinary editing must not require cached cloud permission checks. Cloud features remain cloud-gated.
- **Original owner direction:** Blueprint continuation correction: “Ordinary editing must not require cached cloud permission checks.” The same message required approved, proposal, and validate items to be distinguished.
- **Original numbered approval:** `TRACEABILITY REQUIRED`
- **Later supporting direction:** Later D57 and D58. Audit resolved-contradiction table records the no-cached-permission rule.
- **Current authoritative status:** Later directions support local-edit independence. Numbered D17 unverified.
- **Technical validation:** Local permission-model specification.
- **Implementation:** Absent. Signed-out users see `AuthScreen` only (`packages/ui/src/App.tsx`).
- **Documentation:** Stage 2 blueprint §15 D17 records the register status. Historical amendment §1.4 and §7.4 labels are not current status.

### D18 — Local project service language

- **Substance:** Evaluate Rust versus TypeScript ownership of the local project service. Avoid duplicated domain logic.
- **Original owner direction:** Blueprint continuation asked for evaluation, not a numbered choice.
- **Original numbered approval:** `TRACEABILITY REQUIRED`
- **Later supporting direction:** Later D52 selected one framework-independent TypeScript domain package.
- **Current authoritative status:** D52 is later authority for domain-package ownership. Remaining service-boundary detail is specification or validation. Numbered D18 unverified.
- **Technical validation:** Driver, recovery, throughput, package extraction.
- **Implementation:** Absent. Apply logic currently lives in NestJS command classes.
- **Documentation:** Blueprint §15 D18; amendment §4.

### D19 — Staged filesystem operations

- **Substance:** SQLite transactions cannot atomically commit filesystem operations. Use a recoverable staged-operation model: record intent, stage temporary writes, validate, commit logical database changes, finalise filesystem changes, recover interrupted operations. Protect original user media.
- **Original owner direction:** Final Architecture Review Correction A; Finalise Documentation correction 1.
- **Original numbered approval:** `TRACEABILITY REQUIRED`
- **Later supporting direction:** Later D49 and D50.
- **Current authoritative status:** Later D49/D50 stand. Numbered D19 unverified.
- **Technical validation:** Crash-injection later.
- **Implementation:** Absent. Device bindings persist as JSON. Audit `local-media.ts`.
- **Documentation:** Stage 2 blueprint §5.6 and §15 record D19. Audit filesystem/SQLite correction remains current-state evidence.

### D20 — Crash recovery limits

- **Substance:** An operation journal cannot repair arbitrary SQLite corruption. Restore only from a validated backup or package. Fail closed on corruption.
- **Original owner direction:** Final Architecture Review Correction E; Finalise Documentation correction 5.
- **Original numbered approval:** `TRACEABILITY REQUIRED`
- **Later supporting direction:** Later D51.
- **Current authoritative status:** Later D51 stands. Numbered D20 unverified.
- **Technical validation:** Restore and crash tests later.
- **Implementation:** Absent. Crash JSONL exists; no project recovery store. Audit.
- **Documentation:** Stage 2 blueprint §5.7 and §15 record D20. Audit crash-recovery section remains current-state evidence.

### D21 — Preview/export shared semantics

- **Substance:** Preview and export must implement shared rendering semantics. Require equivalent semantics and documented tolerances. Do not assume bit-for-bit identity where hardware produces legitimate numerical differences.
- **Original owner direction:** Checkpoint 1 preview/export consistency; Final Architecture Review Correction C.
- **Original numbered approval:** `TRACEABILITY REQUIRED`
- **Later supporting direction:** Later D22 and D55.
- **Current authoritative status:** Later D22/D55 stand. Numbered D21 unverified.
- **Technical validation:** Snapshot conformance suite later.
- **Implementation:** Absent. Preview and export currently diverge. Audit §5.
- **Documentation:** Stage 2 blueprint §7.5 and §15 record D21. Audit preview/export correction remains current-state evidence.

### D22 — Export architecture

- **Substance:** Rust owns composition evaluation and rendering semantics. FFmpeg CLI may perform final encoding only if it passes shared rendering-conformance tests. Engine-native encoding remains an option if justified by evidence. Preview and export must use consistent composition semantics. Masters are the default export source. A prototype comparison is required.
- **Original owner direction:** Later numbered owner register D22. Blueprint still labelled CLI export `PROPOSAL` / `VALIDATE`.
- **Original numbered approval:** `OWNER_DIRECTION_SELECTED` / `VALIDATE`
- **Later supporting direction:** D54, D55.
- **Current authoritative status:** `OWNER_DIRECTION_SELECTED` / `VALIDATE`
- **Technical validation:** Conformance suite and CLI/engine comparison.
- **Implementation:** Partial and divergent CLI export.
- **Documentation:** Blueprint §15 D22.

### D23 — Media import

- **Substance:** Hybrid import. Default to referencing media in place. Offer optional copy into managed project storage. Preserve original source files. Support hash-verified relinking. The default is reference-in-place.
- **Original owner direction:** Later numbered owner register D23. Earlier Finalise Documentation had marked exact import policy `VALIDATE`.
- **Original numbered approval:** `APPROVED`
- **Later supporting direction:** 21 December managed-media storage decision; D50.
- **Current authoritative status:** `APPROVED`
- **Technical validation:** Managed-copy and packaging specification. Policy itself is selected.
- **Implementation:** Partial. Reference import and hash relink exist in `apps/desktop/src/main/local-media.ts`. Managed copy into a project folder is absent.
- **Documentation:** Stage 2 blueprint §5.5 and §15 record D23 as `APPROVED`. Historical amendment §11 wording is not current status.

### D24 — Multiple sequences

- **Substance:** Support multiple independent sequences. Each sequence can have its own resolution, frame rate, and tracks. The UI may begin with a simpler presentation. The underlying project model must support multiple sequences.
- **Original owner direction:** Later numbered owner register D24. Blueprint still treated multiple sequences as `VALIDATE` / one until needed.
- **Original numbered approval:** `APPROVED`
- **Current authoritative status:** `APPROVED`
- **Technical validation:** Sequence-model specification.
- **Implementation:** Absent. Prisma `Project` has one optional `Composition`.
- **Evidence:** `apps/api/prisma/schema.prisma`.
- **Documentation:** Blueprint §15 D24; amendment §11.

### D25 — Fusion MVP scope

- **Substance:** Fusion is a distinct compositing workspace, not an Edit overlay. Meaningful initial scope includes compositing objects, layer order, position, scale, rotation, opacity, basic masking, foreground/background compositing, live preview, and reversible application to the timeline. Advanced node graphs, tracking, and keying remain later unless separately justified.
- **Original owner direction:** Final Architecture Review Correction D; Finalise Documentation correction 4.
- **Original numbered approval:** `TRACEABILITY REQUIRED`
- **Later supporting direction:** Later D56.
- **Current authoritative status:** Later D56 stands. Numbered D25 unverified.
- **Technical validation:** UX and engine preview later.
- **Implementation:** Absent. Composite tab disabled. Audit §5.
- **Documentation:** Stage 2 blueprint §8.4 and §15 record D25 as `TRACEABILITY REQUIRED`, with later D56 as current Fusion authority.

### D26 — Exact Fusion contract fields

- **Substance:** Exact Fusion contract fields, schema, units, and serialization.
- **Original owner direction:** Blueprint labelled this `VALIDATE`. The first numbered owner list included D26 and said the owner had selected the directions discussed for those decisions, with some remaining subject to technical validation. That list did not restate D26 decision text. The later complete numbered register omitted D26.
- **Original numbered approval:** `TRACEABILITY REQUIRED`. This register does not invent a D26 owner approval.
- **Later supporting direction:** D56 subsequently selects the initial Fusion composite capabilities and nesting scope. Schema, units, and serialization remain specification work.
- **Current authoritative status:** Fusion direction selected in D56. Remaining D26 specification details do not reopen that selected Fusion direction. Numbered D26 approval remains unverified.
- **Technical validation:** Contract specification for schema, units, and serialization.
- **Implementation:** Absent. No rotation/opacity/mask/composite model in current product.
- **Documentation:** Blueprint §15 D26; amendment §11 item 11.

### D27 — Sync conflicts

- **Substance:** Preserve both versions as conflict copies and let the user resolve the conflict. Do not silently use last-write-wins or discard either version. Detailed conflict-resolution algorithms may still require specification.
- **Original owner direction:** Later numbered owner register D27.
- **Original numbered approval:** `APPROVED`
- **Current authoritative status:** `APPROVED`
- **Technical validation:** Detailed conflict-copy specification.
- **Implementation:** Absent. No sync protocol. Audit §5.
- **Documentation:** Stage 2 blueprint §10 and §15 record D27 as `APPROVED`. Detailed conflict-copy specification remains outstanding.

### D28 — Collaboration writer handoff

- **Substance:** Single active writer. Explicit release and handoff. Controlled takeover after a crash through a recovery protocol. Other collaborators remain read-only while another writer holds authority. Ordinary local editing remains independent of collaboration.
- **Original owner direction:** Later numbered owner register D28.
- **Original numbered approval:** `APPROVED`
- **Later supporting direction:** D47.
- **Current authoritative status:** `APPROVED`
- **Technical validation:** Handoff protocol specification.
- **Implementation:** Partial cloud lease only. `ProjectScreen.tsx` lease gate.
- **Documentation:** Stage 2 blueprint §5.9 and §15 record D28 as `APPROVED`. Historical ADR-013 and ADR-015 remain current-product history.

### D29 — Offline entitlement grace

- **Substance:** 30-day signed, secure entitlement grace period for subscription-dependent local features. Expiry must not lock projects or prevent ordinary editing, saving, or exporting. Cloud AI features still require internet access.
- **Original owner direction:** Later numbered owner register D29.
- **Original numbered approval:** `APPROVED`
- **Later supporting direction:** 21 December free-account inactivity decision preserves local edit/save/export.
- **Current authoritative status:** `APPROVED`
- **Technical validation:** Signing and tamper specification.
- **Implementation:** Absent.
- **Documentation:** Stage 2 blueprint §12.4 and §15 record D29 as `APPROVED`. Historical amendment §11 wording is not current status.

### D30 — FFmpeg licensing and patents

- **Substance:** Licensing clearance is a mandatory release gate. Audit LGPL/GPL obligations, codec patent exposure, and dependencies. Prefer LGPL-compatible configurations where viable. Do not assume that this makes the product patent-safe. Obtain specialist legal review before commercial distribution and maintain an SBOM. The direction is approved; actual legal clearance remains outstanding.
- **Original owner direction:** Later numbered owner register D30. Earlier audit amendment 5 required a dedicated licensing workstream before production implementation.
- **Original numbered approval:** `OWNER_DIRECTION_SELECTED` / `VALIDATE`
- **Current authoritative status:** `OWNER_DIRECTION_SELECTED` / `VALIDATE`
- **Technical validation:** Licence, patent, legal review, SBOM. Release gate.
- **Implementation:** Clearance absent. Electron packaging does not bundle FFmpeg. Audit.
- **Documentation:** Blueprint §12.2; audit licensing workstream.

### D31 — Hardware decoding and GPU

- **Substance:** CPU/software decoding and rendering are the baseline. Support hardware decoding with software fallback. Use wgpu GPU effects only where benchmarking proves a benefit. A dedicated GPU must never be mandatory. In this owner register, wgpu belongs under D31. No owner decision adopts wgpu unconditionally.
- **Identifier collision note:** Older assistant-authored blueprint §15 used D07 for wgpu. That historical D07 label is not the owner-register meaning of D07. D07 in this register means performance benchmarking.
- **Original owner direction:** Later numbered owner register D31. Checkpoint 1 had required hybrid GPU/CPU processing with wgpu evaluated through benchmarks.
- **Original numbered approval:** `OWNER_DIRECTION_SELECTED` / `VALIDATE`
- **Current authoritative status:** `OWNER_DIRECTION_SELECTED` / `VALIDATE`
- **Technical validation:** 4K/iGPU and GPU-effect benchmarks.
- **Implementation:** Encoder probe only. No wgpu in product code.
- **Documentation:** Stage 2 blueprint §6.4, §13.2, and §15 record wgpu under D31. Historical assistant-assigned D07 wgpu labels remain historical evidence.

### D32 — Local database encryption

- **Substance:** Use OS-backed encryption, such as Windows DPAPI and macOS Keychain-backed protection. Keep encryption keys outside the database. Design secure backup, recovery, and cross-device portability. Encryption versus plaintext is selected.
- **Original owner direction:** Later numbered owner register D32.
- **Original numbered approval:** `OWNER_DIRECTION_SELECTED` / `VALIDATE`
- **Current authoritative status:** `OWNER_DIRECTION_SELECTED` / `VALIDATE`
- **Technical validation:** Threat model, backup/recovery, portability.
- **Implementation:** Absent for a project database. Electron `safeStorage` exists for refresh tokens only.
- **Evidence:** `apps/desktop/src/main/session-store.ts`.
- **Documentation:** Stage 2 blueprint §12.1 and §15 record D32 as `OWNER_DIRECTION_SELECTED` / `VALIDATE`. Encryption versus plaintext is selected; threat model, backup/recovery, and portability remain to be validated.

### D33 — Performance targets

- **Substance:** Do not invent arbitrary numerical performance targets. Establish baselines and derive targets from measurements. Define tiered minimum, recommended, and high-performance hardware categories. Distinguish smooth 1080p editing, 4K editing using proxies, and genuine 4K import, editing, and export. Numerical thresholds remain subject to validation.
- **Original owner direction:** Later numbered owner register D33. Checkpoint 1 named 8 GB / integrated graphics, 1080p primary, genuine 4K support.
- **Original numbered approval:** `APPROVED` / `VALIDATE`
- **Later supporting direction:** D07.
- **Current authoritative status:** `APPROVED` / `VALIDATE`
- **Technical validation:** Derive numbers from baselines. No invented thresholds.
- **Implementation:** Absent.
- **Documentation:** Blueprint §13.2.

### D34 — Redis responsibilities

- **Substance:** Redis is not a source of truth. Application use waits for measured need.
- **Original owner direction:** Checkpoint 1 listed Redis among infrastructure components. Finalise Architecture Transition Audit kept Redis application use as `DEFER`. ADR-006: Redis is provisioned and unused; non-authoritative when used.
- **Original numbered approval:** `TRACEABILITY REQUIRED`
- **Later supporting direction:** Later broader direction: Redis only where justified by measured need.
- **Current authoritative status:** Later measured-need direction is supporting. Numbered D34 unverified. Historical audit classification remains `DEFER`.
- **Technical validation:** Load evidence before introduction.
- **Implementation:** Provisioned locally, unused. ADR-006; audit §6.4.
- **Documentation:** Stage 2 blueprint §11 and §15 record D34 as `TRACEABILITY REQUIRED`. Historical audit classification remains `DEFER`.

### D35 — Linked audio/video

- **Substance:** Video and embedded audio move, trim, and split together by default. Provide explicit unlink/relink. Audio-only and video-only editing remain possible. Provide a setting to change the default. The default is linked A/V.
- **Original owner direction:** Later numbered owner register D35.
- **Original numbered approval:** `APPROVED`
- **Current authoritative status:** `APPROVED`
- **Technical validation:** Command and UX specification.
- **Implementation:** Partial and contrary. `AddClipCommand.apply` creates one clip on one track and does not auto-link embedded audio.
- **Evidence:** `apps/api/src/commands/definitions/timeline.commands.ts`.
- **Documentation:** Stage 2 blueprint §7.3 and §15 record D35 as `APPROVED`.

### D36 — Optional cloud sync

- **Substance:** Cloud sync is optional and later. Local journal remains authority. Sync implementation waits until local journal and conflict rules exist.
- **Original owner direction:** Checkpoint 1 unnumbered “Optional cloud sync.”
- **Original numbered approval:** `TRACEABILITY REQUIRED`
- **Later supporting direction:** Later broader optional-later sync direction; D27.
- **Current authoritative status:** Later optional-sync direction selected. Numbered D36 unverified.
- **Technical validation:** Conflict and resume tests later.
- **Implementation:** Absent. Audit §5.
- **Documentation:** Blueprint §15 D36; audit §6.4.

### D37 — AWS-first production

- **Substance:** AWS-first, portable architecture. Later broader direction: ECS/Fargate default, RDS PostgreSQL, S3, specialised GPU EC2 where needed. Production rollout is later. Region is unspecified.
- **Original owner direction:** Checkpoint 1 unnumbered “AWS-first, portable architecture.”
- **Original numbered approval:** `TRACEABILITY REQUIRED`
- **Later supporting direction:** Finalise Architecture Documentation; later broader AWS-first / ECS / RDS / S3 direction.
- **Current authoritative status:** Later AWS-first direction selected. Numbered D37 unverified. ADR-006 and the ADR open list still say hosting undecided.
- **Technical validation:** Deployment design later.
- **Implementation:** Local Compose only. Audit §5.
- **Documentation:** Blueprint §15 D37; ADR-006; ADR open decisions.

### D38 — Seven workspaces before stable release

- **Substance:** Seven professional workspaces — Media, Cut, Edit, Fusion, Color, Fairlight, Deliver — must have meaningful functionality before stable public release. Architecture for all seven is defined before implementation.
- **Original owner direction:** Checkpoint 1 unnumbered seven-workspace direction; audit amendment 2.
- **Original numbered approval:** `TRACEABILITY REQUIRED`
- **Later supporting direction:** Later D62 adds Project Management, AI Studio, and labelled alpha/beta exception.
- **Current authoritative status:** Later D62 is current release-gate authority. Numbered D38 unverified.
- **Technical validation:** Workspace acceptance tests.
- **Implementation:** Not met. Audit §5.
- **Documentation:** Blueprint §15 D38; audit amendment 2.

### D39 — AI and editing equal pillars

- **Substance:** AI generation and professional editing are equally important product pillars. Keep the existing generation stack. Add AI Studio.
- **Original owner direction:** Checkpoint 1 unnumbered equal-pillar direction.
- **Original numbered approval:** `TRACEABILITY REQUIRED`
- **Later supporting direction:** Later broader AI Studio and generation directions.
- **Current authoritative status:** Underlying direction selected. Numbered D39 unverified.
- **Technical validation:** AI Studio surface later.
- **Implementation:** Partial. Generation exists. Separate AI Studio surface does not. Audit §5.
- **Documentation:** Blueprint §15 D39.

### D40 — Original branding

- **Substance:** Use original product branding. Do not copy proprietary UI, code, or assets.
- **Original owner direction:** Audit amendment 2: “Use original product branding and avoid copying proprietary UI designs.”
- **Original numbered approval:** `TRACEABILITY REQUIRED`
- **Later supporting direction:** Later broader original-brand direction. ADR-027 historical branding rule.
- **Current authoritative status:** Underlying direction selected. Numbered D40 unverified.
- **Technical validation:** Licence review of references.
- **Implementation:** Current product uses original chrome. GPL clones remain study-only.
- **Documentation:** Blueprint §15 D40; ADR-027.

### D41 — Consumer AI subscription ≠ API access

- **Substance:** Do not assume that consumer AI subscriptions include API access.
- **Original owner direction:** Finalise Architecture Documentation established direction.
- **Original numbered approval:** `TRACEABILITY REQUIRED`
- **Later supporting direction:** Later broader same caution.
- **Current authoritative status:** Underlying caution selected. Numbered D41 unverified.
- **Technical validation:** Provider-terms review.
- **Implementation:** Not recorded uniformly as a product rule.
- **Documentation:** Blueprint §13.3 and §15 D41.

### D42 — Undo model

- **Substance:** Durable operations journal, undo/redo, autosave, and crash recovery. Current latest-only undo is not the target.
- **Original owner direction:** Checkpoint 1 unnumbered journal / undo / redo / autosave / crash recovery.
- **Original numbered approval:** `TRACEABILITY REQUIRED`
- **Later supporting direction:** Later broader undo/redo/journal direction; D52 reversible operations.
- **Current authoritative status:** Later durable undo/redo direction selected. Numbered D42 unverified.
- **Technical validation:** Undo-stack specification.
- **Implementation:** Partial and contrary. `UndoOperationCommand` undoes only the latest project operation.
- **Evidence:** `apps/api/src/commands/definitions/undo.commands.ts`.
- **Documentation:** Stage 2 blueprint §7.4 and §15 record D42 as `TRACEABILITY REQUIRED`, with later durable undo/redo direction selected.

### D43 — Next.js web client

- **Substance:** Next.js web client is deferred from the current transition. It is not rejected.
- **Original owner direction:** See Section 5.5.
- **Original numbered approval:** `TRACEABILITY REQUIRED`
- **Later supporting direction:** December numbered registers did not reconsider Next.js.
- **Current authoritative status:** Historical status preserved: deferred from the current transition, not rejected. Numbered D43 unverified.
- **Technical validation:** None until revived.
- **Implementation:** Not the current product path.
- **Documentation:** Audit §6.4; ADR-007; PRD §12; blueprint §15 D43.

### D44 — Native mobile applications

- **Substance:** Native mobile applications stay deferred until a desktop spike proves the loop. They are not rejected.
- **Original owner direction:** See Section 5.5. ADR-026 §5 is the explicit historical deferral.
- **Original numbered approval:** `TRACEABILITY REQUIRED`
- **Later supporting direction:** December numbered registers did not reconsider native mobile.
- **Current authoritative status:** Historical status preserved: explicitly deferred, not rejected. Numbered D44 unverified.
- **Technical validation:** Desktop proof remains the historical condition.
- **Implementation:** `@acp/mobile-adapters` is a contract stub. Audit §6.4.
- **Documentation:** ADR-026 §5; audit §6.4; PRD deferred column; blueprint §15 D44.

### D45 — Plugin system

- **Substance:** Plugin ecosystem is later. Sandbox, permissions, compatibility, and certification are later capabilities.
- **Original owner direction:** Finalise Architecture Transition Audit kept plugin ecosystem as `DEFER`. PRD defers plugin marketplace.
- **Original numbered approval:** `TRACEABILITY REQUIRED`
- **Later supporting direction:** Later broader direction: plugin SDK, sandbox, permissions, compatibility, and certification are later capabilities.
- **Current authoritative status:** Later “later capability” direction is supporting. Numbered D45 unverified. Historical audit classification remains `DEFER`.
- **Technical validation:** Security model later.
- **Implementation:** No plugin system.
- **Documentation:** Audit §6.4; blueprint §15 D45; PRD deferred column.

### D46 — Decision governance

- **Substance:** Only the product owner may approve or reject architecture decisions. Distinguish `PROPOSAL`, `VALIDATE`, and `APPROVED`. ADR rewrites, supersession, or changes to approved architectural decisions require explicit owner authorisation.
- **Original owner direction:** Later numbered owner register D46. Amendment had labelled D46 `PROPOSAL`.
- **Original numbered approval:** `APPROVED`
- **Current authoritative status:** `APPROVED`
- **Technical validation:** None.
- **Implementation:** Not recorded as approved in existing architecture docs.
- **Documentation:** Amendment §1 and §10.

### D47 — Project authority state machine

- **Substance:** Use `CLOUD_AUTHORITATIVE`, `MIGRATING_TO_LOCAL`, `LOCAL_AUTHORITATIVE`, `LOCAL_OFFLINE`, `RECONNECTING`, `SYNC_OPTIONAL`, `COLLAB_HANDOFF`, and `RECOVERY_REQUIRED`. There must be one writable authority. Reconnection must not silently transfer authority. Migration must fail closed.
- **Original owner direction:** Later numbered owner register D47.
- **Original numbered approval:** `APPROVED`
- **Current authoritative status:** `APPROVED`
- **Technical validation:** Transition-guard specification.
- **Implementation:** Absent.
- **Documentation:** Stage 2 blueprint §5.2 records D47. Historical amendment §2 proposal wording is not current status.

### D48 — Migration cutover

- **Substance:** Validate source and dependencies; create a consistent snapshot; transfer required data; verify hashes, metadata, structure, and database integrity; prepare the local project without granting authority prematurely; permit explicit cutover only after mandatory checks pass; preserve the original cloud project as a recoverable source.
- **Original owner direction:** Later numbered owner register D48.
- **Original numbered approval:** `APPROVED`
- **Current authoritative status:** `APPROVED`
- **Technical validation:** Migration specification.
- **Implementation:** Absent.
- **Documentation:** Amendment.

### D49 — SQLite durability

- **Substance:** SQLite WAL mode and `synchronous=FULL` for the authoritative project database. Staged operation records and idempotent recovery. Validate crash, power-loss, and migration behaviour. Backups must include WAL state or use an appropriate SQLite backup mechanism.
- **Original owner direction:** Later numbered owner register D49.
- **Original numbered approval:** `OWNER_DIRECTION_SELECTED` / `VALIDATE`
- **Later supporting direction:** Supports later reading of D19.
- **Current authoritative status:** `OWNER_DIRECTION_SELECTED` / `VALIDATE`
- **Technical validation:** Crash, power-loss, and migration tests.
- **Implementation:** Absent.
- **Documentation:** Stage 2 blueprint §5.6 records D49. Historical amendment durability wording is not current status.

### D50 — Cross-volume transfer

- **Substance:** `copy → validate → commit → release`. Copy first, validate hashes and metadata, commit database pointers, and only then release the old copy if it is application-owned. Never delete external originals.
- **Original owner direction:** Later numbered owner register D50.
- **Original numbered approval:** `APPROVED`
- **Current authoritative status:** `APPROVED`
- **Technical validation:** Transfer specification.
- **Implementation:** Absent as a project-store protocol.
- **Documentation:** Amendment.

### D51 — Backup strategy and default

- **Substance:** Hybrid backups: automatic backups separate from the active project database; dedicated application-managed backup location by default; user-chosen alternate drive or external location; multiple recovery points; configurable retention and storage limits; manual backup and restore; validate backups before treating them as trustworthy; safe checkpoints, including before risky operations; never silently overwrite a healthy project. Exact cadence and retention remain subject to validation. Default location and overall strategy are selected.
- **Original owner direction:** Later numbered owner register D51.
- **Original numbered approval:** `APPROVED` / `VALIDATE`
- **Current authoritative status:** `APPROVED` / `VALIDATE`
- **Technical validation:** Cadence and retention values against realistic project sizes.
- **Implementation:** Local project backup absent.
- **Documentation:** Stage 2 blueprint §5.7 records D51. Historical amendment owner-pending wording is not current status.

### D52 — Canonical domain package

- **Substance:** One framework-independent TypeScript domain package is the canonical source for editing rules and commands, validation and preconditions, revisions and idempotency, and reversible operations. Desktop and cloud share these rules. NestJS and local storage remain adapters. Rust consumes validated immutable snapshots. Direction is selected; package boundaries and conformance testing remain to be specified.
- **Original owner direction:** Later numbered owner register D52.
- **Original numbered approval:** `OWNER_DIRECTION_SELECTED` / `VALIDATE`
- **Later supporting direction:** Later authority for D18 substance.
- **Current authoritative status:** `OWNER_DIRECTION_SELECTED` / `VALIDATE`
- **Technical validation:** Package boundaries and conformance tests.
- **Implementation:** Absent. Apply logic lives in NestJS command classes.
- **Documentation:** Amendment §4 and §10.

### D53 — Rational timebase

- **Substance:** Exact rational frame rates and timebases, including rates such as `30000/1001`. Preserve variable-frame-rate presentation timestamps. Avoid floating-point rounding as the authority for frame/time calculations. Drop-frame handling may require additional specification.
- **Original owner direction:** Later numbered owner register D53.
- **Original numbered approval:** `APPROVED`
- **Current authoritative status:** `APPROVED`
- **Technical validation:** Drop-frame specification.
- **Implementation:** Partial. Contracts use rational values; render path still uses floats. Audit.
- **Documentation:** Amendment rendering section.

### D54 — Proxies and master media

- **Substance:** Original master media remains authoritative. Proxies are disposable playback/editing substitutes. Final export uses masters by default. Proxy export is an explicit option.
- **Original owner direction:** Later numbered owner register D54.
- **Original numbered approval:** `APPROVED`
- **Later supporting direction:** D22; 21 December managed-media storage.
- **Current authoritative status:** `APPROVED`
- **Technical validation:** Proxy-export specification.
- **Implementation:** Partial proxy cache. Default proxy longest edge 960. `packages/media-local/src/proxy.ts`.
- **Documentation:** Amendment.

### D55 — Rendering determinism

- **Substance:** Equivalent visual and audio output within documented tolerances is required. Bit-identical output across all hardware is not required. Measure CPU/GPU variations. Preview and export share composition and effect semantics. Adaptive preview must never change the committed timeline or silently reduce export quality. Numerical tolerances require validation.
- **Original owner direction:** Later numbered owner register D55.
- **Original numbered approval:** `APPROVED` / `VALIDATE`
- **Later supporting direction:** Later authority for D21 substance.
- **Current authoritative status:** `APPROVED` / `VALIDATE`
- **Technical validation:** CPU/GPU tolerance measurement.
- **Implementation:** Absent.
- **Documentation:** Amendment.

### D56 — Fusion composites

- **Substance:** First-class composite project objects with stable IDs; ordered layers; media, asset, and nested-composite references; position, scale, rotation, opacity, and basic masks; Edit workspace support for referencing a composite as a timeline clip; undo and reversible operations; one level of nesting initially; cycle detection. Advanced node graphs, tracking, and keying are deferred. Initial nesting scope is selected. Exact schema, units, and serialization remain to be specified.
- **Original owner direction:** Later numbered owner register D56.
- **Original numbered approval:** `APPROVED` / `VALIDATE`
- **Later supporting direction:** Later authority for D25 and D26 substance. D56 selects the initial Fusion composite capabilities and nesting scope. Schema, units, and serialization remain specification work and do not reopen the selected Fusion direction.
- **Current authoritative status:** `APPROVED` / `VALIDATE`
- **Technical validation:** Schema, units, serialization.
- **Implementation:** Absent.
- **Documentation:** Amendment Fusion section.

### D57 — Desktop authentication

- **Substance:** Refresh tokens stored exclusively in native-host secure storage. Access tokens short-lived and memory-only. Prefer host-mediated cloud requests so the renderer does not directly handle tokens. Sandboxed renderer and narrow IPC. Server revalidates authentication, permissions, billing, and entitlements. Local editing remains independent of cloud authentication.
- **Original owner direction:** Later numbered owner register D57.
- **Original numbered approval:** `APPROVED`
- **Current authoritative status:** `APPROVED`
- **Technical validation:** Tauri secure storage later.
- **Implementation:** Partial. Electron `SessionStore` keeps refresh token in main process. Local-edit independence absent.
- **Evidence:** `apps/desktop/src/main/session-store.ts`; ADR-007.
- **Documentation:** Amendment §7.

### D58 — Local-only first launch

- **Substance:** Users can create, edit, save, and export projects without an account. Cloud-dependent features require authentication.
- **Original owner direction:** Later numbered owner register D58.
- **Original numbered approval:** `APPROVED`
- **Current authoritative status:** `APPROVED`
- **Technical validation:** Local identity specification.
- **Implementation:** Absent. Signed-out users see `AuthScreen` only.
- **Evidence:** `packages/ui/src/App.tsx`.
- **Documentation:** Historical amendment owner-pending wording is not current status. Stage 2 blueprint records the later numbered owner decision.

### D59 — AI generation reconciliation

- **Substance:** Durable reconciliation for provider success but missing output registration; upload success but database finalisation failure; duplicate retries and duplicate charging; reservation expiry; partial or cancelled success; orphaned assets. Use stable generation IDs and idempotency. Never double-charge. Do not charge for output that was not successfully registered and delivered under the agreed rules. Do not leave abandoned reservations. Direction is approved; verify whether implementation has a dedicated reconciler.
- **Original owner direction:** Later numbered owner register D59.
- **Original numbered approval:** `APPROVED` / `VALIDATE`
- **Current authoritative status:** `APPROVED` / `VALIDATE`
- **Technical validation:** Failure-case verification.
- **Implementation:** Partial idempotency exists. A dedicated reconciler was not found in prior implementation review. This Stage 1 pass did not re-audit every billing path.
- **Documentation:** Amendment §8.

### D60 — Generation lease after local cutover

- **Substance:** AI generation does not require the editing/collaboration lease. It still requires cloud authentication, entitlement, credit reservation/settlement, and permissions. The local project remains authoritative.
- **Original owner direction:** Later numbered owner register D60.
- **Original numbered approval:** `APPROVED`
- **Current authoritative status:** `APPROVED`
- **Technical validation:** Post-cutover command path.
- **Implementation:** Current generation requires lease. `GenerateImageCommand.requiresLease = true`; `ProjectScreen.tsx` `canGenerate` requires held lease.
- **Documentation:** Historical amendment owner-pending wording is not current status. Stage 2 blueprint records the later numbered owner decision.

### D61 — Proxy ladder

- **Substance:** Support 1080p, 720p, 540p, and 360p proxy tiers where useful. Adaptive playback and manual override. Never modify masters. Exports use masters by default. Exact defaults and switching thresholds require benchmarks.
- **Original owner direction:** Later numbered owner register D61.
- **Original numbered approval:** `OWNER_DIRECTION_SELECTED` / `VALIDATE`
- **Current authoritative status:** `OWNER_DIRECTION_SELECTED` / `VALIDATE`
- **Technical validation:** Defaults and switching thresholds. No invented thresholds.
- **Implementation:** Single default 960 proxy. `packages/media-local/src/proxy.ts`.
- **Documentation:** Amendment.

### D62 — Release gates

- **Substance:** Before stable public release, Project Management, Media, Cut, Edit, Fusion, Color, Fairlight, Deliver, and AI Studio must have meaningful, tested end-to-end workflows. Private alpha and beta releases may contain unfinished capabilities if those limitations are clearly identified.
- **Original owner direction:** Later numbered owner register D62.
- **Original numbered approval:** `APPROVED`
- **Later supporting direction:** Later authority for D38.
- **Current authoritative status:** `APPROVED`
- **Technical validation:** Acceptance tests.
- **Implementation:** Not met. Audit §5.
- **Documentation:** Stage 2 blueprint §8.10 records D62. Historical amendment release-gate `PROPOSAL` wording is not current status.

---

## 7. 21 December 2026 additional owner-approved decisions

These decisions were supplied as unnumbered owner direction. They are not assigned new D identifiers.

### 7.1 Managed media storage

- **Status:** `APPROVED`
- **Substance:** Project-owned managed media and assets reside in the project folder. Proxies, caches, and temporary renders reside in application-managed storage. Import defaults to referencing media in place. Users may optionally copy media into managed project storage. Originals are preserved. Relinking is hash-verified.
- **Evidence:** Final Architecture Reconciliation additional decisions; Stage 1 authorisation restates the same managed-media rules.
- **Related numbered decisions:** D23, D50, D54.
- **Specification remaining:** Managed-copy packaging and project-folder layout details.
- **Implementation:** Partial. Imported masters register as `LOCAL_ONLY`. Device bindings live in Electron JSON. No managed project-folder copy path.
- **Documentation lag:** ADR open list and older quota notes do not record this policy as current authority.

### 7.2 Subscription structure

- **Status:** `PARTIALLY APPROVED` / `COMMERCIAL ECONOMICS DEFERRED`
- **Substance:** Tiers are Free, Creator, and Professional. Exact prices, credit allowances, and feature boundaries remain deferred pending operating-cost modelling.
- **Evidence:** Final Architecture Reconciliation; Stage 1 authorisation.
- **Implementation:** Seed creates `free`, `creator`, `professional`, and extra `studio`. `Plan.monthlyAllowanceCredits` is nullable. `apps/api/src/seed.ts`; `apps/api/prisma/schema.prisma`.
- **Do not invent:** prices, allowances, or feature-boundary numbers.

### 7.3 Non-generation AI credit policy

- **Status:** Owner direction approved; exact limits and specifications remain unresolved / `VALIDATE`
- **Substance:** Brief interpretation is included in subscription allowances and is not charged per operation. Media indexing is included, subject to reasonable usage limits. Lightweight deterministic inspect-frame extraction is included. Inspect-frame packs involving substantial model inference or generation consume credits. Users must see the cost before execution.
- **Evidence:** Final Architecture Reconciliation; Stage 1 authorisation uses equivalent substance and records exact limits as unresolved.
- **Implementation:** Current credit behaviour is not reconciled to this policy in this Stage 1 pass.
- **Documentation lag:** ADR open list still asks whether brief interpretation, media indexing, and inspect-frame packs consume credits.

### 7.4 Account deletion

- **Status:** Owner direction approved; detailed workflow and specification remain outstanding
- **Substance:** A 30-day recovery window applies after an account deletion request. During the window, the account is deactivated and cloud data is scheduled for permanent deletion. The user can cancel deletion by recovering the account during the recovery period. After 30 days, deletion proceeds, subject to clearly disclosed legal and security retention requirements.
- **Evidence:** Final Architecture Reconciliation; Stage 1 authorisation.
- **Implementation:** Current deletion workflow was not verified as this policy in this Stage 1 pass.
- **Documentation lag:** ADR open list still lists account-deletion recovery window as open.

### 7.5 Free-account inactivity

- **Status:** Owner direction approved; inactivity thresholds, warning schedule, and cloud retention remain unresolved
- **Substance:** Do not automatically delete projects or local files solely because a free account is inactive. Send advance warnings before restricting cloud services. Cloud-dependent services may eventually be restricted or suspended under a clearly published policy. Preserve local project access, editing, saving, and exporting.
- **Evidence:** Final Architecture Reconciliation; Stage 1 authorisation.
- **Related decisions:** D29, D58.
- **Implementation:** Not implemented as this policy.
- **Documentation lag:** ADR open list still lists free-account inactivity policy as open.

### 7.6 Storage quota

- **Status:** Policy `APPROVED`; exact plan quotas `DEFERRED`
- **Substance:** Cloud-hosted assets count against subscription storage. Local-only project media does not count. Local proxies, caches, and temporary renders do not count. Cloud-generated assets retained in managed cloud storage count. Confirmed deletion of cloud assets releases quota. Exact plan quotas remain deferred.
- **Evidence:** Architecture Documentation Reconciliation Plan proposal request; Stage 1 authorisation.
- **Implementation:** Current quota notes remain alpha/ops or historical spec text.
- **Documentation lag:** ADR open list still asks whether local-only assets affect storage quota.

---

## 8. Deferred decisions and unresolved commercial or product parameters

### 8.1 Deferred, not rejected

| Item | Status | Notes |
|---|---|---|
| Next.js web client | Historical deferral; numbered D43 `TRACEABILITY REQUIRED` | Deferred from the current transition. Not rejected. |
| Native mobile applications | Historical explicit deferral; numbered D44 `TRACEABILITY REQUIRED` | ADR-026: deferred until desktop spike proves the loop. Not rejected. |
| Plugin SDK / marketplace | Historical later/deferral; numbered D45 `TRACEABILITY REQUIRED` | Later broader direction: later capability. |
| Redis application use | Historical audit `DEFER`; numbered D34 `TRACEABILITY REQUIRED` | Later measured-need direction. Not a source of truth. |
| Tauri 2 migration | Later selected host; migration deferred until parity | Underlying D03 direction selected; numbered D03 unverified. |
| GStreamer adoption | Not adopted | Optional reference only under later broader direction. |
| wgpu production compositor | Selected only if benchmarks prove benefit | D31. Not an unconditional adoption. Older blueprint D07 wgpu label is historical assistant numbering, not this register’s D07. |
| Cloud edit sync implementation | Optional and later | Underlying D36 direction selected; numbered D36 unverified. |
| AWS production rollout | Direction selected later; rollout later | Numbered D37 unverified. Region unspecified. |
| Fusion node graphs, tracking, keying | Deferred by D56 | MVP composite scope is selected. |
| Linux | Historical PRD/roadmap deferral | Not re-decided in the December numbered register. |
| Exact prices, allowances, feature boundaries | `COMMERCIAL ECONOMICS DEFERRED` | Tiers selected. |
| Exact storage quotas and limits | `DEFERRED` | Quota policy selected. |
| Credit weights and provider commercial terms | Remain open in ADR register | Not decided by this Stage 1 material. |
| Production region and cloud backup design details | Unspecified unless separately decided | AWS-first direction does not select region. |

### 8.2 Unresolved parameters that are not reopened architecture choices

- Exact non-generation usage limits.
- Account-deletion workflow specification and disclosed retention details.
- Free-account inactivity thresholds, warning schedule, and cloud retention.
- D51 backup cadence and retention values.
- D53 drop-frame specification.
- D56 Fusion schema, units, and serialization. These specification details do not reopen the selected Fusion direction.
- D26 numbered traceability, unless the owner later confirms the identifier. D26 appeared on the first numbered owner list and was omitted from the later complete numbered register. Original numbered approval remains `TRACEABILITY REQUIRED`.
- Numbered confirmation of D01–D06, D10–D21, D25, D34, and D36–D45, if the owner wants those identifiers recorded as originally approved.

These items do not reopen D07–D09, D22–D24, D27–D33, D35, or D46–D62.

---

## 9. Technical validation requirements

No validation listed here has passed. No numerical threshold is invented.

| ID / topic | What must be validated | Why | Evidence of success | Release gate? |
|---|---|---|---|---|
| D07 | Continuous benchmark harness and baselines on 8 GB iGPU and stronger Windows/macOS systems | Thresholds must come from measurement | Repeatable suite covering the listed workloads | Yes, before replacement claims and stable performance claims |
| D08 | Separate-process versus in-process engine | Owner preferred separate process, with evidence exception | IPC, playback, crash recovery, and resource measurements | Yes, before engine integration freeze |
| D09 | Audio-master clock behaviour | Direction selected; playback correctness unproven | Drift, underrun, device-loss, and seek tests; playhead unmoved by drift correction | Yes, before professional playback claims |
| D22 | CLI encode versus engine encode | CLI allowed only if conforming | Shared rendering-conformance suite and prototype comparison | Yes, before export-path freeze |
| D30 | FFmpeg/codec licensing and patents | Legal clearance outstanding | LGPL/GPL audit, patent review, SBOM, specialist legal review | Yes, before commercial distribution |
| D31 | Hardware decode and wgpu | CPU baseline selected; GPU benefit unproven | 4K/iGPU fallback tests; GPU-effect benchmarks | Hardware decode with fallback before 4K claims; wgpu not required |
| D32 | Local DB encryption design | Direction selected; recovery and portability unproven | Threat model, backup/recovery, cross-device tests | Yes, before shipping local project DB |
| D33 | Numerical performance targets | Direction forbids invented numbers | Baseline report and derived tiered targets | Yes, before published performance claims |
| D49 | SQLite WAL / `synchronous=FULL` durability | Crash and power-loss behaviour unproven | Crash, power-loss, migration, and backup tests | Yes, before local authority |
| D52 | Canonical TypeScript domain package | Direction selected; boundaries unspecified | Shared command conformance between desktop and cloud | Yes, before dual local/cloud apply paths |
| D55 | Rendering tolerances | Equivalent output required; numbers unset | CPU/GPU tolerance measurements and conformance suite | Yes, before preview/export equivalence claims |
| D56 | Fusion schema, units, serialization | Capabilities selected; contract unspecified | Reviewed schema and cycle-detection tests | Yes, before Fusion implementation freeze |
| D59 | Generation reconciliation | Direction approved; dedicated reconciler not verified | Failure-case tests: missing registration, duplicate charge, reservation expiry, orphans | Yes, before billing correctness claims |
| D61 | Proxy ladder defaults and switching | Tiers selected; thresholds unmeasured | Playback benchmarks and master-untouched export checks | Yes, before published proxy defaults |
| D02 / D03 | Electron-to-Tauri parity | Migration forbidden before measured parity | Windows then macOS feature and performance parity | Yes, before host migration |
| D04 / D05 | Native engine and FFmpeg libraries | Current path is CLI | Decode/seek/sync prototype that is not CLI-only | Yes, before native-engine claims |
| 21 Dec non-generation limits | Reasonable usage limits | Direction approved; limits unspecified | Specified limits and cost disclosure | Product specification gate |
| 21 Dec deletion workflow | Retention and deletion workflow | Direction approved; workflow unspecified | Specified recovery, cancellation, and retention behaviour | Product specification gate |
| 21 Dec inactivity | Thresholds, warnings, cloud retention | Direction approved; parameters unspecified | Published schedule and local-access preservation tests | Product specification gate |

D23, D24, D27, D28, D29, D35, D47, D48, D50, D51, D53, D54, D57, D58, D60, and D62 still need specification or tests. Those needs do not make the owner direction unapproved.

---

## 10. Implementation status and evidence requirements

Approved direction is not implemented merely because it is approved.

| Capability | Target authority | Current implementation | Evidence requirement already used |
|---|---|---|---|
| React + TypeScript UI | D01 direction selected; numbered ID unverified | Implemented | `packages/ui`, `apps/desktop` |
| Electron host | D02 direction selected; numbered ID unverified | Implemented | `apps/desktop/package.json` |
| Tauri 2 host | D03 direction selected; numbered ID unverified | Not started | No Tauri product files found |
| Rust media engine | D04 direction selected; numbered ID unverified | Absent | `packages/media-local` CLI engine |
| FFmpeg libraries | D05 direction selected; numbered ID unverified | Partial CLI only | `packages/media-local/src/ffmpeg.ts` |
| GStreamer | D06 non-adoption selected; numbered ID unverified | Absent | Product search found no GStreamer usage |
| Benchmarks | D07 selected / VALIDATE | Absent | Audit §5 unmeasured |
| Engine process | D08 selected / VALIDATE | Absent | No Rust engine |
| Clock master | D09 selected / VALIDATE | Absent | HTML preview |
| NestJS / Temporal / Python | D10–D12 directions selected; numbered IDs unverified | Implemented, Python providers partial | Audit §5 |
| Postgres cloud authority | D13 direction selected; numbered ID unverified | Partial; also current edit store | Audit §5; ADR-004 |
| SQLite local authority | D14 direction selected; numbered ID unverified | Absent | Audit §5 |
| Offline editing | D16 direction selected; numbered ID unverified | Absent | `ProjectScreen.tsx` lease gate |
| Local-only launch | D58 APPROVED | Absent | `packages/ui/src/App.tsx` |
| Hybrid import | D23 APPROVED | Partial reference + hash relink | `apps/desktop/src/main/local-media.ts` |
| Multiple sequences | D24 APPROVED | Absent | One `Composition?` per project |
| Linked A/V default | D35 APPROVED | Contrary | `AddClipCommand` |
| Durable undo | D42 direction selected; numbered ID unverified | Latest-only | `undo.commands.ts` |
| Fusion | D56 APPROVED / VALIDATE | Absent | Composite tab disabled |
| Proxy ladder | D61 selected / VALIDATE | Single 960 proxy | `proxy.ts` |
| Generation without edit lease | D60 APPROVED | Contrary | `GenerateImageCommand.requiresLease = true` |
| Desktop tokens | D57 APPROVED | Partial | `session-store.ts` |
| Plans | Free / Creator / Professional selected | Seed includes extra `studio`; allowances null | `apps/api/src/seed.ts` |
| Seven workspaces + PM + AI Studio | D62 APPROVED | Not met | Audit §5 |

Implementation statuses in this section are preliminary findings from the cited Stage 1 and Stage 3 review evidence against HEAD `647b391e65b57ac5c3b93c6f2e873641c57e2f89`. The Stage 3 source-level audit later completed. That completion is not a complete verification of later dirty or untracked working-tree changes. Current dirty `packages/ui/src/App.tsx` contains signed-out local-project routing that Stage 3 and this table recorded as absent. That later working-tree behaviour is not marked Implemented in this HEAD table. Later M1 verification applied to the current working tree, not necessarily to HEAD `647b391e65b57ac5c3b93c6f2e873641c57e2f89`. M1 results and qualifications are recorded in Section 11. Billing, deletion, credit, quota, and generation-reconciliation behaviour still require further source-level verification where Stage 3 left them unverified. This register does not claim that every billing, deletion, quota, or reconciliation path was re-audited. Existing findings above remain in force as HEAD/Stage 3 findings.

---

## 11. Change history and owner-review notes

| Date | Event |
|---|---|
| 4 December 2026 | Historical PRD, system architecture spec, and roadmap recorded desktop-first product, later web, and deferred native mobile / plugin marketplace. |
| 18 December 2026 | ADR-026 accepted. Native mobile apps deferred until a desktop spike proves the loop. |
| 21 December 2026 | Checkpoint 1 owner target list supplied unnumbered transition directions. |
| 21 December 2026 | Architecture Transition Audit approved with five amendments. Existing `DEFER` classifications kept unless amended. |
| 21 December 2026 | Final Architecture Review required five corrections and used assistant `R` identifiers. |
| 21 December 2026 | Blueprint and Phase A amendment created as proposed documents. Numbered D01–D62 labels in those files are assistant labels unless later owner-numbered. |
| 21 December 2026 | Later numbered owner register selected D07–D09, D22–D24, D27–D33, D35, and D46–D62, plus broader unnumbered directions. |
| 21 December 2026 | Additional owner decisions recorded for managed media, tiers, non-generation credits, deletion, inactivity, and quota policy. |
| 21 December 2026 | Stage 1 authorised. This register created. Existing architecture documents, ADRs, and source were not modified. |
| 21 December 2026 | Stage 1 owner-authorised corrections: D07 identifier collision clarified; D26 traceability clarified; implementation-status limitation notice added. Only this register was modified. |
| 21 December 2026 | Owner accepted ADR-032 through ADR-040 as `ACCEPTED` architecture decision records, including their existing qualifications and outstanding validation requirements. Acceptance does not complete technical validation, does not change any `OWNER_DIRECTION_SELECTED`, `TRACEABILITY REQUIRED`, or `VALIDATE` status, and does not authorise implementation. |
| 21 December 2026 | Stage 2 documentation later authorised and produced. Owner review of that Stage 2 text remains pending. |
| 21 December 2026 | Stage 3 source-level audit later authorised and completed against HEAD `647b391e65b57ac5c3b93c6f2e873641c57e2f89`. Audit completion is not Checkpoint B acceptance. |
| 21 December 2026 | Documentary closure pass corrected stale present-tense lag notes in this register. Decision statuses were not changed. Checkpoint B remains pending owner review. |
| 21 December 2026 | Owner accepted Checkpoint B. The Owner Decision Register is accepted with its existing qualifications. Original numbered approval remains `TRACEABILITY REQUIRED` for D01–D06, D10–D21, D25–D26, D34, and D36–D45 wherever original numbered approval has not been established. D43 and D44 retain historical deferred status and are not rejected. Later numbered owner decisions remain closed. Deferred commercial economics remain deferred. Stage 3 audit completion is current-state inspection evidence, not Stage 2 acceptance or implementation authorisation. Checkpoint B acceptance does not accept the Stage 2 blueprint and does not authorise implementation, Stage 4, migrations, or application-code changes. |
| 21 December 2026 | Owner accepted Stage 2. `TARGET_ARCHITECTURE_BLUEPRINT.md` is accepted as the project's approved architectural direction, subject to all outstanding validation and specification gaps. Acceptance is architectural only. It does not resolve `VALIDATE` items, invent missing specifications, change `TRACEABILITY REQUIRED` statuses, reopen deferred decisions, or change deferred commercial economics. Stage 3 remains current-state evidence, not proof that every architectural choice has been validated. Stage 2 acceptance does not authorise migrations, implementation, Stage 4, or application-code changes. Any future implementation milestone requires separate, explicit owner authorisation with bounded scope. |
| 21 December 2026 | Owner authorised Stage 4 planning and repository reconciliation only. Stage 4 planning was completed. The owner later accepted the Stage 4 planning package as the approved basis for subsequent engineering planning, subject to existing verification limitations, unresolved validation and specification gaps, existing `TRACEABILITY REQUIRED`, `VALIDATE`, and deferred statuses, the distinction between source-inspected and runtime-verified functionality, and separate owner authorization for every implementation milestone. M1 verification later received separate owner authorisation for execution. Stage 5 implementation remains unauthorized. |
| 21 December 2026 | Owner accepted M1 verification as completed with qualifications, and retained the existing JSON local-editing path as the interim implementation pending M2 specifications. Verification applies to the current working tree, not necessarily the checked-out Git commit. JSON is not approved as the permanent architecture. No SQLite migration or implementation is authorised. M2 and Stage 5 remain unauthorised by that acceptance. |
| 21 December 2026 | Owner authorised M2 specification/planning only. No SQLite, application-code changes, or M3. The proposed M2 specification was later accepted as written. M2 implementation remains unauthorised. |
| 21 December 2026 | Owner accepted the M2 specification as written. Open M2 decisions remain open. Proposed M2 records remain proposals, not accepted ADRs. M3, SQLite, package extraction, and implementation remain unauthorised by that acceptance. |
| 21 December 2026 | Owner authorised M3 specification/planning only. No application-code changes, export implementation, SQLite, tests, builds, or Git operations. The proposed M3 specification is pending owner review. M3 implementation remains unauthorised. |
| 21 December 2026 | Owner accepted the M3 specification as written and authorised bounded M3 implementation: interim JSON PM retained; rename via `updateName`; local MP4 export via existing LocalMediaStore/`compileComposition`/save dialog; masters only; fail closed on missing media; no SQLite, schema changes, interchange, delete/archive/duplicate/package, commits, or M4. |
| 22 December 2026 | Owner authorised M4 specification/planning only. No application-code changes, harness implementation, tests, builds, SQLite, D33 target publication, or Git operations. The proposed M4 specification was later accepted as written. M4 implementation remains unauthorised. |
| 22 December 2026 | Owner accepted the M4 specification as written. Open M4 decisions remain open. Proposed M4 records remain proposals, not accepted ADRs. M4 implementation, Stage 5, SQLite, package extraction, and application-code changes remain unauthorised by that acceptance. |

Stage 5 Batch 2 ADR acceptance:

The product owner accepted ADR-032 through ADR-040. Their status is `ACCEPTED`. This register previously contained no `PROPOSED` status entry for those records. This acceptance record does not rewrite their decision wording.

| Record | Status |
|---|---|
| ADR-032 Desktop host and client | `ACCEPTED` |
| ADR-033 Contracts and canonical domain package | `ACCEPTED` |
| ADR-034 Identity and local-only launch | `ACCEPTED` |
| ADR-035 Project ownership qualification | `ACCEPTED` |
| ADR-036 Permissions and local editing | `ACCEPTED` |
| ADR-037 Project graph qualification | `ACCEPTED` |
| ADR-038 Command catalogue and local or cloud adapters | `ACCEPTED` |
| ADR-039 Product surfaces | `ACCEPTED` |
| ADR-040 Workspaces, engine, and branding | `ACCEPTED` |

Acceptance includes the existing qualifications and outstanding validation requirements in those records. It does not complete technical validation. It does not change any `OWNER_DIRECTION_SELECTED`, `TRACEABILITY REQUIRED`, or `VALIDATE` status. It does not authorise implementation. ADR-028 through ADR-031 remain `ACCEPTED`. Historical ADR-001 through ADR-027 remain historical records.

Checkpoint B acceptance:

The product owner accepted Checkpoint B on 21 December 2026. The Owner Decision Register is accepted with its existing qualifications.

Qualifications of that acceptance:

1. The Owner Decision Register is accepted with its existing qualifications.
2. Original numbered approval evidence remains `TRACEABILITY REQUIRED` for D01–D06, D10–D21, D25–D26, D34, and D36–D45 wherever the original numbered approval has not been established.
3. D43 and D44 retain their historical deferred status. They are not rejected.
4. Later numbered owner decisions remain closed.
5. Deferred commercial economics remain deferred.
6. Stage 3 audit completion is evidence of current-state inspection, not Stage 2 acceptance or implementation authorization.
7. This Checkpoint B acceptance does not accept the Stage 2 blueprint.
8. This acceptance does not authorize implementation, Stage 4, migrations, or changes to application code.

The earlier Checkpoint B review notes remain historical process notes. Register D07 still means performance benchmarking, and wgpu still belongs under D31. D26 original numbered approval remains `TRACEABILITY REQUIRED`, while D56 remains the selected Fusion direction. Implementation statuses remain preliminary Stage 1/Stage 3 findings against HEAD `647b391e65b57ac5c3b93c6f2e873641c57e2f89`. Later dirty or untracked working-tree behaviour remains unverified.

**Stop.** Checkpoint B is accepted with the qualifications above. Stage 2 was later accepted as architectural direction, subject to the Stage 2 qualifications below. Stage 4 planning was later authorised, completed, and accepted, subject to the Stage 4 qualifications below. M1 verification was later accepted as completed with qualifications. Runtime implementation remains unauthorised.

Stage 2 acceptance:

The product owner accepted Stage 2 on 21 December 2026. `TARGET_ARCHITECTURE_BLUEPRINT.md` is accepted as the project's approved architectural direction, subject to all outstanding validation and specification gaps. This is architectural acceptance only. It is not implementation authorization.

Qualifications of that acceptance:

1. All outstanding `VALIDATE` items remain open until supported by evidence and resolved through the existing owner-decision process.
2. Missing specifications remain open. Do not invent decisions or silently fill gaps.
3. Existing `TRACEABILITY REQUIRED` statuses remain unchanged.
4. Historical deferred decisions remain deferred.
5. Commercial economics remain deferred.
6. Stage 3 audit completion remains current-state evidence, not proof that every architectural choice has been validated.
7. The blueprint does not authorize migrations, implementation, or application-code changes.
8. Any future implementation milestone requires separate, explicit owner authorization with bounded scope.

Outstanding specification and validation areas include, but are not limited to:

- Electron/Tauri parity and the conditions for any future migration.
- SQLite durability and transaction semantics.
- TypeScript domain package boundaries.
- Rust/FFmpeg native engine interfaces and responsibilities.
- Cloud projection and local/cloud authority boundaries.
- Fusion and D26 schema units and serialization.
- Local identity, permissions, and handoff protocols.
- Managed-copy packaging and project folder layout.
- Backup cadence and retention.
- Numerical tolerances and AWS region selection.

These areas remain open. Stage 2 acceptance does not mark them resolved.

**Stop.** Checkpoint B remains accepted. Stage 2 is accepted as architectural direction with the qualifications above. Stage 4 planning was later authorised, completed, and accepted, subject to the Stage 4 qualifications below. M1 verification was later accepted as completed with qualifications. Migrations and runtime implementation remain unauthorised.

Stage 4 planning authorization, completion, and acceptance:

The product owner authorised Stage 4 planning and repository reconciliation. That planning work is complete. The product owner accepted the Stage 4 planning package on 21 December 2026 as the approved basis for subsequent engineering planning.

Accepted Stage 4 planning documents:

- `docs/architecture/STAGE_4_REPOSITORY_INVENTORY.md`
- `docs/architecture/STAGE_4_GAP_AND_VALIDATION.md`
- `docs/architecture/STAGE_4_IMPLEMENTATION_ROADMAP.md`

Recorded process status:

| Stage | Status |
|---|---|
| Stage 1 / Checkpoint B | Accepted |
| Stage 2 | Accepted architectural direction, subject to qualifications |
| Stage 3 | Current-state audit completed |
| Stage 4 planning | Authorized and completed |
| Stage 4 planning package | Accepted by owner |
| M1 verification | Accepted / completed with qualifications |
| Interim JSON local-editing path | Retained as interim implementation; not permanent architecture |
| M2 specification/planning | Authorized and completed |
| M2 specification | Accepted as written; open M2 decisions remain open |
| M2 implementation | Not authorized |
| M3 specification/planning | Authorized and completed |
| M3 specification | Accepted as written |
| M3 implementation | Authorized and completed for bounded accepted scope; see Section 11 verification |
| M4 specification/planning | Authorized and completed |
| M4 specification | Accepted as written; open M4 decisions remain open |
| M4 implementation | Not authorized |
| Stage 5 implementation | Not authorized |
| M5 and later milestones | Not authorized |

Qualifications of Stage 4 planning-package acceptance:

1. Existing verification limitations remain in force. Stage 4 inspected source and did not execute product tests, builds, or runtime verification.
2. Unresolved architecture validation and specification gaps remain open.
3. Existing `TRACEABILITY REQUIRED`, `VALIDATE`, and deferred statuses remain unchanged.
4. Source-inspected functionality remains distinct from runtime-verified functionality. Working-tree local-editing behaviour is not marked Implemented by this acceptance.
5. Every implementation milestone, including M1, requires separate owner authorization.
6. Acceptance of the planning package does not authorise M1 tests, builds, runtime experiments, Stage 5 implementation, migrations, or application-code changes.

M1 — Verify Existing Local Path and Harness — was not authorised by Stage 4 planning-package acceptance. The owner later authorised M1 verification execution separately. That later M1 acceptance is recorded below.

**Stop.** Checkpoint B remains accepted. Stage 2 remains accepted as architectural direction with its qualifications. Stage 3 remains completed current-state inspection. Stage 4 planning is authorized and completed. The Stage 4 planning package is accepted by the owner. Stage 4 qualifications remain in force. M1 verification was later accepted as completed with qualifications. M2 planning was later authorised separately. Stage 5 implementation is not authorized.

M1 verification acceptance and interim JSON retention:

The product owner authorised M1 verification execution. That verification was completed. The product owner accepted M1 verification on 21 December 2026 as completed with qualifications, and approved retention of the existing JSON local-editing path as the interim implementation pending M2 specifications.

Recorded decisions:

1. **M1 verification.** Status: `ACCEPTED` / `COMPLETED WITH QUALIFICATIONS`. Verification applies to the current working tree, not necessarily the checked-out Git commit `647b391e65b57ac5c3b93c6f2e873641c57e2f89`. HEAD implementation statuses in Section 10 remain HEAD/Stage 3 findings.
2. **Interim JSON implementation.** The existing JSON local-editing path is retained as the interim implementation. This is not approval of JSON as the permanent architecture. Its status remains subject to M2 specifications and validation. D14 SQLite plus filesystem remains the selected eventual local-authority direction. No SQLite migration or implementation is authorized.

Preserved M1 verification results:

- Branch `architecture/transition-dec-2026` and HEAD `647b391e65b57ac5c3b93c6f2e873641c57e2f89` matched the Stage 4 baseline. Pre-existing dirty and untracked work was preserved.
- Working desktop `node:test` invocation was `pnpm exec tsx --test` from `apps/desktop`. Local project, content, journal, editing, media-binding, and IPC tests passed: 12 + 30 + 2.
- UI local timeline tests passed: 7. Full `@acp/ui` tests passed: 14. `@acp/media-local` 9, `@acp/contracts` 11, API unit 6, AI-worker pytest 22, evals 2, and API integration 34 passed.
- Package typechecks and ESLint for desktop, UI, contracts, media-local, and API passed. Desktop build passed.
- Playwright `local-projects.spec.ts` passed all 8 tests, including signed-out create/list/restart, corrupt manifests, bridge restrictions, import, edit/undo/redo, checkpoint/missing media/relink, tracks/linking/snapping, and the signed-in local-project case.
- Cloud regression passed: `workspace.spec.ts`, `journey.spec.ts`, `local-first.spec.ts`, and API integration coverage for leases, commands, undo, and generation workflows.
- No product or local-path test failure was recorded. No application code, tests, or dependencies were changed by the verification task.

Qualifications of M1 acceptance. These remain open. They are not downgraded, erased, or silently resolved:

1. `prisma migrate deploy` was invoked against `creative_platform_test` despite the M1 prohibition on migrations. No pending migrations or schema changes were reported. This is an authorization-boundary deviation.
2. Generated artifacts were overwritten or written during verification, including desktop build output, Playwright results, and API test-cache output. Their previous contents have not been confirmed as recoverable or preserved. Recovery is not claimed.
3. The Python formatting check failed on the existing `services/ai-worker/src/ai_worker/contracts.py`. Ruff lint passed.
4. Root-level Turbo checks were not completed.
5. All other verification limitations and untested areas remain open as documented in the M1 report, including: package-level checks used instead of root Turbo checks; API rebuild not run; no dedicated proxy tests; proxy generation not asserted; hash-string relink matching not separately asserted beyond same-file success and mismatch confirmation; unreadable and unsupported media UI states not Playwright-tested; interrupted-write recovery covered by unit tests rather than Playwright; local export / D58 export absent from the local editor; cloud desktop UI undo/trim/split not a dedicated Playwright journey; `@acp/evals` typecheck not run; `@acp/media-local` has no lint script; API unit coverage limited to the model-registry suite; no separate human manual launch outside Playwright; live providers, macOS, and installer packaging out of scope; `LocalProjectScreen.tsx` remains unused by `App.tsx`.

This acceptance does not authorise M2, Stage 5 implementation, SQLite migration, application-code changes, artifact recovery, or Git operations.

**Stop.** Checkpoint B remains accepted. Stage 2 remains accepted as architectural direction with its qualifications. Stage 3 remains completed current-state inspection. Stage 4 planning is authorized and completed. The Stage 4 planning package is accepted by the owner. M1 verification is accepted and completed with qualifications. The existing JSON local-editing path is retained as the interim implementation, not as the permanent architecture. M2 planning was later authorised separately. Stage 5 implementation and SQLite migration are not authorized.

M2 specification/planning authorization:

The product owner authorised M2 specification/planning only on 21 December 2026. The authorised scope is documentation and specification. SQLite introduction, application-code changes, and M3 are excluded.

Proposed M2 specification: [`M2_LOCAL_AUTHORITY_IDENTITY_DOMAIN_SPEC.md`](M2_LOCAL_AUTHORITY_IDENTITY_DOMAIN_SPEC.md). That document was pending owner review at planning time. It is not accepted by this planning authorisation.

This planning authorisation does not accept the M2 specification, does not resolve open M2 decisions, and does not authorise M3, SQLite migration, package extraction, ADR rewrites, or application-code changes.

**Stop.** Checkpoint B remains accepted. Stage 2 remains accepted as architectural direction with its qualifications. Stage 3 remains completed current-state inspection. Stage 4 planning is authorized and completed. The Stage 4 planning package is accepted by the owner. M1 verification is accepted and completed with qualifications. The existing JSON local-editing path is retained as the interim implementation, not as the permanent architecture. M2 specification/planning is authorized. Later M2 specification acceptance is recorded below. M2 implementation, M3, Stage 5 implementation, and SQLite migration are not authorized.

M2 specification acceptance:

The product owner accepted the M2 specification as written on 21 December 2026. Acceptance is specification-only. It does not authorise M3, SQLite, or implementation.

Accepted M2 specification: [`M2_LOCAL_AUTHORITY_IDENTITY_DOMAIN_SPEC.md`](M2_LOCAL_AUTHORITY_IDENTITY_DOMAIN_SPEC.md).

This acceptance does not close open M2 decisions, does not convert proposed records P-M2-01 through P-M2-09 into accepted ADRs, does not resolve `VALIDATE`, `TRACEABILITY REQUIRED`, deferred, or commercial-deferral items, and does not authorise M3, SQLite migration, package extraction, ADR rewrites, or application-code changes.

**Stop.** Checkpoint B remains accepted. Stage 2 remains accepted as architectural direction with its qualifications. Stage 3 remains completed current-state inspection. Stage 4 planning is authorized and completed. The Stage 4 planning package is accepted by the owner. M1 verification is accepted and completed with qualifications. The existing JSON local-editing path is retained as the interim implementation, not as the permanent architecture. M2 specification/planning is authorized and completed. The M2 specification is accepted as written. Open M2 decisions remain open. M2 implementation is not authorized. Later M3 planning is recorded below. Stage 5 implementation and SQLite migration are not authorized.

M3 specification/planning authorization:

The product owner authorised M3 specification/planning only on 21 December 2026. The authorised scope is documentation and specification for Project Management and local export. Application-code changes, export implementation, SQLite, tests, builds, migrations, and Git operations are excluded.

Proposed M3 specification: [`M3_LOCAL_PROJECT_MANAGEMENT_EXPORT_SPEC.md`](M3_LOCAL_PROJECT_MANAGEMENT_EXPORT_SPEC.md). That document is pending owner review. It is not accepted by this planning authorisation.

This planning authorisation does not accept the M3 specification, does not resolve open M3 decisions, does not close open M1 qualifications or open M2 decisions, and does not authorise M3 implementation, SQLite migration, package extraction, ADR rewrites, or application-code changes.

**Stop.** Checkpoint B remains accepted. Stage 2 remains accepted as architectural direction with its qualifications. Stage 3 remains completed current-state inspection. Stage 4 planning is authorized and completed. The Stage 4 planning package is accepted by the owner. M1 verification is accepted and completed with qualifications. The existing JSON local-editing path is retained as the interim implementation, not as the permanent architecture. M2 specification/planning is authorized and completed. The M2 specification is accepted as written. Open M2 decisions remain open. M3 specification/planning is authorized. Later M3 specification acceptance and implementation are recorded below. M2 implementation, Stage 5 implementation, and SQLite migration are not authorized by this planning authorisation.

M3 specification acceptance and implementation authorisation:

The product owner accepted the M3 specification as written on 21 December 2026 and separately authorised bounded M3 implementation the same day.

Accepted M3 specification: [`M3_LOCAL_PROJECT_MANAGEMENT_EXPORT_SPEC.md`](M3_LOCAL_PROJECT_MANAGEMENT_EXPORT_SPEC.md).

Owner-selected implementation choices for the authorised M3 scope:

1. Retain interim JSON local Project Management list/create/open/edit/save.
2. Include local project rename via existing `updateName`.
3. Local MP4 export only, using existing `LocalMediaStore`, `compileComposition`, and the host save dialog.
4. Masters only. No proxy export option.
5. Fail closed when required media is missing. Preserve project state and editing history during export.
6. No SQLite, no JSON schema or export-job metadata changes, no interchange formats, no delete/archive/duplicate/package, no commits, and no M4.

M3 implementation verification results recorded for this working tree:

- Desktop `node:test` via `pnpm exec tsx --test` for `local-projects.test.ts` and `local-project-ipc.test.ts`: 12 passed, including rename identity preservation.
- `@acp/ui` and `@acp/desktop` typecheck passed.
- `@acp/desktop` build passed.
- UI local timeline Vitest: 7 passed.
- Playwright `local-projects.spec.ts` signed-out cases: 10 passed, including rename, MP4 export with preserved content.json, and missing-media fail-closed.
- Playwright signed-in local-projects case: environmental failure — API not reachable at `http://localhost:4000`. Not treated as a product failure.
- Cloud Deliver / `workspace.spec.ts` / `local-first.spec.ts` regressions: not executed in this M3 pass because the API was not reachable. Unverified in this pass.
- No SQLite files, Prisma migrations, or JSON schema-version bumps were introduced for M3.

Remaining M3 limitations:

1. D22 and D55 remain `VALIDATE`. Interim FFmpeg/`compileComposition` export does not claim final export-architecture conformance.
2. Local interchange formats remain deferred.
3. Cloud Deliver regression was not re-run in this pass.
4. Open M1 qualifications and open M2 decisions remain open.
5. `LocalProjectScreen.tsx` remains unused by `App.tsx`.

This acceptance and implementation authorisation do not authorise M4 implementation, Stage 5, SQLite migration, package extraction, ADR rewrites, interchange export, delete/archive/duplicate/package, or Git commits/pushes.

**Stop.** Checkpoint B remains accepted. Stage 2 remains accepted as architectural direction with its qualifications. Stage 3 remains completed current-state inspection. Stage 4 planning is authorized and completed. The Stage 4 planning package is accepted by the owner. M1 verification is accepted and completed with qualifications. The existing JSON local-editing path is retained as the interim implementation, not as the permanent architecture. M2 specification/planning is authorized and completed. The M2 specification is accepted as written. Open M2 decisions remain open. M3 specification/planning is authorized and completed. The M3 specification is accepted as written. M3 implementation is authorized and completed for the bounded accepted scope above. Later M4 planning and specification acceptance are recorded below. M4 implementation, Stage 5 implementation, and SQLite migration are not authorized by this M3 acceptance.

M4 specification/planning authorization:

The product owner authorised M4 specification/planning only on 22 December 2026. The authorised scope is documentation and specification for the D07 baseline performance harness. Application-code changes, harness implementation, tests, builds, migrations, SQLite, D33 target publication, and Git operations are excluded.

Proposed M4 specification: [`M4_D07_BASELINE_HARNESS_SPEC.md`](M4_D07_BASELINE_HARNESS_SPEC.md). That document was pending owner review at planning time. It is not accepted by this planning authorisation.

This planning authorisation does not accept the M4 specification, does not resolve open M4 decisions, does not close open M1 qualifications, open M2 decisions, or remaining M3 limitations, and does not authorise M4 implementation, Stage 5, SQLite migration, package extraction, ADR rewrites, or application-code changes.

**Stop.** Checkpoint B remains accepted. Stage 2 remains accepted as architectural direction with its qualifications. Stage 3 remains completed current-state inspection. Stage 4 planning is authorized and completed. The Stage 4 planning package is accepted by the owner. M1 verification is accepted and completed with qualifications. The existing JSON local-editing path is retained as the interim implementation, not as the permanent architecture. M2 specification/planning is authorized and completed. The M2 specification is accepted as written. Open M2 decisions remain open. M3 specification/planning is authorized and completed. The M3 specification is accepted as written. M3 implementation is authorized and completed for the bounded accepted scope. M4 specification/planning is authorized. Later M4 specification acceptance is recorded below. M4 implementation, Stage 5 implementation, and SQLite migration are not authorized by this planning authorisation.

M4 specification acceptance:

The product owner accepted the M4 specification as written on 22 December 2026. Acceptance is specification-only. It does not authorise M4 implementation, harness coding, Stage 5, SQLite, or application-code changes.

Accepted M4 specification: [`M4_D07_BASELINE_HARNESS_SPEC.md`](M4_D07_BASELINE_HARNESS_SPEC.md).

Qualifications of that acceptance:

1. M4 remains bounded to the D07 baseline harness and report. M4 first-slice completion is not full D07 completion.
2. Measuring all D07 workload categories does not automatically satisfy D07's continuous benchmark-suite requirement. Continuous/CI execution remains a separate gap unless separately authorised.
3. No numerical performance thresholds or published D33 targets are invented by this acceptance. D07 and D33 remain `VALIDATE` where previously recorded.
4. HTML preview timings remain distinct from genuine decoded playback and A/V sync.
5. Cold application-process launch (`cold_app`) remains distinct from cold system launch (`cold_system`).
6. Open M4 decisions in the accepted specification remain open, including first-slice workload set, Windows-first versus concurrent macOS / 8 GB iGPU, cloud Deliver measurement in the first slice, harness home, CI in the first slice, and sustained/thermal soak in or out of the first slice.
7. Proposed records P-M4-01 through P-M4-10 remain proposals. This acceptance does not convert them into accepted ADRs.
8. Open M1 qualifications, open M2 decisions, and remaining M3 limitations remain open and are not closed by this acceptance.

This acceptance does not authorise M4 implementation, harness coding, tests, builds, D33 target publication, Stage 5, SQLite migration, package extraction, ADR rewrites, or application-code changes. Staging, committing, and pushing remain forbidden unless separately authorised.

**Stop.** Checkpoint B remains accepted. Stage 2 remains accepted as architectural direction with its qualifications. Stage 3 remains completed current-state inspection. Stage 4 planning is authorized and completed. The Stage 4 planning package is accepted by the owner. M1 verification is accepted and completed with qualifications. The existing JSON local-editing path is retained as the interim implementation, not as the permanent architecture. M2 specification/planning is authorized and completed. The M2 specification is accepted as written. Open M2 decisions remain open. M3 specification/planning is authorized and completed. The M3 specification is accepted as written. M3 implementation is authorized and completed for the bounded accepted scope. M4 specification/planning is authorized and completed. The M4 specification is accepted as written. Open M4 decisions remain open. M4 implementation, Stage 5 implementation, and SQLite migration are not authorized.
