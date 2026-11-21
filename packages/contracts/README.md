# Shared Contracts

Define versioned API schemas for:
- GenerationCreateRequest
- GenerationStatus
- Provider capability metadata
- Asset metadata
- Error codes

Prefer OpenAPI-generated TypeScript clients and Pydantic models from a canonical schema where practical. Avoid manually maintaining duplicate DTO definitions without contract tests.
