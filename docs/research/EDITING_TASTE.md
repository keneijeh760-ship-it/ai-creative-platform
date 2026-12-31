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
