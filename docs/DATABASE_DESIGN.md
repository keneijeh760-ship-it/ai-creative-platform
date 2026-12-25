# Database Design

The authoritative schema is `apps/api/prisma/schema.prisma` plus migrations in `apps/api/prisma/migrations`. `infra/local/schema.sql` is superseded.

## Principles
- PostgreSQL is the system of record; media bytes live in object storage.
- UUID primary keys, UTC timestamps, integer credits, integer minor currency units for provider cost.
- Constraints Prisma cannot express are added as SQL in migrations (exactly-one-owner CHECKs, non-negative balances, append-only ledger trigger).
- Every project mutation is recorded in `project_operations`.

## Entity groups

| Group | Tables |
|---|---|
| Identity | `users`, `refresh_tokens`, `email_verification_tokens` |
| Tenancy | `organizations`, `organization_roles`, `organization_memberships`, `project_shares` |
| Project Graph v1 | `projects`, `project_briefs`, `brief_interpretations`, `creative_directions`, `generations`, `generation_input_assets`, `generation_attempts`, `assets` |
| Commands and locking | `project_operations`, `project_edit_leases` |
| AI | `ai_models`, `agent_runs` |
| Billing | `plans`, `billing_accounts`, `credit_ledger_entries`, `credit_reservations`, `usage_records` |
| Infrastructure | `outbox_events`, `audit_events` |

## Key invariants
- `projects`: exactly one of `owner_user_id`, `owner_organization_id` (CHECK).
- `billing_accounts`: exactly one of `owner_user_id`, `owner_organization_id` (CHECK, each UNIQUE).
- `billing_accounts.available_credits >= 0`, `reserved_credits >= 0` (hard limit).
- `credit_ledger_entries`: UPDATE/DELETE rejected by trigger; `idempotency_key` UNIQUE.
- `credit_reservations.generation_id` UNIQUE (one reservation per job).
- `project_operations`: UNIQUE(`project_id`, `revision`) and UNIQUE(`project_id`, `idempotency_key`).
- `generations`: UNIQUE(`requested_by_id`, `idempotency_key`).
- `creative_directions`: at most one `APPROVED` per project (partial unique index).
- `assets.object_key` UNIQUE.

## Status lifecycles
- Agent run: `QUEUED → RUNNING → SUCCEEDED | FAILED`.
- Creative direction: `PROPOSED → APPROVED → SUPERSEDED`, or `PROPOSED → REJECTED`.
- Generation: `QUEUED → RUNNING → SUCCEEDED | PARTIALLY_SUCCEEDED | FAILED | CANCELED`.
- Reservation: `ACTIVE → SETTLED` (settled + released = reserved).
- Asset: `READY → DELETED` (soft delete for access and quota; physical deletion asynchronous, later).
- Outbox: `PENDING → PROCESSED | FAILED` (bounded attempts).
