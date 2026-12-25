<!-- Converted from AI_Creative_Platform_PRD.docx (supplied 4 Dec 2026). The master prompt takes precedence where they conflict; see docs/ARCHITECTURE_DECISIONS.md. -->

# Product Requirements Document

AI-native creative production platform — product vision, user experience and functional scope

Status: Working baseline for architecture consolidation | Date: 4 December 2026

This document records decisions made during product and architecture discovery. Proposed technical details are labelled as proposals or validation items; they are not treated as approved decisions.

## 1. Executive summary

Build an integrated AI creative production platform that supports accessible image/video creation and increasingly professional filmmaking and post-production workflows. The product combines creator-friendly generation, structured production intelligence, inspectable AI assistance and a non-destructive editing environment. It is intended to serve individual creators first while providing a path to agencies and production studios.

## 2. Product vision and positioning

Long-term ambition: an operating system for AI-native creative production. The product should not compete only on the number of models integrated. Its differentiation should come from end-to-end workflow, creative intelligence, continuity, professional control, usability and output quality.

- Professional creative power with consumer-level simplicity and AI-native workflows.
- Learn from CapCut's approachable media workflow, Photoshop's precision and non-destructive creative control, and Cursor's inspectability and user control.
- Do not copy the accumulated complexity of mature professional tools or expose raw technical metadata as the only way to inspect AI work.
- Treat the user as creative director; AI agents are specialist collaborators and executors of approved work.
## 3. Target users and product experiences

| Audience | Primary needs | Experience |
|---|---|---|
| Individual creators | Fast image/video creation, templates, simple editing, asset organisation and export | Simple / Guided workspace |
| Advanced creators and marketers | Repeatable workflows, model control, variations, brand references and editing precision | Guided / Advanced workspace |
| Filmmakers and editors | Scenes, shots, continuity, timeline control, production planning and post-production | Advanced desktop workspace |
| Agencies and studios | Shared workspaces, organisation roles, common allowances/storage and project review | Organisation workspace |

## 4. Product principles

- Human-directed, AI-executed creative production: meaningful creative decisions remain under user authority.
- Nothing important should happen to a creative project that users cannot inspect, understand, modify or reverse.
- AI proposals and manual edits operate on the same underlying project state.
- Preserve originals; editing is non-destructive wherever practical.
- Progressive disclosure: Simple, Guided and Advanced modes are different presentations of the same capabilities and project model.
- Familiar interactions: drag-and-drop, contextual properties, keyboard shortcuts, undo/redo, timeline and visible preview.
- Design for ordinary laptops, variable bandwidth, costly data and intermittent connectivity; avoid mandatory local GPU requirements.
- Transparent costs, resource consumption, provider substitutions and workflow progress.
## 5. Core product model

The Creative Project Graph is the canonical structured representation of a project. It connects the brief, approved creative direction, concepts, scenes, shots, references, assets, prompts, model settings, compositions, timeline, effects, audio and render configuration. It is not merely a finished video file or an opaque LLM document.

- Organisational hierarchy: workspace → optional production/campaign → project.
- Creative hierarchy: brief → concepts → scenes → shots → assets and compositions.
- Asset relationships: source files, references, generated outputs, versions, proxies and dependencies.
- Stable identifiers, explicit ownership, versioned schema and portable project packages.
- Project memory is contextual retrieval around the Project Graph, not a competing source of truth.
## 6. Workspaces and user experience

| Workspace | Initial scope | Later scope |
|---|---|---|
| Home / Projects | Recent projects, create/import, templates, search and project access | Production/campaign-level management |
| AI Studio | Brief/prompt, image/video generation, references, model choice, presets and generation groups | More advanced creative exploration and controls |
| Creative Editor | Preview, asset library, basic timeline, properties, layers/tracks, AI actions and history | Multitrack, transitions, audio, effects and advanced finishing |
| Production Workspace | Structured concepts, scenes, shots and storyboard capabilities where required | Deeper continuity, production and studio workflows |

The initial editor should provide asset management, trimming, basic sequencing and export. Multitrack timelines, transitions, audio, proxies and effects follow as the next capability level. Advanced compositing, colour grading and frame-accurate professional finishing are later-stage capabilities.

## 7. Creative Director and agent behaviour

- Hybrid interaction: conversational Creative Director, visual workspace and contextual AI actions share the same project state.
- Central Creative Director coordinates specialist agents such as Storyboard, Visual Direction, Continuity, Production/Editing, Audio and QA.
- Specialists may work in parallel and may disagree; conflicting recommendations are surfaced as alternatives rather than forced into false consensus.
- For open-ended briefs, generate multiple genuinely distinct creative directions. Narrow tasks do not require concept exploration.
- Use adaptive storyboarding: establish narrative structure first, then progressively refine shot-level detail.
- Use approved references for character, product, environment and visual identity. Shots can generate independently unless a specific action/state dependency requires a prior shot.
- Evaluate each shot immediately using technical checks, AI creative assessment and human review. A production-level final review can be added later.
- Automatic correction is permitted only within approved creative constraints, bounded retries and authorised resource budgets. Major creative changes require approval.
## 8. Creative memory and continuity

