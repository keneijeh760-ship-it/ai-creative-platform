# System Architecture

## 1. Architectural style

Start with a **modular monolith** for the core product API and independently scalable worker processes. Do not begin with a fleet of microservices. Extract a service only when scaling, deployment isolation, security boundaries or team ownership make the split worthwhile.

## 2. Logical architecture

```mermaid
flowchart TD
  U[Creator / Team] --> WEB[Next.js Web App]
  WEB --> API[NestJS Core API]
  API --> AUTH[Identity and Access]
  API --> BILL[Billing and Credit Ledger]
  API --> PROJ[Projects and Asset Metadata]
  API --> GEN[Generation API]
  AUTH --> PG[(PostgreSQL)]
  BILL --> PG
  PROJ --> PG
  GEN --> PG
  PROJ --> S3[(Amazon S3)]
  GEN --> T[Temporal Cloud]
  T --> W[Python AI Worker]
  W --> ROUTER[Provider / Model Router]
  ROUTER --> P1[Image Provider APIs]
  ROUTER --> P2[Video Provider APIs]
  ROUTER --> GPU[Optional Hosted GPU Runtime]
  W --> FFMPEG[FFmpeg Media Worker]
  FFMPEG --> S3
  S3 --> CDN[CloudFront]
  CDN --> U
  API --> REDIS[(Redis)]
  API --> OBS[OpenTelemetry / Sentry]
  W --> OBS
```

## 3. Request lifecycle

1. Browser requests a short-lived signed upload URL from the API.
2. Browser uploads source media directly to S3; the API records an `Asset` with `UPLOADING`, then `READY` after validation.
3. Browser submits a generation request with an idempotency key, project ID, prompt, model ID and input asset IDs.
4. API checks authorization, quotas, model capability and estimated cost.
5. API creates a `Generation` and a credit reservation in one database transaction.
6. API starts a Temporal workflow using the generation ID as a stable workflow identifier.
7. Python worker claims the workflow activity, resolves a provider adapter and submits the job.
8. Worker tracks provider status through webhook or polling; retries are bounded and classified.
9. Output is copied to our S3 bucket, validated, optionally post-processed by FFmpeg and registered as an output `Asset`.
10. API finalizes the generation and reconciles the credit reservation to actual usage. On terminal failure, the reservation is released/refunded.
11. Web client receives status updates through polling initially; add SSE/WebSocket only when product needs justify it.

## 4. Service ownership

### NestJS core API
- Identity integration and authorization
- Organizations and memberships
- Projects and asset metadata
- Generation request validation
- Credit ledger and subscriptions
- Admin operations
- API rate limiting and idempotency

### Temporal workflows
- Durable orchestration
- Timeouts, retries and compensation
- Multi-stage workflows
- Provider failover when safe
- Workflow visibility and recovery

### Python AI workers
- Provider adapters
- Prompt/model parameter normalization
- Provider submissions and status tracking
- Model-specific preprocessing
- Output validation and metadata extraction

### Media worker
- FFmpeg transcoding and thumbnails
- Duration, codec, dimensions and file integrity checks
- Safe, resource-limited media processing

## 5. Reliability rules

- Never keep an HTTP request open while a video is generating.
- Use an idempotency key for generation creation and payment webhooks.
- Use a transactional outbox (or equivalent reliable dispatch) so committed DB records cannot be lost before workflow start.
- Make worker activities idempotent; persist provider job IDs before polling.
- Retry transient errors only; do not retry invalid prompts, policy blocks or unsupported parameters indefinitely.
- Set explicit workflow, activity and provider timeouts.
- Keep provider status and internal generation status separate.
- Do not expose provider credentials to the browser.
- Store provider cost, customer credit charge and refunds as distinct financial facts.

## 6. AWS deployment baseline

- Next.js: deploy on a managed web host initially, or containerize on ECS if one-cloud operations are preferred.
- NestJS API: ECS Fargate behind an Application Load Balancer.
- Python workers: ECS Fargate for API/provider orchestration; use a dedicated GPU provider for model hosting when needed.
- PostgreSQL: RDS PostgreSQL, Multi-AZ when production availability requirements justify the cost.
- Redis: ElastiCache only when cache/coordination requirements justify it.
- Media: private S3 buckets, signed URLs, CloudFront for delivery.
- Secrets: AWS Secrets Manager or SSM Parameter Store.
- IaC: Terraform.
- Logs/metrics: CloudWatch plus OpenTelemetry/Sentry.

For a solo-founder MVP, keep the AWS footprint small. Do not deploy Kubernetes, Kafka, a custom GPU cluster or multiple databases at launch.
