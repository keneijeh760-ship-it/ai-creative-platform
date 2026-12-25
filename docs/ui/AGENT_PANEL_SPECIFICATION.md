# Agent Panel Specification — AI Creative Platform

**Version**: 1.1  
**Status**: Current implementation snapshot (2026-12-25)  
**Applied skills**: frontend-ui-engineering, emil-design-eng, web-design-guidelines, frontend-design, ui-ux-pro-max

---

## 1. Panel structure

The agent panel is a dockable right-side panel that integrates with the editor workspace. It follows Cursor's composer philosophy: AI is a natural extension of the editing workflow, not a disconnected chatbot.

```
┌─────────────────────────────────────────────┐
│ Agent    [···] [×]                          │
├─────────────────────────────────────────────┤
│  Context: Project · Clip · Media            │
│           [chip] [chip] [chip] [×]          │
├─────────────────────────────────────────────┤
│  Conversation area                          │
│  ┌─────────────────────────────────────┐   │
│  │  User: "Add a J-cut at 0:05"        │   │
│  │                                     │   │
│  │  Agent: Planning edit…              │   │
│  │  [●●●] step 1 of 3                  │   │
│  │                                     │   │
│  │  Plan: Add J-cut to clip "A-roll"   │   │
│  │  Lead audio by 0.4s before video    │   │
│  │  [Approve] [Deny]                   │   │
│  └─────────────────────────────────────┘   │
│                                             │
│  [mic] ________________________ [Send]     │
└─────────────────────────────────────────────┘
```

---

## 2. Panel states

### Collapsed
- Minimal width (~48px)
- Agent icon with unread count badge
- Click to expand

### Expanded
- Default width: ~340-400px
- Resizable by dragging left edge
- Full conversation + composer visible

### Persistence
- Collapsed/expanded state stored in localStorage
- Panel position (right side) fixed

---

## 3. Conversation interface

### Message types

| Type | Visual | Purpose |
|---|---|---|
| User message | Left-aligned, bubble with user's text | User's editing request |
| Agent message (streaming) | Right-aligned, text appears token-by-token | Agent's response |
| Tool activity | Collapsible section below agent message | What agent is doing (inspecting media, planning edit, applying changes) |
| Plan/approval | Below streaming text | Proposed changes with Approve/Deny |
| Error | Red notice | What went wrong + recovery |
| System | Grey text | Connection status, context changes |

### Streaming behavior
- Text appears incrementally as agent generates
- Send button swaps to Stop button during generation
- User can click Stop to cancel generation
- Stream can be interrupted by user input

### Progress indicators
- Step-by-step: "Analysing project…" → "Inspecting media…" → "Planning edit…"
- Not a generic spinner — readable list of current and completed steps
- Each step has a clear purpose (from emil-design-eng animation framework)

---

## 4. Context awareness

### Exposed context
| Context | Source | Shown to user? |
|---|---|---|
| Current project | Platform state | Yes (context chip) |
| Selected clip(s) | Timeline selection | Yes (context chip) |
| Selected media | Media pool selection | Yes (context chip) |
| Playhead position | Timeline playhead | Yes (context chip) |
| Active workspace | Editor mode | No (internal) |
| Inspector selection | Inspector panel | Yes (context chip) |
| Recent agent actions | Agent history | Yes (in conversation) |
| Available media | Media library | No (internal, referenced by chip) |

### Context attachments
- User can attach/detach context explicitly
- Each attachment shown as a removable chip
- Context scope: only what's needed for the turn
- No silent sending of unrelated data

### Privacy
- Context stays local (no cloud upload for MVP)
- User sees exactly what context is attached
- No file contents sent without explicit attachment

---

## 5. Agent execution states

| State | Visual text | User can… |
|---|---|---|
| idle | (no indicator) | Type, dictate, send |
| analysing | "Analysing project…" | Wait, Cancel |
| inspecting | "Inspecting media…" | Wait, Cancel |
| planning | "Planning edit…" | Wait, Cancel |
| waiting-for-approval | "Waiting for your approval" | Approve, Deny |
| applying | "Applying changes…" | Wait, Cancel |
| rendering | "Rendering preview…" | Wait, Cancel |
| validating | "Validating result…" | Wait |
| completed | "Completed" | Undo, Continue |
| failed | "Failed: [error]" | Retry, Dismiss |
| cancelled | "Cancelled" | Dismiss |

