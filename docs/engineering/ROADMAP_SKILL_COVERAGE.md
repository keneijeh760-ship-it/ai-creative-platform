# Roadmap-to-skills coverage matrix

**Repository:** `ai-creative-platform`  
**Matrix date:** 22 December 2026  
**Authoritative roadmap:** [`STAGE_4_IMPLEMENTATION_ROADMAP.md`](../architecture/STAGE_4_IMPLEMENTATION_ROADMAP.md) milestones M1–M16  
**Planning spine (owner):** M4 → M5 → M6 → M7–M9 unless the owner amends it  
**Skill inventory:** [`INSTALLED_SKILLS_INVENTORY.md`](INSTALLED_SKILLS_INVENTORY.md)  
**Usage evidence:** [`SKILL_USAGE_LOG.md`](SKILL_USAGE_LOG.md)  
**Governance:** No skill overrides the Owner Decision Register, accepted specs, or implementation authorisation gates.

This matrix maps **relevant** installed skills to roadmap phases. It does not invent M10–M16 scope beyond the Stage 4 roadmap text. Vercel plugin skills are listed as optional/deferred unless a later owner decision adopts that stack.

---

## 1. Recommended default combination (not mandatory for every task)

When a milestone is **implementation-authorised**:

1. PStack `/poteto-mode` (execution spine)
2. Optional Matt Pocock `research` / `grilling` / `to-spec` if requirements remain soft
3. Optional GStack `/gstack-plan-eng-review` or `/gstack-autoplan` for plan stress-test
4. Matt Pocock or PStack `tdd` for harness/feature tests
5. Implementation via poteto / authorised `implement` / `implement-spec`
6. `code-review` and/or `/gstack-review`; security via `review-security` when asked
7. `project-verification` for smallest relevant evidence
8. PStack `benchmark-checklist` for any reported performance numbers (M4+)

For **specification-only** milestones: prefer `to-spec`, `grilling`/`grill-me`, `research`, GStack eng/CEO plan review — **not** implement skills.

---

## 2. Cross-cutting coverage

| Activity | Required / preferred skills | Optional | Evidence of use |
|---|---|---|---|
| Initial repository reconciliation | Filesystem + git inspection; inventory docs | `wayfinder`, `ketchup` | Status report + this matrix |
| Architecture / specification | `to-spec`, `grilling`, `domain-modeling`, `codebase-design`, PStack `architect` | `gstack-plan-eng-review`, `gstack-autoplan`, `research` | Spec file + register update |
| Implementation (after auth) | `/poteto-mode`, `tdd` | `implement`/`implement-spec`, `prototype` | Diff + tests |
| Verification | `project-verification` | `/gstack-qa`, `/browse` | Command log with exit codes |
| Code review | `code-review`, `/gstack-review` | `review-bugbot`, `review-security`, PStack `interrogate` | Review notes |
| Performance | `benchmark-checklist` | Vercel `benchmark-*` only if stack applies | Baseline report fields |
| Release / ship | Owner Git auth first | `gstack-ship`, `autopilot`, `pr`, `document-release` | PR URL only if authorised |
| Destructive safety | `gstack-careful`, `gstack-freeze` | — | No unauthorised clean/reset |
| Docs for agents | `writing-for-agents` | `technical-writing` | Doc PR/diff |
| Product ideation | `gstack-office-hours`, `gstack-plan-ceo-review` | `grill-me` | Only when owner asks |

---

## 3. Milestone matrix (M1–M16)

Legend for **Status** column: from Owner Decision Register / Stage 4 roadmap as of inventory date.

