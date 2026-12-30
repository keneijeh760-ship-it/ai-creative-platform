# Editing features: what people want, what is built, what is next

Research from 26 December 2026, recovered from the notes of that session. Status from 30 December 2026.

Limits of the research: Reddit could not be read, no independent survey ranks these features, and several reviews are by competitors. The order is a judgement.

## What the research found

- Automatic captions are the feature reviewers praise most. Word highlighting and styled captions come next.
- The loudest complaints about CapCut are about paying: free features that became paid, being stopped at export, and charges that are hard to cancel.
- CapCut's list price in the Nigerian App Store was ₦14,900 a month for Pro and ₦6,900 for Standard.

## Status

"Built" means it works in the preview, the Windows export and the browser export.

| Feature | Status |
| --- | --- |
| Caption and title fonts (8), colors, outline, box, size, position | Built |
| Word-by-word highlight and three text animations | Built. Word times are estimated from word length |
| Text on the video, with ready styles and a text lane | Built |
| Filters (26) with strength, warmth and tint | Built |
| Transitions (17) and fades of picture and sound | Built |
| Movement (8), such as slow zoom, pan and shake | Built |
| Picture effects: blur, dark edges, color split, cinema bars, blurred background | Built |
| Green and blue screen | Built |
| Picture on top: size, place, turn, opacity, mirror | Built |
| Sound effects (35) | Built |
| Opening an SRT or VTT caption file | Built |
| Closing gaps, copying effects between clips, 4:3 frames | Built |
| Speed, 0.25 to 4 times, then speed curves and reverse | Next. Trimming, splitting, linked sound, captions, the journal and the assistant must all count time differently, and the browser export needs a way to keep the pitch of a voice |
| Clean voice: less noise, even loudness | Next. The preview and the browser export need their own noise removal |
| Keyframes, masks, blend modes, stickers | Later |
| Voiceover recording, freeze frame, saving the sound of a clip | Later |
| Beat markers, whole-video templates, brand kit | Later |
| Background removal, auto reframe, text to speech | Later. Each needs a model on the computer |
| Trending music, AI video generation, stabilising | Not planned |

## Rules for adding an effect

1. An effect exists three times: preview, FFmpeg export, browser export. The numbers live once, in `packages/media-local/src/visual-effects.ts` and `frame-layout.ts`.
2. The FFmpeg we ship is the LGPL build. Do not use `eq`, `boxblur`, `hqdn3d`, `cropdetect`, `perspective`, `rubberband` or `vidstab`.
3. New saved fields are optional. An older app refuses a project that uses a field it does not know. An effect with an unknown name draws nothing and is kept.
4. Sounds are calculated by `packages/media-local/scripts/make-sounds.mjs`. Anything from outside must be CC0. Do not use CapCut, Pixabay, Mixkit, Sonniss or ZapSplat files.
5. Fonts must be under the SIL Open Font License, ship with their licence, and have ₦ and the letters of Yoruba, Igbo and Hausa.
