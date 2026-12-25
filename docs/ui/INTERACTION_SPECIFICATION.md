# Interaction Specification — AI Creative Platform

**Version**: 1.0  
**Status**: Draft  
**Applied skills**: emil-design-eng, web-design-guidelines, frontend-ui-engineering

---

## 1. Interaction-state conventions

### Button states

| State | Visual | Behaviour |
|---|---|---|
| Default | `bg-raised` + `border` (secondary), `accent` (primary) | Clickable |
| Hover | Brighter bg, `border-strong` | Visual feedback only |
| Active/pressed | `transform: scale(0.97)`, `transition: transform 160ms` | Immediate press feedback |
| Disabled | `text-muted` opacity, no hover/active, `pointer-events: none` | Not clickable |
| Busy | Spinner inside button, disabled | Operation in progress |
| Focus | `:focus-visible` ring | Keyboard navigation indicator |

### Range slider (inspector controls)

| Part | Default | Hover | Active/dragging | Disabled |
|---|---|---|---|---|
| Track | `var(--border)` | `var(--border)` | `var(--border)` | `text-muted` |
| Thumb | `var(--text)` | `var(--accent)` | `var(--accent-strong)` | `text-muted` |
| Fill | `var(--accent-soft)` | `var(--accent)` | `var(--accent)` | none |

---

## 2. Animation framework

### Decision questions (from emil-design-eng)

**Q1: Should this animate at all?**

| Frequency | Decision |
|---|---|
| 100+ times/day (keyboard shortcuts, transport) | No animation |
| Tens of times/day (hover, list nav) | Remove or reduce |
| Occasional (modals, toasts, notices) | Standard animation |
| Rare/first-time (onboarding, first export) | Can add delight |

**Q2: Purpose?** Must be spatial consistency, state indication, explanation, feedback, or preventing jarring changes. Never "looks cool" for frequent actions.

**Q3: Easing?**
- Entering/exiting: `ease-out` (`cubic-bezier(0.23, 1, 0.32, 1)`)
- Moving/morphing: `ease-in-out` (`cubic-bezier(0.77, 0, 0.175, 1)`)
- Hover/color: `ease`
- Constant motion: `linear`
- Default: `ease-out`

**Q4: Duration?**
- Button press: 100–160ms
- Tooltips/popovers: 125–200ms
- Dropdowns/selects: 150–250ms
- Modals/drawers: 200–500ms
- **All UI animations under 300ms**

### Rules
- Never `ease-in` on UI elements
- Never `transition: all` — list properties explicitly
- `transform`/`opacity` only (compositor-friendly)
- CSS transitions over keyframes for interruptible UI
- Popovers scale from trigger (`transform-origin: var(--transform-origin)`); modals stay centered
- Tooltips: delay on first hover, instant on subsequent hovers
- `@media (prefers-reduced-motion: reduce)` disables non-essential animation
- Never animate keyboard-initiated actions (space, arrows, Ctrl+Z, Delete)

---

## 3. Keyboard shortcuts

| Shortcut | Action | Context |
|---|---|---|
| `Space` | Play/pause | Editor (when not in input) |
| `ArrowLeft` | Step back 1 frame (1/30s) | Editor |
| `ArrowLeft + Shift` | Step back 1 second | Editor |
| `ArrowRight` | Step forward 1 frame (1/30s) | Editor |
| `ArrowRight + Shift` | Step forward 1 second | Editor |
| `Ctrl/Cmd + Z` | Undo | Editor |
| `Ctrl/Cmd + Shift + Z` | Redo | Editor |
| `Ctrl/Cmd + Y` | Redo | Editor |
| `Delete` / `Backspace` | Remove selected clip | Editor (when clip selected) |
| `S` | Split clip at playhead | Editor (when clip selected, playhead inside clip) |
| `+` / `=` | Zoom in | Timeline panel focused |
| `-` / `_` | Zoom out | Timeline panel focused |
| `Home` | Playhead to 0 | Timeline panel focused |
| `N` | Toggle snap | Timeline panel focused |

