<!-- Converted from AI_Creative_Platform_System_Architecture.docx (supplied 4 Dec 2026). The master prompt takes precedence where they conflict; see docs/ARCHITECTURE_DECISIONS.md. -->

# System Architecture Document

AI-native creative production platform — logical architecture, data, execution and operational design

Status: Working baseline for architecture consolidation | Date: 4 December 2026

This document records decisions made during product and architecture discovery. Proposed technical details are labelled as proposals or validation items; they are not treated as approved decisions.

## 1. Architecture goals

- Support a desktop-first, progressively expanding web product with one canonical backend and project model.
- Separate probabilistic AI reasoning from deterministic authorisation, billing and execution.
- Scale interactive APIs, generation, media processing and learning workloads independently.
- Preserve inspectable, versioned creative state and auditable resource accounting.
- Avoid premature infrastructure complexity; build for the validated initial cohort and scale through measured capacity.
## 2. Current technology baseline

| Layer | Current baseline / target |
|---|---|
| Desktop | Electron, TypeScript/React-oriented UI; Windows and macOS |
| Web | Next.js progressive web client |
| Application API | NestJS / Node.js |
| AI agent execution | Python services/workers |
| Workflow orchestration | Temporal |
| Primary database | PostgreSQL with Prisma |
| Cache / transient coordination | Redis |
| Media object storage | S3-compatible object storage |
| Monorepo/tooling | pnpm and Turborepo |

These are the user's existing stack and target direction, not a claim that every component is already production-ready.

## 3. Logical architecture

| Component | Responsibility | Trust boundary |
|---|---|---|
| Electron desktop client | Native UX, local file access, previews, local execution adapters, secure IPC | Untrusted client; never authoritative for permissions or billing |
| Next.js web client | Progressive browser experience and project UI | Untrusted client |
| NestJS API / control plane | Identity, tenancy, projects, permissions, commands, approvals, billing, job submission | Authoritative application policy |
| Creative Intelligence services | Creative Director, specialist agents, planning, evaluation and structured proposals | Probabilistic; cannot authorise itself |
| AI Change Management Engine | Validate operations, classify risk, enforce approvals and constraints | Policy-enforced gateway before project mutation |
| Temporal workflows | Durable orchestration, dependencies, retries, waits, approvals and recovery | Workflow state machine |
| Generation adapters | Provider-specific image/video/audio API integration | External provider boundary |
| Media workers | Transcode, proxy, thumbnail, render, package and validate media | Isolated compute pool |
| PostgreSQL | Authoritative records: users, projects, graph, jobs, credits, permissions, history | System of record |
| Redis | Cache, rate limits, transient coordination and short-lived state | Non-authoritative |
| Object storage | Originals, generated media, exports, proxies and artifacts | Tenant-scoped object access |

## 4. Core service boundaries

- Identity and tenancy: users, sessions, organisations, memberships, roles and project ownership.
- Project service: Creative Project Graph, schema versions, project locks, committed operations and dependencies.
- Asset service: upload intents, object references, metadata, versions, sharing and deletion lifecycle.
- Generation service: generation groups, requests, provider routing, status and outputs.
- Model Intelligence: capability registry, provider health, task-specific performance and routing.
- Agent runtime: task memory, agent execution, structured proposals and evaluation.
- Approval/change service: risk classification, user review, command validation and execution.
- Media service: metadata extraction, previews, proxies, conversion, timeline rendering and export.
- Billing service: plans, entitlements, reservations, settlement, release, rollover and ledger.
- Notification service: in-app notification centre.
- Analytics/observability: operational telemetry and privacy-governed product events.
## 5. Command and project-state architecture

All meaningful mutations should pass through a shared validated command system. Web, desktop and agents invoke the same command contracts. The backend validates tenant, ownership, role, lock, dependencies, schema version, operation parameters and billing implications before committing.

- Illustrative commands: TrimClip, MoveClip, AdjustBrightness, RemoveBackground, GenerateVariation, ReplaceAudio, UpdateShotPrompt and DeleteAsset.
- Commands are versioned and idempotent; each has explicit preconditions, effects and reversibility metadata.
- Project Graph is the source of truth. Timeline, storyboard and asset views are projections of that state.
- Continuous autosave means committed operations are persisted promptly; high-frequency transient gestures are coalesced until commit.
- Use project revision numbers and entire-project edit leases. Read-only sessions may inspect while a lease is active.
- Undo/redo applies compensating commands for reversible changes; it does not reverse external provider charges or completed external actions.
## 6. Agent and approval architecture

