# Research: Zero-upload media + multimodal edit agent

**Status:** Active research (8 Dec 2026)  
**Related:** ADR-026 (Proposed), ADR-005 (S3 uploads), ADR-025 (editor-first), Word PRD §12 hybrid local/cloud  
**Goal:** Decide how we stop being a thin model wrapper and how desktop/mobile edit without shipping raw masters to the cloud.

---

## 1. Problem

Customers will mostly talk to the AI, not drag clips. Quality still depends on:

1. A **local engine** that executes high-level edit primitives deterministically.
2. An **agent loop** that can index cheaply, then **look** at frames when needed (Cursor-style inspect → edit).
3. **Not** uploading multi‑GB camera rolls by default (UX + cost + privacy), especially on mobile.

The current build has the control plane (graph, commands, Agent tab, mock proposals) but assumes **upload → object storage** for assets and gives the edit agent **text only**.

---

## 2. What exists today (repo facts)

| Layer | Today |
|---|---|
| Asset bytes | Presigned PUT → S3-compatible bucket (`Asset.bucket` / `objectKey`); quota counts originals |
| Timeline | `Composition` / `Track` / `Clip` with rational time; stills-friendly |
| Edit commands | `AddClip`, `TrimClip`, `MoveClip`, `SplitClip`, `RemoveClip`, `ReorderClips` |
| Agent | `ProposeTimelineEdits` → mock proposal of those actions → `ApplyEditProposal` |
| Agent UI | Persistent Chat / Tools / History + mic (Web Speech) |
| Preview / export | Playhead preview; `ExportComposition` stills ZIP / interchange stubs — **no FFmpeg NLE compile** |
| Mobile | Deferred in Word PRD |
| Vision / STT / beat / face | Not present |

---

## 3. Target architecture (research conclusion)

### 3.1 Asset locality (three modes)

| Mode | Bytes on device | Bytes in cloud | When |
|---|---|---|---|
| `LOCAL_ONLY` | Masters + proxies | Graph metadata + optional indexes | Default for imported camera footage |
| `INDEXED_CLOUD` | Masters | Thumbnails, transcripts, scene logs, inspected JPEG packs | Agent / sync / resume |
| `CLOUD_MASTER` | Optional cache | Full media | Generated assets, shared org projects, cloud render |

**Default product rule:** imported video stays `LOCAL_ONLY` until the user (or a billable cloud-render job) opts into upload. Generated images/video from providers remain `CLOUD_MASTER` (they already live with us).

### 3.2 Two-stage multimodal agent (Cursor analogue)

```
User: "Make this feel like [ref], tighten pacing, punch in on the money lines"
        │
        ▼
 Stage 1 — Global map (cheap, mostly local)
   ffprobe / MediaInfo, Whisper word timestamps, silence, beats,
   0.5–1 fps 360p thumbnails → cheap vision indexer → scene log JSON
        │
        ▼
 Director model (Opus-class) reads map + brief + timeline summary
        │
        ├── tool: inspect_clip_frames(clipId, t0, t1, fps)
        ├── tool: inspect_reference_frames(...)
        ├── tool: preview_timeline_segment(t0, t1)   // after a draft patch
        └── tool: propose_timeline_patch(actions[])  // high-level DSL
        │
        ▼
 User reviews inspectable proposal → Apply* via command bus
        │
        ▼
 Local engine compiles timeline → scrub / export (no cloud GPU for basic edit)
```

Flat “video → one text paragraph” is **not** enough for lighting, emotion, or reference matching. Stage 1 is orientation; Stage 2 is eyes.

### 3.3 Why a strong local engine saves AI money (and quality)

| Weak wrapper | Powerful engine |
|---|---|
| Model emits frame-by-frame coords / caption timing | Model calls `set_captions({ preset: "hormozi_pop", … })` |
| Model regenerates whole video for “fix 0:45” | Model patches one segment; engine recompiles locally |
| Model guesses silence and beats from tokens | Engine strips silence / snaps to beat grid first |
| Huge output tokens | Tiny tool calls + deterministic primitives |

Moat = **DSL + local primitives + graph**, not “access to Opus.”

---

## 4. Command / primitive gap map

