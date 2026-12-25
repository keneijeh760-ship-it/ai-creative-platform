# M13 — AI Studio Architecture

**Status:** Research (implementation not yet authorized)
**Decision basis:** D39 (TRACEABILITY REQUIRED), D59 (APPROVED/VALIDATE), D60 (APPROVED), D62 (APPROVED)
**Dependencies:** M6 (local authority), M10 (workspaces), M5 (domain package)

## 1. Purpose

Develop the AI Studio architecture: model-provider abstraction, generation workflows, specialist agents, job orchestration, asset provenance, approval boundaries, and cost controls.

## 2. Architecture overview

```
┌─────────────────────────────────────────────────────┐
│                    AI Studio UI                      │
│  (Chat, Tools, History, Cost Preview, Approval Gate) │
└──────────────┬──────────────────────────────────────┘
               │
┌──────────────▼──────────────────────────────────────┐
│              AI Studio Orchestrator                   │
│  (Intent routing, agent selection, cost estimation)  │
└──────┬──────────┬──────────┬──────────┬─────────────┘
       │          │          │          │
┌──────▼──┐ ┌────▼────┐ ┌───▼────┐ ┌──▼──────────┐
│ Brief   │ │Timeline │ │Media   │ │Generation   │
│ Agent   │ │ Agent   │ │ Agent  │ │ Agent       │
└──────┬──┘ └────┬────┘ └───┬────┘ └──┬──────────┘
       │          │          │          │
┌──────▼──────────▼──────────▼──────────▼─────────────┐
│              Model Provider Abstraction               │
│  (OpenAI, Anthropic, Gateway, Local, Mock)          │
└──────┬──────────────────────────────────────────────┘
       │
┌──────▼──────────────────────────────────────────────┐
│              Job Orchestration                        │
│  (Temporal workflows, outbox, idempotency, retry)    │
└──────┬──────────────────────────────────────────────┘
       │
┌──────▼──────────────────────────────────────────────┐
│              Asset Storage & Provenance               │
│  (S3/RustFS, PostgreSQL metadata, credit ledger)    │
└─────────────────────────────────────────────────────┘
```

## 3. Model provider abstraction

### 3.1 Provider interface
```typescript
interface ModelProvider {
  id: string;
  displayName: string;
  capabilities: ModelCapability[];
  isVerified: boolean;
  isAvailable: boolean;
  estimateCost(request: GenerationRequest): CostEstimate;
  generate(request: GenerationRequest): AsyncGenerator<GenerationChunk>;
  cancel(jobId: string): Promise<void>;
}

interface ModelCapability {
  operation: 'TEXT_TO_IMAGE' | 'TEXT_TO_VIDEO' | 'IMAGE_TO_IMAGE' | 'TEXT_TO_AUDIO' | 'BRIEF_INTERPRETATION' | 'TIMELINE_EDIT' | 'VISION_INSPECT';
  aspectRatios: AspectRatio[];
  maxVariations: number;
  creditWeight: number;
}
```

### 3.2 Provider registry
- Capability-based routing (AUTO/RECOMMENDED/MANUAL)
- Verified/unverified gating (unverified not routable by default)
- Fallback within candidate list
- Provider health monitoring
- Cost-aware selection

### 3.3 Supported providers
| Provider | Status | Operations | Notes |
|---|---|---|---|
| OpenAI | Unverified (no key) | Image gen, text | Adapter exists, unit-tested |
| Anthropic | Unverified | Text, vision | Via AI Gateway |
| AI Gateway | Available | All | Default for M14 director |
| Mock | Available | All | Deterministic, CI-safe |
| Local | Planned | Text (local LLM) | Future |

## 4. Generation workflows

### 4.1 Workflow types
| Workflow | Input | Output | Durable |
|---|---|---|---|
| Brief interpretation | Brief text | Directions | Yes (Temporal) |
| Image generation | Prompt + params | Image assets | Yes (Temporal) |
| Video generation | Prompt + params | Video assets | Yes (Temporal) |
| Timeline edit | Instruction + context | Edit proposal | Yes (Temporal) |
| Media indexing | Media file | MediaIndex | Yes (Temporal) |
| Inspect-frame | Frames + instruction | Analysis | Partial |

### 4.2 Workflow lifecycle
1. **Request** → validation, cost estimation, confirmation
2. **Reserve** → credit reservation (most expensive candidate)
3. **Dispatch** → Temporal workflow with idempotent ID
4. **Execute** → provider call with retry/backoff
5. **Settle** → credit settlement at actual model weight
6. **Register** → asset registration in project graph
7. **Notify** → UI update via outbox

### 4.3 Reconciliation (D59)
- Provider success but missing output registration → retry registration
- Upload success but DB finalization failure → retry finalization
- Duplicate retries → idempotent (no double-charge)
- Reservation expiry → release reservation
- Partial/cancelled success → settle delivered, release rest
- Orphaned assets → cleanup job