---

## 6. Approval gate

For consequential changes (clip add/remove/trim/move/split/link/unlink):

1. Agent produces a plan (plain language)
2. Plan shows: what will change, which clip(s), before/after values
3. Approve / Deny buttons shown prominently
4. Nothing applied without explicit approval
5. User can undo any applied change (via editor undo)

### Approval UI
```
┌─────────────────────────────────────┐
│ Plan: Add J-cut to "Interview clip" │
│ Lead audio by 0.4s before video     │
│                                     │
│  [Approve]    [Deny]                │
└─────────────────────────────────────┘
```

---

## 7. Composer

### Input
- Multiline text entry
- Enter to send (single line), Shift+Enter for new line
- Auto-resize height as user types
- Draft preserved when panel collapses/expands

### Controls (left to right)
1. Microphone button (voice dictation)
2. Text input field
3. Send button (primary, disabled when empty)
4. Stop button (shown when agent is generating)

### States
- Empty: Send disabled, placeholder "Ask the agent to edit…"
- Typing: Send enabled
- Generating: Stop button replaces Send, input disabled
- Error: Error notice below composer

---

## 8. Voice dictation (Mode 1)

### Flow
1. User clicks microphone button
2. Check microphone availability and permission
3. If permission not granted: request permission (user action only)
4. Recording begins → show "listening" state
5. Audio-level indicator (pulsing rings) provides feedback
6. Speech transcribed → text appears in composer
7. User can edit transcript
8. User presses Send when ready
9. Recording resources released

### States
| State | Visual | Label |
|---|---|---|
| idle | Microphone icon | Start voice input |
| listening | Stop square + pulsing rings | Stop voice input |
| processing | Spinner | Transcribing… |
| unsupported | Disabled microphone | Voice input unavailable |
| error | Error icon + message | Retry / Dismiss |

### Rules
- Never auto-send dictated text
- Preserve existing draft text
- Insert transcript at cursor position (or append with space)
- Stop on: user cancel, panel close, unmount, app close, unrecoverable error
- Never leak microphone tracks

### Architecture
- Web Speech API (primary engine for Chrome/Edge)
- Small transcription abstraction for future engine swaps
- No external API costs, no large model downloads

---

## 9. Keyboard shortcuts

| Shortcut | Action | Context |
|---|---|---|
| `Ctrl/Cmd + /` | Toggle agent panel | Anywhere in editor |
| `Enter` | Send message | Composer focused |
| `Shift + Enter` | New line | Composer focused |
| `Esc` | Cancel generation / close panel | Panel focused |
| `Tab` | Focus next element | Panel focused |

---

## 10. Integration with editor

### Titlebar integration
- Agent toggle button in titlebar (icon + "Agent" label)
- Badge showing unread message count when panel collapsed

### Timeline integration
- Agent can propose changes to clips (add/remove/trim/move/split)
- Proposed changes use same canonical editing operations as human
- No independent timeline representation

### Undo/redo integration
- Agent-applied changes are undoable via editor undo
- Agent respects existing undo/redo stacks

---

## 11. Accessibility

- All interactive elements keyboard accessible
- Microphone button aria-label changes with state
- Conversation messages have appropriate ARIA roles
- Focus management: focus moves to new messages
- Screen reader announces agent state changes
- High contrast mode support
- Reduced motion respected (no pulsing rings under prefers-reduced-motion)

---

## 12. What is NOT in MVP

- Voice conversation (Mode 2 — hands-free back-and-forth)
- External transcription services (no paid APIs)
- Large local models (no Whisper WASM — 151MB+ downloads)
- Model selection
- Conversation history persistence (session-only)
- Multi-turn context window limits
- Agent workspace (full-screen mode)

---

## 13. Implementation status (2026-12-25)

The current implementation is a single-chat agent panel inside `LocalEditorScreen`, driven by `useAgentRuntime` and the local content store. It is not the tabbed/history panel described in earlier drafts.

