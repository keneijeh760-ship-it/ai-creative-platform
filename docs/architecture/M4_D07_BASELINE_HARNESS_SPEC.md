# M4 specification: D07 baseline performance harness

**Repository:** `ai-creative-platform`  
**Branch:** `architecture/transition-dec-2026`  
**HEAD:** `647b391e65b57ac5c3b93c6f2e873641c57e2f89`  
**Document status:** Proposed M4 specification. Pending owner review. Documentation only. Not implementation authorisation.  
**Authority:** [`OWNER_DECISION_REGISTER.md`](OWNER_DECISION_REGISTER.md) controls decision status. Accepted Stage 2 blueprint, accepted ADRs, accepted M2/M3 specifications, and Stage 4 roadmap remain architectural and planning evidence. This specification does not override them, invent numerical thresholds, or authorise application-code changes.

Companion evidence: Stage 4 inventory, gap register, and roadmap M4 entry; D07 and D33 in the Owner Decision Register; working-tree local preview/export paths; `@acp/evals` media scorecards; M3 acceptance qualifications in register Section 11.

## 1. Purpose and bounded scope

M4 specifies the smallest D07 baseline measurement plan required before replacement claims, D33 published targets, engine prototype comparison (M7), or Tauri parity claims.

In scope for this specification:

- Current-state performance surfaces and known absence of a D07 harness.
- Workload categories already required by D07.
- Reuse of existing preview (`DualViewers` / HTML clock) and export (`compileComposition` / local and cloud Deliver MP4) as the measured baseline.
- Harness design principles: repeatability, fixture integrity, environment recording, warm-up, incomplete-run handling, hardware labelling, no invented thresholds.
- Explicit distinction between M4 first-slice completion and full D07 completion.
- Explicit distinction between HTML preview timing/seek measurements and genuine decoded playback / A/V synchronisation.
- Dependencies on prior milestones and open validation items.
- Acceptance criteria for later M4 implementation authorisation.
- Skill-integration guidance for later authorised M4 work.
- Rollback and Git safety that preserve all pre-existing modified and untracked work.

Out of scope:

- Application-code changes, harness implementation, tests, builds, or generated artifacts in this planning pass.
- Invented numerical pass/fail thresholds or published D33 targets.
- Engine replacement, wgpu adoption, GStreamer adoption.
- SQLite, domain-package extraction, Tauri migration, sync, AI-stack redesign.
- Closing M3 qualifications by declaration.
- Claiming full D07 completion from an M4 first-slice baseline alone.
- Claiming D09 audio-master sync or genuine decoded playback from HTML preview timings.
- M5 or later milestone implementation.

## 2. Classification of claims in this document

| Label | Meaning |
|---|---|
| `CONFIRMED` | Already approved owner direction or accepted milestone evidence. |
| `EVIDENCE` | Inspected current-state fact from HEAD, working tree, docs, or prior accepted verification. |
| `PROPOSAL` | Bounded M4 recommendation for owner review. Not accepted by this document alone. |
| `ASSUMPTION` | Working premise required to keep M4 bounded. Must remain visible. |
| `OPEN` | Requires explicit owner decision before or during later implementation authorisation. |

## 3. Dependencies

### 3.1 Confirmed dependencies

| Dependency | Status | Effect on M4 |
|---|---|---|
| Stage 4 roadmap M4 entry | `CONFIRMED` accepted planning basis | M4 is the D07 baseline harness on available Windows hardware first. |
| D07 | `CONFIRMED` `OWNER_DIRECTION_SELECTED` / `VALIDATE` | Continuous suite covering listed workloads; measure before thresholds. Full D07 remains larger than a first slice. |
| D33 | `CONFIRMED` `APPROVED` / `VALIDATE` | Targets are derived later from baselines; not invented in M4. |
| Interim HTML preview + FFmpeg export | `CONFIRMED` / `EVIDENCE` | These remain the measured baseline paths. |
| M3 bounded export path | `CONFIRMED` accepted implementation | Local MP4 export via `LocalMediaStore` / `compileComposition` is available to measure on the working tree. |
| Interim JSON retention | `CONFIRMED` | M4 must not introduce SQLite. |

### 3.2 Non-dependencies for M4 planning

