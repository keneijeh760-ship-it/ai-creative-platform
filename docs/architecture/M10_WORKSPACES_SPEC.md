# M10 — Workspaces Implementation Specification

**Status:** Specification (implementation not yet authorized)
**Decision basis:** D38 (TRACEABILITY REQUIRED), D62 (APPROVED), D39 (TRACEABILITY REQUIRED)
**Dependencies:** M5 (frozen contracts), M7 (native engine), M8 (timeline semantics), M9 (proxy lifecycle)
**Reusable from M8:** CompositionView, TrackView, ClipView, RationalTime, local-domain apply functions, proxy system, media-local runtime

## 1. Purpose

Define the seven professional workspaces (Media, Cut, Edit, Fusion, Color, Fairlight, Deliver) plus Project Management and AI Studio. Each workspace must have meaningful, tested end-to-end functionality before stable public release (D62).

## 2. Workspace inventory

| Workspace | Status | Existing code | M10 scope |
|---|---|---|---|
| Media | Partial | MediaBin.tsx, index-media.ts, proxy.ts | Media pool, import, metadata, proxy management |
| Cut | Missing | — | Rough cut, assembly, clip ordering |
| Edit | Working | TimelinePanel, LocalTimelinePanel, clip ops | Full editing: trim, split, move, ripple, J/L cuts |
| Fusion | Missing | Composite tab disabled | Compositing: layers, transforms, basic masks |
| Color | Missing | ColorPage.tsx (stub) | Color grading, LUTs, scopes |
| Fairlight | Missing | — | Audio mixing, EQ, dynamics, meters |
| Deliver | Partial | DeliverPage.tsx, ExportComposition | Export, render queue, format selection |

## 3. Reusable M8 functionality

| Capability | Source | Reuse in M10 |
|---|---|---|
| Composition/Track/Clip model | `@acp/contracts` (frozen) | All workspaces |
| Rational time arithmetic | `timeline.ts` | All time-based operations |
| Local domain apply functions | `local-domain.ts` | All clip mutations |
| Proxy generation | `proxy.ts` | Media, Edit, Color, Deliver |
| Frame decode/seek/AV sync | `native-engine.ts` | Preview, Color, Fairlight |
| Media indexing | `index-media.ts` | Media, Edit |
| Edit primitives (punch-in, captions, duck, reframe, color) | `timeline.ts` | Edit, Color |
| Linked A/V clips | `local-domain.ts` (linkGroups) | Edit, Fairlight |

## 4. Workspace specifications

### 4.1 Media workspace
- **Purpose:** Import, organize, and inspect media assets
- **Features:** Drag-drop import, metadata display, proxy generation, offline state, relink
- **Components:** MediaBin, media pool, asset inspector
- **Tests:** Import round-trip, proxy creation, offline/relink

### 4.2 Cut workspace
- **Purpose:** Rapid assembly and rough cutting
- **Features:** Source viewer, in/out points, append to timeline, ripple edits
- **Components:** Source viewer, cut list, assembly timeline
- **Tests:** In/out marking, append, ripple delete

### 4.3 Edit workspace
- **Purpose:** Precision editing (already implemented)
- **Features:** Multi-track timeline, trim, split, move, ripple, J/L cuts, linked A/V
- **Components:** TimelinePanel, ClipInspector, DualViewers
- **Tests:** Existing localTimelineMath, LocalTimelinePanel (7 tests)

### 4.4 Fusion workspace
- **Purpose:** Compositing and effects (D56 scope)
- **Features:** Layer stack, transforms, opacity, basic masks, nested composites (1 level)
- **Components:** Composite editor, layer panel, transform controls
- **Tests:** Layer ordering, transform application, cycle detection
- **D56 requirements:** Stable IDs, ordered layers, media/asset/nested-composite refs, position/scale/rotation/opacity/masks, undo/reversible, cycle detection
- **Open:** Schema, units, serialization (D26)

### 4.5 Color workspace
- **Purpose:** Color grading and correction
- **Features:** Color wheels, curves, LUT application, scopes (waveform, vectorscope, histogram)
- **Components:** Color wheels, curve editor, scope viewer, LUT browser
- **Tests:** Color adjustment application, LUT loading, scope rendering

### 4.6 Fairlight workspace
- **Purpose:** Audio mixing and mastering
- **Features:** Mixer, EQ, dynamics, meters, bus routing, automation
- **Components:** Mixer panel, EQ/dynamics, meter bridge, automation lanes
- **Tests:** Gain adjustment, EQ curve, meter accuracy

### 4.7 Deliver workspace
- **Purpose:** Export and delivery
- **Features:** Format selection, render queue, progress, quality presets
- **Components:** DeliverPage, export dialog, render queue
- **Tests:** Export format validation, render completion

## 5. Implementation order

1. **Media** (foundation — already partial)
2. **Edit** (already working — verify and harden)
3. **Cut** (depends on Media + Edit)
4. **Deliver** (depends on Edit)
5. **Color** (depends on Edit + M7 engine)
6. **Fairlight** (depends on Edit + M7 engine)
7. **Fusion** (depends on Edit + D56 schema resolution)

## 6. Acceptance criteria
- Each workspace loads without errors
- Each workspace can perform its core operation end-to-end
- All workspaces share the same project model and command bus
- Workspace switching preserves project state
- Tests exist for each workspace's core operations
- No workspace introduces a second writer or duplicated apply logic

## 7. Test strategy
- Unit tests per workspace (vitest)
- Integration tests for workspace switching
- E2E tests for core workflows (Playwright)
- Performance benchmarks for heavy operations (D07)

## 8. Open decisions
- D38 numbered approval (TRACEABILITY REQUIRED)
- D62 release gates (APPROVED)
- D56 Fusion schema/units/serialization (APPROVED/VALIDATE)
- D26 Fusion contract fields (TRACEABILITY REQUIRED)
- D25 Fusion MVP scope (TRACEABILITY REQUIRED)
- Color grading algorithm details
- Fairlight audio processing library selection
- Deliver format support matrix
