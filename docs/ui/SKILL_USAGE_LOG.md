# Skill Usage Log — UI/UX

**Purpose**: Record each installed skill's revision, installation path, actual invocations, and identifiable contribution to the design or implementation.

**Rule**: An installed skill is not evidence of usage. Every skill must have an identifiable contribution.

---

## Editor rebuild, 25 December 2026

Each skill's guidance was read from the installed copy before the work. This table lists only what it changed. Older entries below describe the previous interface, and several files they name have since been replaced.

| Skill | What it changed |
|---|---|
| frontend-design | One accent with a fixed job, neutral surfaces, and clip colour that carries meaning. Removed the indigo and most gradients. |
| emil-design-eng | Press feedback on buttons, 120ms ease-out menus, no animation on keyboard actions. |
| web-design-guidelines | Tabular figures for time, visible focus, names on icon buttons, truncation for long file names. |
| react-best-practices | Playhead moved out of React state into a subscribed clock; panels memoised so playback does not re-render them. |
| frontend-ui-engineering | Split the single editor screen into focused components and pure, tested modules. Empty, loading, offline and error states. |
| accessibility-engineering | Contrast test on the tokens, keyboard-operated dividers, keyboard move and trim, status messages announced. No screen reader or axe run was done. |
| animation-performance | No layout transitions in the editor, enforced by a test. Filmstrips and waveforms are drawn to canvas. |
| ui-ux-pro-max | Its search was run for editor style and for keyboard alternatives to dragging. The second backed the nudge and trim keys. Its palettes were not used. |

OpenCut was looked at once, as a file listing. No code or design was taken from it.

---

## Installed skills

| Skill | Repository | Revision | Installation path | Status |
|---|---|---|---|---|
| frontend-design | github.com/anthropics/skills | main | `.kilo/skills/frontend-design/` | Installed, invoked |
| ui-ux-pro-max | github.com/nextlevelbuilder/ui-ux-pro-max-skill | main | `.kilo/skills/ui-ux-pro-max/` | Installed, invoked |
| frontend-ui-engineering | github.com/addyosmani/agent-skills | main | `.kilo/skills/frontend-ui-engineering/` | Installed, invoked |
| emil-design-eng | github.com/emilkowalski/skills | main | `.kilo/skills/emil-design-eng/` | Installed, invoked |
| web-design-guidelines | github.com/vercel-labs/agent-skills | main | `.kilo/skills/web-design-guidelines/` | Installed, invoked |

---

## Skill invocations and contributions

### frontend-design (anthropics/skills)

**Invocation 1**: Design system creation — `docs/ui/DESIGN_SYSTEM.md`

