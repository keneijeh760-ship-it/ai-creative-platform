# Implementation Status

Legend: **Working** (implemented and verified by tests or a manual journey run) · **Partial** · **Mock** (works end-to-end with a labelled mock provider) · **Missing** · **Deferred** (deliberately later).

Last updated: M0 (docs reconciliation).

## Audit baseline (4 Dec 2026, before this pass)

The repository contained one commit with documentation, a draft SQL schema (`infra/local/schema.sql`), a Docker Compose file for Postgres/Redis/Temporal and placeholder READMEs. There was no application code, package manifest, tests or CI. Conflicts with the master prompt found in the draft material:

| Draft assumption | Master prompt / specs | Resolution |
|---|---|---|
| Every project and credit account belongs to an organisation | Individual ownership by default, organisations optional | ADR-010, ADR-016 |
| Roles OWNER / ADMIN / MEMBER | Owner/Admin/Editor/Viewer + custom roles + project share roles | ADR-011 |
| Web-first Next.js dashboard | Desktop-first Electron, web later on shared code | ADR-007 |
| No project graph, commands, leases, approvals, agent runs | Required foundations | ADR-012..015, ADR-021 |
| Python 3.12+ assumed | Machine has 3.10; uv available | ADR-023 |
| Hand-written SQL schema | Versioned migrations | ADR-004 |

## Subsystem status

| Subsystem | Status | Gaps / next step |
|---|---|---|
| Docs and decision register | Working | Keep updated per milestone |
| Monorepo tooling and CI | Missing | M1 |
| Identity and sessions | Missing | M2 |
| Organisations and permissions | Missing | M2 (foundation) |
| Projects and Project Graph v1 | Missing | M2/M4/M5 |
| Command bus, risk, audit | Missing | M2 |
| Edit lease | Missing | M2 |
| Desktop client | Missing | M3 |
| Workspace modes | Missing | M3 |
| Creative Director (brief interpretation) | Missing | M4 |
| Model registry and routing | Missing | M5 |
| Credits ledger | Missing | M5 |
| Image generation | Missing | M5 |
| Asset storage and download | Missing | M5 |
| End-to-end test | Missing | M6 |
| Uploads, storyboard, editing, memory, sharing, plans, video, web, deployment | Deferred | See `IMPLEMENTATION_PLAN.md` |
