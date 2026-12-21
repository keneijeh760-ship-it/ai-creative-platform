# System Architecture (as implemented)

This document describes the architecture as built in this repository. The target architecture is in `docs/specs/SYSTEM_ARCHITECTURE_SPEC.md`; decisions and deviations are in `docs/ARCHITECTURE_DECISIONS.md`.

## 1. Components

```mermaid
flowchart LR
  Desktop["apps/desktop: Electron + packages/ui"] -->|"HTTPS JSON + JWT"| Api["apps/api: NestJS control plane"]
  Desktop -->|"private assetId → path binding + FFmpeg"| DeviceMedia[("Local masters + frame/render cache")]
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
| Electron desktop | Untrusted | UI, secure token storage, private device-path bindings, local probe/index/preview/render/export |
| `packages/ui` | Untrusted | All screens, API client, workspace modes |
| NestJS API | Authoritative | Identity, access control, Project Graph, command bus, risk, leases, billing, routing, assets metadata, audit |
| Worker process (same codebase) | Authoritative (internal) | Temporal workflows and DB activities, outbox dispatch |
| Python AI worker | Internal, non-authoritative | Provider calls, mock providers, storing outputs at assigned keys |
| PostgreSQL | System of record | All state |
| MinIO/S3 | Bytes | Generated media, explicit cloud masters, exports and optional synced index artifacts; not default imported masters |

## 2. API modules (`apps/api/src`)

`config` (zod-validated env) · `prisma` · `common` (errors, zod pipe, auth guard) · `identity` (register, login, refresh rotation, verification, `me`) · `organizations` · `access` (permission resolution) · `projects` · `commands` (bus + command definitions) · `leases` · `audit` · `billing` · `models` (registry + router) · `agents` (agent runs) · `generation` · `assets` (storage) · `health` · `worker` (Temporal workflows, activities, outbox dispatcher; separate entry point `src/worker.ts`).

## 3. Command lifecycle

1. Client sends `POST /v1/projects/:id/commands` `{type, version, idempotencyKey, expectedRevision, leaseToken, confirmed?, payload}`.
2. Bus validates the payload against the command's zod schema.
3. In one transaction: load project `FOR UPDATE`; return the stored result if the idempotency key exists; resolve permissions; validate lease; check revision; evaluate preconditions; compute cost estimate and risk; enforce confirmation; apply; insert `project_operations`; increment revision; write outbox events.
4. Respond with `{operationId, revision, result}`; errors use stable codes (`packages/contracts/src/errors.ts`).

Nested composite actions and undo still execute validated command definitions in the same locked transaction. `UndoOperation` is limited to the latest reversible operation and records a new compensating operation; history is never deleted.

## 4. Local-first media path

1. Electron probes and hashes an imported file, then `RegisterLocalAsset` creates the authoritative graph asset with `LOCAL_ONLY` locality and no bucket/object key. Only Electron persists the absolute path.
2. The device builds frames/silence metadata. `SyncMediaIndex` persists the portable, versioned index without source paths or master bytes.
3. Timeline clips always reference the graph asset ID. The desktop resolver maps that ID to `acplocal://`; another or restarted device shows an offline placeholder until a hash-verified relink.
4. The on-device agent emits the shared `EditProposalPayload`. `PersistLocalEditProposal` stores it in `agent_runs`; `ApplyEditProposal` applies validated nested commands and records a composite inverse.
5. Local preview/export compiles an immutable composition revision snapshot. Render cache keys include revision, composition and source hashes; jobs expose progress/cancellation. PostgreSQL remains the source of truth for committed edits.

The M14 director remains in Electron main. `mock` is the default and CI-enforced mode. Explicit `vision` mode uses AI SDK 7 through AI Gateway and sends only a portable media map plus cached JPEG samples constrained by inspect-call, frame, per-frame and total-byte budgets. Raw masters, hashes and absolute paths are excluded from the provider boundary. Structured output is validated against available asset IDs; provider failures are path-redacted and either become a clearly labelled deterministic fallback or a user-visible error. The resulting shared proposal is still persisted and applied through the API command bus.

## 5. Brief interpretation

`InterpretBrief` command → `agent_runs` (QUEUED) + outbox `agent_run.start` → dispatcher starts `interpretBriefWorkflow` → Python `interpret_brief` (mock or real LLM) → TS activity submits `RecordBriefInterpretation` through the bus as actor `AGENT` → directions stored as `PROPOSED` (provisional). User edits/approves via commands; approval supersedes the previous approved direction.

## 6. Image generation

`GenerateImage` command: validates verified email, funding account, capability routing and cost; risk HIGH unless within the user's auto-approve threshold, so the UI confirms cost explicitly. In the same transaction it reserves credits and writes outbox `generation.start`. `generateImageWorkflow` runs variations sequentially: Python `generate_image` stores the output at an assigned key (idempotent per attempt), TS activity registers the asset with provenance and usage. Technical failures retry with bounded backoff, then fall back to the next compatible candidate unless the model is locked. Cancellation arrives as a signal (via outbox). Finalisation settles delivered outputs and releases the rest, idempotently.

## 7. Reliability rules
- No HTTP request waits on AI work; clients poll job status.
- Idempotency keys on commands, ledger entries, workflow IDs and object keys.
- Provider status is kept separate from product status.
- Non-retryable errors (invalid input, policy) are not retried.
- Explicit activity timeouts; workflows survive worker restarts.

## 8. Local ports

| Service | Host port |
|---|---|
| PostgreSQL | 15432 |
| Redis | 16379 |
| Temporal gRPC / UI | 17233 / 18233 |
| MinIO API / console | 19000 / 19001 |
| Mailpit SMTP / UI | 11025 / 18025 |
| API | 4000 |

Dependency ports intentionally stay below Windows' dynamic port range (49152+) so Hyper-V/WSL exclusions cannot make Docker Compose fail after a Docker Desktop restart.

PostgreSQL recoveries observed during long local sessions were caused by Docker Desktop/WSL delivering immediate backend termination (`SIGQUIT`/exit code 2), not by outbox SQL. Local Docker Desktop should have ≥4 GB RAM, and Postgres is pinned to `postgres:16.15`.