| Item | Why M4 planning must not wait on it |
|---|---|
| M2 implementation | M2 acceptance was specification-only. Baselines measure current paths. |
| M5 domain package | Extraction is later and separately authorised. |
| M6 SQLite | Explicitly excluded from M4. |
| M7 engine prototype | Requires M4 baselines first; separately authorised. |
| Closing all M1/M2/M3 open items | M4 may proceed as measurement while those remain open, if the owner authorises. |

### 3.3 Assumption

`ASSUMPTION`: Later M4 implementation, if authorised, targets the working-tree interim local path plus HEAD cloud Deliver/export seams that Stage 4 already identified, on available Windows hardware first. macOS and a dedicated 8 GB iGPU machine remain required by full D07 but may be phased outside the M4 first slice.

## 4. Current-state evidence

### 4.1 Performance surfaces

| Surface | Working-tree / HEAD evidence | Classification |
|---|---|---|
| Program preview | `DualViewers.tsx` advances playhead with `requestAnimationFrame`; muted HTML `<video>`; honest UI note that Deliver is required for a true composite | `EVIDENCE` |
| Local export | `LocalMediaStore.startCompositionRender` → `@acp/media-local` `compileComposition` → save dialog | `EVIDENCE` (working tree; M3) |
| Cloud Deliver MP4 | `DeliverPage.tsx` uses the same desktop render/export adapters | `EVIDENCE` |
| Proxy | Single ~960 proxy; playback still master-oriented in audit evidence | `EVIDENCE` |
| Media engine boundary | `@acp/media-local` desktop FFmpeg engine; unit tests assert software encode args | `EVIDENCE` |
| Backend / DB | NestJS + Postgres for cloud authority; not the local preview clock | `EVIDENCE` |
| D07 harness | Absent. CI does not run Playwright, FFmpeg paths, evals, or benchmarks | `EVIDENCE` (Stage 4 inventory + gap register) |

### 4.2 Existing measurement adjacent to D07

| Artifact | What it measures | Relation to D07 |
|---|---|---|
| `@acp/evals` scorecards | Import/probe, index, agent tools, compile, composition render gates (existence/size/duration mapping) | Functional / quality gates, not a D07 continuous performance harness |
| Desktop Playwright timings | Implicit wall time of journeys; not a labelled baseline report | Not D07 |
| `diagnostics` script | Support bundle | Not a benchmark suite |

No measured 8 GB iGPU / 1080p / 4K playback or export baselines were found in repository evidence. Treat all numerical product performance claims as unsupported until M4 runs.

### 4.3 Suspected versus measured bottlenecks

| Claim | Status |
|---|---|
| HTML / React-clock preview is not genuine decoded playback or A/V-sync | `EVIDENCE` of architecture; performance impact unmeasured |
| Preview and export diverge (D21/D22) | `EVIDENCE` of divergence; no measured export vs preview delta |
| Timeline complexity or 4K will stress preview | `ASSUMPTION` / suspected; no harness data |
| Export encode CPU/memory is a limiter | Suspected for FFmpeg CLI path; unmeasured under D07 |
| Backend lease/API latency dominates local editing | Suspected for cloud path only; local JSON path is offline |

### 4.4 M3 qualifications that remain open

Register Section 11 still records remaining M3 limitations, including D22/D55 still `VALIDATE`, deferred interchange, cloud Deliver regression not re-run in the recorded M3 pass, open M1 qualifications and open M2 decisions, and unused `LocalProjectScreen.tsx`. M4 planning does not close them.

## 5. Confirmed requirements

1. `CONFIRMED` D07: continuous benchmark suite covering startup/project open; media import and metadata; playback, seeking, A/V sync; timeline complexity; proxy generation and switching; export performance and memory; sustained workloads and thermal stability; CPU/GPU utilisation and hardware decoding. Representative 8 GB integrated-GPU and stronger systems on Windows and macOS. Measure before thresholds.
2. `CONFIRMED` D33: do not invent numerical targets; derive tiered targets later from baselines.
3. `CONFIRMED` Stage 4 M4: harness and baseline report; retain HTML preview and FFmpeg export as measured baseline; no engine replacement; no published D33 numbers in M4; harness must not overwrite user media.
4. `CONFIRMED` blueprint §13.2: same suite used when comparing the existing application with major replacements.