| Memory layer | Scope | Rules |
|---|---|---|
| Task memory | Current task/workflow | Transient instructions, outputs, references, approvals and dependencies |
| Project memory | One project | Approved canon, characters, styles, references, continuity and production history |
| User creative memory | Across projects | Preferences only with appropriate consent; inspectable, editable and deletable |

- Distinguish Approved, Provisional and Inferred information.
- Current explicit instructions take precedence for the current operation; if they conflict with approved project canon, ask whether the canon should also change.
- Project memory is isolated between projects.
- Preference learning combines explicit preferences and contextual behavioural signals; users can inspect, correct, dismiss or opt out.
- Preference learning, creative intelligence and model training are separate systems.
## 9. AI transparency, approval and change management

Agents propose structured operations. A backend-enforced AI Change Management Engine validates permissions, dependencies, cost and risk before execution. Low-risk operations may auto-apply within user settings; medium-risk creative changes are previewed; high-impact, destructive, expensive or external actions require explicit confirmation.

- Expose interpreted brief, concepts, storyboard, shot prompts, references, model/settings, generated outputs, editing decisions and render settings in human-readable views.
- Allow users to inspect, modify, accept, reject, compare and reverse eligible proposals.
- Record AI and manual changes in project history.
- Agents cannot expand their own permissions, creative scope or spending authority.
- Do not expose hidden chain-of-thought; record structured decisions, rationale summaries, inputs/outputs and execution traces.
## 10. Generation, evaluation and model routing

- Hybrid model selection: automatic, recommended and manual modes.
- Capability compatibility is a hard filter; rank eligible models by task-specific quality, cost, latency, reliability, availability and user preference.
- Maintain a static capability registry plus observed performance data.
- Automatically switch providers for technical outages where compatible, within authorised cost limits; respect explicit model locks.
- If all compatible providers are unavailable, queue and retry automatically with bounded backoff, user-visible delay status and cancellation controls.
- Group variations by generation request; retain prompt, references, model/settings, outputs and evaluations.
- Technical failures may be retried; creative dissatisfaction is not automatically a billing failure.
## 11. Editing, timing and project history

- Hybrid timing: frame-accurate video timing and appropriate time-based precision for audio/effects; avoid floating-point drift.
- Canonical, versioned, non-destructive timeline representation shared by desktop, web and cloud renderers.
- Continuous autosave for accepted/committed operations; transient mouse movement need not create a database write.
- Undo/redo covers reversible creative operations. Generation cancellation, billing corrections and external actions use separate mechanisms.
- Provide familiar undo/redo controls and an expandable visual history panel.
- Basic project history is selected initially; named milestones and extensive version comparison are deferred. AI operation and audit records remain required.
## 12. Desktop and web strategy

| Area | Decision |
|---|---|
| Initial platform | Desktop-first |
| Desktop framework | Electron |
| Desktop experience | Desktop-native professional experience; not merely a thin web wrapper |
| Operating systems | Windows and macOS at launch; Linux deferred |
| Updates | Automatic background download; install at a safe restart point; signed releases and rollback safeguards |
| Connectivity | Online-only for meaningful platform operations; clear connection-loss and recovery behaviour |
| Web | Progressive web experience: projects/generation first, then storyboard/basic editing, then selective advanced editing |
| Media execution | Hybrid local/cloud, adapting to hardware, operation, asset availability, network and cost |

Both clients must share the backend, Creative Project Graph, asset identities, command semantics, permissions and AI workflows. A desktop-native UI is allowed; a separate desktop backend or incompatible project model is not.

## 13. Import, export and asset management

- Project-contained assets by default; explicit cross-project reuse references a shared authoritative asset without silently overwriting snapshots.
- Hybrid organisation: user folders/subfolders plus tags and automatic contextual metadata. Inferred metadata must not become approved canon without confirmation.
- Preserve originals and track provenance, prompts, model settings, versions and relationships.
- Group generated variations by generation request; users can compare, promote, reject or regenerate.
- Import common media and selected project formats only where support is validated. Structural integrity is the acceptance criterion; disclose visual differences and reject imports that cannot preserve critical structure.
- If project conversion is rejected, offer extraction of supported media into a new project; distinguish extraction from conversion.
- Identify missing fonts, plugins and media; propose substitutions only with user approval.
- Folder imports preserve hierarchy. Duplicate detection uses exact content hashes without cross-tenant information leakage.
- Platform-only storage: users import local files and download/export; external cloud-storage mounts are not part of the initial strategy.
- Support final-output export and a portable project package with a versioned manifest.
## 14. Sharing and organisations

