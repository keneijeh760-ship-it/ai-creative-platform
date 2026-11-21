# Architecture Decision Records (Initial)

## ADR-001: Modular monolith for core business API
**Decision:** NestJS modular monolith for user, project, asset, generation, credit and billing domains.

**Why:** Strong module boundaries without the operational overhead of many microservices. Extract only when evidence supports it.

## ADR-002: Python for AI workers, TypeScript for product API
**Decision:** NestJS owns business rules; Python owns AI provider/model execution.

**Why:** Keeps the product API cohesive while using the Python AI ecosystem. Avoid duplicating billing, authorization or project rules in Python.

## ADR-003: Temporal for durable generation workflows
**Decision:** Temporal Cloud in production; local Temporal dev server for development.

**Why:** Video generation is long-running and needs durable retries, timeouts, compensation and recovery.

## ADR-004: PostgreSQL as system of record
**Decision:** PostgreSQL for all transactional product data.

**Why:** Relational integrity, transactions and mature operational ecosystem. No MongoDB at MVP.

## ADR-005: S3 for media bytes
**Decision:** Private S3 buckets with signed URLs and CloudFront delivery.

**Why:** Durable object storage and direct browser uploads avoid proxying large media through the API.

## ADR-006: No Kubernetes or Kafka at MVP
**Decision:** ECS and Temporal first; no Kubernetes/Kafka until a concrete requirement exists.

**Why:** Minimize operational burden for a solo founder.
