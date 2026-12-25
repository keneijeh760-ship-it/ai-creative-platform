# Implementation Status

Legend: **Working** (implemented and verified by tests or a manual journey run) · **Partial** · **Mock** (works end-to-end with a labelled mock provider) · **Missing** · **Deferred** (deliberately later).

Last updated: Resolve-like editor shell (ADR-027), 20 Dec 2026.

**Product correction:** Owner switched Creative Editor chrome from CapCut-like to Resolve-like (ADR-027). Graph, command bus, local-first media and the Cursor-like agent stay. Word PRD still says CapCut; owner decision wins. First slice: Media pool, dual viewers, Edit timeline, Inspector, Deliver, docked agent. Color / Fusion / Fairlight pages are later.

Verified on Windows by:

- `pnpm lint`, `pnpm typecheck`, `pnpm test` (16 unit tests across API, UI client and contracts).
- `pnpm test:integration`: 27 tests against Postgres and the local Temporal server, running the real workflows with in-process fake AI activities. Covers duplicate and concurrent requests, provider failure without failover, partial success, cancellation, restart of both workers mid-generation, retried activities, insufficient credits, outbox redelivery and compensation, and asset delete and purge.
- `pnpm test:ai-worker`: 22 Python tests (contracts against the generated JSON Schemas, activities, OpenAI adapter error mapping), plus `ruff`.
- `pnpm smoke`: the full HTTP journey against the running API, control-plane worker and Python worker.
- `pnpm test:e2e`: 3 Playwright Electron tests, including the full journey through the desktop UI.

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
| Projects and Project Graph v1 | Partial | Create/list/detail/rename/archive, brief, directions, generations, assets. Missing composition/timeline/clips (Word Phase 1/4; M9) |
| Command bus, risk, audit | Working | Single mutation path with idempotency, revision check, lease check, risk + confirmation, operation log, outbox, audit |
| Edit lease | Working | Acquire/heartbeat/release/takeover after expiry, token hashed at rest |
| Desktop client | Partial | Electron security shell and `@acp/ui` work, but project UX is still AI Studio panels, not Creative Editor chrome (Word CapCut/Cursor positioning; M7) |
| Workspace modes | Working | Simple / Guided / Advanced stored as a user preference; same project data, different depth (Advanced adds history, and in M5 model controls) |
| Creative Director (brief interpretation) | Mock | `InterpretBrief` command → outbox → Temporal `interpretBriefWorkflow` → Python `interpret_brief` activity (deterministic mock LLM, clearly labelled) → `RecordBriefInterpretation` through the command bus as an AGENT actor. Directions are proposals until a user approves; edit/approve/reject in the desktop UI. Real LLM adapter (OpenAI) present but unverified |
| Workflow orchestration and outbox | Working | Transactional outbox claimed with `SKIP LOCKED` on the database clock, idempotent workflow ids, exponential backoff, compensation (fail run / release credits) after repeated dispatch failure. Separate control-plane worker process (`pnpm dev:worker`) |
| Model registry and routing | Working | Seeded capability registry (operations, aspect ratios, max variations, credit weight, verified flag). AUTO / RECOMMENDED / MANUAL with optional lock; fallback stays inside the candidate list chosen at request time. Unverified and unconfigured providers are never routable by default |
| Credits ledger | Working | Append-only ledger with per-entry idempotency keys and row-locked balances; reserve at the most expensive authorised candidate, settle delivered outputs at the weight of the model that produced them, release the rest. No prices are defined (credit weights are placeholders, see ADR register) |
| Image generation | Mock | `GenerateImage` (cost confirmation above the user's auto-approve limit) → outbox → `generateImageWorkflow` → Python `generate_image` (labelled mock placeholder art). Per-variation retries, fallback, no-failover for content policy / invalid request, cancellation before each variation, partial success. Real OpenAI image adapter present but unverified |
| Asset storage and download | Working | Private RustFS (S3) bucket, per-account/project/generation object keys, short-lived presigned URLs (preview URLs cached client-side until near expiry), downloads via the Electron main process to a user-chosen path restricted to configured storage origins, delete with dependency check + HIGH-risk confirmation + outbox purge |
| Desktop generation UI | Working | Directions, generate panel (prompt from approved direction, estimate, Advanced model controls), job progress and cancel, gallery, inspector with provenance and mock disclaimer |
| End-to-end test | Working | `pnpm test:e2e` drives the Electron app through the full journey (needs API, `pnpm dev:worker` and `pnpm dev:ai-worker` running); `pnpm smoke` does the same over HTTP |
| Creative Editor UX | Working | Resolve-like page bar (Media / Edit / Deliver), media pool, source + program viewers, multi-track timeline, clip inspector, Deliver export, docked Agent (Chat / Tools / History). Color / Fusion / Fairlight pages deferred. No Blackmagic branding. |
| Uploads / media bin | Working | Upload intent + CompleteUpload; media bin with + to timeline |
| Timeline graph + edit commands | Working | Composition/Track/Clip + Add/Trim/Move/Split/Remove/Reorder via command bus |
| Edit agent (Cursor-like) | Mock | Persistent Agent chat routes brief / directions / generate / timeline edits; ProposeTimelineEdits (mock) → inspect → ApplyEditProposal; mic via Web Speech API |
| Preview + export | Working | Playhead preview; ExportComposition (STILLS_ZIP / FCPXML / Premiere XML / CapCut JSON) |
| CapCut/Adobe interchange | Partial | Export packages in M12 formats; import not yet |
| Unified local-first media (ADR-026 / M13) | Working | Imported masters are authoritative `LOCAL_ONLY` graph assets with no cloud object key. Device bindings stay private; portable indexes sync; normal timeline, relink/offline state, persisted proposals, apply/undo and local composition render/export are wired |
| M15 professional edit DSL | Partial | Core primitives + eval gates shipped. Range chat UX: playhead/selection/`from Xs to Ys` scoped local director + cloud instruction annotations. Remaining: MediaIndex-backed face/transcript fidelity |
| Multimodal local director (M14 core) | Feature-gated | AI SDK 7 + AI Gateway adapter defaults to `anthropic/claude-opus-5.5` when explicitly enabled. Only portable maps and bounded cached JPEG packs can egress; structured actions are validated, persisted with provider metadata, and fall back to a labelled deterministic director. Mock mode is forced in CI. Live acceptance via `pnpm eval:live` (requires `ACP_RUN_LIVE_DIRECTOR=1` + `AI_GATEWAY_API_KEY`); otherwise skipped without weakening mocks |
| Local media runtime | Working (TypeScript + FFmpeg) | `@acp/media-local` probe/index/agent/authoritative composition compile; desktop `acplocal://` resolution, render cache, progress and cancellation. Hardware/native pipelines remain post-alpha |
| Media/agent eval loops | Working | `@acp/evals` scorecards S1–S5 plus M14 privacy/budget/fallback/regression gates, API graph/no-upload/proposal/undo coverage and Electron local-first E2E; see `docs/research/LOOP_ENGINEERING.md` |
| Native mobile | Contract slice | `@acp/mobile-adapters` re-exports AVFoundation/Media3 engine contracts + documented vertical-slice steps; desktop proves the loop. Full native apps still deferred |
| Storyboard, memory, sharing, plans, video gen, web, deployment | Deferred | After M12; see `IMPLEMENTATION_PLAN.md` (item 0 = ADR-026 spike) |

## M13 handoff

- **M14 follow-through:** run live-provider acceptance with a user/dev-scoped Gateway key; add rendered-segment critique and a larger human-rated creative dataset. Do not re-enable unsupported cloud edit dispatch until its durable workflow exists.
- **M15 — professional edit primitives:** Shipped executable primitives (ripple, B-roll, J/L, punch-in, captions, duck, reframe, color) + eval gates + range chat. Remaining fidelity: real MediaIndex face/transcript inputs instead of mocks.
- **M16 — native performance + mobile:** desktop engine boundary + HW encode preference + proxies + background-export queue shipped; full AVFoundation/Media3 runners and thermal/storage controls remain.
- **Private alpha infrastructure:** runbook in `docs/ops/PRIVATE_ALPHA_HARDENING.md`; `pnpm diagnostics`, local crash JSONL sink with path redaction, `pnpm db:backup` / `pnpm db:restore`, electron-builder scaffold, synced-index quotas (`MEDIA_INDEX_QUOTA`). Remaining for later cohorts: signed update channel + notarized installers.
