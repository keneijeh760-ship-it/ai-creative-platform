<!-- Converted from AI_Creative_Platform_Implementation_Roadmap.docx (supplied 4 Dec 2026). The master prompt takes precedence where they conflict; see docs/ARCHITECTURE_DECISIONS.md. -->

# Implementation Roadmap

AI-native creative production platform — staged delivery, dependencies and validation gates

Status: Working baseline for architecture consolidation | Date: 4 December 2026

This document records decisions made during product and architecture discovery. Proposed technical details are labelled as proposals or validation items; they are not treated as approved decisions.

## 1. Delivery strategy

Deliver a coherent end-to-end creative workflow before attempting the full long-term platform vision. Use a small alpha cohort to discover what works, what fails and what should be simplified or removed. Scale only when product quality, reliability and unit economics support it.

| Stage | Indicative cohort | Purpose |
|---|---|---|
| Private alpha | 20–50 users | Validate core workflow, UX, quality and reliability |
| Closed beta | 100–250 users | Validate repeat usage, onboarding, billing and operational load |
| Expanded beta | 250–1,000 users | Validate broader use cases, support burden, capacity and unit economics |
| Public launch | Evidence-based | Expand when retention, output quality, reliability and costs are sustainable |

Cohort sizes are planning suggestions, not locked targets or forecasts.

## 2. Phase 0 — Product and technical foundations

- Consolidate the PRD, architecture, decision register and unresolved questions.
- Define initial target user, first high-value workflow and measurable alpha success criteria.
- Inspect the existing repository and preserve working auth/database infrastructure.
- Define canonical project schema, asset identity, command contract and API versioning.
- Establish security baseline, tenant model, audit events, secrets handling and CI/CD.
- Set up environments, observability, error reporting, backups and restore tests.
- Create architecture decision records for unresolved choices.
## 3. Phase 1 — Platform foundation

- Identity: registration, email verification, login, refresh-token rotation, session revocation and optional TOTP.
- Projects: individual ownership, project creation, structured metadata and project access control.
- Assets: upload intent, direct object-storage upload, metadata extraction, project folders and original preservation.
- Project Graph: versioned brief, concepts/scenes/shots/assets and initial timeline/composition representation.
- Command engine: validated, idempotent project operations and revision tracking.
- Billing foundation: plans/entitlements model, credit ledger, reservations and auditability (even if paid billing is feature-flagged initially).
- In-app notification centre and basic operational dashboards.
## 4. Phase 2 — Generation and Creative Director MVP

- Integrate a small, validated set of image and video providers through adapters.
- Build capability registry and automatic/recommended/manual model selection foundations.
- Implement generation groups, variation comparison and asset provenance.
- Build Creative Director brief interpretation and structured concept proposals.
- Implement adaptive storyboard generation with user approval.
- Add reference management and shot-level generation.
- Add deterministic technical validation and initial AI creative evaluation.
- Implement provider fallback, durable job queue, bounded retries and user-visible progress.
## 5. Phase 3 — Human-directed workflow and transparent AI

- Implement specialist agent orchestration and structured proposals.
- Build AI Change Management Engine with backend risk/permission/cost enforcement.
- Add approval gates for creative direction, storyboard, references, significant changes and final output.
- Expose prompts, model/settings, references, outputs and operation history in readable UI.
- Implement bounded automatic correction within approved constraints.
- Add task/project/user creative memory with provenance and controls.
- Record structured agent outcomes without collecting hidden chain-of-thought.
## 6. Phase 4 — Desktop editor and media pipeline

- Build Electron desktop shell with secure IPC, context isolation and sandboxing.
- Implement desktop-native workspace, media import, preview canvas, asset panel, contextual properties and basic timeline.
- Add trim, split, sequence, audio basics and export.
- Implement hybrid frame/time timing representation and non-destructive edit commands.
- Add local preview/proxy support and cloud rendering pipeline.
- Build adaptive hardware handling, background workers and resource limits.
- Add continuous autosave, undo/redo, visual history and entire-project editing lease.
- Package, sign and test Windows/macOS installers and automatic updates.
## 7. Phase 5 — Progressive web experience

- Deliver web project management, generation, asset organisation and review.
- Add storyboard and shot management.
- Introduce lightweight browser editing and preview where performance supports it.
- Keep the same project model, commands, permissions and asset identities as desktop.
- Validate browser/device support before expanding editor complexity.
## 8. Phase 6 — Billing, storage and organisation workflows

