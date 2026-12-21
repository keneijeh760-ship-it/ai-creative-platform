# Resolve-like editor references (layout study)

Clean-room notes from public docs and the gitignored clones in `reference/`. No GPL source is copied into `@acp/ui`. Not affiliated with Blackmagic Design.

## Page order

Both Kinoklip and Picasso follow a Resolve-shaped page bar. Our first slice ships **Media, Edit, Deliver**. Cut / Fusion / Color / Fairlight appear as disabled later pages.

| Page | Kinoklip / Picasso role | Our first slice |
|---|---|---|
| Media | Browser + media pool, metadata, offline/relink | Full media pool: import local, upload, list/grid, metadata, relink, drag to timeline |
| Cut | Fast assembly, dual timelines | Deferred (disabled tab) |
| Edit | Source + program viewers, multi-track timeline, inspector | Default workspace: pool, dual viewers, tracks, inspector, docked agent |
| Fusion / Spectra | Node compositing | Deferred |
| Color | Wheels, scopes, nodes | Deferred; Inspector color grade we already have |
| Fairlight / Decibel / Audio | Mixer | Deferred |
| Deliver | Render settings + queue | Local MP4 render/export + interchange formats |

Picasso shortcut map (public Menu-Spec): Media `Shift+2`, Cut `Shift+3`, Edit `Shift+4`, Fusion `Shift+5`, Color `Shift+6`, Fairlight `Shift+7`, Deliver `Shift+8`.

## Edit page layout (observed pattern)

1. Top: page bar.
2. Upper: media pool | source viewer | program viewer | inspector.
3. Lower: multi-track timeline with ruler, playhead, V/A lanes.
4. Agent: our addition — Cursor-like dock that stays on Edit.

Panels are dense, near-black, hairline borders, square corners. Viewer chrome is letterboxed. Timeline tracks are short; clips show name, linked A/V, and trim handles.

## Shortcut ideas we adopt (mapped to our commands)

| Intent | Resolve-like key | Our binding |
|---|---|---|
| Play / pause | Space | Space (program viewer) |
| Step | Left / Right | Arrows; Shift = 1s |
| Blade / split | Ctrl+B or B | `S` split at playhead (existing) |
| Lift delete | Backspace | Delete / Backspace `RemoveClip` |
| Ripple delete | Delete / Shift+Backspace | Shift+Delete `RippleDeleteRange` |
| Undo | Ctrl+Z | Ctrl+Z `UndoOperation` on latest revision |
| Move clip | Drag | Drag clip body `MoveClip`, snap to playhead |
| Trim | Drag clip edge | Left/right handles `TrimClip` |
| J/L cut | (our M15 primitives) | `J` / `L` when a clip is selected |

J/K/L shuttle from Resolve is **not** used: `J`/`L` stay J-cut / L-cut because those primitives are already the product.

## What we do not copy

- GPL Qt/Rust/egui source, icons, fonts, or screenshots
- Blackmagic names (Fusion, Fairlight) as product labels on shipping tabs — later pages use generic names: Cut, Composite, Color, Audio
- Pixel-perfect Resolve clone