## 5A. M4 first-slice completion versus full D07 completion

| Outcome | Meaning | Classification |
|---|---|---|
| M4 first-slice complete | Owner-authorised first-slice workloads ran repeatably on labelled Windows hardware; baseline report published with gaps listed; no invented thresholds | `PROPOSAL` |
| Full D07 workload coverage | Entire D07 workload checklist measured on the required Windows and macOS matrix, including 8 GB iGPU class hardware, sustained/thermal coverage, and genuine playback/A/V-sync categories once a conforming path exists | Outside M4 first-slice; remains D07 `VALIDATE` for checklist coverage |
| D07 continuous suite | D07 requires a continuous benchmark suite (ongoing/repeated execution such as authorised CI or an equivalent continuous schedule), not only a one-time or finite campaign of repeatable runs | Outside M4 first-slice unless separately authorised; also not implied by full workload coverage alone |

Rules:

1. Completing an M4 first slice does **not** mean full D07 is complete.
2. Completing an M4 first slice does **not** satisfy D07's **continuous** benchmark-suite requirement by itself. Repeatable manual or one-shot harness runs are a first-slice baseline only.
3. Measuring **all** D07 workload categories (full checklist coverage on the required matrix) still does **not** automatically satisfy the continuous-suite requirement. Workload completeness and continuous execution are separate D07 gaps.
4. **CI / continuous execution** of the harness remains outstanding unless the owner separately authorises it. An optional CI row in §6.2 does not become continuous D07 coverage without that authorisation.
5. Baseline reports and acceptance claims must use the phrase **M4 first-slice baseline**, not "D07 complete" and not "D07 continuous suite complete", unless a later owner-authorised milestone explicitly closes those gaps. A report that covers every workload once must still not claim continuous-suite completion without separate continuous/CI authorisation and evidence.
6. Unmeasured D07 categories after a first slice are **gaps**, not passes.
7. D33 targets still require fuller baseline evidence than a minimal first slice alone may provide. Deriving published targets remains a later decision.

## 6. Proposed M4 architecture

### 6.1 Product outcome

`PROPOSAL`: M4 has no required user-visible product feature. The deliverable is a repeatable harness plus a baseline report artefact labelled as an M4 first-slice baseline unless the owner expands the slice to the full D07 checklist.

### 6.2 Harness proposal

| Item | Proposal | Classification |
|---|---|---|
| Placement | New desktop- or package-local harness under an owner-approved path (for example `apps/desktop` scripts or `packages/evals` extension), not a second media engine | `PROPOSAL` |
| Measured paths | Current HTML preview path; FFmpeg/`compileComposition` export for local and, when infra is healthy, cloud Deliver MP4 | `PROPOSAL` |
| Workload set | Subset of D07 categories runnable on available Windows hardware in the first authorised slice; full D07 coverage remains the open checklist | `PROPOSAL` |
| Completion label | First-slice success ≠ full D07 completion | `PROPOSAL` |
| Hardware labelling | Record OS, CPU, RAM, GPU, driver notes per run. Prefer an 8 GB iGPU class machine when available | `PROPOSAL` |
| Reproducibility | See §6.5 | `PROPOSAL` |
| Safety | Harness uses temporary fixtures; never writes over referenced user masters; never cleans or overwrites pre-existing dirty/untracked work | `PROPOSAL` / Stage 4 |
| Thresholds | None as pass/fail gates in M4. Record measurements only | `PROPOSAL` |
| CI | Optional later; Stage 4 notes CI does not currently run benchmarks. Do not claim CI coverage without separate approval | `OPEN` |

### 6.3 Proposed first-slice workload map

