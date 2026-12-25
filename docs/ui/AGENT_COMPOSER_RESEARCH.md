# Agent Composer Research — AI Creative Platform

**Purpose**: Research open-source agent composers and voice input solutions for the AI agent panel workstream.

**Applied skills**: frontend-ui-engineering (component architecture), emil-design-eng (interaction states), web-design-guidelines (accessibility, keyboard)

---

## Reference A — ComposeAI (igbaryya/composeai)

**License**: MIT  
**Tech**: React, Lexical (rich text editor), TypeScript  
**Installation path**: npm package `composeai` (not yet installed — evaluated only)

### Key capabilities

| Feature | Description | Relevance to AI Creative Platform |
|---|---|---|
| Rich markdown | Hybrid (Slack-style) or live (Notion-style) editing | Multiline text entry for editing briefs |
| @mentions and /slash commands | Typeahead menus with stable chip IDs | Context attachment (clip, media, sequence) |
| Attachments | Paste, drag-drop, optional upload pipeline | Attach media files, clips, project context |
| Voice input | Web Speech API with MediaRecorder fallback | Dictation mode — mandatory requirement |
| Streaming UX | Swap Send for Stop while model is generating | Agent response streaming |
| In-context chips | Show open file/doc/source the turn carries | Context awareness (project, clips, playhead) |
| Quick prompts | Starter chips above composer | Common editing operations |
| Model picker | Pill naming current model, menu to switch | Future: model selection |
| Animated placeholder | Types phrases out while editor is empty | Empty state polish |
| Slots | Replace sendButton, stopButton via render-prop | Customizable composer chrome |
| Theming | color shorthand, tokens map, classNames, sx | Dark theme integration |
| Single dependency | Only react, react-dom, lexical, @lexical/react | Lightweight dependency footprint |

### Architecture (notable)

```
package/src/
  Composer.tsx          public entry — wires LexicalComposer + plugins
  types.ts              ComposerProps / Features / Tokens / Slots
  core/
    ComposerProvider.tsx context for slots, classNames, sx, attachments
    EditorShell.tsx     layout shell (multiline vs single-line)
    serializer.ts       editor state → text / markdown / mentions
    nodes/              MentionNode, MarkdownTokenNode, ...
  plugins/              one file per feature — all opt-in
  ui/                   SendButton, Toolbar, MentionMenu, …
  internal/             cn, icons, sx, color, Portal, Tooltip, …
  composer.css          package-shipped styles
```

### Adopt
- Lexical-based rich text editor for multiline composition
- Opt-in feature flags (markdown, attachments, mentions, slash commands, voice)
- In-context chips for project context
- Streaming UX (Send ↔ Stop swap)
- Slots for customizable chrome
- MIT licence allows code reference

### Reject
- Mermaid diagrams (not needed for video editing)
- Model picker (out of scope for MVP)
- Ghost autocomplete (not needed)

---

## Reference B — Cursor Composer (product study, not code)

**Source**: Cursor docs, interfacelineage.com, DEV Community case study, Scrim UI

### Key UI/UX principles

**Agent status, always in view**:
- Agent state (thinking, running, waiting) is a persistent quiet indicator, never a blocking modal
- State changes announce themselves in place; diff updates live as files change

**Tool calls you can audit**:
- Every action lists with its outcome — fully auditable
- Expand to see details; collapse to keep flow

**The approval gate**:
- Irreversible actions pause the agent until human approves
- Exact command shown before it runs
- Approve/Deny are explicit and one click away; default is to ask, not to act
- Auto-deny with countdown timer

**Diff-first communication**:
- Agent communicates by editing; the diff is the message
- Progress lives in the file tree, not a chat log
- Nothing applied without a click ("describe, preview, accept" loop)

**Plan Mode**:
- Agent explains reasoning before acting
- Plain-language summary of what it's about to do and why
- Builds trust for delegation

**Progress indicators**:
- Step-by-step progress, not generic spinner
- Shows what agent has done and what it's working on next

### Adopt
- Persistent agent status indicator (not modal)
- Audit trail of agent actions with expandable details
- Approval gate for consequential timeline operations
- Plan-before-act with plain-language explanation
- Step-by-step progress indicators
- Reversible agent actions (undo/redo)

