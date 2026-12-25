# M3 specification: local Project Management and export gap

**Repository:** `ai-creative-platform`  
**Branch:** `architecture/transition-dec-2026`  
**HEAD:** `647b391e65b57ac5c3b93c6f2e873641c57e2f89`  
**Document status:** Accepted M3 specification. Owner accepted this specification and later authorised M3 implementation for the bounded scope recorded in the Owner Decision Register. Open M1 qualifications and open M2 decisions remain open. D22/D55 remain unvalidated.  
**Authority:** [`OWNER_DECISION_REGISTER.md`](OWNER_DECISION_REGISTER.md) controls decision status. Accepted Stage 2 blueprint, accepted ADRs, accepted M2 specification, and Stage 4 roadmap remain architectural and planning evidence. This specification does not override them or invent unresolved export formats.

Companion evidence: M1 verification qualifications in register Section 11; accepted [`M2_LOCAL_AUTHORITY_IDENTITY_DOMAIN_SPEC.md`](M2_LOCAL_AUTHORITY_IDENTITY_DOMAIN_SPEC.md); Stage 4 inventory, gap register, and roadmap M3 entry; working-tree local project and media stores; cloud `DeliverPage.tsx`.

## 1. Purpose and bounded scope

M3 specifies the smallest local Project Management and export gap required by D58 after M1 verification and M2 specification acceptance, if the owner later authorises implementation.

In scope for this specification:

- Current local Project Management capabilities and gaps.
- The D58 export gap for signed-out and signed-in local projects.
- Reuse of the existing desktop local render/export path.
- Failure handling, media-reference constraints, and recovery rules for the bounded export gap.
- Compatibility with the interim JSON local path and accepted M2 boundaries.
- Acceptance criteria, verification plan, rollback notes, and open owner decisions.

Out of scope:

- Application-code changes, tests, builds, or generated artifacts.
- SQLite introduction or schema migration.
- M2 implementation, domain-package extraction, or ADR rewrites.
- Native Rust engine replacement.
- Cloud Deliver redesign, cloud lease changes, or cloud interchange redesign.
- Fusion, Fairlight, Cut enablement, AI Studio, sync, packaging, backup cadence numbers, or Tauri migration.
- Invented interchange formats, codecs, presets, quality targets, or performance thresholds.

The existing JSON local-editing path remains the approved interim implementation. It is not the permanent architecture.

## 2. Classification of claims in this document

| Label | Meaning |
|---|---|
| `CONFIRMED` | Already approved owner direction or accepted milestone evidence. |
| `EVIDENCE` | Inspected current-state fact from HEAD, working tree, or prior accepted verification. |
| `PROPOSAL` | Bounded M3 recommendation for owner review. Not accepted by this document alone. |
| `ASSUMPTION` | Working premise required to keep M3 bounded. Must remain visible. |
| `OPEN` | Requires explicit owner decision before or during later implementation authorisation. |

## 3. Dependencies

### 3.1 Confirmed dependencies

| Dependency | Status | Effect on M3 |
|---|---|---|
| M1 verification | `CONFIRMED` accepted with qualifications | Local create/edit/save evidence exists for the working tree. Export remains absent. Qualifications stay open. |
| Interim JSON retention | `CONFIRMED` | M3 must extend the interim JSON path, not replace it with SQLite. |
| M2 specification | `CONFIRMED` accepted as written | Identity separation, path privacy, fail-closed incomplete export, and no dual authority apply. Open M2 decisions remain open. |
| D58 | `CONFIRMED` `APPROVED` | Create, edit, save, and export without an account are required. |
| D54 | `CONFIRMED` `APPROVED` | Final export uses masters by default. Proxy export is an explicit option. |
| Stage 4 M3 roadmap entry | `CONFIRMED` accepted planning basis | Smallest local PM/export gap; reuse existing local media/render path; keep cloud Deliver isolated. |

### 3.2 Non-dependencies for M3

| Item | Why M3 must not wait on it |
|---|---|
| M2 implementation | M2 acceptance was specification-only. |
| D49 / M6 SQLite | Interim JSON remains authorised. |
| D22 conformance suite | Still `VALIDATE`. M3 may reuse the existing CLI/local-render path as an interim D58 gap-fill without claiming D22 complete. |
| D55 numerical tolerances | Still require validation. M3 must not invent them. |
| D07 performance harness | Belongs to M4. |
| Account linking / installation ID | Remain open M2 decisions. M3 export must not require them. |

### 3.3 Assumption