**Contributions**:
- Product personality: "serious creative application combining CapCut approachability with DaVinci Resolve professional discipline"
- Colour palette: 4–6 named hex values (dark theme #121212, accent #d4783a orange)
- Typography: single family (Inter + system-ui), type scale, letter-spacing -0.01em
- Layout: 3-panel workspace (Media Pool + Viewers + Inspector) + bottom timeline
- AI aesthetic avoidance: no purple gradients, no rounded-everything, no stock card grids, no oversized padding
- Process: two-pass design (plan → review against brief → build → critique)

**Files influenced**:
- `packages/ui/src/styles.css` — colour tokens, typography, spacing scale, panel boundaries
- `packages/ui/src/screens/LocalEditorScreen.tsx` — inspector panel integration
- `docs/ui/DESIGN_SYSTEM.md` — full design system document

**Invocation 2**: Agent panel visual review — QA pass on `.kilo/worktrees/m8-timeline-spec-2/packages/ui/src/components/AgentPanel.tsx` and `AgentComposer.tsx`

**Contributions**:
- Confirmed dark theme consistency (#121212 base, #d4783a accent)
- Verified no AI-aesthetic defaults (no gradients, no rounded-everything, no stock card grids)
- Confirmed 3-panel workspace layout preserved with agent panel as 4th rail
- **Current pass (2026-12-25)**: removed uppercase tracking from `.agent-panel-context-label` so the label reads in sentence case; normalized agent-panel spacing to the 4px grid (14px/18px offsets -> 16px); added dashed empty-state and proposal/approval surfaces without gradients or stock cards; kept the accent reserved for the active action and avatar state.

**Files influenced**:
- `.kilo/worktrees/m8-timeline-spec-2/packages/ui/src/components/AgentPanel.tsx` — panel layout within dark theme
- `.kilo/worktrees/m8-timeline-spec-2/packages/ui/src/components/AgentComposer.tsx` — composer styling within dark theme

---

### ui-ux-pro-max (nextlevelbuilder/ui-ux-pro-max-skill)

**Invocation 1**: Design system reasoning — product-type matching, style selection

**Contributions**:
- Desktop application patterns (not mobile-first)
- Dark mode style selection
- Compact labels for professional density
- Spacing scale: 4px grid (0.25rem increments)
- Border-radius hierarchy: 8px standard, 12px prominent

**Files influenced**:
- `packages/ui/src/styles.css` — spacing scale, radius values
- `docs/ui/DESIGN_SYSTEM.md` — spacing and radius sections

**Invocation 2**: Agent panel layout review — panel proportions and spacing

**Contributions**:
- Verified agent panel width (340px) within desktop pattern guidelines
- Confirmed compact spacing for professional density
- Verified collapsed state width (48px) follows rail pattern
- **Current pass (2026-12-25)**: added wrapping/ellipsis containment for context chips so a long value cannot overflow the 340px rail; vertically centered the empty state with `.agent-panel-messages:has(.empty-state)`; strengthened approval/proposal hierarchy with a 3px accent left border and a solid badge; verified contrast for the solid badge (#041418 on #d4783a) and the muted text tokens; added a global `prefers-reduced-motion` block and retained the cursor override.

**Files influenced**:
- `.kilo/worktrees/m8-timeline-spec-2/packages/ui/src/components/AgentPanel.tsx` — panel dimensions
- `.kilo/worktrees/m8-timeline-spec-2/packages/ui/src/styles.css` — agent panel CSS

---

### frontend-ui-engineering (addyosmani/agent-skills)

**Invocation 1**: Component architecture and accessibility review

**Contributions**:
- Component composition over configuration
- WCAG 2.1 AA accessibility: contrast 4.5:1/3:1, aria-label on icon buttons, semantic HTML
- Keyboard navigation: every interactive element focusable
- Focus management: `:focus-visible`, never `outline-none` without replacement
- Empty/error/loading states
- Red flags avoided: no components >200 lines, no inline styles, no arbitrary pixel values

**Files influenced**:
- `packages/ui/src/screens/LocalEditorScreen.tsx` — aria-labels, keyboard handlers, semantic structure
- `packages/ui/src/components/primitives.tsx` — Button, Field, Modal, Notice patterns
- `docs/ui/INTERACTION_SPECIFICATION.md` — accessibility requirements

**Invocation 2**: Agent composer accessibility fixes — focus-visible and active states

**Contributions**:
- Added `.btn:active:not(:disabled)` with `transform: scale(0.97)` per emil-design-eng button press guidance
- Corrected the composer focus pattern to the robust form: `.agent-composer-input:focus` accent border, `:focus:not(:focus-visible) { outline: none }`, then `:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px }` — a real focus replacement with no mouse-ring
- Verified icon buttons have aria-labels (chevronLeft, times, plus, stop, mic)
- **Current pass (2026-12-25)**: added `packages/ui/src/styles.test.ts` (10 invariant tests) covering press feedback, focus-visible, collapsed affordances, empty state, chip overflow, approval hierarchy, reduced motion, 4px grid, full class coverage, and proposal CSS; `npx tsc -p packages/ui/tsconfig.json --noEmit` passes, `npx vitest run` passes 30/30, Prettier check passes. Noted the collapsed panel is a `div role="button"` with keyboard handlers (acceptable ARIA, but web guidelines prefer a real `<button>`; refactor belongs to Worker 1, tracked as N6).

**Files influenced**:
- `.kilo/worktrees/m8-timeline-spec-2/packages/ui/src/styles.css` — button active state, composer focus ring, agent panel affordances
- `.kilo/worktrees/m8-timeline-spec-2/packages/ui/src/styles.test.ts` — new visual/accessibility invariants
- `.kilo/worktrees/m8-timeline-spec-2/packages/ui/src/components/AgentComposer.tsx` — aria-label verification

---

### emil-design-eng (emilkowalski/skills)

**Invocation 1**: Interaction polish and animation framework

**Contributions**:
- Button `:active` state `transform: scale(0.97)`, `transition: transform 160ms`
- Easing curves: `--ease-out`, `--ease-in-out`, `--ease-drawer`
- Duration table: 100–160ms press, 125–200ms tooltips, 150–250ms dropdowns, 200–500ms modals
- Popover origin-aware: `transform-origin: var(--transform-origin)`
- Never animate from `scale(0)`; start from `scale(0.95)` + opacity
- Never `transition: all`; use `transform`/`opacity` only
- Reduced motion: `@media (prefers-reduced-motion: reduce)`
- Animation decision framework (frequency → purpose → easing → duration)

**Files influenced**:
- `packages/ui/src/styles.css` — easing variables, transition properties
- `docs/ui/INTERACTION_SPECIFICATION.md` — animation framework, duration table

**Invocation 2**: Agent panel button press state — `:active` transform scale

**Contributions**:
- Added `.btn:active:not(:disabled) { transform: scale(0.97) }` per "Buttons must feel responsive to press"
- Verified agent message cursor uses `animation: blink` with `prefers-reduced-motion` override
- Confirmed no `transition: all` used in agent panel CSS
- **Current pass (2026-12-25)**: added explicit `transition` properties (background/border/transform, 120ms `var(--ease-out)`) plus `--ease-out`/`--ease-in-out`/`--ease-drawer` tokens; added collapsed hover/focus affordance and a 3px accent left border on approval/proposal blocks; expanded the reduced-motion block to a global `animation-duration`/`transition-duration: 0.01ms` rule while keeping the cursor static and the mic press untransformed. Removed a stray declaration block that broke CSS parsing at the `.tooltip` boundary.
- Note: `AgentToolActivity.tsx` remains on disk but is not imported or rendered by `AgentPanel.tsx`; the `.agent-panel-tool-activities` CSS is retained for the tool-activity list. No logic changes were made to AgentPanel.

**Files influenced**:
- `.kilo/worktrees/m8-timeline-spec-2/packages/ui/src/styles.css` — button active state, motion tokens, collapsed/approval/proposal styling, reduced motion, CSS syntax repair

---

### web-design-guidelines (vercel-labs/agent-skills)

**Invocation 1**: Interface audit of `packages/ui/src/screens/LocalEditorScreen.tsx`

**Contributions**:
- Accessibility rules: icon buttons need aria-label, form controls need labels, semantic HTML
- Focus states: visible focus ring, `:focus-visible` over `:focus`
- Animation: honor prefers-reduced-motion, transform/opacity only
- Typography: `…` not `...`, curly quotes, loading states end with `…`
- Performance: no layout reads in render, virtualize large lists
- Anti-patterns: `transition: all`, `outline-none`, `<div onClick>`, images without dimensions

**Files influenced**:
- `docs/ui/INTERACTION_SPECIFICATION.md` — accessibility and anti-pattern sections
- `packages/ui/src/screens/LocalEditorScreen.tsx` — audit-informed fixes (aria-labels, keyboard handlers)

**Invocation 2**: Agent composer focus management — focus-visible ring on input

**Contributions**:
- Replaced the bare `outline: none` with the robust focus replacement: accent border on `:focus`, `outline: none` only under `:focus:not(:focus-visible)`, and a 2px accent `:focus-visible` ring with `outline-offset: 2px`
- Corrected the earlier claim that `dangerouslySetInnerHTML` on AgentMessage is acceptable: Worker 2 removed it, and a fresh search confirms no occurrence remains in `AgentMessage.tsx`
- Verified collapsed agent panel has a keyboard handler (Enter/Space) and an `aria-label` that swaps between collapse/expand
- **Current pass (2026-12-25)**: added `overflow-wrap: anywhere` and `min-width: 0` to message text/content, ellipsis + max-width on chip labels/values, a dashed empty-state card, and a global reduced-motion block; recorded that the collapsed panel is a `div role="button"` with keyboard handlers (ARIA-acceptable; converting to a real `<button>` is Worker 1 scope, tracked as N6)

**Files influenced**:
- `.kilo/worktrees/m8-timeline-spec-2/packages/ui/src/styles.css` — composer focus ring, overflow/ellipsis, empty state, reduced motion
- `.kilo/worktrees/m8-timeline-spec-2/packages/ui/src/components/AgentMessage.tsx` — no `dangerouslySetInnerHTML` (verified)
- `.kilo/worktrees/m8-timeline-spec-2/packages/ui/src/components/AgentPanel.tsx` — collapsed panel keyboard handler

---

## Skill contribution summary

| Skill | Documents created | Code files influenced | Verifiable contribution |
|---|---|---|---|
| frontend-design | DESIGN_SYSTEM.md | styles.css, LocalEditorScreen.tsx | Colour tokens, typography, layout, AI-aesthetic avoidance |
| ui-ux-pro-max | DESIGN_SYSTEM.md | styles.css | Spacing scale, radius hierarchy, desktop patterns |
| frontend-ui-engineering | INTERACTION_SPECIFICATION.md | LocalEditorScreen.tsx, primitives.tsx | Accessibility, component architecture, keyboard nav |
| emil-design-eng | INTERACTION_SPECIFICATION.md | styles.css | Easing, durations, button press, popover origin |
| web-design-guidelines | INTERACTION_SPECIFICATION.md | LocalEditorScreen.tsx | Accessibility audit, anti-pattern avoidance |

---

## Skills not installed (evaluated, deferred)

| Skill | Repository | Reason |
|---|---|---|
| design-taste-frontend | github.com/Leonxlnx/taste-skill | Not critical for MVP; visual critique covered by frontend-design + web-design-guidelines |
| ask-emil | github.com/emilkowalski/skills | Related workflow; emil-design-eng covers the same design-engineering content |

---

## Next steps for skill usage

1. Run web-design-guidelines audit on all UI component files before final delivery
2. Use emil-design-eng review format (Before/After/Why table) for UI iteration critiques
3. Apply frontend-design two-pass process to any new screen design
4. Use ui-ux-pro-max design system reasoning for any new component category