| Spec area | Current implementation | Evidence / notes |
|---|---|---|
| 1. Panel structure | One chat column, 340px rail, context chips, messages, composer, inline proposal/tool trace. No Chat/Tools/Brief/History tabs. | `AgentPanel.tsx`; `.agent-panel`, `.agent-context-*`, `.agent-message*`, `.agent-composer*`, `.agent-proposal*` in `styles.css` |
| 2. Collapsed/expanded/persistence | Collapsed 48px with magic icon + unread badge, hover/focus affordance. Expanded 340px. Dragging to resize is not implemented. Collapsed state is React state and is not persisted to localStorage; it resets on remount. | `.agent-panel-collapsed`, `.agent-panel-expanded`, `.agent-panel-collapse-handle`; the spec's persistence claim is not implemented |
| 3. Conversation | User/agent text, streaming cursor, timestamp, `<details>` tool trace, inline proposal card. No separate message-type renderer beyond text/tool/proposal. | `AgentMessage.tsx`, `AgentPanel.tsx`; `.agent-message-text`, `.agent-message-cursor`, `.agent-tool-trace` |
| 4. Context / empty states | Context chips wrap and ellipsize; the empty state is a centered dashed card. | `.agent-context-chips`, `.agent-context-chip*`, `.agent-panel-messages .empty-state` |
| 5. Approval / status | Proposal block with action steps, rationale, Deny/Apply wired to `useAgentRuntime`, and a stale-revision guard. The standalone `AgentApprovalGate` component exists but is not rendered by `AgentPanel`. | `useAgentRuntime.ts` (`approve`/`deny`), `AgentPanel.tsx`; `.agent-approval-gate` CSS is standalone |
| 6. Approval gate UI | The inline proposal card is the approval surface (accent left border, steps, solid badge). The dedicated gate component/CSS, including any countdown, is not wired into the current flow. | `AgentApprovalGate.tsx` exists; `.agent-approval-*` CSS present but unused by `AgentPanel` |
| 7. Composer | Mic (Web Speech via `useSpeechInput`), textarea, send/stop, error/unsupported notices, 120px max height. Auto-resize is not asserted. | `AgentComposer.tsx`, `useSpeechInput.ts`; `.agent-composer*` CSS |
| 8. Voice dictation | The speech abstraction exists, but the main process denies all permission requests (`hardenSessions`), so microphone input is blocked in Electron. | N2; `main.ts` (not modified by Worker 3) |
| 9. Keyboard shortcuts | Collapsed panel supports Enter/Space and swaps its aria-label. The full shortcut table is not implemented/verified in the current components. | `AgentPanel.tsx`; the spec table is aspirational beyond this |
| 10. Editor integration | `LocalEditorScreen` passes `projectId`, runtime state, and actions; local edits use the same content model and editor undo. There is no titlebar agent toggle; the panel is always present with its own collapse control. | `LocalEditorScreen.tsx`; `.agent-panel` |
| 11. Accessibility | Collapsed keyboard handler + aria-label swap; icon buttons have aria-labels; focus-visible, reduced motion, overflow/ellipsis, and empty-state styling were added. The expanded panel has no region/aria-label, and the collapsed control is a div role=button. | N6/N8; `styles.test.ts` invariants; tsc/vitest pass |
| 12. Not in MVP | Still not in MVP: voice conversation, external transcription services, large local models, model selection, history persistence, agent workspace. Voice input exists via Web Speech but is permission-blocked. | Section 12 remains accurate with the N2 caveat |

### Documentation corrections

- The spec's resizable-by-drag and localStorage-persisted collapsed state are not implemented; the current rail is fixed at 48px and the state is in-memory.
- The spec's titlebar agent toggle is not implemented; the panel is docked and has its own collapse control.
- The approval surface is the inline proposal card, not the standalone `AgentApprovalGate` component (which remains available for future use).
- `AgentToolActivity.tsx` is orphaned (not imported/rendered); `.agent-panel-tool-activities` CSS is retained.

### Verification

- `npx tsc -p packages/ui/tsconfig.json --noEmit` - pass.
- `npx vitest run` in `packages/ui` - 6 files / 29 tests pass, including 9 new CSS invariant tests.
- `prettier --check` on `styles.css`, `styles.test.ts`, and the new e2e spec - pass.
- `pnpm --filter @acp/desktop build` - pass.
- Screenshot capture is blocked by Playwright 1.65.2 + Electron 45.6.1 rejecting `--remote-debugging-port`; see `GUI_AUTOMATION.md` and backlog N9. No screenshot artifact exists.