| D07 category | First Windows slice | Metric class | Classification |
|---|---|---|---|
| Startup / project open | Startup to local projects list and open empty local project; label launch class per §6.5 (`warm`, `cold_app`, `cold_system`, or unverified/incomplete) | Wall-clock UX timing | `PROPOSAL` |
| Media import / metadata | Import synthetic FFmpeg fixture; record probe/import wall time | Wall-clock + fixture identity | `PROPOSAL` |
| Playback / seek / A/V sync | Measure HTML playhead advance and seek responsiveness only | **HTML preview timing/seek**, not genuine decoded playback or D09 A/V sync | `PROPOSAL` |
| Timeline complexity | Synthetic N-clip timeline scrub cost against the HTML preview path | HTML preview / UI timing | `PROPOSAL` |
| Proxy generation / switching | Measure current 960 proxy ensure path if exercised; do not invent ladder thresholds | Generation wall-clock / resource | `PROPOSAL` |
| Export performance / memory | Local `compileComposition` MP4 encode wall time and peak memory per §6.5 for fixed fixtures | Encode path measurement | `PROPOSAL` |
| Sustained / thermal | Optional longer soak; may be deferred if owner phases M4 | Deferred unless authorised | `OPEN` |
| CPU/GPU / hardware decode | Record utilisation where tools allow; hardware decode remains D31 validation | Observability, not D31 closure | `PROPOSAL` / `OPEN` |
| macOS matrix | Required by full D07; phase after Windows first slice unless owner requires concurrent | Full D07 gap if deferred | `OPEN` |

### 6.4 HTML preview timing versus genuine playback and A/V sync

`CONFIRMED` / `EVIDENCE`: current program preview is HTML/`requestAnimationFrame` with muted `<video>`, not the D09 audio-device clock master and not a Rust-native decoded playback path.

`PROPOSAL` measurement rules:

| Allowed metric name examples | Forbidden claims from those metrics |
|---|---|
| `html_preview_playhead_advance_ms` | “Playback FPS”, “A/V sync error”, “D09 conforming” |
| `html_preview_seek_latency_ms` | “Decoded seek latency”, “frame-accurate engine seek” |
| `html_preview_scrub_cost_ms` | “Timeline playback performance under real decode” |

Additional rules:

1. Every preview-related row in a baseline report must state **metric class = HTML preview timing/seek**.
2. Genuine decoded playback and A/V synchronisation remain unmeasured until a conforming playback path exists and a later authorised milestone measures it under D07/D09.
3. M4 may record the absence of a conforming playback path as a D07 gap. It must not invent a surrogate sync score from HTML timings.
4. Export encode measurements remain distinct from preview timings and must not be blended into a single “playback” number.

### 6.5 Reproducibility, fixtures, environment, warm-up, and incomplete runs

`PROPOSAL` requirements for later M4 implementation:

1. **Environment recording.** Each run records at least: OS name/version; CPU model and core count; RAM; GPU name and driver/version if available; display scale if relevant; app/package versions or git commit when known; FFmpeg version; process priority notes; whether the machine was otherwise busy.
2. **Fixture integrity.** Synthetic fixtures are generated or copied into a disposable temp tree. Record fixture generator command or content hash, resolution, duration, codec, and container. Do not point the harness at live user project media as the mutable source of truth.
3. **Warm-up.** Discard or separately label warm-up iterations. Reported medians use post-warm-up runs only, unless a cold-start workload is explicitly labelled with a cold launch class per the rules below.
4. **Cold application-process launch versus cold system launch versus warm launch.**
   - A **warm** launch means the desktop app or relevant caches/process state may already be resident from a prior launch or warm-up.
   - A **cold application-process** launch (`cold_app`) means a new desktop-app process after a defined app-level cold state: no residual harness-owned app instance for that user-data/profile, and application caches the workload intends to exclude are cleared or unused as documented for that run. The OS and machine may still be warm (filesystem cache, GPU driver state, and other system services retained).
   - A **cold system** launch (`cold_system`) means a cold application-process launch **plus** a documented machine/OS-level cold state (for example after reboot or an equivalent procedure that clears the system-level caches the workload claims to exclude). `cold_app` alone must not be labelled `cold_system`.
   - Startup/project-open rows must record launch class = `warm`, `cold_app`, or `cold_system`.
   - If a reliable cold application-process state cannot be established or verified, do **not** label the run `cold_app` or `cold_system`. Label it `warm`, `cold_app_unverified`, `cold_system_unverified`, or `incomplete` as appropriate, and state why.
   - If `cold_app` is established but a reliable cold system state cannot be established, label `cold_app` (or `cold_system_unverified` if a system-cold claim was attempted and failed). Never upgrade an app-only cold launch to `cold_system`.