### Reject
- Cursor branding, proprietary artwork
- Full-screen Agents Window (too heavy for our MVP)

---

## Reference C — react-web-speech (SyntropyLabs/react-web-speech)

**License**: MIT  
**Tech**: React hooks, Web Speech API  
**Size**: ~5KB gzipped  
**Installation path**: npm package `@syntropy-labs/react-web-speech` (evaluated only)

### Key capabilities

| Feature | Description |
|---|---|
| Mic permission state management | prompt / granted / denied / unsupported |
| Cursor-aware text insertion | Insert transcript at cursor position |
| Auto-silence detection | Stop listening after silence timeout |
| Auto-restart on network errors | Resilient to connection issues |
| Browser compatibility | Chrome, Edge, Safari (webkit prefix) |
| TypeScript-first | Full type safety |
| React 17+ ready | Strict Mode compatible |

### API (useSpeechInput)

Returns: transcript, interimTranscript, isListening, isSupported, permissionState, error, start, stop, abort, toggle, clear, requestPermission

Options: lang, continuous, interimResults, maxAlternatives, silenceTimeout, autoRestart, onResult, onError, onStart, onEnd

### Browser support
- Chrome/Chromium: Full (Web Speech API)
- Edge: Full
- Safari 14.1+: Partial (webkit prefix)
- Firefox: Not supported

### Notes
- Web Speech API requires HTTPS in production (except localhost)
- Microphone permission requested on first use (not on page load)

### Adopt
- Web Speech API for voice dictation (simplest, no external API costs)
- Mic permission state management
- Cursor-aware text insertion
- Auto-silence detection
- MIT licence

### Reject
- MediaRecorder fallback (requires external transcription service — out of scope, no paid APIs)
- Auto-restart on network errors (not needed for local MVP)

---

## Reference D — shadcn speech-input (shadcn/ui)

**License**: MIT (via shadcn/ui)  
**Tech**: React, Web Speech API, MediaRecorder fallback

### Key capabilities

| Feature | Description |
|---|---|
| Microphone button | Press to start, press again to stop |
| Transcription callback | Each finished phrase via onTranscriptionChange |
| States | idle, listening, processing, unsupported |
| Accessibility | aria-label changes with state; Enter/Space to toggle |
| Browser detection | Auto-detects Web Speech API vs MediaRecorder |
| Permission on demand | Only asks when pressed, not on page load |

### States table

| data-state | Visual | Label |
|---|---|---|
| idle | Microphone icon | Start voice input |
| listening | Stop square + pulsing rings | Stop voice input |
| processing | Spinner | Transcribing |
| unsupported | Disabled microphone | Voice input isn't available |

### Adopt
- State machine: idle → listening → processing → (idle/error/unsupported)
- Permission on demand
- Accessible aria-labels per state
- Pulsing rings for listening (reduced-motion aware)
- MIT licence

---

## Reference E — OpenCut rewrite (opencut-app/OpenCut)

**License**: MIT  
**Tech**: Rust core, web/desktop/mobile from one codebase

### Key capabilities
- Editor API
- Plugin-first architecture
- MCP server (for AI agents)
- Headless mode (automation, batch rendering)
- Scripting tab directly in editor

### Relevance
- MCP server concept for AI agents operating the editor
- Plugin-first architecture for extensibility

### Reject
- Rewrite is incomplete ("being rewritten from ground up")
- Rust core (we use TypeScript)

---

## Speech-to-text architecture decision

**Chosen approach**: Web Speech API via a small transcription abstraction

**Rationale**:
1. No external API costs (no paid transcription services)
2. No large model downloads (no Whisper WASM — 151MB-967MB would violate the "no silent large downloads" rule)
3. Works on Chrome/Edge (primary Electron browsers)
4. MIT-licensed libraries available
5. Simple, well-understood API

