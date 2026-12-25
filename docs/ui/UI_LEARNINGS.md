# UI Learnings — AI Creative Platform

**Purpose**: Durable record of lessons discovered during implementation and visual QA. Each lesson includes: what failed, where, why, what corrected it, how to prevent recurrence, and whether it should become a reusable component or design-system rule.

**Rule**: Each lesson must be evidence-based. No arbitrary design rules.

---

## Lesson 1: Electron runtime — ELECTRON_RUN_AS_NODE env var

**What failed**: Electron desktop app would not launch. `require('electron')` returned an executable path string instead of the Electron API object. `process.type` was `undefined`. Main process crashed on `protocol.registerSchemesAsPrivileged`.

**Where**: `apps/desktop/src/main/main.ts`, launched via `npx electron .`

**Why**: `ELECTRON_RUN_AS_NODE=1` environment variable was set, causing Electron to run as ordinary Node.js. Electron's module interception did not activate.

**What corrected it**: Unset `ELECTRON_RUN_AS_NODE` before spawning Electron:
- `apps/desktop/package.json`: `"start": "node scripts/start.mjs"` (was `electron .`)
- `apps/desktop/scripts/start.mjs`: new launcher that deletes `ELECTRON_RUN_AS_NODE` before `spawn(electronPath, ['.'])`
- `apps/desktop/scripts/dev.mjs`: added `delete env.ELECTRON_RUN_AS_NODE` before spawn

**How to prevent recurrence**: Document `ELECTRON_RUN_AS_NODE` must be unset in all launch scripts. Add to project README or AGENTS.md.

**Reusable component/rule**: No — environmental fix, documented in `apps/desktop/scripts/start.mjs`.

---

## Lesson 2: Inspector panel integration

**What failed**: The editor workspace had a 340px right column that was empty — no inspector panel. Users could not inspect clip properties, transform, color, or audio settings.

**Where**: `packages/ui/src/screens/LocalEditorScreen.tsx` — `editor-workspace` div only contained Media Pool + DualViewers

**Why**: Original implementation focused on media pool, viewers, and timeline but omitted the inspector panel from the workspace layout.

**What corrected it**: Added `InspectorPanel` component to the right column of `editor-workspace`. The inspector shows:
- Project summary when nothing selected
- Clip properties (start, duration, in-point, link) when clip selected
- Transform controls (scale, position X/Y)
- Color controls (brightness, contrast, saturation)
- Audio controls (gain dB)
- Actions (J-cut, L-cut, Remove clip)
- Media properties when asset selected (no clip)

**How to prevent recurrence**: Workspace specification (`docs/ui/WORKSPACE_SPECIFICATION.md`) now defines all three panels. Future agents must verify all panels are populated before considering the workspace complete.

**Reusable component/rule**: Yes — `InspectorPanel` component in `LocalEditorScreen.tsx` is reusable for any selection-driven property inspection.

---

## Lesson 3: TypeScript type declarations for globalThis.__electron (reverted)

**What failed**: Experimental `globalThis.__electron` workaround for Electron API access caused TypeScript errors and was unnecessary after the `ELECTRON_RUN_AS_NODE` fix.

**Where**: `apps/desktop/src/main/main.ts`, `apps/desktop/src/main/electron-global.d.ts`

**Why**: The workaround was based on a misdiagnosis. The real issue was `ELECTRON_RUN_AS_NODE=1`, not module resolution.

**What corrected it**: Reverted all experimental changes:
- Removed `src/main/entry.js`
- Removed `src/main/electron-global.d.ts`
- Reverted `main.ts` to original `import { ... } from 'electron'`
- Reverted `package.json` start script, then re-applied only the `start.mjs` fix
- Reverted `dev.mjs` to only the `delete env.ELECTRON_RUN_AS_NODE` fix

**How to prevent recurrence**: Diagnose root cause before applying workarounds. Verify the actual symptom matches the proposed fix.

**Reusable component/rule**: No — this was a reverted experiment.

---

## Lesson 4: ClipInspector import conflict

**What failed**: Attempted to import `ClipInspector` from `./project/editor/ClipInspector` but the component does not exist at that path. Created inline `InspectorPanel` instead.

**Where**: `packages/ui/src/screens/LocalEditorScreen.tsx`

**Why**: Assumed a `ClipInspector` component existed based on previous documentation; it does not.

**What corrected it**: Created `InspectorPanel` as an inline component in `LocalEditorScreen.tsx` with all needed functionality.

**How to prevent recurrence**: Verify file existence before importing. Check actual component inventory before referencing.

**Reusable component/rule**: Yes — `InspectorPanel` should be extracted to its own file (`packages/ui/src/components/InspectorPanel.tsx`) if reused across screens.

---

## Lesson 5: Duplicate import in LocalEditorScreen.tsx

**What failed**: TypeScript error TS2300 "Duplicate identifier 'LocalMediaAsset'" after adding inline import.

**Where**: `packages/ui/src/screens/LocalEditorScreen.tsx` line 8 and 14

**Why**: `LocalMediaAsset` was imported both in the multi-import from `../platform` (line 8) and as a separate import (line 14).

**What corrected it**: Removed the separate `import type { LocalMediaAsset } from '../platform'` line.

**How to prevent recurrence**: Consolidate imports from the same module. Run typecheck after every edit.

**Reusable component/rule**: Yes — consolidate imports from the same module into a single statement.

---

## Pending lessons (to be filled during AI agent panel + voice input work)

None yet — AI agent panel and voice input workstream not started.