`ASSUMPTION`: M3 implementation, if later authorised, targets the current working-tree interim local path that M1 verified, not HEAD-only product behaviour. HEAD still routes signed-out users to `AuthScreen` and has no local project store.

## 4. Current-state evidence

### 4.1 Local Project Management

| Capability | Working-tree evidence | Classification |
|---|---|---|
| List local projects | `LocalProjectStore.list`; `LocalProjectsScreen` | `EVIDENCE` |
| Create local project | `LocalProjectStore.create`; UI create flow; M1 Playwright coverage | `EVIDENCE` + M1 result |
| Open / get project | `get` + content store; local editor routing | `EVIDENCE` + M1 result |
| Edit / save / undo / checkpoint / relink | Local content/journal/media path; M1 results | `EVIDENCE` + M1 result |
| Rename local project | `LocalProjectStore.updateName` exists | `EVIDENCE` store-only |
| Rename IPC / UI | Not found | `EVIDENCE` gap |
| Delete / archive / duplicate / package | Not found | `EVIDENCE` gap |
| `LocalProjectScreen.tsx` | Untracked and unused by `App.tsx` | `EVIDENCE`; M1 qualification |

### 4.2 Local export

| Capability | Evidence | Classification |
|---|---|---|
| Local editor export control | `LocalEditorScreen.tsx` has no Export / Deliver / `exportLocal` control | `EVIDENCE` gap; Stage 4 and M1 agree |
| Desktop composition render | `LocalMediaStore.startCompositionRender` uses `compileComposition` from `@acp/media-local`, writes cache MP4 under `local-media-cache/renders`, uses master absolute paths | `EVIDENCE` |
| Desktop save-as export | `exportRender` / `exportProposal` use Electron `showSaveDialog` and copy the rendered file | `EVIDENCE` |
| Platform adapters | `renderLocalComposition`, `exportLocalRender`, `getLocalRenderJob`, `cancelLocalRender` exist | `EVIDENCE` |
| Cloud Deliver MP4 | `DeliverPage.tsx` uses those desktop adapters for local MP4 render/export | `EVIDENCE` |
| Cloud interchange | `ExportComposition` command with `STILLS_ZIP`, `FCPXML`, `PREMIERE_XML`, `CAPCUT_JSON` | `EVIDENCE` cloud path |
| Local interchange without cloud | Not found for interim local projects | `EVIDENCE` gap |

### 4.3 Authority and identity constraints inherited from M2

`CONFIRMED` from accepted M2:

- Local UUID and cloud UUID remain distinct.
- Export must not require a cloud account.
- Export must not change project identity.
- Absolute media paths remain host-private.
- Incomplete exports must fail closed and never present as success.
- Referenced originals must remain untouched.
- Missing media yields offline/relink behaviour, not invented paths.

## 5. Confirmed requirements

These are already approved. M3 does not reopen them.

1. `CONFIRMED` D58: users can create, edit, save, and export without an account. Cloud-dependent features require authentication.
2. `CONFIRMED` D29: entitlement expiry must not prevent ordinary exporting. Cloud AI remains network/auth gated.
3. `CONFIRMED` D54: export uses masters by default.
4. `CONFIRMED` M1: local create/edit/save are verified on the working tree with qualifications; local export is absent.
5. `CONFIRMED` M2: interim JSON remains the interim path; export must preserve identity separation and fail-closed incomplete-output rules.
6. `CONFIRMED` Stage 4 / `AGENTS.md`: M3 is a bounded D58 gap-fill, not a wholesale export redesign.

## 6. Proposed M3 architecture

### 6.1 Product surfaces

```mermaid
flowchart LR
  LocalPM["LocalProjectsScreen"] --> LocalEditor["LocalEditorScreen"]
  LocalEditor -->|"proposed local export UI"| Host["Electron main"]
  Host --> Content["Interim JSON content/journal"]
  Host --> Media["LocalMediaStore bindings"]
  Host --> Render["compileComposition / cache MP4"]
  Host --> SaveAs["showSaveDialog copy out"]
  CloudDeliver["Cloud DeliverPage"] --> Host
  CloudDeliver --> CloudAPI["NestJS ExportComposition"]
```

Cloud Deliver remains isolated. Local export does not call the cloud command bus.

### 6.2 Project Management proposal

