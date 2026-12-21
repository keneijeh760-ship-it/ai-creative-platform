# Architecture Decision Records

Status values: **Accepted** (implemented or binding), **Provisional** (implemented but expected to be revisited with evidence), **Deferred** (deliberately not built yet), **Superseded**.

Precedence when sources conflict: (1) the master prompt, (2) later agreed product decisions, (3) `docs/specs/*` (PRD, System Architecture, Roadmap of 4 Dec 2026), (4) engineering judgement. ADR-001..006 were carried over from the initial `docs/DECISIONS.md` (21 Nov 2026), which this file replaces.

---

## ADR-001: Modular monolith for the control plane — Accepted
NestJS modular monolith (`apps/api`) owns identity, tenancy, projects, Project Graph, commands, approvals, billing, assets metadata and job submission. Modules have explicit boundaries (one Nest module per domain, no cross-module Prisma access except through exported services). Extract services only when scaling, isolation or ownership evidence justifies it.

## ADR-002: Python for AI execution only — Accepted
`services/ai-worker` (Python) executes provider calls and AI reasoning as Temporal activities. It never decides permissions, billing, ownership or routing authority. It has **no database access**; it receives fully-authorised, explicit inputs and returns structured results. Object-storage writes are limited to keys supplied by the control plane.

## ADR-003: Temporal for durable orchestration — Accepted
Workflows are written in TypeScript and hosted by a second entry point of the API codebase (`apps/api/src/worker.ts`), so database-touching activities reuse the same domain services and invariants. Python activities run on a separate task queue (`ai-python`). Temporal is never the source of truth for permissions or balances. Workflow IDs are derived from database IDs (`generation-<id>`, `agent-run-<id>`) for idempotent starts.

## ADR-004: PostgreSQL + Prisma as system of record — Accepted
All authoritative state lives in PostgreSQL, managed by Prisma migrations (`apps/api/prisma/migrations`). `infra/local/schema.sql` is **Superseded** and kept only as historical reference. Integrity rules Prisma cannot express (exactly-one-owner checks, append-only ledger) are added as raw SQL inside migrations.

## ADR-005: S3-compatible object storage, RustFS locally — Accepted
Media bytes live in S3-compatible storage; PostgreSQL stores keys and metadata. Local development uses RustFS (S3-compatible) via Docker Compose; MinIO was the original choice, but MinIO community images are no longer published, so it was replaced before any data existed. Application code only uses the S3 API, so the store is swappable. Downloads use short-lived presigned GET URLs. Object keys are tenant-scoped: `tenants/<billingAccountId>/projects/<projectId>/...`. Uploads (later) use presigned PUT behind an upload-intent abstraction that can grow into resumable multipart.

## ADR-006: No Kubernetes, Kafka or microservices at this stage — Accepted
Docker Compose locally; deployment target to be decided (see open questions). Redis is provisioned but not yet required by any feature; it is non-authoritative when used.

