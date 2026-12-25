# Reference Research — Open-Source Video Editors

**Purpose**: Study real video-editor implementations to inform the AI Creative Platform's UI/UX, workspace design, timeline interaction, and feature set.

**Research location**: `.kilo/reference-projects/` (read-only, separate from production source)

**Licence boundary**: Reference repos are studied for design principles and interaction patterns only. No source code is copied into the production application unless the licence is compatible and a legal review approves it.

---

## Repository Matrix

| Repository | URL | Revision | Licence | Tech Stack | Usable for code? | Primary value |
|---|---|---|---|---|---|---|
| Kadro | github.com/kadro-studio/kadro | main | MIT + Commons Clause | Electron, React, TS, WebGL2, FFmpeg | No (Commons Clause) | UI/UX patterns, feature set, media workflow |
| Picasso Suite | github.com/fabox-os/Picasso-Suite | main | GPL-3.0-or-later | Rust, egui | No (GPL) | DaVinci-style workspace, 8-page layout, scopes |
| OpenCut (classic) | github.com/opencut-app/opencut-classic | main | MIT | React, TS, Electron | Yes (MIT) | Accessible editing, plugin API, agent direction |
| OpenCut (rewrite) | github.com/OpenCut-app/OpenCut | main | MIT | Rust core, web/desktop/mobile | Yes (MIT) | Plugin-first, MCP server for AI agents |
| Clypra | github.com/devbyteai/clypra | main | MIT | React, TS, Tauri, Zustand | Yes (MIT) | Timeline architecture, Zustand state |
| Weave | github.com/thiagoalbrecht/weave | main | MIT (FFmpeg.wasm = GPL) | React, TS | Partial (FFmpeg.wasm GPL) | Multi-track timeline, composition |
| Sequence Studio | github.com/paulherter/sequence-studio | main | GPL-3.0 | React, TS | No (GPL) | Source/program monitors, dockable panels |

---

## Reference A — Kadro (kadro-studio/kadro)

**Licence**: MIT + Commons Clause (code not usable commercially). Brand assets separately restricted.

**Tech**: Electron + React + TypeScript, WebGL2 compositor, FFmpeg decode/encode, AI models local (Whisper, MODNet).

### Key UI/UX patterns observed

**Workspace layout (CapCut-inspired beginner + DaVinci-inspired professional)**:
- Welcome screen asks editing experience level; newcomers get guided tour (Help → Tour)
- Simple mode hides professional tools until needed (one-click toggle at top)
- Five interface themes (graphite, midnight, mocha, OLED, light), any accent colour, interface scale and corner radius
- Panels on either side, resizable panels, custom window title bar and dialogs
- Right-click timeline buttons and side tabs for customisation
- Any command bindable to any key (Help → Keyboard shortcuts)

**Media workflow**:
- Import by button or drag-and-drop
- Formats Chromium can't play (HEVC, ProRes, AVI, MKV) get proxies; heavy 4K files get lightweight copies
- Export always uses originals (not proxies)
- TikTok download by link (yt-dlp) into media bin
- Online library: Wikimedia Commons, Openverse, Pexels, Pixabay (free licences only)

**Timeline (professional)**:
- Multi-track: add, remove, rename tracks; hide, mute, solo, lock; drag to change track height
- Tools: select, track select forward, ripple, roll, slip, slide, razor
- Snapping to clip edges, playhead, markers; ripple delete, close gaps
- Copy/cut/paste/duplicate/paste attributes; undo/redo
- Ctrl+V pastes files from Explorer, screenshots, text becomes title
- Named coloured markers on ruler; in/out points; loop playback
- Razor cuts every track at once (Shift); split all tracks command
- Cut at scene changes, beat markers, import .srt/.vtt
- Clip speed 0.1×–16× without pitch change, freeze frame, reverse, detach audio
- Linked picture+sound on separate tracks (Alt-click picks one; Ctrl+Shift+G/Ctrl+G link/unlink)
- Fades on clip corners with curve options (fast, linear, slow, smooth, sharp)
- Cut pauses from talking clips (jump cut)