| Milestone | Authoritative name | Status | Research / spec | Implementation (when authorised) | Testing / verification | Review | Perf | Required vs optional |
|---|---|---|---|---|---|---|---|---|
| Reconciliation | Initial audit | This pass | Inventory + register | N/A | Doc-only | Owner | N/A | Required: discovery skills/docs |
| M1 | Verify existing local path and harness | Accepted with qualifications | — | N/A (verification only) | `project-verification`, desktop Playwright | `code-review` if fixing | — | Required verification skill if re-run |
| M2 | Specify local authority, identity, and domain boundaries | Spec accepted; impl **not** authorised | `to-spec`, `grilling`, `domain-modeling`, `research` | Blocked | Spec review only | `gstack-plan-eng-review` optional | — | Spec skills only until auth |
| M3 | Bound local Project Management and export gap | Implemented; verification qualifications remain | — | Complete for bounded scope | `project-verification`; cloud specs when Docker healthy | `code-review` | — | Re-verify cloud when infra allows |
| M4 | D07 baseline harness | Spec accepted; impl **not** authorised | Accepted `M4_D07_BASELINE_HARNESS_SPEC.md` | `/poteto-mode` + `tdd` **after** auth | Harness runs + `project-verification` | `gstack-plan-eng-review`, `code-review` | **`benchmark-checklist` required** for numbers | Do not invent D33 |
| M5 | Shared domain package extraction | Planned; unauthorised | `to-spec`, `codebase-design`, `domain-modeling` | `/poteto-mode`, `tdd` | Local+cloud conformance | `code-review`, `blast-radius` | — | Needs M2 open decisions / package boundary |
| M6 | SQLite local authority | Planned; unauthorised | `to-spec`, `grilling`, durability research | `/poteto-mode`, `tdd` | Crash/corruption/migration tests | `code-review`, security review | Measure vs M4 after | Needs M2+M5; D49 evidence |
| M7 | Native engine prototype | Planned; unauthorised | `research`, engine semantics | `/poteto-mode`, `prototype` | Decode/seek/sync evidence | `code-review` | Compare to M4 baselines | Needs M4 baselines |
| M8 | Timeline semantics | Planned; unauthorised | `to-spec`, `domain-modeling` | `/poteto-mode`, `tdd` | Golden timeline / undo | `code-review` | — | Prefers M5; M7 for genuine playback |
| M9 | Media lifecycle and managed copies | Planned; unauthorised | Layout options from M2 | `/poteto-mode`, `tdd` | Relink/missing/managed copy | `code-review` | Proxy non-destructive | Prefers M6 |
| M10 | Edit, Cut, and Deliver alignment | Planned; unauthorised | Workspace spec | `/poteto-mode` | Playback/Cut/Deliver tests; `/browse` or Playwright | `gstack-qa`, `code-review` | Use M4/M7 evidence | Needs M7/M8/M9 as required |
| M11 | Color and Fairlight | Planned; unauthorised | Finishing semantics | `/poteto-mode` | Preview/export + monitor tests | `code-review` | Vs M4; no invented loudness | Needs M7, M10 |
| M12 | Fusion | Planned; unauthorised | D56 schema `to-spec` | `/poteto-mode`, `tdd` | Nesting/cycle/render | `code-review` | After engine | Needs D56 spec approval |
| M13 | AI Studio surface | Planned; unauthorised | Surface UX; retain Temporal/Python | `/poteto-mode` | Generation journey + regression | `code-review` | — | Do **not** pull earlier without roadmap amendment |
| M14 | Optional sync and collaboration | Planned; unauthorised | D27/D28 `to-spec` | After local authority | Offline/conflict-copy tests | `code-review`, security | — | Needs M6+; D27/D28 |
| M15 | Tauri after parity | Planned; unauthorised | Parity plan | Host migration only after evidence | Parity E2E | `code-review` | Measured parity | Needs engine + local store + D57 |
| M16 | Release gates, licensing, packaging | Planned; unauthorised | D30/D62 checklists | Packaging only when authorised | D62 suite; packaging smoke | `document-release`, security | Accepted D07/D33 | Owner commercial/release decisions |

---

## 4. Per-skill milestone relevance (engineering-critical subset)

