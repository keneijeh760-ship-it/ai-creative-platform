# Agent instructions

Owner approval controls scope, architecture decisions, and repository operations.

## Precedence

1. The current owner task.
2. [`docs/architecture/OWNER_DECISION_REGISTER.md`](docs/architecture/OWNER_DECISION_REGISTER.md) for decision status and target direction.
3. Accepted ADRs and the reconciled blueprint, within the roles those documents claim.
4. [`docs/engineering/AGENT_WORKFLOWS.md`](docs/engineering/AGENT_WORKFLOWS.md) for which engineering skill to use.
5. [`wiki/schema.md`](wiki/schema.md) for project knowledge. The wiki does not override the register.

## Workflow

PStack is the default engineering execution entry point once it is installed and configured. Use other skills only for their specific capability. Do not start a second planning or implementation workflow automatically.

No skill authorises staging, committing, pushing, destructive operations, or unrelated implementation. Some installed skills say to commit when finished. Do not commit unless the owner explicitly asks.

Do not expand a milestone, rewrite architecture decisions, or treat wiki notes as verified merely because they appear in the wiki.

## Architecture constraints

- Electron main process owns local filesystem operations.
- Local project identity stays independent of cloud identity.
- Keep the local command and journal architecture intact.
- Keep existing cloud workflows isolated.
- This instruction set does not authorise SQLite migration, cloud sync, collaboration, AI-generation redesign, or export redesign.

## Agent skills

Matt Pocock skills are specialist capabilities. They do not replace PStack as the default engineering workflow, and they do not override the precedence, workflow, or architecture rules above.

### Issue tracker

GitHub Issues for `https://github.com/keneijeh760-ship-it/ai-creative-platform`. Creating, labelling, commenting on, or closing issues still requires explicit owner authorisation. See `docs/agents/issue-tracker.md`.

### Triage labels

Keep `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, and `wontfix`. See `docs/agents/triage-labels.md`. Those labels now exist on the approved GitHub repository. Creating issues, commenting, or closing issues still requires explicit owner authorisation.

### Domain docs

Use `docs/architecture/OWNER_DECISION_REGISTER.md`, `docs/ARCHITECTURE_DECISIONS.md`, and `docs/architecture/adrs/`. Do not create `docs/adr/` or a competing glossary unless the owner authorises it. See `docs/agents/domain.md`.