- User instruction and current workspace context are captured.
- Creative Director decomposes work and coordinates specialist agents.
- Agents return structured proposals with affected project objects, dependencies, references and rationale summaries.
- Backend validates schema, permissions, ownership, project lock, creative constraints and resource budget.
- Risk engine evaluates scope, impact, reversibility, cost and external consequences.
- Low-risk operations may auto-apply within user policy; medium-risk proposals are previewed; high-risk operations require explicit confirmation.
- Approved operations execute through the shared command system and durable workflows.
- Results, approvals, provider/model identity, resource consumption and structured outcomes are recorded.

Never trust an LLM-supplied risk label, permission assertion, cost estimate or tenant identifier as authoritative.

## 7. Creative memory data model

| Memory type | Storage / boundary | Key controls |
|---|---|---|
| Task memory | Workflow-scoped records and temporary context | Expiry, task ID, explicit dependencies and approval state |
| Project memory | Project-scoped structured records in PostgreSQL; media refs in object storage | Approved/Provisional/Inferred status, provenance, version and isolation |
| User creative memory | User-scoped preferences | Consent, inspect/edit/delete, opt-out and no cross-project content leakage |

Use PostgreSQL structured data initially. Add pgvector/semantic retrieval only when measured retrieval needs justify it. Do not introduce a graph database merely because the product is called a Project Graph.

## 8. Generation and model routing

- Provider adapter interface with provider-specific capability extensions.
- Capability registry records modalities, reference inputs, duration, resolution, aspect ratios, controls, safety/rights constraints and supported parameters.
- Hard-filter incompatible models before ranking.
- Rank by task-specific observed quality, reliability, latency, cost, availability and user preferences; record sample size, recency and confidence.
- Maintain explicit model lock semantics in Advanced mode.
- Automatic fallback for provider technical failures; validate capability compatibility and stay within authorised cost.
- When all compatible providers are unavailable, queue and retry with bounded exponential backoff, jitter, status visibility and user cancellation.
- Separate provider usage/cost from customer-facing credits. Never infer billable usage solely from job status.
## 9. Durable workflow architecture

- Temporal orchestrates long-running production workflows, provider calls, waits for user approvals, retries, dependency graphs and resumability.
- NestJS remains the authoritative application control plane; Temporal is not the source of truth for user permissions or billing balances.
- Python workers perform agent reasoning, model evaluation and suitable AI tasks.
- Media workers perform CPU/GPU-intensive transcoding, proxy generation, rendering and packaging in isolated pools.
- Interactive API, generation execution, media processing and learning/evaluation workloads scale independently.
- Use idempotency keys and provider request IDs to prevent duplicate generation and duplicate economic effects.
## 10. Media architecture

- Upload directly to object storage using short-lived signed upload URLs; do not stream large media through the NestJS API.
- MVP may begin with standard uploads as selected, but use an upload abstraction that can later support resumable multipart transfers.
- Adaptive parallel upload count; validate file type/container/codec and extract metadata.
- Preserve originals; create derivatives for proxies, previews, thumbnails and conversions.
- Customer storage accounting counts originals, generated media, user-created exports and distinct versions; infrastructure separately accounts for all bytes.
- Canonical timeline uses rational frame-rate/time representations to avoid floating-point drift.
- Local execution handles suitable previews and supported operations; cloud execution handles AI generation, heavy rendering and durable jobs.
- Cloud jobs continue after desktop closure. Local GPU is optional; cloud fallback is available where supported.
## 11. Billing and ledger architecture

- Plans and entitlements are separate from credit balances and storage quotas.
- Reserve allowance transactionally before billable execution; settle against actual billable resource consumption; release unused reservation.
- Ledger entries are append-only/auditable; corrections use compensating entries, not mutation of history.
- Successful delivered generation is charged even if creatively disliked.
- Eligible provider/platform technical failure restores unconsumed reservation; partial execution is proportionally settled where provider billing evidence allows.
- Organisation jobs must declare exactly one funding account before execution.
- Full rollover while subscription is active; unused subscription allowance expires at subscription end as previously selected.
- Concurrency and queue limits remain independent of a user's credit balance.
## 12. Storage, deletion and retention

- Use active/warm/archive lifecycle classes; archive is not deletion and preserves project structure/metadata.
- Hard quota enforcement blocks new storage-consuming operations while existing assets remain accessible.
- Asset/project deletion is immediately effective for access and quota semantics; physical object deletion may be asynchronous with dependency checks.
- Apply category-specific retention: customer projects until deletion/account deletion; abandoned uploads and temporary artifacts expire; logs and billing records follow defined schedules.
- Paid customer projects are not automatically deleted solely due to inactivity. Define a warning and recovery policy for free accounts before launch.
- Backup retention and deletion propagation must be documented, including legal holds and legally required records.
## 13. Identity, security and tenancy

