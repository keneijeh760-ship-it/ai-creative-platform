# M11 — Color and Fairlight Workspaces Specification

**Status:** Specification (implementation not yet authorized)
**Decision basis:** D38, D62, D55 (APPROVED/VALIDATE)
**Dependencies:** M10 (workspaces), M7 (native engine), M8 (timeline)

## 1. Color Workspace

### 1.1 Purpose
Professional color grading and correction within the creative editor.

### 1.2 Features
- **Color wheels:** Lift/Gamma/Gain (shadows/midtones/highlights)
- **Curves:** RGB, luminance, hue-vs-sat, hue-vs-hue, lum-vs-sat
- **LUT application:** 1D/3D LUT loading and application
- **Scopes:** Waveform, vectorscope, histogram, parade
- **Primary correction:** Exposure, contrast, saturation, temperature, tint
- **Secondary correction:** Qualifier (HSL keying), power windows
- **Tracking:** Basic window tracking

### 1.3 Technical approach
- **Color processing:** Rust engine (D04) or FFmpeg filter chains
- **Scope rendering:** Canvas 2D or WebGL
- **LUT format:** .cube, .3dl, .lut
- **Non-destructive:** Color adjustments stored as ClipEffects.color (existing contract)
- **Preview:** Real-time preview via proxy or master (D54)

### 1.4 Existing contracts
- `ClipColorEffects` in `timeline.ts`: brightness, contrast, saturation
- `ApplyPrimitive` command: color primitive with brightness/contrast/saturation params
- `SetClipEffects` command: effects nullable

### 1.5 Extension requirements
- Extend `ClipColorEffects` with: temperature, tint, lift/gamma/gain, curves, LUT reference
- Add color scope data to MediaIndex or separate scope cache
- Add color workspace state to project (color grades per clip)

### 1.6 Library investigation
| Library | Purpose | Compatibility | License |
|---|---|---|---|
| FFmpeg (libavfilter) | Color filters (eq, colorbalance, curves, lut3d) | High — already integrated | LGPL/GPL (D30) |
| WebGL | Scope rendering, real-time preview | High — browser-based | N/A |
| OpenColorIO | Professional color management | Medium — C++ library | BSD |
| Three.js | 3D LUT visualization | Medium | MIT |

### 1.7 Tests
- Color adjustment application and revert
- LUT loading and application
- Scope rendering accuracy
- Non-destructive round-trip (adjust → export → verify)
- Performance: real-time preview at 1080p

## 2. Fairlight Workspace

### 2.1 Purpose
Professional audio mixing, editing, and mastering.

### 2.2 Features
- **Mixer:** Channel strips, bus routing, sends/returns
- **EQ:** Parametric EQ (4-8 bands), graphic EQ
- **Dynamics:** Compressor, limiter, gate, expander
- **Meters:** Peak, RMS, LUFS, true peak
- **Automation:** Volume, pan, mute automation lanes
- **Audio editing:** Fade in/out, crossfade, clip gain
- **Noise reduction:** Basic noise gate, de-essing

### 2.3 Technical approach
- **Audio processing:** Web Audio API for preview, FFmpeg for export
- **Metering:** Web Audio AnalyserNode for real-time, FFmpeg for offline
- **Non-destructive:** Audio effects stored as ClipEffects.audio (existing contract)
- **Linked A/V:** Fairlight operates on linked audio clips (D35)

### 2.4 Existing contracts
- `ClipAudioEffects` in `timeline.ts`: duckUnderBrollDb, gainDb
- `SetClipEffects` command
- `TrackView`: muted, locked flags
- `LocalLinkGroup`: linked clip groups

### 2.5 Extension requirements
- Extend `ClipAudioEffects` with: EQ bands, compressor params, gate params, pan, automation
- Add audio bus/mixer model to CompositionView or separate audio graph
- Add Fairlight workspace state (mixer layout, bus routing)

### 2.6 Library investigation
| Library | Purpose | Compatibility | License |
|---|---|---|---|
| Web Audio API | Real-time audio processing, metering | High — browser-native | N/A |
| FFmpeg (libavfilter) | Audio filters (equalizer, compressor, loudnorm) | High — already integrated | LGPL/GPL (D30) |
| Tone.js | Audio effects, synthesis | Medium | MIT |
| wavesurfer.js | Waveform display, region selection | High | BSD-3 |

### 2.7 Tests
- Gain/EQ/dynamics application
- Meter accuracy (LUFS, true peak)
- Automation lane editing
- Linked A/V sync preservation
- Export with audio processing

## 3. Integration points
- Color and Fairlight both consume M8 timeline model
- Both use proxy/master media (D54)
- Both store adjustments non-destructively in ClipEffects
- Both feed into Deliver workspace for final export
- Both use M7 native engine for preview rendering

## 4. Open decisions
- Color grading algorithm details (not specified)
- Fairlight audio processing library selection
- Whether color/Fairlight adjustments are part of the command catalogue or workspace-local
- Performance targets for real-time color preview (D07/D33)
- Scope rendering approach (Canvas 2D vs WebGL)
