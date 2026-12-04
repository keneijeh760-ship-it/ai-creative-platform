# Implementation Status

Legend: **Working** (implemented and verified by tests or a manual journey run) · **Partial** · **Mock** (works end-to-end with a labelled mock provider) · **Missing** · **Deferred** (deliberately later).

Last updated: M4 (Creative Director). Verified by `pnpm --filter @acp/api test` (unit), `pnpm test:integration` (22 integration tests against Postgres and the local Temporal server, including the real workflows), `pnpm test:ai-worker` (22 Python tests) and `pnpm smoke` (the full HTTP journey against the running API, control-plane worker and Python worker with mock providers).

Known limitations:

- `POST /v1/projects` idempotency is a lookup-then-insert and can race under truly concurrent duplicate requests; commands inside a project are race-safe (row lock + unique constraint).
- Credit `ADJUSTMENT` entries are modelled but not exposed.
- The OpenAI adapter is implemented and unit-tested against recorded response shapes only; it has not been run against the live API (no key supplied). Its models are seeded as unverified and are not routable unless `ALLOW_UNVERIFIED_MODELS=true`.
- Windows: security software may set `SSLKEYLOGFILE` system-wide; the AI worker ignores it (TLS key logging is never wanted in a process holding provider keys).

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
| Creative Director (brief interpretation) | Mock | `InterpretBrief` command → outbox → Temporal `interpretBriefWorkflow` → Python `interpret_brief` activity (deterministic mock LLM, clearly labelled) → `RecordBriefInterpretation` through the command bus as an AGENT actor. Directions are proposals until a user approves; edit/approve/reject in the desktop UI. Real LLM adapter (OpenAI) present but unverified |
| Workflow orchestration and outbox | Working | Transactional outbox claimed with `SKIP LOCKED` on the database clock, idempotent workflow ids, exponential backoff, compensation (fail run / release credits) after repeated dispatch failure. Separate control-plane worker process (`pnpm dev:worker`) |
| Model registry and routing | Missing | M5 |
| Credits ledger | Missing | M5 |
| Image generation | Missing | M5 |
| Asset storage and download | Missing | M5 |
| End-to-end test | Missing | M6 |
| Uploads, storyboard, editing, memory, sharing, plans, video, web, deployment | Deferred | See `IMPLEMENTATION_PLAN.md` |
