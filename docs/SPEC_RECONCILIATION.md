# Spec reconciliation — Word docs vs repo (4 Dec 2026)

## Method

1. Copied the three locked Downloads `.docx` files to a temp directory (Word had them open).
2. Re-ran the same `docx2md` converter used at M0 against those copies.
3. Compared SHA-256 of the fresh markdown to [`docs/specs/`](specs/).

| Source Word file | Repo markdown | Result |
|---|---|---|
| `AI_Creative_Platform_PRD.docx` | [`docs/specs/PRD.md`](specs/PRD.md) | **Identical** |
| `AI_Creative_Platform_System_Architecture.docx` | [`docs/specs/SYSTEM_ARCHITECTURE_SPEC.md`](specs/SYSTEM_ARCHITECTURE_SPEC.md) | **Identical** |
| `AI_Creative_Platform_Implementation_Roadmap.docx` | [`docs/specs/IMPLEMENTATION_ROADMAP.md`](specs/IMPLEMENTATION_ROADMAP.md) | **Identical** |

Conclusion: the conversion is faithful. The product mismatch is **not** a bad extract. It is **implementation prioritisation** that stopped short of what the Word docs call the alpha vertical slice and the Creative Editor.

## What the Word docs actually require (product shape)

From the PRD:

- Positioning: **CapCut** (approachable media), **Photoshop** (precision / non-destructive), **Cursor** (inspectable AI the user steers).
- Four workspaces: Home / Projects, **AI Studio**, **Creative Editor**, Production Workspace.
- Creative Editor initial scope: preview, asset library, basic timeline, properties, layers/tracks, AI actions, history; then multitrack/effects later.
- Human-directed AI: proposals are inspectable; same project state for chat, visual workspace and contextual AI actions.
- Alpha / foundational scope includes **basic editing** and **export**, not generation alone.

From the System Architecture:

- Desktop is a **desktop-native professional experience**, not a thin form wizard.
- Command bus includes illustrative edit commands (`TrimClip`, `MoveClip`, …).
- Project Graph is source of truth; **timeline is a projection**.
- Uploads via short-lived signed PUT; media workers for proxies/render/export.
- Rational timing for the canonical timeline.

From the Implementation Roadmap:

- Phase 1 already expects Project Graph with **initial timeline/composition** and **upload intents**.
- Phase 4 is the full desktop editor and media pipeline.
- **Definition of ready for private alpha** (section 12): create project → brief → review directions → **approve storyboard** → generate/evaluate shots → **make basic edits** → **export**.
- Recommended immediate sequence (section 15): vertical slice through project → brief → storyboard → generation → evaluation → **basic edit → export**.

## What M0–M6 actually shipped

| Word expectation | Shipped | Gap |
|---|---|---|
| CapCut/Cursor-like Creative Editor as primary project UX | Stacked AI Studio panels (Brief → Directions → Generate → Gallery) | Editor chrome missing |
| Upload intents + media bin | Generated assets only | Uploads missing |
| Composition / timeline / TrimClip etc. | No composition tables or edit commands | Graph incomplete vs Phase 1/4 |
| Basic edit + export in alpha slice | Journey ends at inspect/download/delete | Alpha definition unmet |
| Storyboard approval | Direction approval only | Storyboard deferred |
| Media workers / preview pipeline | None | Phase 4 unfinished |
| CapCut/Adobe as host apps | N/A | Docs never require plugin host; they require CapCut-like UX + import/export fidelity later |

## Root cause

The local [`IMPLEMENTATION_PLAN.md`](IMPLEMENTATION_PLAN.md) deliberately cut a **narrower** first journey (stop at gallery) than the Word roadmap’s alpha slice (through **basic edit + export**). That was useful for proving auth, command bus, Temporal and generation — but it produced a product that looks like a generation form, not “Cursor for CapCut/Adobe”.

## Owner surface pivot (20 Dec 2026)

Word PRD still positions the product as CapCut + Photoshop + Cursor. After M7 shipped CapCut-like chrome, the owner switched the Creative Editor to a **Resolve-like desktop NLE** (ADR-027): Media / Edit / Deliver pages, dual viewers, timeline, inspector, Deliver, docked Cursor-like agent. Graph, command bus and local-first media stay. Word `docs/specs/*` are left byte-identical; this note records the later owner decision.

## Locked product decisions after owner review (4 Dec 2026)

1. **Hybrid:** build the CapCut/Adobe-like editor **inside our Electron app** first; CapCut/Adobe interchange export later (not a CapCut/Premiere sidecar first).
2. **Primary surface:** Creative Editor (preview + media bin + timeline + properties + AI agent panel).
3. **AI Studio** (brief / directions / generate) remains, but as a **drawer/mode**, not the first-open experience.
4. Keep the M0–M6 foundation (auth, command bus, credits, Temporal, mock generation). Do not rewrite it.

## Reconciled critical path (next)

Align engineering with Word alpha section 12 + owner hybrid decision:

1. **M7 — Editor shell UX** — CapCut-like chrome; Studio demoted to drawer.
2. **M8 — Uploads + media bin** — Word Phase 1 asset path.
3. **M9 — Composition / Track / Clip + non-destructive edit commands** — Word Phase 1 graph + Phase 4 editing.
4. **M10 — Cursor-like edit agent** — inspectable proposed edit commands (Word Creative Director / change-management pattern).
5. **M11 — Preview + export stub** — closes Word alpha “basic edit → export”.
6. **M12 — CapCut / Premiere / FCPXML interchange** — Word import/export later; after local export works.
7. **Research / ADR-026** — Zero-upload hybrid media + multimodal inspect loop (owner direction 8 Dec 2026); see `docs/research/` and spike before assuming upload-everything.

Storyboard remains the next major gap after that loop (Word alpha mentions storyboard approval); do not pretend M7–M11 replaces storyboard.

## Spec hygiene

- [`docs/specs/*`](specs/) remain the checked-in Word content (verified identical on re-extract).
- This file records the gap analysis; do not invent product claims beyond Word + owner decisions.
- Incomplete pivot contract edits started before this reconciliation were **reverted** so the running API stays consistent until M7+ is implemented cleanly.