| Skill | Relevant milestones | Phase | Invocation | Expected contribution | Required / optional | Dependencies | Evidence |
|---|---|---|---|---|---|---|---|
| `poteto-mode` | M4–M16 when impl authorised | Implementation | `/poteto-mode` | Default execution spine | Required for authorised impl | `/setup-pstack` done | Poteto run log / completion report |
| `benchmark-checklist` | M4, M7, M10, M11, M15, M16 | Performance | Skill / poteto | Honest measurement reporting | Required whenever numbers published | Accepted M4 rules | Baseline report fields |
| `project-verification` | M1, M3, M4+, any verify | Testing | Read SKILL.md | Smallest relevant commands | Required for verify claims | Healthy infra where needed | Command + exit code |
| `to-spec` | M2, M4–M16 spec gaps | Specification | Skill read | Precise specs without invented values | Preferred for new specs | Register | Spec file |
| `grilling` / `grill-me` | Spec and plan gates | Challenge | Skill read | Stress-test decisions | Optional but recommended | — | Decision list / amendments |
| `tdd` (Matt or PStack) | M4 harness, M5–M12 | Testing | Skill read | Behaviour tests first | Preferred when coding | Impl auth | Red-green evidence |
| `code-review` | Any impl | Review | Skill read | Standards + correctness | Preferred before acceptance | Diff | Review notes |
| `gstack-plan-eng-review` | Pre-impl plans | Specification | `/gstack-plan-eng-review` | Architecture lock | Optional | Spec draft | Review outcome |
| `gstack-autoplan` | Feature RFCs | Specification | `/gstack-autoplan` | Lean plan review | Optional | Plan draft | Review outcome |
| `gstack-qa` / `browse` | M3 cloud, M10+ UX | Testing | `/gstack-qa`, `/browse` | Runtime QA | Optional | App running | QA notes / screenshots |
| `gstack-review` | Pre-merge | Review | `/gstack-review` | Production-bug hunt | Optional | Diff/PR | Review notes |
| `gstack-ship` | Release | DevOps | `/gstack-ship` | Ship PR | Optional; **Git auth required** | Owner auth | PR URL |
| `gstack-careful` | Any destructive risk | Safety | `/gstack-careful` | Block clean/reset mistakes | Recommended near Git danger | — | No destructive ops |
| `research` | M2, M6, M7, M12, M15 | Research | Skill read | Primary-source notes | Optional | — | `docs/` research note if authorised |
| `domain-modeling` | M2, M5, M8, M12 | Architecture | Skill read | Shared language | Optional | No competing glossary | Spec language |
| `codebase-design` | M5, M6 | Architecture | Skill read | Module seams | Optional | — | Design notes |
| `prototype` | M7, exploratory | Implementation | Skill read | Throwaway proof | Optional | Impl auth | Prototype isolation |
| `diagnosing-bugs` | Any defect | Research | Skill read | Root-cause loop | Optional | — | Diagnosis note |
| `implement` / `implement-spec` | Authorised coding | Implementation | Skill read | Structured implement | Optional alt to poteto | **Owner auth + no auto-commit** | Diff |
| `pr` | When PR authorised | Documentation | Skill read | PR body | Optional | Owner Git auth | PR text |
| `writing-for-agents` | Skills/docs | Documentation | Skill read | Agent-facing clarity | Used for inventory/docs quality | — | Doc quality |
| `review-security` | M6, M14, billing, auth | Security | Skill / subagent | Security review | When owner asks | Diff | Security report |
| `review-bugbot` | Pre-merge | Review | Skill / subagent | Automated bug hunt | When owner asks | Diff | Bugbot output |
| Vercel `ai-sdk` / `workflow` / etc. | Possibly M13+ if stack chosen | AI / backend | Plugin skill | Only if Vercel/AI SDK adopted | Deferred | Owner architecture change | N/A until adopted |
| Vercel `benchmark-*` | Perf experiments | Performance | Plugin skill | Alternate harness advice | Deferred; prefer PStack checklist + M4 spec | — | N/A |
| PStack `principle-*` | All engineering | Architecture ethos | Via poteto | Design principles | Optional library | poteto | Applied principle callouts |
| Cursor `create-rule` / `create-skill` | Meta | Documentation | Slash | Rules/skills maintenance | Optional | Owner permission to change env | File diff |
| Karpathy wiki | All | Knowledge | Read wiki | Context only | Optional secondary | Not authoritative | Citations |

---

## 5. Explicit non-coverage / deferred

| Capability gap | Notes |
|---|---|
| Dedicated media/FFmpeg specialist skill | Not found as a named skill; use M4 harness + `media-local` + `benchmark-checklist` |
| Dedicated Electron/desktop specialist skill | Not found; use `project-verification` + desktop Playwright + poteto |
| Dedicated SQLite durability skill | Not found; M6 needs `research` + register D49 validation |
| ChatGPT plugin skills | Not installed in Cursor paths |
| Continuous CI benchmark skill | Not present; M4 continuous suite remains a separate D07 gap |

Do **not** install skills to fill these gaps without owner permission.

---

## 6. Conflict resolution (skills vs authority)

1. Owner Decision Register and accepted milestone specs win.
2. PStack is the default execution entry; GStack/Matt are specialists.
3. `gstack-ship` / `implement` commit advice is **blocked** unless the owner explicitly authorises Git operations.
4. Performance numbers without `benchmark-checklist` + M4 labelling rules are rejected as incomplete.
5. Vercel skills must not redefine local-first architecture.

---

## 7. Stop

This matrix is planning evidence. It does not authorise M4–M16 implementation.
