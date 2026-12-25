# Installed skills inventory

**Repository:** `ai-creative-platform`  
**Inventory date:** 22 December 2026  
**Verification method:** Filesystem enumeration of `SKILL.md` under known Cursor/agent skill roots; `skills-lock.json` provenance for Matt Pocock skills; plugin cache inspection for PStack and Vercel.  
**Authority:** [`OWNER_DECISION_REGISTER.md`](../architecture/OWNER_DECISION_REGISTER.md) and [`AGENTS.md`](../../AGENTS.md) override any skill. [`AGENT_WORKFLOWS.md`](AGENT_WORKFLOWS.md) remains the operational entry guide.  
**Scope of this document:** Discovery inventory only. Listing a skill does not mean it was used. Usage is recorded in [`SKILL_USAGE_LOG.md`](SKILL_USAGE_LOG.md). Coverage mapping is in [`ROADMAP_SKILL_COVERAGE.md`](ROADMAP_SKILL_COVERAGE.md).

This inventory does **not** authorise implementation, skill installation/updates, or Git operations.

---

## 1. Summary

| Ecosystem | Root | `SKILL.md` count | Notes |
|---|---|---|---|
| Repo Matt Pocock + project skills | `ai-creative-platform-1/.agents/skills/` | 28 | 27 locked from `mattpocock/skills` @ `6634aff`; plus local `project-verification` |
| User GStack | `C:\Users\Kene\.cursor\skills\` | 17 | Official GStack `1.113.1.0` (wrapper dirs + nested `gstack/*`) |
| Cursor product skills | `C:\Users\Kene\.cursor\skills-cursor\` | 26 | Cursor/Grok Build product skills (includes `.kits`) |
| PStack plugin | `...\plugins\cache\cursor-public\pstack\bcb1b6a7...\` | 63 | Includes 24 `principle-*`, main skills, Benny automations |
| Vercel plugin | `...\plugins\cache\cursor-public\vercel\3b472643...\` | 49 | Vercel platform skills; mostly out of core ACP milestone path |
| **Total discovered** | | **183** | Deduplicate by ecosystem before treating as distinct workflows |

Missing roots (checked, not present):

- `ai-creative-platform-1/.cursor/skills/`
- `C:\Users\Kene\.agents\skills`
- `C:\Users\Kene\.codex\skills`

ChatGPT plugin skills are **not** installed in these Cursor paths. Do not report ChatGPT plugin skills as Cursor-invocable.

---

## 2. Ecosystem roles (governance)

| System | Role in this repository | Must not |
|---|---|---|
| PStack | Default engineering execution (`/poteto-mode`, `/setup-pstack` complete, large/xhigh budget) | Authorise commits, expand owner scope, or replace the decision register |
| GStack | Named specialist QA/review/planning skills | Become a second project manager beside PStack |
| Matt Pocock | Spec, research, TDD, review, domain language | Auto-implement or create competing ADR/glossary trees |
| Project verification | Smallest relevant verification for this repo | Claim passes without executed evidence |
| Karpathy wiki (`wiki/`) | Secondary knowledge | Override register or accepted specs |
| Cursor product skills | Editor/repo tooling (hooks, rules, share, etc.) | Substitute for architecture governance |
| Vercel plugin skills | Useful if deploying on Vercel; not the ACP Stage 4 spine | Force Vercel-centric architecture into local-first milestones |

---

## 3. Classification legend

Skills are tagged with one or more classes:

- Engineering planning and specification
- Architecture and technical research
- Implementation and coding
- Testing and TDD
- Code review and security
- Performance and benchmarking
- Frontend and UX
- Backend and APIs
- Database and data architecture
- Desktop and native development
- Media, video and rendering
- AI, agents and model orchestration
- Infrastructure and DevOps
- Documentation and knowledge management
- Product and business research
- Other or unrelated capabilities

---

## 4. Repo skills — `.agents/skills/` (28)

Provenance for locked skills: `skills-lock.json` → source `mattpocock/skills`, commit `6634aff3416b6cd9cc6ac825ab68349096ff35eb`, `sourceType: github`.

| Skill | Class | Invocation | Notes |
|---|---|---|---|
| `ask-matt` | Documentation / other | Read `SKILL.md`; slash if configured | Matt Pocock Q&A helper |
| `code-review` | Code review and security | `/code-review` or skill read | Diff/standards review |
| `codebase-design` | Architecture | Skill read | Deep-module design vocabulary |
| `diagnosing-bugs` | Testing / research | Skill read | Diagnosis loop |
| `domain-modeling` | Architecture / documentation | Skill read | Glossary/ADR language; do not create competing `docs/adr/` |
| `grill-me` | Planning / product research | Skill read | Interactive challenge |
| `grill-with-docs` | Planning | Skill read | Doc-backed grilling |
| `grilling` | Planning | Skill read | Relentless plan challenge |
| `handoff` | Documentation | Skill read | Session handoff |
| `implement` | Implementation | Skill read | Needs owner authorisation before commits |
| `implement-spec` | Implementation | Skill read | Spec-driven implement; same commit gate |
| `improve-codebase-architecture` | Architecture | Skill read | Architecture improvement proposals |
| `pr` | Documentation / DevOps | Skill read | PR body writing |
| `project-verification` | Testing | Skill read | **Local** skill (not in `skills-lock.json`); ACP-specific harness selection |
| `prototype` | Implementation / research | Skill read | Throwaway prototypes |
| `research` | Architecture / research | Skill read | Primary-source research notes |
| `retro` | Documentation / other | Skill read | Retrospective |
| `setup-matt-pocock-skills` | Other | Skill read | Setup; already completed for this repo |
| `tdd` | Testing and TDD | Skill read | Red-green-refactor |
| `teach` | Documentation / other | Skill read | Teaching mode |
| `to-questionnaire` | Planning | Skill read | Questionnaire generation |
| `to-spec` | Planning and specification | Skill read | Spec drafting |
| `to-tickets` | Planning | Skill read | Ticket breakdown; issue creation still needs owner auth |
| `triage` | Planning / other | Skill read | Issue triage labels documented under `docs/agents/` |
| `wait-what` | Other | Skill read | Clarification helper |
| `wayfinder` | Planning | Skill read | Navigation / next-step guidance |
| `wizard` | Infrastructure | Skill read | Interactive bash wizards for human-only steps |
| `writing-for-agents` | Documentation | Skill read | Agent-facing docs and skills |

---

## 5. GStack — `C:\Users\Kene\.cursor\skills\` (17)

Version marker: `1.113.1.0`. Cursor integration is experimental per `AGENT_WORKFLOWS.md`.

| Skill / entry | Class | Invocation | Notes |
|---|---|---|---|
| `gstack` | Planning (router) | `/gstack` | Routes to the right GStack skill |
| `gstack/browse` | Testing / Frontend | `/browse` | Real browser via Aside |
| `gstack/document-release` | Documentation | Skill read | Release documentation audit |
| `gstack/gstack-upgrade` | Other | Skill read | Nested upgrade docs |
| `gstack/office-hours` | Product research | Skill read | YC-style office hours |
| `gstack/plan-design-review` | Frontend and UX | Skill read | Design plan review |
| `gstack-autoplan` | Planning | `/gstack-autoplan` | Auto-review of feature plans |
| `gstack-careful` | Other / safety | `/gstack-careful` | Destructive-command guardrails |
| `gstack-freeze` | Other | `/gstack-freeze` | Restrict edits to a directory |
| `gstack-office-hours` | Product research | `/gstack-office-hours` | Wrapper |
| `gstack-plan-ceo-review` | Product research | `/gstack-plan-ceo-review` | CEO/founder plan review |
| `gstack-plan-eng-review` | Planning / architecture | `/gstack-plan-eng-review` | Eng architecture plan lock |
| `gstack-qa` | Testing | `/gstack-qa` | QA and fix loop |
| `gstack-review` | Code review | `/gstack-review` | Diff/PR review for production bugs |
| `gstack-ship` | DevOps | `/gstack-ship` | Ship/PR; **requires owner Git authorisation** |
| `gstack-unfreeze` | Other | `/gstack-unfreeze` | Clear freeze |
| `gstack-upgrade` | Other | `/gstack-upgrade` | Upgrade GStack |

---

## 6. Cursor product skills — `C:\Users\Kene\.cursor\skills-cursor\` (26)

| Skill | Class | Typical use for ACP |
|---|---|---|
| `agent-sdk-create-agent` | AI / agents | Only if building Cursor Agent SDK bots |
| `automate` | Other | Grok Build automations |
| `autopilot` | DevOps | PR merge-ready loop; needs owner Git auth |
| `canvas` / `.kits/cursor-pages/canvas` | Frontend / documentation | Analytical canvases beside chat |
| `create-hook` | Other | Cursor hooks |
| `create-rule` | Documentation | Persistent Cursor rules |
| `create-skill` | Documentation | Authoring skills |
| `create-subagent` | Other | Subagent definitions |
| `goal` | Other | Goal tracking tooling |
| `loop` | Other | Recurring prompt/skill runs |
| `migrate-to-skills` | Other | Skill migration |
| `new-repo` | DevOps | Grok Build-hosted repo |
| `origin` | DevOps | origin CLI for Grok Build remotes |
| `rename-chat` | Other | Chat rename |
| `review` | Code review | Generic review |
| `review-bugbot` | Code review | Bugbot subagent wrapper |
| `review-security` | Code review and security | Security Review subagent wrapper |
| `sdk` | Backend / AI | Cursor SDK guidance |
| `share` | DevOps | Share/backup project on Cursor |
| `shell` | Other | Shell helper |
| `split-to-prs` | DevOps | Split work into PRs; needs owner Git auth |
| `statusline` | Other | CLI status line |
| `update-cli-config` | Other | CLI config |
| `update-cursor-settings` | Other | `settings.json` |
| `visualize` | Documentation | In-transcript charts/diagrams |

---

## 7. PStack plugin (63)

Plugin path: `C:\Users\Kene\.cursor\plugins\cache\cursor-public\pstack\bcb1b6a7e2ff21ce0adcc5810bf5fbfb5879805a\`  
Documented version in workflows: `0.15.51`. `/setup-pstack` complete; model rule at `C:\Users\Kene\.cursor\rules\pstack-models.mdc`.

### 7.1 Primary execution and review skills

| Skill | Class | Invocation |
|---|---|---|
| `poteto-mode` | Implementation (default spine) | `/poteto-mode` |
| `poteto-help` | Planning | `/poteto-help` |
| `setup-pstack` | Other | `/setup-pstack` (already done) |
| `benchmark-checklist` | Performance | Skill / poteto perf path |
| `tdd` | Testing and TDD | PStack TDD skill |
| `architect` | Architecture | Skill |
| `arena` | Research / challenge | Skill |
| `interrogate` | Research / review | Skill |
| `swarm` | Implementation | Skill |
| `blast-radius` | Architecture / review | Skill |
| `figure-it-out` | Research | Skill |
| `correct` | Implementation | Skill |
| `sharpen` | Review | Skill |
| `reflect` / `recall` / `reframe` | Documentation / other | Skill |
| `statechart` | Architecture | Skill |
| `technical-writing` | Documentation | Skill |
| `typescript-best-practices` | Implementation | Skill |
| `unslop` / `no-comments` / `no-prose` | Documentation style | Skill |
| `how` / `why` / `bro` | Other | Skill |
| `ketchup` / `ketchup-video` | Documentation | Skill |
| `show-me-your-work` / `in-your-own-words` / `teach` | Documentation / other | Skill |
| `make-bot-ui` | Frontend / AI | Skill |
| `automate-me` | Other | Skill |
| `create-verification-skill` / `maintain-verification-skill` | Testing | Meta skills |
| `create-formal-verification-skill` / `maintain-formal-verification-skill` | Testing | Meta skills |

### 7.2 Principle skills (24)

All class **Architecture / documentation** (principle library, not standalone milestones):  
`principle-attack-the-premise`, `principle-boundary-discipline`, `principle-build-the-lever`, `principle-encode-lessons-in-structure`, `principle-exhaust-the-design-space`, `principle-experience-first`, `principle-explain-the-number`, `principle-fix-root-causes`, `principle-foundational-thinking`, `principle-guard-the-context-window`, `principle-laziness-protocol`, `principle-make-operations-idempotent`, `principle-migrate-callers-then-delete-legacy-apis`, `principle-minimize-reader-load`, `principle-model-the-domain`, `principle-never-block-on-the-human`, `principle-outcome-oriented-execution`, `principle-prove-it-works`, `principle-redesign-from-first-principles`, `principle-separate-before-serializing-shared-state`, `principle-sequence-verifiable-units`, `principle-subtract-before-you-add`, `principle-test-behavior-not-implementation`, `principle-type-system-discipline`.

### 7.3 Benny automations (3)

Under `automations/benny/skills/`: `reproduce-and-fix-issues`, `setup-benny`, `triage-issue-reports`. Class: Testing / other. Optional; not the default ACP workflow.

---

## 8. Vercel plugin skills (49)

Path: `...\plugins\cache\cursor-public\vercel\3b472643cbb1a42479d99b0c9a1d27b8bc84aaa7\`

Complete unique skill directory names discovered:

`access-protected-vercel-deployment`, `ai-gateway`, `ai-sdk`, `auth`, `benchmark-agents`, `benchmark-e2e`, `benchmark-sandbox`, `benchmark-testing`, `bootstrap`, `build-agents`, `cdn-caching`, `chat-sdk`, `create-a-backend`, `custom-metrics`, `deployments-cicd`, `domains`, `env-vars`, `eve`, `flags-sdk`, `is-agentic`, `knowledge-update`, `marketplace`, `microfrontends`, `plugin-audit`, `queues`, `react-best-practices`, `release`, `routing-middleware`, `runtime-cache`, `upstream`, `vercel-agent`, `vercel-cli`, `vercel-connect`, `vercel-firewall`, `vercel-functions`, `vercel-plugin-eval`, `vercel-sandbox`, `vercel-services`, `vercel-storage`, `verification`, `workflow`.

**ACP relevance:** Generally **optional / deferred**. Stage 4 local-first, Electron, NestJS, Temporal, and Python workers are not Vercel-deployment milestones. Relevant later only if owner authorises Vercel hosting, AI SDK adoption, or similar — none of which is authorised by this inventory.

Classes span Backend, AI/agents, Infrastructure/DevOps, Frontend, Performance (benchmark-*), and Other.

---

## 9. Related non-skill knowledge layers

| Asset | Location | Role |
|---|---|---|
| Karpathy wiki | `wiki/` | Secondary knowledge; not a skill |
| Agent domain docs | `docs/agents/` | Issue tracker, triage labels, domain paths |
| PStack model rule | `C:\Users\Kene\.cursor\rules\pstack-models.mdc` | Model/budget overrides |

---

## 10. Invocation reality check

| Claim | Evidence |
|---|---|
| Skill file exists on disk | `SKILL.md` path enumerated above |
| Skill can be invoked in Cursor | Slash commands / agent skills where Cursor surfaces them; wrappers under `.cursor/skills` and plugin skills |
| Skill was used on a task | Only if recorded in `SKILL_USAGE_LOG.md` with consulted instructions and applied workflow |
| ChatGPT plugin capability | Not present in these paths; do not count as used |

---

## 11. Stop

This inventory is discovery evidence for 22 December 2026. It does not install, update, or remove skills. It does not authorise M4 implementation or any later milestone.
