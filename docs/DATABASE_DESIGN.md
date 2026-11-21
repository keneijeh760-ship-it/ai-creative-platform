# Database Design

## Principles

- PostgreSQL is the source of truth for business and generation state.
- Store media bytes in S3; store object keys and metadata in PostgreSQL.
- Use UUID primary keys.
- Use UTC timestamps.
- Use integer minor currency units for money (e.g. cents), never floating-point currency.
- Credits are ledger-based. `credit_accounts.balance` is a cached balance, not the accounting record.
- All credit mutations must occur in a DB transaction and have an idempotency key.
- Use soft deletion only where product/legal requirements call for it; implement user data deletion separately.

## Core entities

| Entity | Responsibility |
|---|---|
| users | Individual identity/profile |
| organizations | Workspace / customer account |
| memberships | User-to-organization role |
| projects | Creative workspace |
| assets | Uploaded and generated media metadata |
| model_providers | Provider integration configuration |
| models | Supported model catalogue and capabilities |
| generations | Customer-facing generation request/state |
| generation_attempts | Individual provider execution attempts |
| credit_accounts | Cached available/reserved credit totals |
| credit_transactions | Immutable credit ledger |
| subscriptions | Billing provider subscription state |
| usage_records | Provider cost and resource usage |
| webhook_events | Idempotent inbound webhook processing |

## Status lifecycle

Generation: `QUEUED -> RUNNING -> SUCCEEDED | FAILED | CANCELED`

Asset: `PENDING_UPLOAD -> PROCESSING -> READY | FAILED | DELETED`

Credit reservation: `RESERVED -> CAPTURED | RELEASED`

Keep provider-native statuses in `generation_attempts.provider_status`; do not let provider status strings leak into the core product state machine.

## Initial SQL schema

See `infra/local/schema.sql`. It is a relational starting point; apply it through a versioned migration system, not manually in production.
