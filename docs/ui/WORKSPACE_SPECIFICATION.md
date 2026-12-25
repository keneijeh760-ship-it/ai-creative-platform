# Workspace Specification — AI Creative Platform

**Version**: 1.0  
**Status**: Draft — partially implemented in `packages/ui/src/screens/LocalEditorScreen.tsx`  
**Applied skills**: frontend-ui-engineering, emil-design-eng, web-design-guidelines

---

## 1. Layout overview

The editing workspace is a 3-panel + bottom-timeline non-linear editing environment:

```
┌──────────────────────────────────────────────────────────────────────┐
│ Titlebar: Project · Save Status · Undo · Redo · Checkpoint · Export   │
├──────────┬──────────────────────────────────────┬───────────────────┤
│          │                                      │                   │
│ Media    │         Preview / Viewer             │ Inspector          │
│ Pool     │                                      │                   │
│ (~280px) │   Video canvas + playback controls   │ Clip properties   │
│          │   Timecode, playhead, zoom           │ Transform · Color │
│          │                                      │ Audio · Effects   │
├──────────┴──────────────────────────────────────┴───────────────────┤
│ Timeline Toolbar · Zoom · Snapping · Track controls · Split · Remove  │
├──────────────────────────────────────────────────────────────────────┤
│ V2 [Clip A][Clip B]                                                   │
│ V1 [Clip C     ][       Clip D        ]                               │
│ A1 [=================== Audio ====================]                   │
│ A2 [=================== Music  ====================]                   │
│                                                                       │
│ Ruler · playhead · selection · editing operations                     │
└──────────────────────────────────────────────────────────────────────┘
```

---

## 2. Panel specifications

### 2.1 Titlebar (application shell)

**Location**: Top of editor page, full width, 56px height  
**Background**: `var(--bg-raised)`  
**Border**: `1px var(--border)` bottom

**Controls (left to right)**:
1. **Back to local projects** — ghost button, icon + text, navigates to project home
2. **Project name** — h1, centered, truncated if long
3. **Rename** — ghost button, opens rename dialog
4. **Spacer** — flexible, pushes remaining controls right
5. **Undo** — ghost button, disabled when `canUndo` is false, Ctrl+Z
6. **Redo** — ghost button, disabled when `canRedo` is false, Ctrl+Y/Ctrl+Shift+Z
7. **Checkpoint** — ghost button, busy state during save, creates restore point
8. **Export MP4** — secondary button, disabled when no clips or render busy
9. **Cancel export** — ghost button, shows progress %, only when render RUNNING
10. **Save MP4** — primary button, only when render SUCCEEDED, opens save dialog
11. **Import local** — primary button, opens media import dialog

**States**:
- Export MP4 disabled when `!hasClips || renderBusy`
- Cancel export only visible when `renderJob.status === 'RUNNING'`
- Save MP4 only visible when `renderJob.status === 'SUCCEEDED'`

### 2.2 Media Pool (left panel)

**Width**: ~280px, resizable  
**Background**: `var(--bg-raised)`  
**Border**: `1px var(--border)` right

**Header** (`nle-panel-title`):
- Label: "Media Pool"
- Meta: asset count (e.g. "12")

**Body** (`media-pool-body`):
- Empty state: "Import local video or audio to add it to the timeline."
- Media grid (`role="list"`): one `media-item` per asset

**Media item**:
- Select button: thumbnail + filename, toggles selection
- Thumbnail: `<video>` for video assets (muted, preload=metadata), fallback badge for audio/missing/unsupported
- Add clip button (+): appears when `bindingStatus === 'available'`, adds to timeline
- Relink button: appears when binding failed, opens relink flow
- Drag source: `draggable={true}`, `effectAllowed='copy'`, dataTransfer `application/x-acp-asset`

**Selection states**:
- Selected: `selected` class, highlight border
- Unselected: default styling
- Binding status badges: "Missing", "Unsupported", "Unreadable"

### 2.3 Viewers (center panel)

**Flex**: fills remaining width  
**Background**: `#050505` (video-black)

**Components** (`DualViewers`):
- Video preview: HTML5 `<video>` element
- Playback controls: play/pause, timecode, scrub bar
- Playhead position indicator
- Selected asset preview when no timeline selection

**States**:
- Playing: pause button visible, playhead advances
- Paused: play button visible, playhead static
- Loading: spinner
- Error: error notice

### 2.4 Inspector (right panel)

**Width**: ~340px, resizable  
**Background**: `#1a1a1a`  
**Border**: `1px var(--border)` left

**Header** (`nle-panel-title`):
- Label: "Inspector" or "Media" or "Project" (context-dependent)

**When a clip is selected**:
- Clip properties: name, start, duration, in-point, link status
- Transform section: Scale, Position X, Position Y range controls
- Color section: Brightness, Contrast, Saturation range controls
- Audio section: Gain (dB) range control
- Actions: J-cut, L-cut, Remove clip buttons
- Relink: when asset binding is missing

**When a media asset is selected (no clip)**:
- File, kind, status, duration, resolution, codec
- Relink button

**When nothing selected**:
- Project summary: name, created, updated, clip count, media count
- Hint: "Select a clip to inspect its properties."

### 2.5 Timeline panel (bottom)

**Height**: ~220px, resizable  
**Background**: `#141414`

**Toolbar**:
- Timecode: `formatTimecode(playheadSeconds)`
- Clip count: "N clips"
- Zoom out (−), Zoom in (+), Fit to window
- Snap toggle (primary when on)
- Add video track, Add audio track
- Link / Unlink (when clips selected)
- Split / Remove (when clip selected)

**Ruler**:
- Time ticks at 1-second intervals
- Snap guide (when snapping active)
- Playhead: draggable vertical line

**Tracks**:
- Video tracks (V1, V2, ...) above audio tracks (A1, A2, ...)
- Track label: track name + flag buttons (Rename R, Move up ↑, Move down ↓, Delete ×)
- Lane: clips as buttons with trim handles
- Clip: selected state, linked badge, drag-to-move, drag-handles-to-trim
- Empty track click: set playhead, deselect clips

**Keyboard**:
- `+ / =`: zoom in; `- / _`: zoom out
- `Home`: playhead to 0
- `N`: toggle snap

---

## 3. Responsive behaviour

**Tested widths**: 1280×720, 1440×900, 1920×1080

**Minimum viable width**: ~1024px (all three panels visible)

**Adaptation**:
- Media Pool width scales with window
- Viewer canvas scales to fit available space
- Inspector width fixed ~340px
- Timeline height fixed ~220px
- Playhead scrolling keeps visible during zoom/pan

**Not mobile-first**: Desktop NLE only. No mobile breakpoints.

---

## 4. Save status and persistence

**Save indicator**: Project name + implicit auto-save via checkpoint/journal  
**Checkpoint**: Manual restore point creation  
**Undo/Redo**: Journal-based, `canUndo`/`canRedo` from stack lengths  
**Revision**: Tracked in composition state  
**Reopen**: `readCombinedJournal` recovers from checkpoint + journal

---

## 5. Missing / deferred

- Panel save/load layouts (saveable workspace layouts)
- Panel collapsing/tabbing
- Custom window title bar (OS default)
- Dual source/program viewers (single viewer implemented)
- Fullscreen viewer
- Customizable toolbar buttons (right-click customisation)