**Picture**:
- Move, crop, rotate, stretch in preview with mouse; keyframes with smooth easing
- Colour correction: lift/gamma/gain wheels, RGB curves, HSL selective colour (8 ranges), 3D LUT (.cube), 15 film-look filters
- Custom filters saved as presets; adjustment layers; 18 blend modes; chroma key; masks
- 26 shader effects, 19 shader transitions, 22 classic transitions, 18 in/out animations
- One-click layouts: picture-in-picture, split screen, three columns, 2×2 grid
- Background fill for non-covering picture (blurred copy or colour)
- Stabilisation (vid.stab, two passes); video scopes: waveform, RGB histogram, vectorscope

**Text**:
- 22 title styles, 24 bundled fonts; gradient fill, weight, UPPERCASE, outline, shadow, background box
- System fonts; custom TTF/OTF/WOFF via + button or drag onto window
- 17 animated elements; 14 shapes; emoji stickers; colour mattes

**Sound**:
- Volume to 400% with keyframes; fades with 5 curve shapes; 3-band EQ; compressor
- Noise reduction; EBU R128 loudness normalisation; music ducking under speech
- Voice-over recording from microphone during playback; L/R level meter

**AI (local)**:
- Automatic subtitles (Whisper) with .srt export
- Background removal (MODNet)

**Project templates** (CapCut-style):
- Finished edit with numbered slots; put in your own clips
- Any project saved as template; slots, mods, LUTs travel inside; paths to files never stored

**Export**:
- MP4 (H.264/H.265), WebM (VP9), MOV (ProRes), GIF, MP3, WAV
- Hardware encoding: NVENC, Quick Sync, AMF
- Ready-made presets (YouTube, TikTok/Reels/Shorts, messengers, ProRes, WebM, GIF, MP3)
- Preview and export drawn by same engine (result matches what you see)

**Architecture** (notable):
```
src/shared/     IPC contract + product name
src/main/       Electron main process (index, protocol, media, render, mods, workshop, updates)
src/worker/     decode/encode utility processes (frames bypass main)
src/preload/    safe window.api bridge (contextIsolation + sandbox)
src/renderer/   React interface
  core/         project model and pure logic: edits, keyframes, scene at given time
  engine/       WebGL2 compositor, preview, export, shader effects, scopes
  ai/           Whisper + MODNet in Web Worker (WebGPU, else WASM)
  store/        state (zustand + immer), commands, import, enhancement tools
  components/   panels: media bin, preview, inspector, timeline, dialogs
```

**Key insight**: `core/scene.ts` turns a project + moment in time into layers with all transforms/animations/transitions applied. Preview takes frames from `<video>` elements; export takes frames from FFmpeg; both hand layers to the same Compositor. Rendered export frames go to FFmpeg via stdin; audio mixed with FFmpeg filters from same plan as preview.

### Adopt
- Simple/pro mode toggle
- Resizable panels with customisable side tabs
- Linked picture+sound with Alt-click pick-one
- Clip fades with curve options
- Project templates with numbered slots
- Hardware-accelerated export presets
- Local AI (Whisper subtitles, MODNet background removal)
- Same engine for preview and export (WYSIWYG)

### Reject
- Commons Clause licence (cannot copy code)
- Kadro branding/logo/artwork
- Workshop/WordPress integration (out of scope)

---

## Reference B — Picasso Suite (fabox-os/Picasso-Suite)

**Licence**: GPL-3.0-or-later (reference only, cannot copy code into proprietary product)

**Tech**: Rust + egui, FFmpeg 7.1, Windows/macOS/Linux

### Key UI/UX patterns observed

