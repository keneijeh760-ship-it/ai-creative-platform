# AI Creative Platform

Foundation for an AI-native creative production platform: a desktop-first Electron app on a shared backend, with a Creative Project Graph, a single command bus with risk and approval, a reserve-and-settle credit ledger, model routing, durable AI workflows and private asset storage.

What works today, end to end: register → verify email → create a project → write a brief → the Creative Director proposes directions → approve one → generate images (with cost confirmation) → watch progress → review, download and delete assets. AI output currently comes from **clearly labelled mock providers**; an OpenAI adapter exists but is unverified and switched off. See [`docs/IMPLEMENTATION_STATUS.md`](docs/IMPLEMENTATION_STATUS.md) for exactly what is working, mocked or missing.

## Layout

| Path | What it is |
|---|---|
| `apps/api` | NestJS API (`dist/main.js`) and control-plane worker (`dist/worker.js`: Temporal workflows, database activities, outbox dispatcher). Prisma schema and migrations |
| `apps/desktop` | Electron shell (sandboxed renderer, `app://acp` protocol, secure IPC, safeStorage session) and Playwright E2E tests |
| `packages/ui` | All product screens, the API client and hooks, shared with a future web client |
| `packages/contracts` | zod schemas and types shared by every TypeScript package; JSON Schemas generated for the Python worker |
| `services/ai-worker` | Python 3.12 Temporal worker running provider adapters (mock LLM, mock image, OpenAI) |
| `infra/local` | Docker Compose for Postgres, Redis, Temporal, RustFS (S3) and Mailpit |
| `infra/production` | The large cloud system on one server. Not needed for the first release: see [`docs/ops/DEPLOYMENT.md`](docs/ops/DEPLOYMENT.md) |
| `docs` | Architecture decisions, implementation plan and status, specs |

## Boundaries

1. The API owns users, organisations, projects, permissions, credits and all state changes. Every project mutation goes through the command bus (validation, authorisation, edit lease, revision check, risk and confirmation, operation log, outbox) in one transaction.
2. Temporal owns durable execution, retries and timeouts. Workflows never write to the database directly; they call control-plane activities, and agent results are recorded through the command bus as an agent actor.
3. The Python worker owns provider-specific AI execution and writes output bytes to object storage at a key chosen by the control plane.
4. Object storage owns media bytes; Postgres stores metadata and keys. Clients only ever receive short-lived presigned URLs.
5. Credits are reserved before work starts and settled for delivered outputs only; the ledger is append-only and idempotent.

## Local setup (Windows, PowerShell)

Prerequisites: Node.js 22.12+, pnpm 10 (`corepack enable`), Docker Desktop, and [uv](https://docs.astral.sh/uv/) (it installs Python 3.12 for the worker).

```powershell
Copy-Item .env.example .env
pnpm install
pnpm services:up          # Postgres, Redis, Temporal, RustFS, Mailpit
pnpm db:deploy            # apply migrations
pnpm db:seed              # plans, roles and the model registry (idempotent)
pnpm build
cd services/ai-worker; uv sync; cd ../..
```

After changing `apps/api/prisma/schema.prisma`, run `pnpm --filter @acp/api db:generate` (or `pnpm build`). On Windows, stop the API and worker first: the Prisma query engine DLL is locked while they run.

If installs fail with certificate errors (antivirus or a corporate proxy intercepting TLS), use the system certificate store: `$env:NODE_OPTIONS = '--use-system-ca'` for Node, and `uv sync --native-tls` for Python.

Run each process in its own terminal:

```powershell
pnpm dev:api              # API on http://localhost:4000
pnpm dev:worker           # control-plane Temporal worker + outbox dispatcher
pnpm dev:ai-worker        # Python AI worker
pnpm dev:desktop          # Electron app with Vite hot reload
```

Local tools: Mailpit (verification emails) at http://localhost:18025, Temporal UI at http://localhost:18233, RustFS console at http://localhost:19001. Local dependency ports stay below Windows' dynamic port range so Docker Desktop restarts cannot reserve them.

## Tests

```powershell
pnpm lint; pnpm typecheck
pnpm test                 # unit tests (API, UI client)
pnpm test:integration     # API against Postgres and Temporal, including the real workflows with injected provider failures
pnpm test:ai-worker       # Python worker: contracts, activities, OpenAI adapter error mapping
pnpm smoke                # full journey over HTTP against the running API and both workers
pnpm test:e2e             # full journey through the Electron UI (build first; API and both workers must be running)
```

## Real providers

Nothing real is called unless configured. To try the OpenAI adapter locally, set `OPENAI_API_KEY` and `ALLOW_UNVERIFIED_MODELS=true` in `.env` (the API refuses the latter in production). It has only been tested against recorded response shapes, not the live API, and no provider prices are modelled: credit weights are placeholders.

## Before production

Deployment, packaging and signing of the desktop app, provider selection and commercial review, plan pricing, moderation, data deletion, backups and observability are not done. See [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md) and the open decisions in [`docs/ARCHITECTURE_DECISIONS.md`](docs/ARCHITECTURE_DECISIONS.md).
