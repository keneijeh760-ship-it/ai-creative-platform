# Edit study: [short name of the style]

<!--
Copy this file to `docs/research/edit-studies/<short-name>.md`, one file for each video.
Make the measurements with `scripts/edit-study/study.mjs`. Its first lines explain how.

- Copy techniques only. No footage, frames, sound, music, logos or full scripts from the video go in this repository.
- Sounds are measured, not heard. Everything about a sound is a guess from the waveform, the spectrogram and the timing until the owner has listened and confirmed it.
- The script's cuts and transitions are hints. Look at the sheets before writing one down.
- Mark every finding: SEEN (visible in the frames), MEASURED (from the script), GUESSED, or OWNER (the owner confirmed it).
- "ClipAide can do it" must be checked in the code on the day of the study, because features change. Start with `packages/media-local/src/visual-effects.ts`, `frame-layout.ts`, `sound-effects.ts` and `packages/contracts/src/timeline.ts`.
-->

| | |
| --- | --- |
| Link | |
| Studied on | |
| Fetched, or a file from the owner | |
| Size, frame rate, length | |
| Shots | number, and shortest, middle and longest length |
| Sound named on the post | |
| ClipAide version checked | commit, and whether there were unsaved changes |

## The style in short

Two or three sentences: what makes this edit look the way it does, and for what kind of video it works.

**The three things that matter most to the look:**

1.
2.
3.

**Can ClipAide make it today?** Yes / Mostly / Only roughly / No, and why in one sentence.

## Timed breakdown

### Shots, cuts and transitions

| Time | What is on screen (short) | How it changes to the next shot | Length of the change | On a beat or a sound? | Basis |
| --- | --- | --- | --- | --- | --- |
| 0.00-0.00 | | hard cut / jump cut / punch-in / dissolve / whip / ... | | | SEEN |

Changes on a sound: __ of __ (by chance it would be about __). On the beat: __ of __ (by chance about __).

### Zooms and movement

Say whether it was added in the edit or made by the camera. A clue for the edit: captions stay still while the picture grows, or the movement is perfectly even.

| Time | Movement | From and to | Even, or slow at the ends | Basis |
| --- | --- | --- | --- | --- |

### Text and captions

| Time | Role (hook, caption, label) | Font, or nearest ClipAide font | Size and place | Color, outline, box, shadow | How it comes in, highlights and leaves | Basis |
| --- | --- | --- | --- | --- | --- | --- |

Words on screen at a time: __. Lines: __. Capitals: __. Emoji or stickers: __.

### Color, filters and picture effects

| Time | Filter or effect | Nearest in ClipAide | Basis |
| --- | --- | --- | --- |

### Layers

Pictures on top, split screens, rounded corners, frames, blurred backgrounds, cut-out people, green screen.

| Time | Layer | Size and place | Basis |
| --- | --- | --- | --- |

### Speed

Slow motion, fast parts, speed curves, freeze frames, reverse. Clues: movement that looks too slow or fast, frames that repeat in a pattern, a still picture.

| Time | Speed | Clue | Basis |
| --- | --- | --- | --- |

### Sound

Inferred from the waveform, the spectrogram and the timing. Nobody has listened unless the last column says OWNER.

| Time | What the measurement shows | Probable sound | Nearest ClipAide sound | Basis |
| --- | --- | --- | --- | --- |

Music: tempo about __ (could be half or double). Voice: __. Music gets quieter under the voice: __.

**For the owner to confirm by listening:** list times and one question for each.

## Recipe in ClipAide today

Uses only what is built, with our own or licensed footage and sound. Give the exact names and values that the app shows.

1. Frame: Vertical (9:16).
2. Clips and cuts:
3. Transitions:
4. Zoom and movement: a movement lasts the whole clip, so split the clip where it must start and stop.
5. Text and captions:
6. Filter and effects:
7. Sounds and music:

**What will still look different:**

## What ClipAide lacks

Matters: **High** (the style is lost without it), **Medium** (noticeable), **Low** (a detail).
Difficulty is a rough guess: **Easy** (new numbers in parts we have), **Medium** (a new drawing step in the preview, the browser export and the FFmpeg export), **Hard** (a new part of the project format or timeline, or a model on the computer).

| Missing feature | Where in the video | Matters | Difficulty | What to do until then | Already in EDITING_FEATURES.md or CAPCUT_LIBRARY.md? |
| --- | --- | --- | --- | --- | --- |

## How sure this is

- **Seen in the frames:**
- **Measured:**
- **Guessed:**
- **Could not tell:**

## Test in ClipAide

Fill in after making the edit with the recipe.

| Step | Worked? | Note |
| --- | --- | --- |
