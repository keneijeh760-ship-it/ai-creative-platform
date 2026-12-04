# Implementation Status

Legend: **Working** (implemented and verified by tests or a manual journey run) · **Partial** · **Mock** (works end-to-end with a labelled mock provider) · **Missing** · **Deferred** (deliberately later).

Last updated: M3 (desktop shell). M2 (API core) was Verified by `pnpm --filter @acp/api test` (unit) and `pnpm test:integration` (15 integration tests against Postgres).

Known limitations recorded at M2:

- `POST /v1/projects` idempotency is a lookup-then-insert and can race under truly concurrent duplicate requests; commands inside a project are race-safe (row lock + unique constraint).
- Credit `ADJUSTMENT` entries are modelled but not exposed.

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
| Monorepo tooling and CI | Working | pnpm + Turborepo, strict TS, ESLint/Prettier, GitHub Actions |
| Identity and sessions | Working | Argon2id, short JWT + rotating refresh with reuse detection, email verification (Mailpit locally). 2FA columns reserved, not implemented |
| Organisations and permissions | Partial | Create/list orgs, system roles, permission resolution, project shares in schema. No invite/member-management UI or custom-role API yet |
| Projects and Project Graph v1 | Partial | Create/list/detail/rename/archive, brief versions, operation history. Directions and generations arrive in M4/M5 |
| Command bus, risk, audit | Working | Single mutation path with idempotency, revision check, lease check, risk + confirmation, operation log, outbox, audit |
| Edit lease | Working | Acquire/heartbeat/release/takeover after expiry, token hashed at rest |
| Desktop client | Working | Electron (sandbox, context isolation, CSP, `app://acp` protocol, navigation/permission lockdown, sender-checked IPC), refresh token in main via safeStorage, shared `@acp/ui` React screens. Verified by Playwright Electron tests (`pnpm test:e2e`). Not yet packaged/signed |
| Workspace modes | Working | Simple / Guided / Advanced stored as a user preference; same project data, different depth (Advanced adds history, and in M5 model controls) |
| Creative Director (brief interpretation) | Missing | M4 |
| Model registry and routing | Missing | M5 |
| Credits ledger | Missing | M5 |
| Image generation | Missing | M5 |
| Asset storage and download | Missing | M5 |
| End-to-end test | Missing | M6 |
| Uploads, storyboard, editing, memory, sharing, plans, video, web, deployment | Deferred | See `IMPLEMENTATION_PLAN.md` |