5. **Peak memory.** Where export or other workloads report peak memory, the measurement must account for the desktop application process and benchmark-owned child processes spawned for that workload, including FFmpeg (or equivalent encode helpers) when used. Report the aggregation method (for example peak sum of working sets over the timed region, or peak of a process-tree sampler) and the process set included. Do not report only an unrelated parent or only a child if both participate in the timed work.
6. **Measurement.** Time only the intended region. Count errors and non-success outcomes. Confirm the measured work actually occurred (file produced, playhead moved, import completed). Report run count, median, and range. Prefer at least five post-warm-up runs for non-cold workloads when practical.
7. **Incomplete runs.** Abort, crash, missing tool, infra failure, or partial fixture generation yields an incomplete or environmental result. Incomplete numbers must not be published as a complete M4 first-slice baseline or as full D07 evidence.
8. **Isolation.** Local baseline recording must not depend on cloud Docker/API health. Cloud Deliver measurements are optional and separately labelled when infra is healthy.
9. **Non-interference.** Harness execution must not stage, commit, stash, reset, clean, or otherwise alter pre-existing modified or untracked files outside the disposable harness output directory.

### 6.6 Lifecycle and failure handling for the harness

| Failure | Required behaviour | Classification |
|---|---|---|
| Missing FFmpeg / fixture tools | Fail closed; report environmental, not product pass | `PROPOSAL` |
| Incomplete run | Do not publish partial numbers as a complete first-slice or full D07 baseline | `PROPOSAL` |
| Fixture hash/command mismatch | Fail closed; regenerate or abort | `PROPOSAL` |
| User media path collision | Forbidden. Use temp dirs only | `PROPOSAL` |
| Flaky infra (Docker/API) | Separate cloud Deliver measurements; do not block local baseline recording | `PROPOSAL` |
| Dirty working tree present | Leave all pre-existing modified and untracked files untouched | `PROPOSAL` |

## 7. Explicit exclusions

Later M4 implementation, if authorised, must not include:

1. Invented D33 numerical targets or marketing performance claims.
2. Engine replacement, wgpu adoption, or GStreamer adoption.
3. SQLite, Prisma migrations, or JSON retirement.
4. Product UI redesign justified only by unmeasured “performance”.
5. Changing preview/export semantics solely to improve a score without owner scope.
6. Treating `@acp/evals` scorecard pass as D07 completion.
7. Treating M4 first-slice completion as full D07 completion.
8. Treating M4 first-slice repeatable runs, or even a one-time full D07 workload-coverage campaign, as D07's continuous benchmark-suite requirement, or claiming CI/continuous execution without separate authorisation.
9. Treating HTML preview timings as genuine decoded playback or A/V sync.
10. Closing M1/M2/M3 open qualifications by implication.
11. Commits, pushes, resets, stashes, cleans, or dirty-tree cleanup unless separately authorised.
12. Overwriting or discarding pre-existing modified or untracked work while adding harness artefacts.

## 8. Compatibility requirements

1. Preserve interim JSON projects and masters.
2. Preserve cloud Deliver and local export behaviour while instrumenting.
3. Harness artifacts must be disposable and clearly labelled as measurement outputs.
4. Do not require schema bumps for measurement metadata in project JSON.
5. Preserve every pre-existing modified and untracked working-tree file that is unrelated to disposable harness outputs.

## 9. Risks and trade-offs

| Risk | Trade-off | Mitigation in this specification |
|---|---|---|
| Measuring HTML preview as “playback” | Useful baseline, but not D09-compliant | §6.4 forbids sync/playback claims from HTML timings |
| Incomplete D07 coverage in first slice | Faster start vs incomplete D07 | §5A requires first-slice vs full D07 labelling |
| Machine noise / Docker instability | Distorts numbers | §6.5 environment recording; incomplete-run rules |
| Using evals gates as perf gates | Wrong instrument | Keep evals functional; D07 harness distinct |
| Publishing early medians as targets | Violates D33 | M4 acceptance forbids threshold invention |
| Harness work disturbing dirty tree | Loses unrelated owner work | §15 Git safety; no clean/reset/stash |

## 10. Validation requirements for later implementation

Later M4 implementation must validate, without inventing thresholds:

