# How ClipAide's assistant makes editing choices

30 December 2026. This page explains the rules in [`editing-taste.ts`](../../packages/media-local/src/editing-taste.ts): what the assistant does when a request is vague, and where each rule comes from.

## How it works

- **Short rules, always on.** They cover the opening, cuts, pace, text, effects and sound.
- **Eight recipes, read when needed:** talking to camera, vlog, voice-over, tutorial, product, montage, interview and funny. Reading only one keeps the cost of each request low.
- **The user always wins.** If someone asks for one exact change, the assistant makes only that change. The rules fill in only what was left open, and it says what it assumed.

## Where the rules come from

We read these open-source editing skills on GitHub and wrote our own rules in our own words. No code, text, sounds or pictures were copied. Stars were counted on 30 December 2026.

| Skill | Stars | Licence | What we learned from it |
|---|---|---|---|
| [browser-use/video-use](https://github.com/browser-use/video-use) | 32,911 | MIT | Cut from speech first, never inside a word, keep laughs and reactions |
| [kmilo93sd/agent-video-editor](https://github.com/kmilo93sd/agent-video-editor) | 28 | MIT | Pace for each kind of video, how long text stays, when to use sounds. It gives a source for most numbers |
| [joshcirre/editing-videos](https://github.com/joshcirre/editing-videos) | not counted | MIT | Pace follows attention, retakes, B-roll on the word that names it, music and mood |
| [social-media-skills/video-editing-skill](https://github.com/social-media-skills/video-editing-skill) | not counted | MIT | Length of pauses and when to punch in |
| [nopefallacy/vertical-video-editing-skills](https://github.com/nopefallacy/vertical-video-editing-skills) | not counted | MIT | Strong openings for vertical video, and no clockwork cutting |

Several of the most popular results, such as HyperFrames, OpenMontage and video-shotcraft, describe themselves mainly as making videos or motion graphics from code. That is a different job from editing someone's footage, so they were not studied in depth. OpenMontage and OpenChatCut are AGPL, so their code must not be copied into ClipAide.

On X, a search found mostly posts promoting tools such as ffmpeg-skill and Video Use. An [XDA article](https://www.xda-developers.com/claude-video-editing-skills-plugin/) about a creator's setup supports one of our main rules: limit how many graphics, zooms and sounds are used.

## What the owner's TikTok examples changed

We compared the first version with 38 short videos the owner chose. The evidence is in [`STYLE_RULES.md`](edit-studies/STYLE_RULES.md).

- **Faster talking videos:** something new every 1.3 to 2.5 seconds, not 2 to 4, and pictures of the subject before zooms.
- **Fewer transitions:** the vlog recipe no longer suggests dissolves, and the montage recipe no longer suggests zoom transitions.
- **A title in the first 4 seconds,** when there is a subject to name.
- **A new voice-over recipe,** because 11 of the 38 videos are a voice over short clips.
- **Even cuts are fine in a montage to music.**

One person chose these videos because they like them. They show a style, not what gets more views. The tutorial and product recipes were hardly tested by them, and nobody listened to the sound.

## How sure we are

- **Better supported:** the time needed to read text, and pictures that match the words. The skills cite subtitle guidelines and published research for these. We did not check those sources ourselves.
- **Common practice, not proven:** shot lengths, pause lengths, zoom sizes and "the first seconds decide". They come from creators and tool makers, and sources differ.
- **Our own choice:** which filters, fonts and sounds go with each recipe, filter strength, and the 7-word limit.

## Limits

- The assistant cannot see pictures or hear music. It works from speech, names and times, so it can misjudge a video with no speech.
- The rules still have to be tried on real edits.

## The default order of work, from a creator's own AI workflow (1 January 2027)

The owner chose a reel in which a creator explains how AI edits his talking videos, and asked for that method as the default. It gives the AI one small job at a time instead of "edit this".

| Step | What the reel does | What ClipAide does |
|---|---|---|
| 1. Dead space | Times for every word, the best take of each line, cuts on the edges of words | `transcribe_media`, `assemble_clips`, `first_cut` with pauses |
| 2. Captions | 2 to 3 words at a time, lower third, away from the face and the buttons | `first_cut` with captions, up to 4 short words |
| 3. B-roll | Something new every 2 to 3 s, on the key word of a line. It comes and goes with words, not with times | `add_visuals`: the model names words, and the app finds their times |
| 4. Music | Mood of the script, a library by mood, 11 dB under the voice, the drop on a chosen moment | `first_cut` with `mood` and `liftOn`. 14 LU under the voice while somebody speaks |
| 5. Review | Each note is written down for the next video | `remember`: the user's own words only, shown in the assistant, where they can be taken away |

Not taken over: pictures and screenshots from the web, because their rights are usually unknown, and animations that the AI writes as code. The cards of the app are used instead. After a visual is placed it has a fixed time, so a later cut can move the words away from it.

One weekly recap was measured shot by shot as well. It opens with about 40 pieces of 2 to 5 frames that run through the whole week in order, brings in the title halfway, ends that with a white flash at 3.6 s, and then cuts about once a second under the voice. That is now in the `voiceover` recipe.

## Looking, styling and checking (1 January 2027)

- **Looking:** `look_at_media` sends one sheet of at most 12 small pictures, after the user says yes. Never from a file in which something is covered, and never to a model on the user's computer. The pictures are not saved with the task.
- **Styling:** `add_style` adds transitions, movement, and one color look in one step. Sounds on the transitions come only when the user asks, which the owner decided after watching a test. The rest is on unless left out, because the model turned them off when it had to choose. Real transitions go only between different files. Cuts inside one file get punch-ins and flashes.
- **Checking:** before the task ends, the app measures the timeline for black bars, holes, sound without a picture, a dark ending and text that is too short to read. A new fault goes back to the model once. Faults that were there before the task are left alone.
- **Titles:** thin serif with a script under it for calm subjects, a heavy or narrow font for loud ones.
