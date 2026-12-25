# UI Quality Backlog — AI Creative Platform

**Purpose**: Ordered list of identified weaknesses, severity, impact, and proposed fixes. Updated after every visual QA iteration.

**Ordering**: By workflow obstruction (highest first), then usability, visual hierarchy, professional quality, accessibility, performance, implementation cost.

---

## Priority 1 — Workflow obstruction (blockers)

### B1: No dedicated inspector component file

**Severity**: Medium  
**Impact**: `InspectorPanel` is inlined in `LocalEditorScreen.tsx` (590+ lines), making the file hard to maintain and preventing reuse  
**Proposed fix**: Extract `InspectorPanel` to `packages/ui/src/components/InspectorPanel.tsx`  
**Status**: Complete — extracted to `.kilo/worktrees/m8-timeline-spec-2/packages/ui/src/components/InspectorPanel.tsx` (~325 lines)  
**Skill**: frontend-ui-engineering (component architecture, colocation)

### B2: No tooltip component

**Severity**: Low  
**Impact**: Icon-only buttons (track flags, timeline controls) lack hover tooltips, reducing discoverability  
**Proposed fix**: Add `Tooltip` component to `primitives.tsx`; use on icon buttons  
**Status**: Complete — `Tooltip` added to `primitives.tsx`; used in `AgentComposer.tsx` mic button  
**Skill**: emil-design-eng (tooltip timing, delay on first hover, instant on subsequent)

### B3: No skeleton loading states

**Severity**: Low  
**Impact**: Media pool and project loading show only a generic spinner; no skeleton placeholders for content  
**Proposed fix**: Add skeleton variants in `primitives.tsx`; use in media pool grid during load  
**Status**: Pending  
**Skill**: frontend-ui-engineering (skeleton loading, not spinners for content)

---

## Priority 2 — Usability

### U1: Timeline clip labels can overflow

**Severity**: Medium  
**Impact**: Long filenames on short clips are clipped with no ellipsis handling  
**Proposed fix**: Add `text-overflow: ellipsis` + `white-space: nowrap` + `overflow: hidden` to clip label; show full title on hover  
**Status**: Pending  
**Skill**: web-design-guidelines (text containers handle long content)

### U2: No zoom level indicator

**Severity**: Low  
**Impact**: Users zoom in/out but have no visual indication of current zoom percentage  
**Proposed fix**: Add zoom % display in timeline toolbar (e.g., "100%")  
**Status**: Complete — zoom % indicator added to `LocalTimelinePanel.tsx` toolbar  
**Skill**: ui-ux-pro-max (compact labels, information density)

### U3: No track height adjustment

**Severity**: Low  
**Impact**: Users cannot resize timeline track height (Kadro supports drag to change track height)  
**Proposed fix**: Add drag handle on track label to adjust height; persist per-track  
**Status**: Pending  
**Skill**: emil-design-eng (drag interaction details)

---

## Priority 3 — Visual hierarchy / professional quality

### V1: No icon system

**Severity**: Medium  
**Impact**: Buttons use text labels (+, −, ×, ↑, ↓, R) instead of icons; less professional, harder to scan  
**Proposed fix**: Create SVG icon component; replace text labels with icons + accessible labels  
**Status**: Pending  
**Skill**: frontend-design (iconography, visual structure is information)

### V2: No accent colour beyond buttons

