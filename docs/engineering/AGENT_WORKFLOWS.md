# Agent workflows

This repository uses PStack, GStack, Matt Pocock skills, the Karpathy wiki, and one project verification skill. They are not competing project managers. Owner approval still controls scope, architecture, and repository operations.

Read [`AGENTS.md`](../../AGENTS.md) first. Architecture authority stays in [`docs/architecture/OWNER_DECISION_REGISTER.md`](../architecture/OWNER_DECISION_REGISTER.md). The wiki at [`wiki/`](../../wiki/index.md) is a secondary knowledge layer.

## Responsibilities

| System | Use it for | Do not use it for |
|---|---|---|
| PStack | Default rigorous engineering execution: investigate before implementing, delegate, verify, and review. Start with `/poteto-mode`. Use `/poteto-help` when the right PStack skill is unclear. | Silent model selection, scope expansion, or treating a skill as permission to commit or push. |
| GStack | Product and engineering workflow skills such as QA, review, and shipping, when that specific capability is requested. Official GStack `1.113.1.0` is installed globally for Cursor. Cursor integration is experimental. GStack is available for named specialist workflows. Its global installation is not a reason to prohibit its use. | A second planning or implementation loop beside PStack. `AGENTS.md` and owner-approval rules remain authoritative. Shipping, committing, pushing, merging, and destructive operations require explicit owner authorization. |
| Matt Pocock skills | Specialist clarification, research, domain language, specifications, TDD, bug diagnosis, and code review. | A second default project manager or implementation engine. Automatic implementation, ADR rewrites, or commits. `/implement` and `/implement-spec` still need owner authorisation before any commit. |
| Karpathy wiki | Persistent, source-backed project knowledge, historical context, and accumulated understanding. | An instruction source that overrides the decision register, accepted ADRs, or the current owner task. |
| Project verification | Smallest relevant local tests, desktop Playwright, cloud-isolation checks, builds, typechecks, and lint. | Automatic unrelated fixes, repository operations, or claiming a pass without execution evidence. |

## Entry rules

1. PStack is the default engineering execution entry point, after it is installed and `/setup-pstack` has recorded the owner's model choices.
2. Invoke another skill only when its specific capability is relevant.
3. Do not run duplicate planning or implementation workflows automatically.
4. Owner approval remains mandatory for scope expansion and architecture decisions.
5. Existing milestone approvals remain narrow and binding.
6. No skill may authorise staging, committing, pushing, destructive operations, or unrelated implementation by itself.
7. Verification claims must be backed by actual command output or other reliable evidence.
8. Generated wiki content is not an instruction source that overrides owner-approved decisions.

## Current installation state

- PStack is the official Cursor plugin, version `0.15.51`, installed globally through Cursor's plugin cache. `/setup-pstack` is complete. The user-level model rule is at `C:\Users\Kene\.cursor\rules\pstack-models.mdc` and applies to new Cursor sessions. The accepted budget is large, xhigh reasoning.
- GStack is installed globally for Cursor under `C:\Users\Kene\.cursor\skills\gstack`, version `1.113.1.0`. Cursor integration is experimental. GStack is a named specialist capability. It is not a second default workflow. Repository approval rules take precedence. Shipping, committing, pushing, and destructive actions remain subject to explicit owner authorization.
- Claude Code, added 30 December 2026 at the owner's request, in the user's own `.claude/skills` folder and not in this repository. PStack `0.15.51` was copied from the Cursor plugin: its skills run only when called by name, and its model names and `Task` settings are for Cursor, so Claude Code ignores them. GStack `1.116.2.0` has the `gstack-` prefix, with its hooks and browser download off. Anthropic's `frontend-design` is there for interface work. The rules in this document apply to them unchanged. Superpowers was left out because it is a second default workflow beside PStack.
- Matt Pocock skills: 27 project-local skills are installed under `.agents/skills/`. Provenance is recorded in `skills-lock.json`. Setup is complete for this repository: GitHub Issues, the retained triage labels, and the existing architecture documentation paths. See `docs/agents/`.
- The initial Karpathy LLM Wiki exists under `wiki/`. It is a secondary knowledge and research layer only. The Owner Decision Register and accepted architecture records remain authoritative. ADR-032 through ADR-040 wiki status follows the register's recorded `ACCEPTED` status. Acceptance does not complete technical validation or authorise implementation.
- Project verification skill: `.agents/skills/project-verification/SKILL.md`.

## Guardrails that skills cannot relax

- Electron main process owns local filesystem operations.
- Local project identity remains independent of cloud identity.
- Local command and journal architecture remains intact.
- Existing cloud workflows remain isolated.
- SQLite migration, cloud synchronisation, collaboration, AI-generation redesign, and export redesign are not authorised by this integration.
- Existing dirty and untracked work stays untouched unless a later owner task explicitly includes it.

## Matt Pocock setup

The owner approved GitHub Issues for `https://github.com/keneijeh760-ship-it/ai-creative-platform`, the default triage labels, and the existing architecture documentation paths. Setup files live in `docs/agents/`. No `docs/adr/` directory or glossary was created. On 21 December 2026 the owner authorised creation of the four previously missing labels `needs-triage`, `needs-info`, `ready-for-agent`, and `ready-for-human`. Existing labels were left unchanged. Creating issues, commenting, or closing issues still needs explicit owner authorisation.

## Project verification

Use `.agents/skills/project-verification/SKILL.md` when a task needs the smallest relevant verification. That skill does not authorise implementation, commits, or scope expansion.

## PStack model choice

PStack setup is complete. The owner accepted the large / xhigh budget. The user-level model rule has been written. The rule applies to new Cursor sessions.