| Item | Proposal | Classification |
|---|---|---|
| Retain list/create/open/edit/save | Keep existing working-tree behaviour | `PROPOSAL` retain |
| Local project rename | Expose existing `updateName` through main IPC and local PM/editor UI if the owner includes rename in M3 | `PROPOSAL` optional |
| Delete / archive / duplicate / package | Leave out of M3 | `PROPOSAL` exclusion |
| Recover corrupt projects | Keep current fail-closed list/open behaviour; do not invent repair-by-deletion | `PROPOSAL` retain |
| `LocalProjectScreen.tsx` | Do not adopt unused screen unless a later authorised UI task includes it | `PROPOSAL` exclusion |

### 6.3 Export proposal

| Item | Proposal | Classification |
|---|---|---|
| Minimum D58 export | Signed-out and signed-in users can export the current local project timeline from the local editor without authentication | `PROPOSAL` |
| Render source | Current committed local composition revision and available master bindings | `PROPOSAL` |
| Implementation seam | Reuse `LocalMediaStore.startCompositionRender` / `exportRender` and `@acp/media-local` `compileComposition` rather than inventing a second exporter | `PROPOSAL` |
| Output for the bounded gap | User-chosen MP4 via host save dialog | `PROPOSAL` |
| Interchange formats | Remain cloud Deliver / `ExportComposition` unless the owner later expands M3 | `PROPOSAL` exclusion |
| Proxy export | Not offered in M3. Masters remain default. | `PROPOSAL` |
| Account / identity | No cloud account, no identity change, no cloud project creation | `PROPOSAL` |
| Path handling | Renderer never receives absolute media paths. Save dialog and filesystem copy stay in main. | `PROPOSAL` |
| Offline media | Export fails closed if required media is missing/unreadable/unsupported. Relink remains the recovery path. | `PROPOSAL` |
| Incomplete output | Write through temp/cache; never present a cancelled/failed/partial file as success | `PROPOSAL` |
| Originals | Export must not modify or delete referenced original media | `PROPOSAL` |

### 6.4 Lifecycle and failure handling

| Failure | Required behaviour | Classification |
|---|---|---|
| Empty timeline | Do not claim success. User-visible blocked/empty state. | `PROPOSAL` |
| Missing or offline media | Fail closed for that export. Keep project and bindings unchanged. | `PROPOSAL` |
| Cancelled render | Status cancelled. No successful export claim. | `PROPOSAL` |
| Failed encode | Failed status with reason. Leave cache/temp quarantined or disposable. | `PROPOSAL` |
| User cancels save dialog | `saved: false`. Project unchanged. | `EVIDENCE` current dialog behaviour to retain |
| Disk full / copy failure | Fail closed. Do not mark success. | `PROPOSAL` |
| Cloud API unavailable | Local export still works. | `PROPOSAL` |

## 7. Explicit exclusions

M3 implementation, if later authorised, must not include:

1. SQLite, Prisma migrations, or JSON retirement.
2. Cloud Deliver redesign or shared cloud/local Deliver UI merge.
3. Local interchange package generation unless separately approved as an M3 expansion.
4. Native engine replacement or D22 conformance claims.
5. Fusion, Fairlight, Cut enablement, Color redesign, or AI Studio work.
6. Local project delete/archive/duplicate/backup packaging.
7. Managed-copy import layout changes.
8. Account linking, installation identity, or cloud projection.
9. Invented performance targets or D55 tolerance numbers.
10. Commits or unrelated dirty-tree cleanup.

## 8. Compatibility requirements

1. Preserve interim JSON schema version 1 manifests, content, journals, and checkpoints.
2. Do not require a schema bump unless export metadata is explicitly added and approved. Prefer no schema change for the MP4 gap-fill.
3. Preserve local project UUID and cloud isolation.
4. Preserve existing cloud Deliver journeys and `ExportComposition`.
5. Preserve referenced original media bytes.
6. Preserve M1 qualifications as open process debt. Do not treat them as fixed by M3 planning.

## 9. Risks and trade-offs

| Risk | Trade-off | Mitigation in this specification |
|---|---|---|
| Using current FFmpeg CLI/`compileComposition` path before D22 validation | Delivers D58 export sooner, but does not prove final export architecture | Label the path interim. Do not claim D22/D55 complete. |
| MP4-only local export | Satisfies the smallest D58 gap; leaves interchange cloud-only | Keep interchange expansion `OPEN`. |
| Exposing rename | Small PM completeness win; extra IPC/UI surface | Keep rename optional and owner-gated. |
| Exporting with missing media | User surprise vs silent bad output | Fail closed; require available masters. |
| Returning absolute saved paths to renderer | Useful UX vs path privacy | Host may return the user-chosen save path for the export result only; media source absolute paths stay host-private. |
| Touching cloud Deliver while wiring local export | Regression risk | Keep cloud Deliver code path isolated; require cloud regression on later implementation. |