**Workspace layout (DaVinci-style)**:
- Eight pages, one window: Media, Photo, Cut, Edit, Spectra, Color, Decibel, Deliver (in Resolve's order)
- Panels on every page resized by dragging dividers (double-click resets)
- Layouts can be saved; any command's keys changeable in Keyboard Customization
- Menu entries follow written spec (Menu-Spec.md); status listed (Menu-Status.md)

**Timeline (professional)**:
- Media pool and bins; multi-track timeline
- Linked picture and sound; blade, trim, ripple, roll, slip, slide
- Dynamic Trim; compound clips; multicam; speed changes and ramps
- Keyframes; transitions; titles
- Paste Mix to Current Track; undo/redo

**Playback**:
- Viewer's picture assembled on dedicated thread
- Scrubbing long-GOP camera video is fast
- Optimised Media: small copies of heavy footage for smooth playback

**Hardware acceleration**:
- Decoding on GPU (D3D11 Windows, VideoToolbox macOS, VA-API/CUDA Linux), CPU fallback
- Switch in System Preferences
- Export on NVENC, Intel Quick Sync, AMD AMF, VideoToolbox, VA-API

**Color**:
- Serial, parallel, layer nodes; lift/gamma/gain/offset wheels
- Custom curves (Y, R, G, B, intensity, soft clip); qualifier; power windows; LUTs
- Gallery stills; parade, waveform, vectorscope, histogram

**Audio (Decibel page)**:
- Per-track EQ and compressor; meters; loudness (BS.1770)
- Recording from microphone; voice-over; Bounce Mix to Track; Bounce Selected Tracks
- Audio scrubbing

**Effects**:
- 134 effects in 12 groups; whole effect stack saved as preset
- Transitions: dissolves, 50 wipes, irises, shapes, 12 motion transitions, 29 more
- Generators: 21 formula-made pictures (gradients, bars, noise, grid, countdown, timecode)
- Subtitles from speech (Whisper local, 6 models Tiny→Small, 151MB→967MB)
- Keyframes: 34 curves (ease, back, elastic, bounce); 12 one-click effect Looks
- Mark > Add Markers on Beats

**Layout**:
- New project asks platform (YouTube, Instagram, Facebook, TikTok), template (video, short, reel, story, post), quality (4K→720p)
- File > Choose Video Layout changes later

**Interoperability**:
- Opens DaVinci Resolve .drp, .drt, .drb, XML; exports FCP7/Premiere XML, AAF, OpenTimelineIO, EDL
- Damaged project refused with newest autosave for recovery
- No panics (no unwrap/expect/panic!); every change is a command

**Crate layout** (architecture reference):
```
crates/picasso-core   project model, edits as commands, undo history, project files
crates/picasso-color  grading maths, scopes
crates/picasso-decode FFmpeg: probe, frames, audio, waveforms
crates/picasso-audio  mix, background decoding, sound card output
crates/picasso-media  media facts, .picasso project file (SQLite)
crates/picasso-export rendering through FFmpeg
crates/picasso-render compositor that makes a frame
crates/picasso-drp    reads DaVinci Resolve files
crates/picasso-ui     interface: pages, timeline, wheels, scopes, menus, icons
apps/studio           desktop program (+ WASM entry)
apps/bridge           picasso-bridge, Resolve files CLI
```

### Adopt
- Eight-page workspace structure (adapted to our needs)
- Draggable panel dividers with double-click reset
- Saveable layouts; customizable keyboard shortcuts
- Optimised Media (proxy copies for smooth playback)
- GPU decode with CPU fallback
- Command-based project model (every change is a command) — aligns with our undo/redo
- No panics; every change is a command

### Reject
- GPL-3.0 licence (cannot copy code)
- Rust/egui stack (we use Electron + React)
- Eight pages exactly as-is (our product is simpler for MVP)

---

## Reference C — OpenCut classic (opencut-app/opencut-classic)

**Licence**: MIT (code usable)

**Tech**: React, TypeScript, Electron (classic); rewrite uses Rust core + web/desktop/mobile

### Key patterns
- Accessible editing workflows; simple timeline interactions
- Media import; browser-based editing (classic)
- AI-agent integration direction; MCP server (rewrite)
- Plugin-first architecture (rewrite)
- Editor API + scripting tab (rewrite)

### Adopt
- MIT licence allows code reference
- Plugin-first architecture for extensibility
- MCP server concept for AI agents

### Reject
- Rewrite is incomplete ("being rewritten from ground up")
- Classic version may not match our architecture

---

## Reference D — Clypra (devbyteai/clypra)

**Status**: README 404 — repository may not exist at expected path or may be renamed/archived. Could not inspect.

---

## Reference E — Weave (thiagoalbrecht/weave)

**Not yet inspected**. Repository located but not fetched. TODO: inspect for multi-track timeline, composition representation, timeline-to-preview sync.

---

## Reference F — Sequence Studio (paulherter/sequence-studio)

**Not yet inspected**. GPL-3.0 (reference only). TODO: inspect for source/program monitors, dockable panels, timeline conventions.

---

## CapCut reference (product study, not code)

**Accessibility principles**:
- Easy project creation with format presets (YouTube, TikTok/Reels/Shorts, square, 4K, cinema)
- Guided tour for newcomers
- Simple mode hiding pro tools
- Ready-made templates with numbered slots
- Auto-montage to beat
- Curve speed ramps (montage, hero, bullet, jump cut, flash in/out)
- Camera moves (zoom, pan, handheld, pulse, tilt)
- Clear visual feedback; low-friction workflows

## DaVinci Resolve reference (product study, not code)

**Professional depth principles**:
- Media management with bins and pools
- Source and program viewers (dual-viewer workflow)
- Timeline precision: ripple, roll, slip, slide, blade, razor
- Track organisation: hide, mute, solo, lock, reorder, resize
- Inspector and effect controls
- Professional keyboard shortcuts; customizable keys
- Colour grading workspace: nodes, wheels, curves, scopes
- Audio: per-track EQ, compressor, meters, loudness, mixing
- Workspace layouts and panel resizing
- Export settings and render queue

---

## Product/agent UX references (not video editors)

### Reference G — Open WebUI (open-webui/open-webui)

**Licence**: MIT (reference and, where useful, code reference permitted). **Type**: open-source web UI for LLMs with OpenAI-compatible/Ollama backends.

**Key UI/UX patterns observed**:
- Conversation-first layout: persistent sidebar plus a central chat column; model/backend selection is explicit but secondary to the conversation.
- Context is attachable and visible: files, knowledge bases, tools, and instructions appear as explicit chips/indicators rather than implicit state.
- Streaming, empty, and error states are first-class: prompt suggestions, streaming cursors, and inline recovery paths.
- Attachments and RAG citations make provenance visible; markdown/code rendering is handled in-chat.
- Mobile/PWA and voice input are supported as first-class surfaces.

**Adopt**: conversation-first layout, explicit context chips, streaming/empty states, attachments with provenance, and a composer that stays anchored to the workspace.
**Reject**: model-centric complexity (model selection, backend routing) is not our editing workflow; our context is project/clip/media, not model choice. Do not copy its backend or branding.

### Reference H — Cursor (cursor.com)

**Licence**: proprietary product (study only; no code copying). **Type**: AI-centric code editor with Composer/agent modes.

**Key UI/UX patterns observed**:
- Persistent AI sidebar beside the workspace; the agent operates on the same files/context the user sees.
- Context attachments (@files, @folder, @git, web) make scope explicit and are shown as chips.
- Inline diffs with apply/reject are the review surface; agent actions are checkpointed/undoable.
- Plan/agent modes separate deliberation from execution; the user stays in control of consequential changes.
- The sidebar persists across sessions and can be collapsed without losing context.

**Adopt**: context chips, diff/proposal review as the approval surface, apply/reject actions, checkpoint/undo alignment with the editor, and a collapsible persistent sidebar.
**Reject**: codebase-specific tooling (LSP/terminal integrations) is out of scope for a video editor; do not copy proprietary UI, branding, or agent internals.

### Reference C update — OpenCut current observations

- **OpenCut classic**: MIT, React/TypeScript/Electron; accessible editing, media import, plugin API, and an explicit AI-agent direction.
- **OpenCut rewrite**: MIT, Rust core plus web/desktop/mobile targets; plugin-first architecture, an MCP server for AI agents, and an editor API/scripting surface. The rewrite is described as being rebuilt from the ground up, so treat it as a direction reference rather than a stable implementation.
- **Adopt**: MCP/plugin-first agent integration, editor API/scripting, web-based low-friction editing, and the MIT licence for code reference.
- **Reject**: rewrite instability and any not-yet-implemented feature being treated as shipped.

---

## GUI automation / screenshot capture

- **Tool**: Playwright Test 1.65.2 with Electron 45.6.1, already present in `apps/desktop` devDependencies (Apache-2.0 / MIT, no licence cost). No new dependency was added.
- **Existing capture**: `apps/desktop/playwright.config.ts` uses failure-only screenshots and retained traces; there are no committed visual baselines, pixel-diff thresholds, or screenshot gallery. `docs/ui/visual-regression/` is an empty target directory.
- **Result**: Playwright's Electron launcher passes `--remote-debugging-port=0`, which this Electron 45.6.1 build rejects (`bad option`), and manual fixed-port/space-separated forms are rejected too. Without a CDP endpoint, `connectOverCDP` cannot attach. No screenshot was captured. Exact commands, errors, and remediation are in `docs/ui/GUI_AUTOMATION.md`.
- **Note**: the Docker engine is also unavailable (`docker ps` HTTP 500), so cloud/API-backed e2e is separately blocked. The local-mode screenshot path needs no API services and is ready to run once CDP works.

---

## Proposed application to AI Creative Platform

| Area | From Kadro | From Picasso Suite | From CapCut | From DaVinci | Our adaptation |
|---|---|---|---|---|---|
| Workspace | Simple/pro mode toggle | 8-page layout, draggable dividers | Guided onboarding | Dual viewers | Media Pool + Viewers + Inspector + Timeline, resizable, saveable layouts |
| Media import | Drag-drop, proxies, online library | Media pool, bins | Format presets | Media management | Drag-drop import, proxy generation, asset library |
| Timeline | Multi-track, ripple/roll/slip/slide, snapping | Multi-track, blade, trim, ripple | Curve speed, auto-montage | Precision editing, linked A/V | Multi-track timeline, linked A/V, trimming, snapping, undo/redo |
| Preview | `<video>` frames, same engine as export | Dedicated thread, optimised media | Continuous playback | Source/program viewers | HTML5 `<video>` preview, proxy support, scrubbing |
| Color | Lift/gamma/gain, curves, HSL, LUT | Nodes, wheels, curves, scopes | Film-look filters | Grading workspace | Inspector color controls (brightness/contrast/saturation) |
| Audio | Volume keyframes, EQ, compressor, ducking | Per-track EQ, compressor, meters, loudness | Music ducking | Audio mixing | Inspector gain, track-level audio |
| Export | H.264/H.265, presets, hardware encode | H.264/H.265/AV1, render queue | Ready-made presets | Export settings, render queue | MP4 H.264, FFmpeg pipeline, progress UI |
| AI | Local Whisper subtitles, MODNet bg removal | Local Whisper subtitles | — | — | Agent panel, context-aware editing (future) |
| Keyboard | Any command bindable | Customizable keys | Shortcuts | Professional shortcuts | Space play, arrows step, Ctrl+Z/Y undo/redo, Delete remove |
| Themes | 5 themes, accent colour, scale, radius | — | — | — | Dark theme, original brand identity |
| Architecture | core/engine/store/components split | Command-based model, no panics | — | Every change is a command | TypeScript domain, FFmpeg adapter, JSON persistence |

## Licence compliance summary

- **Kadro**: MIT + Commons Clause — patterns only, no code copying
- **Picasso Suite**: GPL-3.0 — patterns only, no code copying
- **OpenCut classic**: MIT — code reference permitted
- **Clypra**: MIT — not inspected (repo unavailable)
- **Weave**: MIT (but FFmpeg.wasm GPL) — not yet inspected
- **Sequence Studio**: GPL-3.0 — patterns only, no code copying

---

## Next steps

1. Inspect Weave multi-track timeline implementation
2. Inspect Sequence Studio dockable panels and source/program monitors
3. Create DESIGN_SYSTEM.md with colour tokens, typography, spacing
4. Create WORKSPACE_SPECIFICATION.md with panel layout
5. Create INTERACTION_SPECIFICATION.md with control behaviour
6. Implement inspector panel (in progress)
7. Implement agent panel + voice input (planned)
