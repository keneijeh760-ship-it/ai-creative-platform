# Python AI Worker

Responsibilities:
- Consume Temporal activities/workflows.
- Validate internal generation contracts.
- Route to provider adapters.
- Persist provider job IDs and normalized statuses through internal APIs or a narrowly scoped DB repository.
- Copy outputs to S3.
- Emit structured logs, traces and usage/cost metadata.

Do not expose provider API keys to the browser. Do not make this worker the owner of billing, user permissions or project authorization.