1. Harness runs repeatedly on a labelled Windows machine with environment and fixture records.
2. Baseline report lists workload, metric class, fixture identity, warm-up policy, launch class where relevant (`warm` / `cold_app` / `cold_system` / unverified variants), run count, median, range, and environment.
3. Export measurement does not modify referenced masters. Peak memory, when reported, includes the desktop app and benchmark-owned children such as FFmpeg, with the aggregation method recorded.
4. Preview measurement path matches current `DualViewers` behaviour and is labelled HTML preview timing/seek.
5. No D33 numbers are published as product targets in the M4 report.
6. Remaining unmeasured D07 categories are listed as gaps, not passes.
7. The report states **M4 first-slice baseline** unless the owner explicitly authorised and completed full D07 workload coverage. Full workload coverage still does not claim D07 continuous-suite or CI completion without separate authorisation and continuous-execution evidence.
8. Pre-existing modified and untracked files remain intact aside from new disposable harness outputs.

## 11. Acceptance criteria for this specification

Owner acceptance of this M4 specification means:

1. M4 is bounded to the D07 baseline harness and report, with first-slice completion distinguished from full D07 completion.
2. Confirmed requirements, proposals, assumptions, and open decisions are distinguished.
3. No numerical performance targets were invented.
4. HTML preview metrics are distinguished from genuine decoded playback and A/V sync.
5. No application code, schema, dependency, or test artifact changed during planning, except creation or revision of this planning document if the owner treats it as the planning artefact.
6. M4 implementation remains unauthorised until a separate owner decision.

## 12. Proposed decision records

| Proposed record | Proposal | Status if unreviewed |
|---|---|---|
| P-M4-01 D07 harness gap | M4 is the bounded D07 baseline harness on current preview/export paths. | Proposed |
| P-M4-02 Measure before targets | M4 records baselines only; D33 targets remain later. | Proposed |
| P-M4-03 Retain baseline paths | HTML preview and FFmpeg/`compileComposition` remain the measured systems. | Proposed |
| P-M4-04 Safety | Harness uses temp fixtures; never overwrites user masters or unrelated dirty-tree work. | Proposed |
| P-M4-05 Phased matrix | Windows first unless owner requires concurrent macOS / 8 GB iGPU. | Proposed |
| P-M4-06 Distinct from evals | `@acp/evals` remains functional scorecards, not D07 completion. | Proposed |
| P-M4-07 First slice ≠ full D07 | M4 first-slice completion does not close full D07. | Proposed |
| P-M4-08 Preview metric class | HTML preview timings are not genuine playback or A/V sync. | Proposed |
| P-M4-09 Continuous suite gap | First-slice runs and one-time full workload coverage are not D07 continuous/CI execution unless separately authorised. | Proposed |
| P-M4-10 Cold launch classes | Distinguish `cold_app` from `cold_system`; never upgrade app-only cold to system cold. | Proposed |

## 13. Open owner decisions

1. Accept, amend, or reject this M4 specification.
2. Authorise M4 implementation separately after specification acceptance, if desired.
3. Confirm the first-slice workload set versus requiring the full D07 checklist in one milestone.
4. Confirm Windows-first versus requiring macOS and/or a dedicated 8 GB iGPU machine in the same authorisation.
5. Confirm whether cloud Deliver MP4 measurement is in the first slice (requires healthy local infra) or deferred.
6. Confirm preferred harness home (desktop scripts vs `packages/evals` extension vs new package).
7. Confirm whether CI should run any M4 harness jobs in the first implementation slice.
8. Confirm that sustained/thermal soak is in or out of the first slice.
9. All previously open M1 qualifications, M2 decisions, and M3 limitations remain open and are not resolved here.

## 14. Verification plan for this specification

Documentation verification only:

- Trace M4 scope to Stage 4 roadmap, D07, D33, and inspected current-state evidence.
- Confirm no invented numerical thresholds.
- Confirm first-slice versus full D07 wording is explicit.
- Confirm HTML preview versus genuine playback/A/V sync wording is explicit.
- Confirm no application-code or schema change during planning beyond this planning document.
- Confirm M3 limitations and M2 open decisions remain open.

