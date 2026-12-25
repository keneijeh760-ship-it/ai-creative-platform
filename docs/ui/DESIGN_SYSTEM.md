# Design System — AI Creative Platform

**Version**: 1.0  
**Status**: Draft — implemented in `packages/ui/src/styles.css` and `packages/ui/src/components/primitives.tsx`  
**Applied skills**: frontend-design (anthropics/skills), ui-ux-pro-max (nextlevelbuilder), frontend-ui-engineering (addyosmani), emil-design-eng (emilkowalski), web-design-guidelines (vercel-labs)

---

## 1. Product personality and visual direction

A serious creative application that combines CapCut's approachability with DaVinci Resolve's professional workflow discipline. Original brand identity — not a clone of either product's branding or exact interface.

**Design principles** (from frontend-design skill):
- Ground designs in the subject matter: creative editing, not generic SaaS
- Deliberate, opinionated choices about palette, typography, layout
- One type family (Inter + system-ui fallback) — deliberate, not default
- Line lengths < 80 characters for body text
- Visual structure is information — borders/dividers encode structure, not decoration
- Non-user-triggered motion used sparingly; motion answers user action
- Restraint: one memorable element, everything else quiet and disciplined

**AI aesthetic to avoid** (from frontend-ui-engineering):
- No purple/indigo gradients
- No excessive gradients
- No rounded-everything (consistent border-radius hierarchy)
- No generic hero sections or stock card grids
- No oversized padding destroying visual hierarchy
- No shadow-heavy design

---

## 2. Colour tokens and semantic roles

**Base palette** (dark editing workspace):

| Token | Value | Role |
|---|---|---|
| `--bg` | `#121212` | Application background |
| `--bg-raised` | `#1c1c1c` | Raised surface (panels, toolbars) |
| `--bg-sunken` | `#0d0d0d` | Sunken/slot surface (timeline lanes) |
| `--border` | `#2a2a2a` | Panel dividers, subtle boundaries |
| `--border-strong` | `#3a3a3a` | Active selection, focused borders |
| `--text` | `#e6e6e6` | Primary body text |
| `--text-muted` | `#9a9a9a` | Secondary labels, hints, disabled text |
| `--accent` | `#d4783a` | Primary action colour (original brand orange) |
| `--accent-strong` | `#b8632c` | Active/pressed accent |
| `--accent-soft` | `rgb(212 120 58 / 16%)` | Accent background tints |
| `--track-video` | `#3d6f8f` | Video track colour |
| `--track-audio` | `#3d7a52` | Audio track colour |
| `--warning` | `#f0b45b` | Warning states |
| `--warning-soft` | `rgb(240 180 91 / 12%)` | Warning background tint |
| `--danger` | `#f06b6b` | Destructive actions, errors |
| `--danger-soft` | `rgb(240 107 107 / 12%)` | Error background tint |
| `--success` | `#5fd08a` | Success states |
| `--success-soft` | `rgb(95 208 138 / 12%)` | Success background tint |

**Semantic colour roles**:
- `text-primary` → `var(--text)`
- `text-secondary` → `var(--text-muted)`
- `bg-surface` → `var(--bg-raised)`
- `bg-subtle` → `var(--bg-sunken)`
- `border-default` → `var(--border)`
- `border-focused` → `var(--border-strong)`
- `accent-primary` → `var(--accent)`
- `accent-active` → `var(--accent-strong)`

---

## 3. Typography and type scale

**Typeface**: `Inter`, `Segoe UI`, system-ui, `-apple-system`, sans-serif

| Token | Size | Weight | Role |
|---|---|---|---|
| `--text-lg` | `20px` | 600 | Page title (h1) |
| `--text-md` | `16px` | 600 | Section title (h2) |
| `--text-sm` | `14px` | 600 | Subsection title (h3) |
| `--text-base` | `14px` | 400 | Body text |
| `--text-xs` | `12px` | 400 | Labels, captions |
| `--text-xxs` | `11px` | 500 | Small data, timecode |

