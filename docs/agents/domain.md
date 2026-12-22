# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

## Before exploring, read these

- **`docs/architecture/OWNER_DECISION_REGISTER.md`**: owner decision status and target direction.
- **`docs/ARCHITECTURE_DECISIONS.md`**: historical ADR index and current accepted-record list.
- **`docs/architecture/adrs/`**: later ADR records that touch the area you are about to work in.
- Existing product and architecture documents under `docs/` when they are relevant to the task.

`AGENTS.md` and the Owner Decision Register remain authoritative. These skill notes do not create a second ADR system.

There is no `GLOSSARY.md` and no `docs/adr/` directory. If any of those default paths are absent, **proceed silently**. Don't flag their absence; don't suggest creating them upfront. Do not create `docs/adr/` or a competing glossary unless the owner authorises that later.

If a glossary is later authorised, it should record domain terms only. It must not duplicate accepted architecture decisions.

## File structure

This repository uses its existing architecture documentation:

```
/
├── AGENTS.md
├── docs/
│   ├── ARCHITECTURE_DECISIONS.md
│   └── architecture/
│       ├── OWNER_DECISION_REGISTER.md
│       └── adrs/
│           ├── ADR-028-decision-governance.md
│           └── ...
└── apps/
```

Single-context repo. There is no `GLOSSARY-MAP.md`.

## Use the project's existing vocabulary

When your output names a domain concept (in an issue title, a refactor proposal, a hypothesis, a test name), use the term as defined in the register, accepted ADRs, and existing architecture documents. Don't invent a parallel vocabulary.

If the concept you need isn't in those documents yet, that's a signal: either you're inventing language the project doesn't use (reconsider) or there's a real gap (note it for `/domain-modeling`). Do not create a glossary unless the owner authorises one.

## Flag ADR conflicts

If your output contradicts an existing accepted ADR or the Owner Decision Register, surface it explicitly rather than silently overriding:

> _Contradicts ADR-032 (desktop host and client), but worth reopening because…_

The register wins if a skill note, wiki page, or historical ADR disagrees with it.