- Individual accounts by default; optional organisation workspaces for agencies and studios.
- Controlled project sharing through specific email invitations with Viewer, Commenter, Editor and Owner permissions.
- General project-level comment thread only; no contextual comments initially.
- Feedback is informal; no formal reviewer approval workflow. AI approval gates remain separate.
- One editing session per entire project. Other sessions are read-only. Use heartbeat/lease expiry and safe lock reclamation.
- Organisation roles: predefined Owner/Admin/Editor/Viewer plus custom roles built from a predefined permission catalogue.
- Organisation billing and storage are shared pools. Usage is attributed to members/projects; no individual allocations or spending caps initially.
- Projects explicitly belong to an individual or organisation. Organisation-owned projects remain with the organisation when a member leaves.
- Member departure revokes access immediately while preserving contributions, comments and audit history.
- Email invitations only; no shareable join links. No formal company-registration verification.
## 15. Monetisation and storage

- Subscription-based plans: Free, Creator, Professional and Studio are proposed tiers; exact pricing and entitlements remain to be validated.
- Permanent free plan should enable a meaningful end-to-end creative workflow without deliberately degrading output quality.
- Universal allowance with operation-specific resource weights and safeguards for expensive operations.
- Hard limit when allowance is exhausted; no automatic overages.
- Full rollover while an eligible subscription remains active. Unused subscription credits expire when the paid subscription ends; access continues through the paid period.
- Successful delivered generation is charged even if the user dislikes it. Eligible technical/provider failures restore unused reservations; partial execution is accounted proportionally where possible.
- Reserve credits before execution and settle/release idempotently. Track provider cost separately from customer-facing credits.
- Former subscribers retain basic access to existing work, supported basic editing/management and downloads/exports, but not subscription-based AI generation.
- Tiered active/warm/archive storage. Archival preserves project metadata and structure and is not deletion.
- Storage hard limits block new storage-consuming operations while preserving existing content.
- Customer quota counts original uploads, generated media, user-created exports and distinct media versions; proxies, thumbnails, caches and temporary previews are excluded from customer quota but tracked internally.
- Asset deletion is immediate from the user's perspective with dependency warnings; physical deletion may complete asynchronously. Project deletion follows the previously selected 30-day account-deletion recovery policy only where applicable; project deletion itself was selected as immediate permanent deletion after confirmation.
## 16. Privacy, retention and analytics

- Customer content is not used for proprietary model training by default. Explicit opt-in and appropriate rights are required; consent is scoped and revocable.
- Retain active customer projects until user deletion/account deletion; apply separate lifecycle policies to abandoned uploads, temporary artifacts, logs and legally required records.
- Do not automatically delete paid customer projects solely due to inactivity. Free-account inactivity policy should include warnings and a reasonable recovery period; exact duration remains open.
- Comprehensive product intelligence: feature adoption, activation, retention, workflow completion, generation acceptance/rejection, regeneration patterns, model performance, costs and reliability.
- Apply data minimisation, access controls, transparency, retention limits and separation from model training.
## 17. Initial scope boundaries

| Initial / foundational | Deferred / later |
|---|---|
| Desktop-first Windows/macOS Electron client; core project model; auth; projects/assets; image/video generation; Creative Director; structured brief/concepts/storyboard; shot generation and evaluation; basic editing; export; credits/ledger; in-app notifications; essential organisation sharing | Linux; full professional NLE; advanced compositing/colour; real-time collaboration; contextual comments; public API/SDK/webhooks; plugin marketplace; offline-first operation; native mobile apps; extensive project version branching; autonomous production; proprietary foundation model |

## 18. Success measures

- Activation and time to first useful result.
- Completion rate for a meaningful end-to-end creative workflow.
- Shot/output acceptance and regeneration rates, segmented by task and model.
- Repeat usage and D7/D30 retention.
- Approval wait time and workflow abandonment.
- Cost per successful workflow and gross margin by plan/use case.
- Provider success rate, latency, job queue time and technical failure rate.
- Export completion, project recovery success and user-reported trust/control.
## 19. Open questions to validate

- Exact launch use cases and initial user cohort; validate with a private alpha before expanding.
- Plan prices, allowance sizes, storage quotas, rollover liability and free-tier limits.
- Exact provider roster, commercial terms, rights and capability coverage.
- Supported project-import formats and structural-fidelity test suite.
- Exact Windows/macOS minimum specifications and media codec support.
- Account-deletion recovery window, free-account inactivity period and backup deletion schedule.
- Precise job concurrency envelopes, queue fairness and retry windows.
- Security/compliance requirements for target markets and organisation customers.