**Type principles** (from frontend-design):
- Letter-spacing `-0.01em` on headings
- Line-height `1.5` for body
- Uppercase + letter-spacing `0.06em` for section titles in panels
- No all-caps labels
- No accenting single words in headlines
- `…` (ellipsis character), not `...`
- Curly quotes `“”` not straight `""`
- Loading states end with `…`: `"Loading…"`, `"Saving…"`

---

## 4. Spacing scale

**4px grid** (0.25rem increments):

| Token | Value | Role |
|---|---|---|
| `--space-1` | `4px` | Tight spacing (chip padding, icon gaps) |
| `--space-2` | `8px` | Standard gap (panel content, button padding) |
| `--space-3` | `12px` | Section gap, field gaps |
| `--space-4` | `16px` | Panel padding, major gaps |
| `--space-6` | `24px` | Section margins |
| `--space-8` | `32px` | Page-level margins |

**No arbitrary pixel values** — all spacing from this scale.

---

## 5. Panel boundaries and hierarchy

**Border-radius** (`--radius`):
- `8px` — panels, modals, buttons (standard)
- `12px` — prominent elements (primary buttons, modal corners) (`--radius-lg`)

**Panel structure**:
- Outer: `bg-raised` + `1px border`
- Inner content: `8px` margin from panel edges
- Panel title: `nle-panel-title` — flex row, label + meta count, `28px` height, `border-bottom`
- Panel sections: `inspector-section-title` — `11px`, uppercase, `letter-spacing 0.06em`, `text-muted`

**Divider usage**: Borders encode structure (panel boundaries, track separators), never decorative.

---

## 6. Border, radius and surface treatments

| Element | Background | Border | Radius |
|---|---|---|---|
| Application bg | `var(--bg)` | — | — |
| Panel surface | `var(--bg-raised)` | `1px var(--border)` | `8px` |
| Timeline lane | `var(--bg-sunken)` | — | — |
| Button (secondary) | `var(--bg-raised)` | `1px var(--border)` | `8px` |
| Button (primary) | `var(--accent)` | none | `8px` |
| Button (ghost) | transparent | none | `8px` |
| Button (danger) | `var(--danger)` | none | `8px` |
| Input | `var(--bg-sunken)` | `1px var(--border)` | `6px` |
| Select | `var(--bg-sunken)` | `1px var(--border)` | `6px` |
| Modal | `var(--bg-raised)` | `1px var(--border-strong)` | `12px` |
| Tooltip | `var(--bg-sunken)` | `1px var(--border)` | `6px` |
| Notice (info) | `var(--accent-soft)` | `1px var(--accent)` | `6px` |
| Notice (error) | `var(--danger-soft)` | `1px var(--danger)` | `6px` |

---

## 7. Iconography

**No emoji as icons** (from design system requirements). Use:
- SVG inline icons for actions (play, stop, cut, trim, split, undo, redo, export, import)
- Text labels where icons are ambiguous
- `aria-hidden="true"` on decorative icons
- `aria-label` on icon-only buttons

Icon style: 16px–20px, 1.5px–2px stroke, consistent weight, original brand style (not copied from another product).

---

## 8. Control dimensions

| Control | Height | Padding | Font size |
|---|---|---|---|
| Primary button | `32px` | `0 16px` | `14px` |
| Secondary button | `32px` | `0 16px` | `14px` |
| Ghost button | `28px` | `0 12px` | `13px` |
| Text input | `32px` | `0 10px` | `14px` |
| Select | `32px` | `0 10px` | `14px` |
| Range slider | `24px` track | — | — |
| Timeline clip | `48px` default height | — | — |
| Timeline track label | `24px` | — | `12px` |
| Playhead | `2px` wide, full height | — | — |

---

## 9. Interaction-state conventions

**Button states** (from emil-design-eng):
- Default: `bg-raised` + `border` (secondary) or `accent` (primary)
- Hover: brighter background, `border-strong`
- Active/pressed: `transform: scale(0.97)`, `transition: transform 160ms var(--ease-out)`
- Disabled: `text-muted` opacity, no hover/active, `pointer-events: none`
- Focus: `:focus-visible` ring, never `outline-none` without replacement

**Range slider** (inspector controls):
- Track: `var(--border)`, thumb: `var(--text)`, active fill: `var(--accent)`
- Hover thumb: `var(--accent-strong)`
- Disabled: `text-muted` opacity

