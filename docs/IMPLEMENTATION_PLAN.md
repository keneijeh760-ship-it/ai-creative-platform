# Implementation Plan

This plan supersedes the 21 Nov 2026 plan. It follows the master prompt and `docs/specs/IMPLEMENTATION_ROADMAP.md`, prioritising one working end-to-end journey before breadth. Status of each item is tracked in `docs/IMPLEMENTATION_STATUS.md`; decisions in `docs/ARCHITECTURE_DECISIONS.md`.

## Critical path: first end-to-end journey

1. Register and authenticate (email verification).
2. Enter the desktop application.
3. Create and manage a project (rename, archive).
4. Write a creative brief.
5. Creative Director interprets the brief into 2–3 distinct directions (mock LLM until a provider is chosen).
6. Review, edit and approve a direction (approved canon).
7. Initiate image generation from the approved direction.
8. Backend validates, authorises, classifies risk, reserves credits and dispatches a durable workflow.
9. User sees progress and results.
10. Outputs are stored in object storage and registered as project assets with provenance.
11. User inspects, downloads and deletes results.

## Milestones (this pass)

| # | Milestone | Exit criteria |
|---|---|---|
| M0 | Docs reconciliation | Specs in `docs/specs`, ADRs, status and plan written |
| M1 | Tooling | `pnpm install`, `pnpm lint`, `pnpm typecheck`, `pnpm test` pass; Compose starts Postgres, Redis, Temporal, MinIO, Mailpit; CI defined |
| M2 | API core | Migrations apply; auth, projects, permissions, command bus, leases, audit tested against Postgres incl. tenant isolation |
| M3 | Desktop shell | Electron app signs in, lists/creates/renames projects, edits the brief, switches workspace modes, holds a lease |
| M4 | Creative Director v1 | Brief interpretation runs through outbox → Temporal → Python; directions reviewed/edited/approved via commands |
| M5 | Image generation | Routing, reservation/settlement, durable generation with mock provider; gallery, inspector, download, delete |
| M6 | Hardening | Playwright Electron E2E of the full journey; idempotency, failure, cancellation and restart tests |

## Next phases (dependency order, not built in this pass)

1. **Real providers** — select providers (product decision), verify terms/costs, verify the OpenAI adapter or add the chosen one, capability data, provider health tracking.
2. **Uploads and asset management** — upload intents, presigned PUT, metadata extraction, folders/tags, hash de-duplication within tenant, storage quota accounting.
3. **Storyboard** — scenes and shots in the graph, adaptive storyboard proposals, shot-level generation, references and continuity canon.
4. **Evaluation** — deterministic technical checks, AI creative assessment, human accept/reject signals feeding model performance data.
5. **Editing** — non-destructive edit commands, undo/redo via compensating commands, rational time representation, basic timeline, export.
6. **Memory** — task/project/user memory with Approved/Provisional/Inferred status and user controls.
7. **Organisations** — invitations (expire/resend/revoke), project sharing, general comments, member departure, custom roles UI, shared pools with attribution.
8. **Billing** — plans/entitlements once priced, subscription provider, rollover/expiry, webhooks.
9. **Storage lifecycle** — active/warm/archive tiers, quota enforcement, deletion propagation, portable project export.
10. **Video and media worker** — video providers, FFmpeg worker, proxies, cloud rendering.
11. **Web client** — Next.js app consuming `packages/ui`.
12. **Operations** — deployment automation, observability (OpenTelemetry/Sentry), backups and restore tests, desktop signing and auto-update.

## Working agreements
- Every milestone ends with lint, typecheck, tests, build, migration verification, a status update and a commit.
- Mocks are labelled as mocks everywhere; no real-provider claims without verification.
- No prices, allowances or provider economics are invented.