- Email/password authentication, verified email, Argon2id password hashing and JWT access tokens with rotated refresh tokens.
- Optional TOTP two-factor authentication and recovery codes; no SMS initially.
- Least privilege, role-based access, custom organisation roles from a fixed permission catalogue and project-level ownership checks.
- Strict tenant isolation at API, database query and object-storage access layers.
- Secrets manager, encryption in transit/at rest, rate limits, audit trails, dependency scanning and incident response.
- Agents receive scoped, short-lived authority; backend validates every action and budget.
- Account deletion revokes access immediately; proposed 30-day recovery window then eligible permanent deletion, subject to legal record retention.
## 14. Organisation and project collaboration

- Optional organisation workspaces; predefined roles plus custom role definitions.
- Email-only invitations with expiry, resend and revoke controls.
- Specific-user sharing with Viewer, Commenter, Editor and Owner permissions.
- General project comments; no contextual comments or formal reviewer approval initially.
- Entire-project exclusive editing lease with heartbeat and expiry; other sessions read-only.
- Organisation-wide shared generation allowance and storage pool; member/project usage attribution.
- Explicit individual or organisation project ownership. Departure revokes access immediately but preserves contributions and audit history.
## 15. Observability and analytics

- Centralised structured logs, metrics, distributed tracing, alerts and workflow-level monitoring.
- AI-aware telemetry: agent execution events, tool calls, structured outcomes, approvals, retries, provider/model, cost, latency and evaluation results.
- Do not log hidden chain-of-thought, secrets, raw sensitive content or unnecessary personal data.
- Product analytics cover activation, adoption, workflow completion, output acceptance, regeneration, retention and unit economics.
- Separate operational processing, preference learning, product analytics and proprietary model training.
## 16. Reliability and disaster recovery

- Tiered backup priority: authentication, billing ledger and approved project state highest; regenerable previews/caches lowest.
- Selected target: RTO 1–4 hours and RPO up to 15 minutes for critical records, subject to validation and budget.
- PostgreSQL automated backups and point-in-time recovery; object versioning/protection; tested restore procedures.
- No acknowledged project or billing transaction should be silently lost.
- Recovery objectives are targets, not a promise of zero downtime.
## 17. Capacity and scaling approach

The initial intent is a small validation cohort, not immediate hyperscale. The previously discussed 1,000 concurrent-user figure is an eventual planning ambition, not a validated workload forecast. Measure active users, API request rate, active generation jobs, provider concurrency, upload throughput, media worker demand and agent tasks separately.

- Start with private alpha and closed beta cohorts; expand based on activation, retention, reliability and unit economics.
- Keep interactive APIs responsive by isolating long-running work in queues/workers.
- Apply provider-aware concurrency limits and dynamic admission control.
- Queue priority follows subscription tier as selected; monitor starvation and adjust only with an explicit product decision.
- User concurrency is dynamic based on infrastructure capacity, entitlements and fair-use protections.
- Load-test realistic mixed workloads before promising numerical capacity.
## 18. Deployment and release

- Desktop installers for Windows and macOS, digitally signed and updated automatically at safe restart points.
- Backend API and workers deploy independently with backward-compatible API/schema evolution.
- Versioned project schema and migration compatibility across client versions.
- Feature flags and staged rollout for risky capabilities.
- Rollback plan for desktop releases and backend changes.
- Closed platform initially: only first-party desktop/web clients and internal services; public developer API is deferred.
## 19. Key risks and mitigations

| Risk | Mitigation |
|---|---|
| Provider cost volatility | Reservation/settlement ledger, per-operation weights, budgets, routing and hard limits |
| Provider outage | Compatible fallback, durable queue, bounded retry and transparent status |
| Creative inconsistency | Approved references/canon, shot-level evaluation, human approval and selective regeneration |
| Agent overreach | Backend-enforced scopes, risk gates, command validation and audit |
| Desktop resource pressure | Adaptive previews, proxies, worker isolation and cloud fallback |
| Project corruption/conflicts | Canonical schema, committed commands, project lease, autosave and tested recovery |
| Storage cost growth | Tiered lifecycle, quotas, archival, temp cleanup and storage accounting |
| Tenant leakage | Tenant-scoped queries, object keys, authorization tests and least privilege |
| Queue starvation | Monitor wait times and apply bounded fairness safeguards without silently changing tier priority |

## 20. Architecture decisions requiring validation

- Electron main/renderer/preload security design and local media processing strategy.
- S3-compatible storage provider, region, encryption and lifecycle implementation.
- Temporal deployment topology and worker scaling.
- PostgreSQL schema boundaries, partitioning and transaction patterns at measured scale.
- Provider adapter contract and capability taxonomy.
- Project Graph schema and timeline interchange model.
- Codec/licensing implications and media worker technology.
- Exact RTO/RPO cost and operational runbooks.
- Project lock lease duration, heartbeat and recovery behaviour.
- Data protection, privacy and legal requirements in launch markets.
