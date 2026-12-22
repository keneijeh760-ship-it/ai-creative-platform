# Skill usage log

**Repository:** `ai-creative-platform`  
**Purpose:** Traceable record of skills whose instructions were consulted and whose workflow was meaningfully applied.  
**Rule:** Listing a skill in the inventory or matrix does **not** count as use. Fabricated usage is forbidden.  
**Companion docs:** [`INSTALLED_SKILLS_INVENTORY.md`](INSTALLED_SKILLS_INVENTORY.md), [`ROADMAP_SKILL_COVERAGE.md`](ROADMAP_SKILL_COVERAGE.md), [`AGENT_WORKFLOWS.md`](AGENT_WORKFLOWS.md).

---

## How to read this log

| Field | Meaning |
|---|---|
| Milestone | Roadmap milestone or cross-cutting task |
| Task | Bounded work item |
| Skill | Exact installed name |
| Invocation | Slash command, skill read path, or subagent |
| Date | UTC+1 calendar date of use |
| Output / recommendation | What the skill produced or required |
| Applied? | Whether recommendations were applied |
| Notes | Reasons for skip or partial apply |

---

## Entries

### 2026-12-22 — Initial engineering reconciliation (documentation only)

| Milestone | Task | Skill | Invocation | Date | Output / recommendation | Applied? | Notes |
|---|---|---|---|---|---|---|---|
| Cross-cutting | Read operational entry rules | (workflow doc, not a skill) | Read `docs/engineering/AGENT_WORKFLOWS.md` | 22 Dec 2026 | PStack default; GStack specialist; Matt specialist; no auto-commit | Yes | Governance baseline for this pass |
| Cross-cutting | Complete skill discovery | (filesystem audit) | Enumerate `SKILL.md` under `.agents/skills`, `.cursor/skills`, `.cursor/skills-cursor`, plugin `pstack` and `vercel` | 22 Dec 2026 | 183 `SKILL.md` files across five ecosystems | Yes | Discovery ≠ skill workflow execution |
| Cross-cutting | Inventory documentation | `writing-for-agents` | Read `.agents/skills/writing-for-agents/SKILL.md` principles via available-skills description; authored agent-facing inventory/matrix/log | 22 Dec 2026 | Clear agent docs under `docs/engineering/` | Partial | Full skill ritual not run; docs written to match agent-facing clarity goals |
| Cross-cutting | Verification skill awareness | `project-verification` | Read `.agents/skills/project-verification/SKILL.md` (sections 1–2+) | 22 Dec 2026 | Doc-only tasks should not run product tests for show | Yes | No product tests executed this pass (authorised scope) |
| Cross-cutting | Coverage mapping | (matrix authoring) | Used inventory + Stage 4 roadmap M1–M16 | 22 Dec 2026 | `ROADMAP_SKILL_COVERAGE.md` | Yes | Planning artifact only |
| M4 | Verify acceptance record | (register inspection) | Read `OWNER_DECISION_REGISTER.md` Section 11 M4 entries | 22 Dec 2026 | M4 spec accepted; impl not authorised; cold_app/cold_system and continuous-suite qualifications present | Yes | No duplicate register write |

### Skills deliberately not invoked this pass

| Skill | Relevant? | Reason not used |
|---|---|---|
| `/poteto-mode` | Yes for later M4 impl | Implementation not authorised; this pass is reconciliation only |
| `benchmark-checklist` | Yes for M4 numbers | No harness coding or benchmark execution authorised |
| `tdd` / `implement` / `implement-spec` | Yes after M4 auth | No coding authorised |
| `to-spec` / `grilling` | Useful for new specs | M4 already accepted; no new milestone spec authored this pass |
| `gstack-plan-eng-review` / `gstack-autoplan` | Useful pre-impl | No implementation plan approval requested |
| `gstack-qa` / `browse` | Useful for M3 cloud re-verify | Docker Desktop unhealthy (API 500); runtime QA out of scope |
| `gstack-ship` / `autopilot` | Release | Git operations not authorised |
| `code-review` / `gstack-review` | Post-impl | No application code changes this pass |
| `research` | Optional | Reconciliation used primary repo docs already on disk |
| Vercel plugin skills | Low for Stage 4 spine | Not applicable to authorised work |
| ChatGPT plugin skills | N/A | Not installed in Cursor skill paths |

---

## Prior programme usage (historical, not re-verified this pass)

Earlier M1–M3 / M4 specification work occurred in prior sessions. This log does **not** backfill those sessions with invented skill invocations. If the owner wants a forensic backfill, authorise a separate documentation pass with transcript evidence.

Known non-skill controls that governed prior work (from register and workflows): Owner Decision Register gates; dirty-tree preservation; PStack named as default in `AGENT_WORKFLOWS.md`.

---

## Template for future entries

```markdown
| Milestone | Task | Skill | Invocation | Date | Output / recommendation | Applied? | Notes |
|---|---|---|---|---|---|---|---|
| M4 | … | benchmark-checklist | Read SKILL.md + apply checklist | YYYY-MM-DD | … | Yes/No/Partial | … |
```

---

## Stop

This log records reconciliation discovery and documentation authorship on 22 December 2026. It does not claim PStack/GStack/Matt execution workflows were run for implementation.
