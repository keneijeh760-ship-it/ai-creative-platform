# System Architecture (as implemented)

This document describes the architecture as built in this repository. The target architecture is in `docs/specs/SYSTEM_ARCHITECTURE_SPEC.md`; decisions and deviations are in `docs/ARCHITECTURE_DECISIONS.md`.

## 1. Components

```mermaid
flowchart LR
  Desktop["apps/desktop: Electron + packages/ui"] -->|"HTTPS JSON + JWT"| Api["apps/api: NestJS control plane"]
  Api --> Pg[(PostgreSQL)]
  Worker["apps/api worker entry: Temporal worker + outbox dispatcher"] --> Pg
  Worker -->|"start / signal workflows"| Temporal[Temporal]
  Temporal --> Worker
  Temporal --> PyWorker["services/ai-worker: Python activities"]
  PyWorker --> Providers["Provider adapters: mock, OpenAI (unverified)"]
  PyWorker -->|"put object at assigned key"| S3[(MinIO / S3)]
  Api -->|"presign GET"| S3
  Desktop -->|"presigned GET"| S3
```

| Component | Trust | Responsibility |
|---|---|---|
| Electron desktop | Untrusted | UI, secure token storage (safeStorage), file save dialogs |
| `packages/ui` | Untrusted | All screens, API client, workspace modes |
| NestJS API | Authoritative | Identity, access control, Project Graph, command bus, risk, leases, billing, routing, assets metadata, audit |
| Worker process (same codebase) | Authoritative (internal) | Temporal workflows and DB activities, outbox dispatch |
| Python AI worker | Internal, non-authoritative | Provider calls, mock providers, storing outputs at assigned keys |
| PostgreSQL | System of record | All state |
| MinIO/S3 | Bytes | Originals, generated media |

## 2. API modules (`apps/api/src`)

`config` (zod-validated env) · `prisma` · `common` (errors, zod pipe, auth guard) · `identity` (register, login, refresh rotation, verification, `me`) · `organizations` · `access` (permission resolution) · `projects` · `commands` (bus + command definitions) · `leases` · `audit` · `billing` · `models` (registry + router) · `agents` (agent runs) · `generation` · `assets` (storage) · `health` · `worker` (Temporal workflows, activities, outbox dispatcher; separate entry point `src/worker.ts`).

## 3. Command lifecycle

1. Client sends `POST /v1/projects/:id/commands` `{type, version, idempotencyKey, expectedRevision, leaseToken, confirmed?, payload}`.
2. Bus validates the payload against the command's zod schema.
3. In one transaction: load project `FOR UPDATE`; return the stored result if the idempotency key exists; resolve permissions; validate lease; check revision; evaluate preconditions; compute cost estimate and risk; enforce confirmation; apply; insert `project_operations`; increment revision; write outbox events.
4. Respond with `{operationId, revision, result}`; errors use stable codes (`packages/contracts/src/errors.ts`).

## 4. Brief interpretation

`InterpretBrief` command → `agent_runs` (QUEUED) + outbox `agent_run.start` → dispatcher starts `interpretBriefWorkflow` → Python `interpret_brief` (mock or real LLM) → TS activity submits `RecordBriefInterpretation` through the bus as actor `AGENT` → directions stored as `PROPOSED` (provisional). User edits/approves via commands; approval supersedes the previous approved direction.

## 5. Image generation

`GenerateImage` command: validates verified email, funding account, capability routing and cost; risk HIGH unless within the user's auto-approve threshold, so the UI confirms cost explicitly. In the same transaction it reserves credits and writes outbox `generation.start`. `generateImageWorkflow` runs variations sequentially: Python `generate_image` stores the output at an assigned key (idempotent per attempt), TS activity registers the asset with provenance and usage. Technical failures retry with bounded backoff, then fall back to the next compatible candidate unless the model is locked. Cancellation arrives as a signal (via outbox). Finalisation settles delivered outputs and releases the rest, idempotently.

## 6. Reliability rules
- No HTTP request waits on AI work; clients poll job status.
- Idempotency keys on commands, ledger entries, workflow IDs and object keys.
- Provider status is kept separate from product status.
- Non-retryable errors (invalid input, policy) are not retried.
- Explicit activity timeouts; workflows survive worker restarts.

## 7. Local ports

| Service | Host port |
|---|---|
| PostgreSQL | 55432 |
| Redis | 56379 |
| Temporal gRPC / UI | 57233 / 58233 |
| MinIO API / console | 59000 / 59001 |
| Mailpit SMTP / UI | 51025 / 58025 |
| API | 4000 |