## ADR-007: Desktop-first Electron client with a shared React UI package — Accepted
- `apps/desktop`: Electron; renderer built with Vite, main and preload bundled with esbuild, renderer served from a privileged `app://acp` protocol in production. `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, strict CSP, navigation and window-open blocked, a minimal typed preload bridge (`window.acp`).
- `packages/ui`: all product screens and the API client, platform-agnostic. A future Next.js client consumes the same package; platform specifics (secure token storage, file saving) are injected through a `PlatformAdapter` interface.
- Refresh tokens are stored in the main process encrypted with Electron `safeStorage`; the renderer only holds the short-lived access token in memory.
- The client is untrusted: every permission, cost and lock decision is re-validated server-side.

## ADR-008: Shared contracts in `packages/contracts` (zod) — Accepted
zod schemas are the canonical definition of request DTOs, command payloads, enums, error codes and worker activity payloads. The API validates every external input with them; the UI uses the same types. JSON Schemas for Python activity payloads are generated (`pnpm --filter @acp/contracts gen:schemas`) and a Python contract test validates the Pydantic models against them.

## ADR-009: Identity — Accepted
Email + password, Argon2id hashing, 15-minute JWT access tokens, opaque refresh tokens (SHA-256 hashed at rest) rotated on every use, organised in families with **reuse detection** (reuse of a rotated token revokes the whole family). Email verification by single-use hashed tokens (Mailpit locally). Unverified users may sign in and organise projects but cannot start AI jobs. TOTP is **Deferred** (columns reserved). Auth endpoints are rate limited.

## ADR-010: Explicit project ownership — Accepted (supersedes the org-required draft schema)
A project is owned by exactly one of: a user (`owner_user_id`) or an organisation (`owner_organization_id`), enforced by a CHECK constraint. Individual ownership is the default. Organisations are optional; users may belong to many.

## ADR-011: Permission catalogue and roles — Accepted (foundation), Provisional (custom-role UI)
A fixed permission catalogue (`packages/contracts/src/permissions.ts`) defines project- and organisation-level permissions. System organisation roles Owner/Admin/Editor/Viewer are seeded as role definitions; custom roles are rows that reference catalogue entries only. Project share roles (Viewer/Commenter/Editor/Owner) map to catalogue permissions. Effective permissions are resolved server-side per request (`AccessService`). Invitations, sharing UI and comments are **Deferred** to the organisations milestone.

## ADR-012: Creative Project Graph v1 is relational — Accepted
The graph is a set of typed relational tables (project, brief, brief interpretation, creative directions, generations, generation outputs/assets, generation input assets, agent runs) with stable UUIDs and foreign keys. `projects.revision` increments on every committed operation; `projects.graph_schema_version` records the graph schema version (currently `1`). Views (storyboard, timeline, gallery) are projections. No graph database and no opaque JSON document as the source of truth. Scenes, shots, characters, compositions and tracks are added incrementally in later migrations.

## ADR-013: Command bus is the only mutation path for project state — Accepted
Every project mutation is a versioned command (`type`, `version`, zod payload) submitted to `POST /v1/projects/:id/commands` with an `idempotencyKey`, `expectedRevision` and (for user sessions) the edit-lease token. Each command definition declares: required permission, server-side risk classifier, preconditions, `apply(tx)`, reversibility/inverse metadata and a cost estimator. The bus, in one transaction: resolves permissions, checks lease, checks revision, classifies risk, enforces confirmation, applies, appends a `project_operations` row and increments the revision. Duplicate idempotency keys return the original result. Agent/system actors use the same bus with actor type `AGENT`/`SYSTEM` and only the commands whitelisted for that actor.

## ADR-014: Risk-based change management — Accepted
Risk levels: `LOW` (auto-apply), `MEDIUM` (requires the request to be an explicit user approval or preview acknowledgement), `HIGH` (requires `confirmed: true` from a user actor). Risk is computed by the backend from the command, its scope and its cost estimate — never from an AI-supplied label. Agents cannot submit HIGH-risk commands at all.

## ADR-015: Whole-project edit lease — Accepted
One editing session per project (`project_edit_leases`), 30 s heartbeat, 90 s expiry, opaque token hashed at rest. Other sessions are read-only. Stale/expired tokens are rejected (`LEASE_REQUIRED`). Expired leases may be taken over safely.

## ADR-016: Credits ledger with reservation/settlement — Accepted (foundation), Provisional (weights)
- One `billing_account` per funding owner (user or organisation). Every billable job names exactly one funding account, validated against the requester's permissions.
- `credit_ledger_entries` is append-only (UPDATE/DELETE blocked by a trigger). Entry types: `GRANT`, `DEV_GRANT`, `RESERVE`, `SETTLE`, `RELEASE`, `ADJUSTMENT`, `EXPIRE`. Each entry has a unique idempotency key.
- Cached `available_credits`/`reserved_credits` on the account are updated in the same transaction under a row lock (`SELECT ... FOR UPDATE`), with non-negative CHECK constraints (hard limit, no overage).
- Reservation is created before dispatch; settlement charges only delivered outputs (actual model weight × delivered count); the remainder is released. Partial completion settles proportionally.
- Provider cost (`usage_records`, minor currency units) is stored separately from customer credits.
- Credit weights in the model registry are **provisional engineering placeholders, not prices**. No plan prices or allowances are defined yet (`plans.monthly_allowance_credits` is nullable = undecided).
- `DEV_GRANT` exists only for local development (`DEV_CREDIT_GRANT` env, refused when `NODE_ENV=production`).
- Brief interpretation is currently not charged to customers (0 credits); provider cost is still recorded. To revisit when a real LLM is enabled.

## ADR-017: Model capability registry and routing — Accepted
`ai_models` rows describe provider, modality, operations, supported aspect ratios, max variations, credit weight, `is_mock`, `verified` and `enabled`. Routing: hard capability filter → rank by quality score, reliability, cost, latency → candidate list stored on the generation. Modes: `AUTO`, `RECOMMENDED` (UI shows the recommendation, user accepts), `MANUAL` (user picks). `locked: true` means **no fallback**. Fallback to the next compatible candidate happens only for technical failures and only if it fits within the reserved credits. The actual provider/model is recorded and shown.

## ADR-018: Mock providers are first-class but always labelled — Accepted
`mock-image-v1` and `mock-creative-director-v1` let the full architecture run without provider costs. They are flagged `is_mock` in the registry, stamped on every agent run, generation and asset, watermarked "MOCK" in generated images and labelled "Mock" in the UI. A real OpenAI adapter exists but is `verified: false` and only enabled when `OPENAI_API_KEY` is set; it has not been tested against the live API.

## ADR-024: Real provider selection — Accepted (4 Dec 2026, product owner), implementation deferred until API keys are available
- Images: through aggregators, both **fal.ai** and **Replicate**, registered as separate models behind the existing router (fallback stays within the authorised candidate list).
- Creative Director LLM: **Anthropic Claude** by default, **OpenAI** as fallback; both selectable in Advanced mode.
- Each adapter ships `verified: false` and is only routable once its key is configured and it has been run against the live API. Credit weights for real models need product sign-off (no prices are invented).

## ADR-019: Transactional outbox for workflow dispatch — Accepted
Commands that start durable work write an `outbox_events` row in the same transaction. The outbox dispatcher (hosted in the control-plane worker process) claims rows with `FOR UPDATE SKIP LOCKED`, starts Temporal workflows with deterministic IDs and marks rows processed; "already started" is treated as success. Availability times are set and compared using the database clock only (`available_at` is database-generated), because API hosts' clocks drift relative to the database. Failed deliveries back off exponentially; after 8 attempts the row is marked `FAILED` and the job is compensated (agent run failed, generation failed with its reservation released). The API process does not talk to Temporal directly.

## ADR-020: Cancellation semantics — Accepted
`CancelGeneration` records the request as a database flag (`cancel_requested_at`) through the command bus; the workflow checks it before each variation, so no Temporal signal (and no API-to-Temporal connection) is needed. Variations not yet started are skipped and their credits released; a variation already executing at a provider is allowed to finish and is charged if delivered (resources consumed). Final status is `CANCELED`; images delivered before cancellation are kept and the progress message states how many.

## ADR-021: Inspectability without chain-of-thought — Accepted
Agent runs store structured inputs (summarised), structured outputs, a concise rationale summary, provider/model, mock flag, timings and errors. Hidden reasoning is never requested or stored.

## ADR-022: Adaptive workspace modes are presentation only — Accepted
`users.workspace_mode` (`SIMPLE` | `GUIDED` | `ADVANCED`) changes which controls are shown; all modes use the same API, commands and data.

## ADR-023: Python runtime via uv — Accepted
The worker targets Python 3.12 managed by `uv` (the machine's system Python 3.10 is not used). This replaces the plan's earlier note about targeting 3.10.

## ADR-025: Editor-first hybrid product surface — Accepted (4 Dec 2026, product owner)
After opening the M6 desktop build, the owner rejected AI-Studio-as-home. The Word PRD already positions the product as CapCut + Photoshop + Cursor; the roadmap’s private-alpha definition requires basic edit and export.

- **In-app Creative Editor first:** media bin, preview, timeline, properties, Cursor-like AI agent panel inside Electron.
- **Agent tab** (Cursor-like Chat / Tools / History) is the persistent AI surface in the editor. Brief / directions / generate live under Tools and also via chat/voice; there is no separate Studio modal.
- **CapCut / Adobe are interchange targets**, not host apps for v1 (no CapCut/Premiere plugin sidecar first). Export packages (FCPXML / Premiere XML / CapCut-oriented JSON) follow after local edit/export works.
- Primary media surface for v1 is **video-timeline oriented** (stills may sit on the timeline as fixed-duration clips). Adobe-style canvas compositing remains later.
- Foundation from M0–M6 (auth, command bus, credits, Temporal, mock generation) is kept; the pivot is UX + graph/edit/export completion, not a rewrite.

Evidence: `docs/SPEC_RECONCILIATION.md`, owner choice “Hybrid (3)” on 4 Dec 2026.

## ADR-026: Zero-upload hybrid media + multimodal edit agent — Accepted (18 Dec 2026)

Accepted after spike S0–S5 and M13 graph integration. Imported masters now register as authoritative `LOCAL_ONLY` graph assets without object-storage keys; portable indexes and proposals persist server-side while private paths, frame caches, preview rendering and export remain on device.

Owner direction after M7–M12: most users will drive edits by prompt; desktop/mobile should not require uploading raw masters for the AI to “understand” footage; the product must not be a thin wrapper around a frontier video/LLM model.

### Decision

1. **Local-first media execution for imports.** Imported camera/roll footage defaults to staying on device. The AI receives a **media index** (transcript, beats/silence, scene boundaries, cheap thumbnails/labels) and may **request surgical frame packs** via tool calls. Full master upload is opt-in (share, org sync, cloud render) — not the default edit path.
2. **Two-stage multimodal agent loop** (Cursor analogue): global cheap map → director model → `inspect_*` / `preview_*` tools → inspectable timeline patch → local engine applies. Flat “video-to-one-text-blob” alone is rejected as insufficient for pro quality (lighting, emotion, reference match).
3. **Rich local engine primitives** (deterministic) are the cost/quality moat: silence prune, beat snap, captions presets, face-aware reframe/punch-in, audio ducking, color-match params, J/L-cut offsets. The model calls high-level tools; it does not emit frame-by-frame math.
4. **Same Project Graph + command bus** remain authoritative for committed timeline state (desktop/mobile/web). Local caches and indexes are not a second source of truth.
5. **Mobile** uses the same contracts with native pipelines (AVFoundation / Media3), not a second product model. Native mobile apps stay deferred until a desktop spike proves the loop.
6. **Generated** provider outputs may remain cloud-stored (already created server-side). **Imported** masters default local-only.

### Relationship to prior ADRs

| ADR | Tension / resolution |
|---|---|
| ADR-005 (S3 object storage) | Remains for cloud masters, generated assets, exports, optional index sync. **Does not** require every import to upload. Extend with explicit asset locality (`LOCAL_ONLY` \| `INDEXED_CLOUD` \| `CLOUD_MASTER`). |
| ADR-025 (editor-first) | Affirmed. Agent tab stays; Studio-as-modal stays gone. Editor becomes the **execution surface** for agent patches, not only a clip tray for uploaded stills. |
| Word PRD hybrid local/cloud | This ADR makes hybrid concrete: local for understand/edit/preview; cloud for generation, durable jobs, optional sync/render. |

### Non-goals (this ADR)

- Shipping native iOS/Android in the same milestone as the desktop spike.
- Replacing Temporal/Nest control plane with an on-device backend.
- Claiming a specific commercial model (Opus 5.5 / etc.) before ADR-024 economics.

### Evidence / next steps

- Research: [`docs/research/ZERO_UPLOAD_MULTIMODAL_EDIT.md`](research/ZERO_UPLOAD_MULTIMODAL_EDIT.md)
- Spike: [`docs/research/SPIKE_LOCAL_MEDIA_AGENT.md`](research/SPIKE_LOCAL_MEDIA_AGENT.md)
- M13 implementation: graph asset registration, portable media-index sync, normal timeline clips, persisted proposals, command-bus apply/undo, locality-aware preview/relink, and composition-snapshot rendering.
- Verification gate: `pnpm eval:media` (S1–S5), API integration tests, and Electron local-first E2E.

## ADR-027: Resolve-like editor shell on the existing AI stack — Accepted (20 Dec 2026, product owner)

After the CapCut-inspired M7 shell shipped, the owner switched the editor surface to a DaVinci Resolve-like desktop NLE. Same analogy as Cursor looking like VS Code while the agent stays first-class: the Project Graph, command bus, local-first media, M15 primitives, and Cursor-like agent remain; the chrome becomes Media / Edit / Deliver pages with dual viewers, a media pool, a multi-track timeline, a clip inspector, and a docked agent.

DaVinci Resolve is closed source. Closest open-source layout references (study only; GPL code is not vendored into `@acp/ui`):

- [Kinoklip](https://github.com/SeniorMatt/kinoklip) — Resolve pages, layout, shortcuts (GPL-3.0, Linux/Qt).
- [Picasso Suite](https://github.com/fabox-os/Picasso-Suite) — Media / Cut / Edit / Color / Fairlight / Deliver-style pages (GPL-3.0, Rust/egui).

No Blackmagic assets, icons, or trademarks. Original icons and our product name. Color / Fusion / Fairlight pages stay later; Inspector color we already have.

### Relationship to prior ADRs

| ADR | Tension / resolution |
|---|---|
| ADR-025 (editor-first) | Affirmed as editor-first. The CapCut-like chrome is superseded; Word PRD still says CapCut, owner decision wins. |
| ADR-026 (local-first) | Unchanged. Masters stay on device; agent proposals still apply through the command bus. |

### Non-goals (this ADR)

- Forking Kinoklip/Picasso or rewriting in Qt/Rust.
- Pixel-perfect Resolve clone or Blackmagic branding.
- Replacing the command bus or uploading local masters.

Evidence: owner choice of hybrid references + first slice (Media pool, Edit, Inspector, Deliver, docked agent), 20 Dec 2026. Layout notes: [`docs/research/RESOLVE_LIKE_EDITOR_REFERENCES.md`](research/RESOLVE_LIKE_EDITOR_REFERENCES.md).

---

## Open decisions (require product owner)
- Commercial terms, rights and per-model credit weights for the chosen providers (ADR-024).
- Plan prices, allowances, storage quotas, credit weights (ADR-016) — including whether local-only assets affect storage quota.
- Whether brief interpretation / media indexing / inspect-frame packs consume credits.
- Production hosting/cloud provider, region and backup design.
- Account-deletion recovery window and free-account inactivity policy.