- Launch Free/Creator/Professional/Studio entitlements after validating pricing and resource economics.
- Implement hard allowance limits, full rollover during active subscription and cancellation expiry.
- Implement actual-resource settlement, partial execution accounting and eligible technical-failure restoration.
- Implement active/warm/archive storage lifecycle, quota enforcement and deletion propagation.
- Add organisation workspaces, custom roles, email invitations, shared allowance and storage pools.
- Add controlled project sharing, general comments and member departure handling.
## 9. Phase 7 — Beta hardening and launch readiness

- Load test mixed workloads: API, agent, generation, upload and media processing separately.
- Run security review, tenant-isolation tests and penetration testing.
- Test provider outages, queue retries, cancellation, duplicate requests and billing idempotency.
- Test project import/export structural integrity and portable package round trips.
- Run backup restoration and disaster-recovery exercises against RTO/RPO targets.
- Validate storage lifecycle, account deletion and free-account inactivity warnings.
- Measure activation, workflow completion, output acceptance, retention and cost per successful workflow.
- Resolve critical alpha/beta issues before expanding cohorts.
## 10. Later roadmap — deliberate deferrals

- Advanced multitrack editing, transitions, effects and audio production.
- Advanced compositing, colour grading and professional finishing.
- Real-time collaboration, presence and fine-grained scene/asset locks.
- Contextual comments and formal external review/approval workflows.
- Public developer API, SDKs, webhooks and third-party extensions.
- Offline-first editing and queued offline cloud operations.
- Linux and native mobile applications.
- Custom model training and proprietary specialised models, only after consented data, evaluation quality, capital and economics justify them.
- More autonomous production modes, opt-in and evidence-led.
## 11. Cross-cutting engineering requirements

- Security and tenant isolation are foundational, not a late phase.
- Every long-running job has durable state, idempotency, cancellation semantics and visible progress.
- Every billable operation has a reservation/settlement path and auditable provider usage.
- Every AI mutation passes backend validation and approval policy.
- Every project mutation uses the canonical command system.
- Every generated asset retains provenance: prompt, references, provider/model/version, settings, cost and evaluation.
- Media workers are isolated from interactive APIs.
- Schema/API compatibility and migrations are tested across desktop/web releases.
## 12. Definition of ready for private alpha

- A new user can create a project, provide a brief, review creative directions, approve a storyboard, generate and evaluate shots, make basic edits and export a result.
- Users can inspect prompts, references, model identity and important AI operations.
- Meaningful creative decisions require user approval; agents cannot exceed authority or budget.
- Projects and assets are isolated by tenant and recoverable from tested backups.
- Generation jobs survive worker restarts and provider outages without duplicate billing.
- Users see progress, errors, approvals and cancellation outcomes in-app.
- The application works on the declared minimum Windows/macOS configurations and degrades gracefully on modest hardware.
- The team can measure workflow completion, output acceptance, provider cost and technical reliability.
## 13. Metrics and stage gates

| Dimension | Measure | Expansion question |
|---|---|---|
| Activation | Time to first useful result; onboarding completion | Can new users reach value without hand-holding? |
| Workflow value | End-to-end workflow completion; export success | Can users complete a real creative task? |
| Creative quality | Acceptance, rejection and regeneration by task/model | Are outputs useful and controllable? |
| Retention | Repeat use and D7/D30 retention | Do users return because the workflow solves a real need? |
| Trust/control | Approval edits, reversals, complaints and user feedback | Do users understand and control AI actions? |
| Reliability | Job success, queue time, recovery and export failures | Can the platform be depended on? |
| Economics | Cost per successful workflow and contribution margin | Can the business sustainably serve the use case? |

## 14. Critical unresolved decisions before implementation commitments

- Choose the first narrow launch persona and high-value workflow.
- Define initial supported generation models/providers and verify terms, rights and costs.
- Set exact Free/Creator/Professional/Studio limits and pricing from measured provider economics.
- Set minimum desktop specifications, codecs and initial export profiles.
- Choose object storage region/provider and operational backup design.
- Define exact account deletion and free-account inactivity durations.
- Choose supported project import formats based on testable structural fidelity.
- Define acceptance thresholds for output quality, reliability and unit economics.
- Validate Electron media performance on ordinary Windows and macOS machines.
## 15. Recommended immediate execution sequence

- Freeze the decision register and label each item: decided, provisional, deferred or validation required.
- Inspect the current repository and map existing modules against the target architecture.
- Write the first version of the Creative Project Graph and command contracts.
- Select one end-to-end alpha workflow and cut all features not needed to complete it.
- Build a vertical slice through project creation → brief → storyboard → generation → evaluation → basic edit → export.
- Instrument every stage for cost, latency, failures, approvals and user feedback before expanding scope.