**Severity Low  
**Impact**: The orange accent (#d4783a) is only used on buttons; no accent in track colours, playhead, or selection  
**Proposed fix**: Use accent on playhead, selected clip border, snap guide  
**Status**: Pending  
**Skill**: frontend-design (restraint — one memorable element)

### V3: No focus ring customisation

**Severity**: Medium  
**Impact**: Native focus rings may not match dark theme; accessibility risk  
**Proposed fix**: Add `:focus-visible` ring styles matching `--accent` colour  
**Status**: Pending  
**Skill**: web-design-guidelines (visible focus, `:focus-visible`)

---

## Priority 4 — Accessibility

### A1: No ARIA labels on timeline clip buttons

**Severity**: Medium  
**Impact**: Clip buttons have `aria-label` but track flag buttons (Rename, Move, Delete) may lack clear labels  
**Proposed fix**: Add `aria-label` to all track flag buttons  
**Status**: Pending  
**Skill**: web-design-guidelines (icon-only buttons need aria-label)

### A2: No skip link for main content

**Severity**: Low  
**Impact**: Keyboard users must tab through titlebar controls to reach workspace  
**Proposed fix**: Add visually-hidden skip link to main workspace  
**Status**: Pending  
**Skill**: web-design-guidelines (skip link for main content)

---

## Priority 5 — Performance

### P1: No virtualization for large media collections

**Severity**: Low  
**Impact**: Media pool renders all assets at once; slow with 50+ items  
**Proposed fix**: Virtualize media grid when >50 items  
**Status**: Pending  
**Skill**: web-design-guidelines (large lists >50 items: virtualize)

### P2: Layout reads in render (playhead scroll)

**Severity**: Low  
**Impact**: `useEffect` reads `scrollLeft`/`clientWidth` on every playhead change; potential layout thrashing  
**Proposed fix**: Batch DOM reads/writes; use `requestAnimationFrame`  
**Status**: Pending  
**Skill**: web-design-guidelines (no layout reads in render; batch DOM reads/writes)

---

## Priority 6 — Deferred (post-MVP)

### D1: Saveable workspace layouts

**Impact**: Users cannot save/load panel arrangements  
**Proposed fix**: Layout persistence in local storage  
**Status**: Deferred

### D2: Dual source/program viewers

**Impact**: Single viewer only; no source monitor for clip preview before adding to timeline  
**Proposed fix**: Add source viewer toggle  
**Status**: Deferred

### D3: Custom keyboard shortcuts

**Impact**: Shortcuts are hardcoded; cannot be rebound  
**Proposed fix**: Keyboard customization dialog  
**Status**: Deferred

### D4: Panel collapsing/tabbing

**Impact**: All panels always visible; no way to hide for more timeline space  
**Proposed fix**: Collapse buttons on panel headers  
**Status**: Deferred

---

## New findings from QA pass (this session)

### N1: Agent panel not connected to real backend

**Severity**: High  
**Impact**: The original finding (no `onAgentAction`, no-op Approve/Deny, setTimeout placeholders) is outdated. `AgentPanel` receives `state`/`actions` from `useAgentRuntime`; the proposal controls call `deny`/`approve`, and `approve` executes each proposal action, refreshes content, and rejects stale revisions. The remaining gap is proposal generation: the runtime can execute local edits, but the model/backend path for generating proposals is not end-to-end verified.
**Proposed fix**: Verify the proposal-generation path (mock vs local edit agent) and wire any remaining backend call to `localMedia.runEditAgent`; keep the stale-revision guard.
**Status**: In progress (UI wiring verified; proposal generation/backend integration open)

### N2: Microphone permission denied by main process

**Severity**: High  
**Impact**: `hardenSessions()` in `apps/desktop/src/main/main.ts:87` calls `ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false))`, denying ALL permission requests including microphone. Web Speech API (`useSpeechInput`) will not work in the Electron desktop app.  
**Proposed fix**: Update `setPermissionRequestHandler` to allow microphone permission on user gesture; or document that speech input is browser-only  
**Status**: Pending  
**Blocker**: Architectural — changing permission policy affects all permission requests

### N3: `dangerouslySetInnerHTML` on AgentMessage

**Severity**: Low  
**Impact**: Resolved. Worker 2 removed `dangerouslySetInnerHTML`; a fresh search of `AgentMessage.tsx` finds no occurrence, so agent text renders as React text with no inner-HTML injection path.
**Proposed fix**: None required for this item. If markdown rendering is added later, sanitize with a strict allowlist or render plain text.
**Status**: Complete (verified 2026-12-25)  
**Skill**: web-design-guidelines (images without dimensions, XSS risk)

### N4: No skeleton loading states in agent panel

**Severity**: Low  
**Impact**: Agent panel empty state is static; no loading skeleton during agent response. The empty state is now visually styled (dashed card, centered), but streaming still has no skeleton variant.  
**Proposed fix**: Add a skeleton variant for the agent message while `state.status` is streaming/working  
**Status**: Pending  
**Skill**: frontend-ui-engineering (skeleton loading)

### N5: CSS parse error from stray declarations after `.tooltip`

**Severity**: Medium  
**Impact**: A stray `}` plus declarations (margin/font-size/letter-spacing/color) sat between the first and second `.tooltip` rules, making the stylesheet fail CSS parsing (`CssSyntaxError: Unexpected }` at line 1282).  
**Proposed fix**: Removed the stray block and kept the first `.tooltip` rule; the later positioned `.tooltip` rule remains the active one.  
**Status**: Fixed (verified with Prettier CSS parse and `prettier --check`)

### N6: Collapsed panel is a `div role="button"`, not a `button`

**Severity**: Low  
**Impact**: The collapsed rail uses a `div` with `role="button"`, `tabIndex`, `aria-label`, and Enter/Space handling. This is ARIA-acceptable, but web guidelines prefer a real `<button>` for actions; a div-based control can miss native semantics in some assistive-tech/AT combinations.  
**Proposed fix**: Convert the collapsed rail to `<button>` in `AgentPanel.tsx` (Worker 1 owns the component logic) and keep the 48px CSS.  
**Status**: Open (blocked by component ownership)  
**Skill**: web-design-guidelines (button for actions)

### N7: `AgentToolActivity.tsx` is orphaned

**Severity**: Low  
**Impact**: The component file exists but is not imported by `AgentPanel.tsx` (Worker 1 removed its usage); `.agent-panel-tool-activities` CSS remains for the future list. Dead code can confuse maintainers and test coverage.  
**Proposed fix**: Either delete the orphaned component or reintroduce it as the tool-activity list with its CSS; decide with Worker 1.  
**Status**: Open (cleanup decision)

### N8: E2E expectations drift from the current AgentPanel

**Severity**: Medium  
**Impact**: The tracked e2e specs expect tabs (Chat/Tools/Brief/History), "Message the agent", and "Apply proposal", and expect the agent panel to be a `region` named "Agent". The current `AgentPanel.tsx` is a single chat column with an inline proposal block and no region/aria-label, so those selectors would fail.  
**Proposed fix**: Update the e2e expectations to the current DOM (or restore the richer panel in `AgentPanel.tsx`, Worker 1 scope); add `aria-label`/`role="region"` to the expanded panel for a stable accessible name.  
**Status**: Open (spec/e2e drift; Worker 1 for component semantics)  
**Skill**: frontend-ui-engineering (testability, accessible names)

### N9: GUI screenshot capture blocked by Playwright 1.65.2 + Electron 45.6.1

**Severity**: Medium  
**Impact**: Playwright's Electron launcher passes `--remote-debugging-port=0`; Electron 45.6.1 rejects it (`bad option`), and manual `--remote-debugging-port=9222`/space-separated forms are also rejected. Without a CDP endpoint, Playwright cannot drive the renderer, so no screenshot was captured. Local mode is offline-capable, so the scripted flow is ready once the runtime/tool versions align.  
**Proposed fix**: Use an Electron build/version that exposes CDP, or align Playwright/Electron; then run `e2e/visual-agent-panel.spec.ts` and commit the three screenshots. See `docs/ui/GUI_AUTOMATION.md`.  
**Status**: Blocked (tool/runtime incompatibility; documented, not silently skipped)  
**Skill**: frontend-ui-engineering (verify with the project's tooling)

---

## Verification log (2026-12-25)

- `npx tsc -p packages/ui/tsconfig.json --noEmit` — pass.
- `npx vitest run` in `packages/ui` — 6 files, 30 tests pass, including 10 new CSS invariant tests in `src/styles.test.ts`.
- `prettier --check` on `styles.css`, `styles.test.ts`, and `e2e/visual-agent-panel.spec.ts` — pass.
- `pnpm --filter @acp/desktop build` — pass (main, preload, renderer; CSS bundle 43.26 kB).
- `pnpm --filter @acp/desktop exec playwright test e2e/visual-agent-panel.spec.ts` — blocked at launch: `electron.exe: bad option: --remote-debugging-port=0` (exitCode 9). No screenshot artifact.
- Required agent-panel CSS class coverage — all listed classes present; `.agent-panel-expanded` and the inline proposal/tool-trace classes were added.
- `dangerouslySetInnerHTML` in `AgentMessage.tsx` — 0 matches.
- B1/B2/U2 were already marked Complete; this pass re-verified them (InspectorPanel extraction, Tooltip in primitives used by the composer mic, zoom % in `LocalTimelinePanel`).

---

## How to add items

After each visual QA iteration:
1. Identify specific defect (not vague opinion)
2. Assign severity (workflow obstruction → usability → visual → accessibility → performance → deferred)
3. Propose fix
4. Record in this file
5. Fix highest-priority items first