**Easing** (from emil-design-eng):
```css
--ease-out: cubic-bezier(0.23, 1, 0.32, 1);
--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);
--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1);
```

**Durations** (from emil-design-eng):
- Button press: 100–160ms
- Tooltips/popovers: 125–200ms
- Dropdowns/selects: 150–250ms
- Modals/drawers: 200–500ms
- **UI animations under 300ms; never ease-in on UI elements**

**Popover origin**: `transform-origin: var(--transform-origin)` (from trigger, not center). Modals stay centered.

**Animation property**: `transform`/`opacity` only (compositor-friendly). Never `transition: all`.

**Reduced motion**: `@media (prefers-reduced-motion: reduce)` disables non-essential animation.

---

## 10. Motion and transition principles

**Should it animate?** (from emil-design-eng):
- 100+ times/day (keyboard shortcuts): No animation
- Tens of times/day (hover, navigation): Remove or reduce
- Occasional (modals, toasts): Standard animation
- Rare/first-time (onboarding): Can add delight

**Never animate keyboard-initiated actions** (space play, Ctrl+Z undo, arrows step).

**Easing**: ease-out for entering/exiting; ease-in-out for on-screen movement; ease for hover/color; linear for constant motion.

**Never use ease-in** — starts slow, feels sluggish.

---

## 11. Accessibility requirements

**WCAG 2.1 AA** (from frontend-ui-engineering + web-design-guidelines):
- Contrast: 4.5:1 normal text, 3:1 large text
- Don't rely solely on color — use icons, text, or patterns
- Icon-only buttons need `aria-label`
- Form controls need `<label>` or `aria-label`
- Interactive elements need keyboard handlers
- `<button>` for actions, `<a>` for navigation
- Images need `alt` (or `alt=""` decorative)
- Decorative icons need `aria-hidden="true"`
- Async updates need `aria-live="polite"`
- Semantic HTML before ARIA
- Headings hierarchical h1–h6
- Visible focus: `:focus-visible` ring, never `outline-none` without replacement
- `:focus-visible` over `:focus`
- Group focus with `:focus-within`
- Sticky elements must not cover focused element
- Inputs need `autocomplete` and meaningful `name`
- Correct `type` (`email`, `tel`, `url`, `number`)
- Never block paste
- Labels clickable (`htmlFor`)
- Disable spellcheck on emails/codes/usernames
- Checkboxes/radios: label + control share hit target
- Submit button enabled until request starts; spinner during request
- Errors inline; focus first error on submit
- Placeholders end with `…`
- Warn before navigation with unsaved changes

**Keyboard** (verified in LocalEditorScreen):
- Space: play/pause
- ArrowLeft/Right: frame step (1/30s or 1s with Shift)
- Ctrl/Cmd + Z: undo; Ctrl/Cmd + Shift + Z or Ctrl/Cmd + Y: redo
- Delete/Backspace: remove selected clip
- `S`: split clip at playhead
- `+ / -`: zoom in/out (timeline)
- `Home`: playhead to start
- `N`: toggle snap

---

## 12. Desktop window and layout behaviour

**Window sizes tested**: 1280×720, 1440×900, 1920×1080

**Layout**:
- App shell: titlebar (project name, undo/redo, checkpoint, export, import)
- Workspace: 3-panel (Media Pool left ~280px, Viewers center flex, Inspector right ~340px)
- Timeline: bottom ~220px, resizable
- Playhead scrubbing scrolls timeline to keep visible
- Zoom: fit/window-aware, `pxPerSec` adaptive

**Responsive**: Not mobile-first — desktop NLE. Panel sizing adapts to window width; minimum viable widths enforced.

**Dark mode**: `color-scheme: dark` on `<html>`; native controls match dark theme.

---

## Implementation status

Implemented in `packages/ui/src/styles.css` (2299 lines) and `packages/ui/src/components/primitives.tsx` (Button, Spinner, Field, TextInput, Modal, Notice, EmptyState).

**Not yet implemented**:
- Icon component system (SVG icons inline currently)
- Tooltip component
- Skeleton loading states
- Virtualized lists for large media collections
- Custom scrollbars
- Window title bar customisation