No runtime benchmark execution is required to accept this specification. Later implementation must not treat this document as runtime proof.

## 15. Rollback, recovery, and Git safety for later implementation

If later authorised implementation is rejected or regresses:

1. Remove only harness scripts and disposable baseline artefacts introduced for M4.
2. Leave product preview/export behaviour unchanged.
3. Do not delete user media or local projects.
4. Discard incomplete measurement outputs.
5. Do not use `git clean`, `git reset`, `git stash`, forced checkout, or broad revert to “tidy” the tree as part of M4 rollback.
6. Preserve all pre-existing modified and untracked files that existed before the M4 implementation authorisation, including interim local JSON/PM/export work and unrelated docs.
7. If a revert is required, revert only the bounded M4 harness commits or file set the owner identifies. Do not discard unrelated dirty-tree work.
8. Staging, committing, and pushing remain forbidden unless the owner separately authorises those repository operations.

## 16. Implementation dependency map

Planning order for later separately authorised milestones:

```mermaid
flowchart TB
  M1["M1 accepted with qualifications"] --> M2["M2 specification accepted"]
  M2 --> M3["M3 accepted implementation"]
  M3 --> M4Spec["M4 specification review"]
  M4Spec --> M4Impl["M4 implementation, if authorised"]
  M4Impl --> M5["M5 domain package, if authorised"]
  M5 --> M6["M6 SQLite, if authorised"]
  M6 --> M7["M7 engine prototype, if authorised"]
  M6 --> M8["M8 timeline semantics, if authorised"]
  M6 --> M9["M9 media lifecycle, if authorised"]
  M4Impl --> D33["D33 derived targets, later"]
```

Notes:

1. No edge in this map is implementation authorisation. Each of M4–M9 still requires a separate explicit owner decision with bounded scope.
2. This map states the owner-requested planning spine **M4 → M5 → M6 → M7–M9**.
3. Stage 4 roadmap also records additional parallel edges (for example M2→M5 and M4→M7 directly). Those remain historical planning evidence. They do not authorise skipping M5/M6, and they do not authorise combining milestones.
4. D33 derivation may proceed from M4 baselines without waiting for M5–M9, but still requires separate owner approval before publication.

## 17. Skill-integration report

Verified installed systems for this repository (from `docs/engineering/AGENT_WORKFLOWS.md`, `skills-lock.json`, and skill paths on disk):

| System | Verified location | Relevance to M4 |
|---|---|---|
| PStack | Cursor plugin cache; `/setup-pstack` complete | Default engineering execution for later M4 implementation. Use `/poteto-mode`. Perf measurement reporting should follow `benchmark-checklist`. |
| GStack | `C:\Users\Kene\.cursor\skills\gstack` and sibling `gstack-*` skills, version recorded as `1.113.1.0` | Named specialists only. `/gstack-plan-eng-review` and `/gstack-autoplan` fit plan review after this spec is accepted. `/gstack-qa` and `/browse` fit later harness UX only if authorised. Not a second project manager. |
| Matt Pocock skills | `.agents/skills/` with lockfile provenance (`mattpocock/skills`) | `to-spec` / `research` / `grilling` / `grill-me` for specification stress-tests; `tdd` if harness is built test-first; `code-review` after implementation; `implement` / `implement-spec` still need separate owner authorisation before commits. Issue creation still needs explicit owner authorisation. |
| Project verification | `.agents/skills/project-verification` | Later verify harness runs and that product paths and dirty-tree files were not silently changed. |
| Karpathy wiki | `wiki/` | Secondary context only; does not override the register. |

Proposed later workflow if M4 implementation is authorised:

1. PStack `/poteto-mode` Feature or Perf-issue playbook as the execution spine.
2. Optional GStack eng-plan review of this accepted spec before coding.
3. Matt Pocock `tdd` or focused harness tests; `research` only for external measurement practice if needed.
4. PStack `benchmark-checklist` before any reported number.
5. Project-verification skill for the smallest relevant re-check of desktop/export paths and dirty-tree preservation.
6. No skill authorises commits, pushes, cleans, or scope expansion.

## 18. Stop

This M4 specification is ready for owner review. It does not authorise M4 implementation, harness coding, SQLite, engine work, D33 target publication, tests, builds, or Git operations.