## 10. Validation requirements

Later M3 implementation must validate, without inventing thresholds:

1. Signed-out local export succeeds for a local project with available masters.
2. Signed-in local export does not require a cloud lease or cloud project.
3. Missing-media export fails closed.
4. Cancelled or failed render is not presented as success.
5. Referenced originals are unchanged after export.
6. Local project identity is unchanged after export.
7. Cloud Deliver MP4 and interchange journeys still work.
8. No SQLite files or migrations appear.

D22/D55 conformance remains later validation. M3 may record that the interim path was used; it may not mark those decisions validated.

## 11. Acceptance criteria for this specification

Owner acceptance of this M3 specification means:

1. The D58 export gap and local PM gap are bounded and evidence-backed.
2. Confirmed requirements, proposals, assumptions, and open decisions are distinguished.
3. Unresolved export-format and rename choices remain marked `OPEN`.
4. No application code, schema, dependency, or test artifact changed during planning.
5. M3 implementation remains unauthorised until a separate owner decision.

## 12. Proposed decision records

These are proposals for owner review. They are not accepted ADRs.

| Proposed record | Proposal | Status if unreviewed |
|---|---|---|
| P-M3-01 D58 export gap | M3 is the bounded local export gap-fill for D58 on the interim JSON path. | Proposed |
| P-M3-02 Reuse local render | Local export reuses `LocalMediaStore` / `@acp/media-local` composition render rather than a second exporter. | Proposed |
| P-M3-03 Cloud Deliver isolation | Cloud Deliver and `ExportComposition` remain the cloud path. Local export does not use the cloud command bus. | Proposed |
| P-M3-04 Masters only | M3 local export uses masters only. Proxy export is out of scope. | Proposed |
| P-M3-05 Fail closed | Missing media, cancel, and encode/copy failure never produce a successful export claim. | Proposed |
| P-M3-06 Optional rename | Local project rename is optional M3 scope and requires explicit inclusion. | Proposed |
| P-M3-07 Interchange deferred | Local interchange formats are deferred unless the owner expands M3. | Proposed |

## 13. Open owner decisions

These remain open. This specification does not close them.

1. Accept, amend, or reject this M3 specification.
2. Authorise M3 implementation separately after specification acceptance, if desired.
3. Confirm that D58 local export is in the authorised M3 implementation scope.
4. Confirm whether M3 local export is MP4-only, or also includes one or more interchange formats.
5. Confirm whether local project rename is included in M3.
6. Confirm that delete, archive, duplicate, and packaging remain excluded.
7. Confirm that local interchange remains deferred to a later milestone if MP4-only is chosen.
8. Confirm that interim FFmpeg/`compileComposition` export is acceptable for M3 despite D22 remaining `VALIDATE`.
9. Whether any export-job metadata must be persisted into interim JSON. Default proposal: no schema change.
10. All previously open M1 qualifications and M2 decisions remain open and are not resolved here.

## 14. Verification plan for this specification

Documentation verification only:

- Trace M3 scope to Stage 4 roadmap, D58, D54, accepted M2, and inspected working-tree evidence.
- Confirm no invented formats, codecs, timings, or quotas.
- Confirm no application-code or schema change during planning.
- Confirm M1 qualifications and M2 open decisions remain open.

No runtime test, build, or export execution is required to accept this specification. Later implementation must not treat this document as runtime proof.

## 15. Rollback and recovery notes for later implementation

If later authorised implementation is rejected or regresses:

1. Revert only the bounded local export/PM wiring.
2. Leave interim JSON projects readable by the pre-M3 local path.
3. Leave cloud Deliver unchanged.
4. Do not delete user media or local projects as part of rollback.
5. Incomplete render cache files may be discarded; originals and project authority files must remain.

## 16. Implementation dependency map

```mermaid
flowchart TB
  M1["M1 accepted with qualifications"] --> M2["M2 specification accepted"]
  M2 --> M3Spec["M3 specification review"]
  M3Spec --> M3Impl["M3 implementation, if authorised"]
  M3Impl --> M4["M4 D07 baseline, if authorised"]
  M2 --> M5["M5 domain package, if authorised"]
  M2 --> M6["M6 SQLite, later"]
```

No edge in this map is implementation authorisation.

## 17. Stop

This M3 specification is ready for owner review. It does not authorise M3 implementation, export coding, SQLite, package extraction, ADR rewrites, tests, builds, or Git operations.