**Rule**: Keyboard shortcuts do not animate. They are instant.

---

## 4. Drag interactions

### Timeline clip move
1. `mousedown` on clip body → `drag.current` set with mode='move'
2. `mousemove` → calculate delta, snap to targets, update draft position, show snap guide
3. `mouseup` → commit `onMove(clipId, start)` if moved > 0.02s
4. Linked clips (A/V group) move together; `ignore` set includes all linked IDs

### Timeline clip trim-in / trim-out
1. `mousedown` on clip edge (within `HANDLE_PX = 8px`) → mode='trim-in' or 'trim-out'
2. `mousemove` → snap, update draft duration, constrain min clip 0.1s
3. `mouseup` → commit `onTrim(...)` if duration changed > 0.02s

### Timeline playhead scrub
1. `mousedown` on playhead or track lane → calculate position from `pxPerSec`
2. `mousemove` → update playhead seconds, scroll to keep visible
3. `mouseup` → stop scrubbing

### Media pool drag
1. `dragstart` on media item → `dataTransfer.setData('application/x-acp-asset', asset.id)`
2. Drop on timeline lane → add clip at drop position

---

## 5. Modal and dialog behaviour

### Rename project dialog
- `Modal` component with title "Rename local project"
- Form with `Field` label "Name", `TextInput` autoFocus
- Footer: Cancel (ghost) + Save name (primary, disabled when empty)
- `onSubmit` prevents default, trims name, calls `onSave`

### Export flow
1. Click "Export MP4" → `startLocalExport()` → `platform.renderLocalComposition()`
2. Render job RUNNING → show "Cancel export {progress}%" button
3. Render SUCCEEDED → show "Save MP4" primary button
4. Click "Save MP4" → `platform.exportLocalRender()` → native save dialog
5. Errors → `Notice tone="error"` with dismiss button

### Relink media
- `relinkPrompt` state shows file name + reason
- "Relink anyway" (primary) + "Cancel" (ghost)
- Confirms via `platform.confirmLocalProjectRelink()`

---

## 6. Notice and feedback patterns

### Notice types
- `info`: success/info messages, dismissible
- `error`: error messages, dismissible
- `warning`: warnings with action buttons

### Toast/notices placement
- Below titlebar, above workspace
- Dismissible with "Dismiss" ghost button
- Auto-dismiss not implemented (user must dismiss)

### Error handling
- `describeError(err)` converts errors to user-facing strings
- Errors shown in `Notice tone="error"`
- Export failures shown in render job notice

---

## 7. Empty and loading states

### Empty media pool
- `<p className="field-hint">Import local video or audio to add it to the timeline.</p>`

### Empty timeline
- `EmptyState title="Empty timeline">Import media to begin.</EmptyState>`

### Loading
- Splash: `<Spinner label="Opening local project" />`
- Export busy: `busy={renderBusy}` on Export button
- Render job polling: 500ms interval via `setInterval`

---

## 8. Focus management

- Interactive elements use `<button>` (not `<div onClick>`)
- `:focus-visible` ring for keyboard focus
- `:focus-within` for compound controls
- Sticky elements must not cover focused element
- `autoFocus` used sparingly (rename dialog text input)

---

## 9. Form patterns

### TextInput
- `id` from `useId()` via `Field` component
- `maxLength` where applicable (120 for project name)
- `onChange` for controlled input
- `autoFocus` on primary input in dialogs

### Select
- `<label>` or `aria-label` present
- Correct `type`/`inputmode` not applicable (select)

---

## 10. Anti-patterns avoided

- `transition: all` → specific properties
- `outline-none` without `:focus-visible` replacement
- `<div onClick>` for actions → `<button>`
- Images without dimensions
- Form inputs without labels
- Icon buttons without `aria-label`
- Hardcoded date/number formats
- Animated GIF when compressed video suitable
- Gesture-only actions without keyboard alternative
- `user-scalable=no` or `maximum-scale=1`
- `onPaste` with `preventDefault`
- `autoFocus` without justification
