# Implementation Plan

## Milestone 0 — Product and provider validation
- Confirm brand name after domain, trademark and social-handle checks.
- Interview 15–20 target users; recruit 5–10 design partners.
- Test at least two image and two video provider options.
- Record commercial-use terms, data retention, geographic access, pricing, rate limits and webhook support.
- Define target gross margin and a per-model credit price table.

**Exit criteria:** approved PRD, chosen initial providers, pricing assumptions and signed-off MVP scope.

## Milestone 1 — Repository and developer experience
- Create GitHub repository and protect `main`.
- Set up pnpm workspace + Turborepo for TypeScript apps/packages.
- Set up Python worker with `uv`.
- Add formatting, linting, type checking and CI.
- Add local PostgreSQL, Redis and Temporal dev server via Docker Compose.
- Add `.env.example`, secret handling guidance and README.

**Exit criteria:** clean clone can start local dependencies and run all checks.

## Milestone 2 — Core SaaS foundation
- NestJS modules: users, organizations, memberships, projects, assets.
- Prisma schema and migrations.
- Authentication integration.
- Project authorization tests.
- S3 signed upload/download URL flow.
- Basic Next.js shell and dashboard.

**Exit criteria:** authenticated user can create a project and upload/view an asset.

## Milestone 3 — First image-generation vertical slice
- Define provider-neutral generation request/result contracts.
- Implement one image provider adapter.
- Create generation record + idempotency handling.
- Start Temporal workflow through transactional outbox.
- Worker executes provider request and saves output to S3.
- Record provider usage and generation status.
- Display result in web app.

**Exit criteria:** user submits a prompt and receives a generated image in the product, with reliable status and history.

## Milestone 4 — Credits and billing
- Credit account and immutable ledger.
- Reserve/capture/release operations.
- Usage-based cost table.
- Payment provider integration after eligibility review.
- Webhook signature verification and idempotent event handling.

**Exit criteria:** no double charge on duplicate requests/webhooks; failed generations release reserved credits.

## Milestone 5 — Video generation
- Add image-to-video and text-to-video adapters.
- Add provider callbacks/polling.
- Add media validation and FFmpeg processing.
- Add duration/resolution controls and concurrency limits.
- Add per-model cost and margin reporting.

**Exit criteria:** end-to-end video generation is observable, recoverable and economically priced.

## Milestone 6 — Private beta
- Admin view for jobs, costs, failures and users.
- Moderation and abuse prevention.
- Rate limits and upload limits.
- Data retention/deletion flow.
- Load, failure and billing tests.
- Onboard 30–50 beta users.

**Exit criteria:** acceptable reliability, positive contribution margin on paid workflows, repeat usage and actionable customer feedback.

## Initial solo-founder sequence

Do not parallelize everything. Build one vertical slice at a time:
1. Repo + local dependencies.
2. Auth + projects.
3. Upload to S3.
4. Image generation through one provider.
5. Temporal reliability.
6. Credit ledger.
7. Video generation.
8. Billing + beta hardening.
