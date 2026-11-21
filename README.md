# AI Creative Platform — Engineering Foundation

A startup-grade foundation for a global AI image/video creative platform.

## Architecture decisions

- **Web:** Next.js + TypeScript
- **Core API:** NestJS + TypeScript (modular monolith)
- **AI workers:** Python + FastAPI/Pydantic; long-running work is dispatched through Temporal
- **Workflow orchestration:** Temporal Cloud in production; Temporal local dev server locally
- **Database:** PostgreSQL (AWS RDS in production)
- **ORM/migrations:** Prisma for the TypeScript application
- **Cache/ephemeral coordination:** Redis (ElastiCache in production)
- **Media:** S3 + CloudFront
- **Compute:** ECS Fargate for stateless app/API; GPU workloads on a separately selected GPU provider initially
- **Video processing:** FFmpeg
- **Infrastructure:** Terraform
- **Observability:** OpenTelemetry + Sentry

## Important boundaries

1. NestJS owns users, organizations, projects, permissions, credits, billing, generation records and API contracts.
2. Temporal owns durable workflow execution, retries, timeouts and orchestration.
3. Python workers own provider-specific AI execution and model-specific preprocessing.
4. S3 owns media bytes; PostgreSQL stores metadata and object keys only.
5. Provider adapters normalize model APIs into our internal generation contract.
6. Credit reservations and ledger entries are transactional and idempotent.

## Local setup (foundation)

Prerequisites: Node.js LTS, pnpm, Python 3.12+, uv, Docker Desktop.

```bash
docker compose -f infra/local/docker-compose.yml up -d
```

Then create the API/web workspaces and install dependencies. This repository is an architecture and schema starter, not yet a runnable application.

## Before production

- Configure AWS account, IAM roles, KMS, S3 bucket policies, RDS, ElastiCache and ECS.
- Use Temporal Cloud rather than operating Temporal servers.
- Add secrets through AWS Secrets Manager / SSM Parameter Store.
- Configure S3 lifecycle policies, signed upload/download URLs and CloudFront.
- Complete provider legal/commercial-use review and country/payment eligibility review.
- Add moderation, abuse controls, data deletion and incident response procedures.

## Documents

- `docs/SYSTEM_ARCHITECTURE.md`
- `docs/DATABASE_DESIGN.md`
- `docs/IMPLEMENTATION_PLAN.md`
- `docs/DECISIONS.md`
- `infra/local/schema.sql`