**Transcription abstraction** (to allow future engine swaps):
```typescript
interface TranscriptionEngine {
  isSupported(): boolean;
  permissionState(): 'prompt' | 'granted' | 'denied' | 'unsupported';
  requestPermission(): Promise<'granted' | 'denied'>;
  start(options: StartOptions): Promise<void>;
  stop(): void;
  onResult(callback: (text: string, isFinal: boolean) => void): void;
  onError(callback: (error: string) => void): void;
  onStart(callback: () => void): void;
  onEnd(callback: () => void): void;
}
```

**Implementation**: Web Speech API engine (primary), with fallback to disabled state for unsupported browsers.

**Microphone states** (from shadcn + react-web-speech):
1. **idle** — microphone icon, "Start voice input"
2. **listening** — stop square + pulsing rings, "Stop voice input"
3. **processing** — spinner, "Transcribing"
4. **unsupported** — disabled microphone, error message
5. **error** — error state with recovery action

**Microphone lifecycle**:
- Request permission only on user action (click microphone)
- Stop when: user cancels, panel closes, component unmounts, app closes, unrecoverable error
- Never leak microphone tracks

---

## AI agent panel specification

### Panel structure

```
┌─────────────────────────────────┐
│ Agent    [collapse] [close]     │
├─────────────────────────────────┤
│  Context: Project · Clip ·      │
│           [chip] [chip] [×]     │
├─────────────────────────────────┤
│  [User message]                 │
│  [Agent response - streaming]   │
│  [Tool activity - collapsible]  │
│  [Progress step 3 of 5]         │
│                                 │
│  [Plan: what agent will do]     │
│  [Approve] [Deny]               │
├─────────────────────────────────┤
│  [mic icon] Composer input      │
│  [Send] [Stop if generating]    │
└─────────────────────────────────┤
```

### Panel behaviors

**Collapsed state**: Minimal width, agent icon badge showing unread count  
**Expanded state**: ~340-400px wide, resizable  
**Persistence**: Collapsed/expanded state remembered in local storage

### Context attachments

| Type | Preview | Removal |
|---|---|---|
| Project | Project name + chip | × button on chip |
| Selected clip | Clip label + thumbnail | × button on chip |
| Media file | File name + kind badge | × button on chip |
| Timeline sequence | Sequence name + duration | × button on chip |
| Playhead position | Timecode | × button on chip |

### Agent execution states

| State | Visual | User action |
|---|---|---|
| idle | No indicator | Type or dictate |
| analysing | "Analysing project…" | Wait |
| inspecting | "Inspecting media…" | Wait |
| planning | "Planning edit…" | Wait |
| waiting-for-approval | Plan + Approve/Deny buttons | Approve or Deny |
| applying | "Applying changes…" | Wait (or Cancel) |
| rendering | "Rendering preview…" | Wait |
| completed | "Completed" + undo option | Undo or continue |
| failed | Error notice + retry | Retry or dismiss |
| cancelled | "Cancelled" | Dismiss |

### Approval gate

For consequential changes (clip add/remove/trim/move/split):
1. Show proposed changes as a diff/plan
2. Explain in plain language what will happen
3. Approve / Deny buttons (one click each)
4. Auto-deny with countdown (optional)
5. Nothing applied without explicit approval

### Keyboard shortcuts

| Shortcut | Action |
|---|---|
| `Cmd/Cmd + /` | Toggle agent panel |
| `Enter` | Send message (when not in multiline) |
| `Shift + Enter` | New line |
| `Esc` | Cancel generation / close panel |
| `Tab` | Focus next element in panel |

---

## Implementation plan

1. Create `AgentPanel.tsx` — main panel container with collapsible state
2. Create `AgentComposer.tsx` — text input + send/stop + microphone
3. Create `AgentMessage.tsx` — user/agent message rendering with streaming
4. Create `AgentContextChip.tsx` — context attachment chips
5. Create `AgentToolActivity.tsx` — collapsible tool execution details
6. Create `AgentApprovalGate.tsx` — approve/deny for proposed changes
7. Create `useSpeechInput.ts` — Web Speech API abstraction
8. Integrate panel into `LocalEditorScreen.tsx` workspace
9. Add agent panel toggle to titlebar

**Dependencies**: None new (uses existing React + primitives + Button + Icon + Tooltip)

**License compliance**: All references are MIT — code patterns only, no direct copying
