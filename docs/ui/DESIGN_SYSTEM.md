# Design system

Version 2, 25 December 2026. The source of truth is the code: tokens in `packages/ui/src/styles.css`, local editor styles in `packages/ui/src/editor.css`, icons in `packages/ui/src/components/icons.tsx`. Update this page when a rule changes, not when a value does.

## Direction

A desktop editing tool. The picture is the brightest thing on screen, so the interface is neutral grey and stays quiet. It follows editing conventions people already know (media, monitor, inspector, timeline) without copying another product's branding.

## Colour

| Token | Use |
|---|---|
| `--s0` to `--s3`, `--hover` | Neutral surfaces, from the gaps between panels up to controls |
| `--line`, `--line-strong` | Panel edges and control outlines |
| `--text`, `--text-muted`, `--text-dim` | Three text levels, each at least 4.5:1 on the panels it is used on |
| `--accent`, `--accent-strong`, `--accent-ink` | Selection, playhead, active tool and the primary action. Nothing else |
| `--track-video`, `--track-audio`, `--track-image` | Clip colour by kind of media |
| `--warning`, `--danger`, `--success` | State, always with text or an icon beside it |

No gradients on surfaces. The ones left are functional: the cloud colour wheels, scopes and slider tracks.

## Type and spacing

- Segoe UI Variable, then the system font. No web fonts, so nothing loads late or offline.
- 12px in the editor, 13px elsewhere, 11px for secondary labels, 20px for page titles. Sentence case.
- Timecode uses `.ed-timecode` (tabular figures), so digits do not shift during playback.
- 4px grid. Controls are 28px high, panel headers 40px, the top bar 44px. Radius is 4px, or 6px for dialogs.

## Icons

One stroked set on a 16px grid, drawn for this app. Icon-only buttons need an accessible name, and get a tooltip that also shows the shortcut.

## Editor layout

- The page never scrolls. Media, monitor and inspector sit above the timeline; the assistant is a full-height column on the right.
- Panels resize by dragging, or with the arrow keys when the divider has focus. Limits and defaults are in `editor/layout.tsx`.
- Stored sizes are preferences. What is drawn is clamped to the window, so a layout saved on a large display still opens in a small one. Defaults are not stored until the user changes something.
- The assistant opens by default from 1240px wide.
- Checked at 1440x900 and 1024x680.

## Interaction

- The playhead lives outside React state (`PlaybackClock`). Only components that show the time subscribe to it.
- A drag previews locally and writes once on release, so one gesture is one undo step.
- Keys that repeat all day (play, step, split, undo) do not animate.
- A clicked button does not take the Space key away from playback. A button reached with Tab does.
- Every assistant change is listed before it is applied, and can be undone from the same message.
- The assistant panel always says which planner is in use and whether anything leaves the computer.

## Motion

Only `transform` and `opacity`, 120 to 200ms, ease-out, for menus, dialogs and button presses. The reduced-motion setting switches it off.

## Accessibility

Target: WCAG 2.2 AA. `styles.test.ts` checks text contrast, neutral surfaces, undefined tokens, the reduced-motion rule and that the editor has no layout transitions. Focus is always visible. Clip moves and trims have keyboard equivalents, listed under Keyboard shortcuts (`?`). No screen reader pass has been done yet.

## Copy

Sentence case, plain words, no exclamation marks. Errors say what happened and what to do next. Buttons name the action: "Export", "Locate file", "Undo this edit".