## 5. Specialist agents

### 5.1 Agent types
| Agent | Domain | Operations | Approval |
|---|---|---|---|
| Brief Agent | Creative direction | Interpret brief, propose directions | User approves direction |
| Timeline Agent | Editing | Propose timeline edits | User approves proposal |
| Media Agent | Asset management | Index, tag, organize | Auto (low risk) |
| Generation Agent | Content creation | Generate images/video | Cost confirmation |
| Color Agent | Color grading | Propose color adjustments | User approves |
| Fusion Agent | Compositing | Propose composite layers | User approves |

### 5.2 Agent boundaries
- Agents propose, never apply without approval (except low-risk auto)
- All proposals include rationale summary
- Agent runs tracked as AgentRun entities
- Provider metadata recorded (provider, modelKey, isMock)
- Tool traces persisted for audit

### 5.3 Agent communication
- Structured proposals (EditProposalPayload, BriefInterpretation)
- Tool trace entries (tool name + detail)
- Fallback to deterministic mock on provider failure
- Path redaction in error messages

## 6. Job orchestration

### 6.1 Temporal workflows
- `interpretBriefWorkflow`: brief → interpretation → directions
- `generateImageWorkflow`: prompt → variations → assets
- `generateVideoWorkflow`: prompt → video → assets
- `proposeTimelineEditsWorkflow`: instruction → proposal
- `indexMediaWorkflow`: media → MediaIndex
- `reconcileGenerationWorkflow`: failure recovery (D59)

### 6.2 Outbox pattern
- Transactional outbox: command + outbox event in same DB transaction
- `SKIP LOCKED` polling for dispatch
- Idempotent workflow IDs
- Exponential backoff on failure
- Compensation: fail run + release credits after repeated failure

### 6.3 Cancellation
- Cancel requested before each variation
- Partial success preserved
- Credits settled for delivered outputs only

## 7. Asset provenance

### 7.1 Provenance chain
```
Generation → Asset → Clip → Composition → Export
```
Each asset records:
- generationId (null for uploads/imports)
- prompt, negativePrompt
- provider, modelKey, isMock
- creativeDirectionId
- aspectRatio, seed, variationIndex
- revisedPrompt, creditsCharged

### 7.2 Local vs cloud provenance
- Cloud assets: full provenance (generation, provider, credits)
- Local assets: file hash, metadata, import source
- Local-only media does not count against cloud quota (§7.6)

## 8. Approval boundaries

### 8.1 Risk levels
| Risk | Examples | Approval |
|---|---|---|
| LOW | Media indexing, auto-organize | Auto |
| MEDIUM | Timeline edits, color adjustments | User confirmation |
| HIGH | Asset deletion, export, generation | Explicit confirmation + cost |

### 8.2 Confirmation flow
- `CONFIRMATION_REQUIRED` response with risk, reasons, estimatedCredits
- Client shows confirmation dialog
- User confirms → command re-executed with `confirmed: true`
- Idempotency key prevents duplicate execution

## 9. Cost controls

### 9.1 Credit system
- Append-only ledger with per-entry idempotency keys
- Row-locked balances
- Reserve at most expensive authorized candidate
- Settle at actual model weight
- Release remainder

### 9.2 Non-generation credits (§7.3)
- Brief interpretation: included in subscription
- Media indexing: included, subject to usage limits
- Inspect-frame (deterministic): included
- Inspect-frame (model inference): consumes credits
- Cost disclosure before execution

### 9.3 Entitlements
- Free/Creator/Professional/Studio tiers
- Exact prices deferred (COMMERCIAL ECONOMICS DEFERRED)
- 30-day entitlement grace (D29)
- Expiry must not lock projects (D29)

## 10. AI Studio UI

### 10.1 Components
- **Chat panel:** Persistent conversation, message history
- **Tools panel:** Available agent actions, cost preview
- **History panel:** Agent runs, proposals, operations
- **Approval gate:** Confirmation dialog with risk/cost
- **Cost indicator:** Running credit balance, estimated costs

### 10.2 Interaction patterns
- Natural language → agent selection → proposal → approval → execution
- Inline cost preview before expensive operations
- Undo/redo for all agent-applied changes
- Fallback to mock with clear labeling on provider failure

## 11. Open decisions
- D39 numbered approval (TRACEABILITY REQUIRED)
- D59 reconciliation verification (APPROVED/VALIDATE)
- D60 generation without edit lease (APPROVED)
- Exact non-generation usage limits (unspecified)
- Account deletion workflow (unspecified)
- Free-account inactivity thresholds (unspecified)
- Provider commercial terms (unresolved)
- AI Studio surface scope (D62)
- Local LLM integration timeline
- Multi-agent coordination protocol