### 4.1 Existing timeline actions (`packages/contracts/src/timeline.ts`)

| Action | Pro editing need | Gap |
|---|---|---|
| `AddClip` | Place media on track | OK foundation |
| `TrimClip` / `MoveClip` / `SplitClip` / `RemoveClip` / `ReorderClips` | Rough cut | OK foundation |
| — | Separate **audio** in/out (J-cut / L-cut) | Missing (`audioOffset` / linked A-V) |
| — | Transitions (cut, dissolve, whip) | Missing |
| — | Speed / speed-ramp / reverse | Missing |
| — | Transform (scale, position, ease) / punch-in | Missing |
| — | Caption / kinetic text layers | Missing |
| — | Audio ducking / gain / EQ markers | Missing |
| — | Color match / LUT / lift-gamma-gain | Missing |
| — | Apply named **primitive** (`apply_pacing_template`, `auto_reframe`) | Missing |

### 4.2 Proposed agent tools (contracts to design; not implemented)

| Tool | Role | Payload sketch |
|---|---|---|
| `index_local_media` | Build/refresh map for assets | `{ assetIds?, force? }` → MediaIndex artifact |
| `get_project_map` | Give director the cheap global view | projectId → transcripts, beats, scene logs, timeline summary |
| `inspect_clip_frames` | Multimodal eyes | `{ assetId, start, end, fps, maxFrames }` → JPEG pack + metadata |
| `inspect_reference` | Style transfer from URL/file | same as frames + cut-rate curve |
| `propose_timeline_patch` | Surgical edit (extends today’s proposal) | `EditProposalPayload` v2 with richer actions |
| `preview_timeline_segment` | Self-critique | `{ start, end }` → frames or local preview handle |
| `apply_primitive` | High-level engine op | `{ name, params }` executed locally, recorded as ops |

### 4.3 Media index artifact (new; local-first)

Suggested shape (JSON, versioned):

- per asset: duration, fps, codec, loudness, silence ranges, word timestamps, beat onsets, scene boundaries  
- per sampled frame: time, path/hash, cheap labels (shot type, lighting note, faces present)  
- optional embeddings for retrieval (local or cloud)

Stored: on device by default; optional encrypted sync of **index only** under `INDEXED_CLOUD`.

---

## 5. Desktop vs mobile

| Concern | Desktop (near-term) | Mobile (later, same contracts) |
|---|---|---|
| Decode / cut / export | FFmpeg + OS HW encoders (VideoToolbox / NVENC) | AVFoundation + Metal / Media3 Transformer |
| STT | whisper.cpp or cloud STT on audio-only | On-device Speech / whisper.cpp / ML Kit |
| Vision bulk index | Local thumbs + cheap cloud VLM | Same; stricter bandwidth budgets |
| UI | Electron + existing Agent tab | Native shell; same Project Graph + commands |
| Bundle size | FFmpeg OK if packaged carefully | Prefer HW pipelines; avoid retired ffmpeg-kit monolith |

Mobile **can** match zero-upload; it should **reuse** the graph, DSL, and agent tools — not invent a second product model.

---

## 6. Risks and open questions

1. **Authority:** Local indexes and patches must still commit through the command bus (lease, revision, audit). Desktop never becomes a shadow backend.  
2. **ADR-005 tension:** Quota/storage rules assume uploaded masters. Locality modes need billing/product clarity.  
3. **Model choice:** Director (Opus-class) vs indexer (cheap VLM) vs STT — costs and providers undecided (ties ADR-024).  
4. **Offline:** Word PRD is online-for-platform-ops; local edit preview can work offline, but agent tool calls need network unless we add deferred queues.  
5. **Learning curve:** Team needs FFmpeg / timeline / agent-loop literacy (see spike plan + learning roadmap in chat history).

---

## 7. Decision ask (product owner)

1. Accept **ADR-026** as the media/agent direction (Proposed → Accepted)?  
2. Keep **generated** media cloud-first, **imported** media local-first?  
3. Prioritize desktop local-index spike **before** more interchange / storyboard polish?  
4. Mobile research only after one successful desktop loop?

Recommendation: **Yes / Yes / Yes / Yes.**
