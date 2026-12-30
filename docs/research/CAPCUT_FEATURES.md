# CapCut's features compared with ClipAide

Checked on 30 December 2026. Single effects, sounds, transitions and fonts are in [CAPCUT_LIBRARY.md](CAPCUT_LIBRARY.md).

| | Features |
| --- | --- |
| Listed | 147 |
| ClipAide has it | 44 |
| ClipAide has part of it | 22 |
| Being built now | 8 |
| Missing | 73 |

**This list is not proven complete.** CapCut publishes no full list. We read its web pages and guides, not the app itself. Names, places and prices also change by country and version.

- **Yes** means that a user can reach it in our editor's code. We read the code. We did not try each feature here. Several "Yes" features are new and still wait for the combined test.
- **Being built** means that one of today's agents is working on it, even if a button is already there.
- Evidence files are in `packages/ui/src/editor` unless a folder or package is named.

## Build next

Twelve features, chosen for how useful they are to people who make short videos.

| Wave | Group | Features | Main files |
| --- | --- | --- | --- |
| 1 | A. Cutting | 1. Copy, paste, duplicate and replace clips, delete with the gap closed, own markers. 2. Crop with handles | `Timeline.tsx`, `shortcuts.tsx`, a new crop tool, one hook in `ProgramMonitor.tsx` |
| 1 | B. Speech | 3. Edit the video through its text, with filler words found. 4. Several short clips from one long video. 5. Important caption words colored by themselves | A new transcript panel, `CaptionsPanel.tsx`, the desktop agent's tools |
| 1 | C. Recording | 6. Camera with a script to read. 7. Screen, with the camera in a corner | New files, one button in `MediaPool.tsx` |
| 2 | D. Speed | 8. Speed curves and playing backwards | `SpeedSection.tsx`, `local-speed.ts`, `compile-composition.ts`, `apps/web/src/engine` |
| 2 | E. Sound | 9. Even loudness and a clearer voice. 10. Music that gets quieter under speech | The path that noise removal uses, which makes a new sound file, so the exporters hardly change |
| 3 | F. Picture | 11. One-click correction, highlights, shadows and sharpness. 12. Hiding a face that moves | `visual-effects.ts`, `compile-composition.ts`, `ClipEffectFields.tsx`, `apps/web/src/engine` |

- D and F both change the two exporters, so they must not run at the same time.
- Wave 1 must wait until today's agents are finished: they own `ProgramMonitor.tsx` and `CaptionsPanel.tsx`.
- Music is not in the twelve because the tracks are ready and only wait for the owner's choice.
- Feature 3 and 4 start on the desktop. The browser version cannot write down speech yet.
- Before feature 3, test if Whisper keeps filler words at all. It often leaves them out.

## Build later

- **Next in line:** a frame saved as a cover, separate in and out movements, volume that changes over time, color by color, LUT files, color matching, a background color, your own font, saved looks, lining up separate sound, finding cuts, templates with places for clips.
- **Useful but large:** steadying a video, text that follows a thing, smooth slow motion.

## Needs the owner's decision

| Question | Why |
| --- | --- |
| Let users choose size, frame rate, quality and sound only at export? | High value, but AGENTS.md does not authorise an export redesign. A small choice list may be enough |
| Captions from speech in the browser? | High value. The user would download a speech model first, or we would pay for each minute |
| Translated captions? | High value abroad. Each video costs an AI request |
| AI assistant in the browser version? | It follows simple rules there. Real AI has a running cost |
| Posting straight to TikTok and others? | Every platform must approve our app first |
| Beauty and body editing? | Popular, but it changes how people look |
| A phone app? | Most short videos are made on phones. It is a new product, not a feature |

## Leave out

- **Cloud projects, team spaces and comments:** AGENTS.md does not authorise them, and they need a server.
- **AI video, AI presenters, copied voices, moving lips and songs:** high running cost, unclear rights or risk of misuse. They also move ClipAide away from editing.
- **Upscaling, eye correction, new lighting:** heavy models that would be slow on common computers.
- **Copyright check, stock library, GIPHY:** they need paid services or agreements.
- **Photo and design tools** such as logo, poster, meme and format converters: CapCut has dozens on its website. They are not video editing, so they are not counted here.

## Every gap

Sorted by value, then by work. Value and work are our judgement. Only the counts that name the studied videos come from data; for all other gaps the study gives no number.

| Gap | Now | What it gives | Value | Work | Needs or limits |
| --- | --- | --- | --- | --- | --- |
| Delete and close the gap | Partly | Faster cutting | High | Small | - |
| Copy, paste and duplicate clips | Partly | Basic habit of every editor | High | Small | - |
| Replace a clip and keep its look | No | Swap a shot without redoing effects | High | Small | - |
| Music library | No | Music without leaving the app | High | Small | CC0 tracks already collected |
| Color important words by itself | Partly | 11 of 38 videos color key words | High | Small | Simple rules, or a cheap AI request |
| Read a script while recording | No | Talking videos without learning the words | High | Small | Goes with the camera |
| Save one frame as a picture or cover | No | Cover for TikTok and YouTube | High | Small | Saving a frame does not change video export |
| Play backwards | No | Reveals, jokes, loops | High | Medium | The desktop can make a reversed copy; long clips need disk space |
| Make a voice clearer | No | Better sound from a phone microphone | High | Medium | Fixed filters can be calculated; no model needed for a first version |
| Even loudness between clips | No | No jumps in loudness | High | Medium | Can be calculated |
| Music gets quieter under speech by itself | Partly | Clear speech over music | High | Medium | Silence search already exists |
| Two languages at once, and translation | No | Reaches viewers abroad | High | Medium | Paid AI request per video, or a large local model |
| Remove filler words | No | Cleaner talking videos | High | Medium | Whisper often leaves fillers out, so it must be tested |
| Exposure, highlights, shadows, sharpness | No | Saves dark or flat phone footage | High | Medium | Must match in three engines |
| One-click correction | No | Better picture without knowing color | High | Medium | Can be calculated from the frames |
| Separate in, out and loop movements | Partly | Pictures on top that pop in and out | High | Medium | - |
| Crop with handles | Partly | Cut away edges and black bars | High | Medium | - |
| Blur or hide a face | No | Privacy: children, strangers, number plates | High | Medium | We already find faces; the user must check every frame |
| Edit by writing what you want | Partly | Quick edits for beginners | High | Medium | Browser AI has a running cost; see the AI proxy plan |
| Cut a long video into short ones | Partly | Many posts from one recording | High | Medium | Speech is written down on the desktop, then one AI request |
| Record with the camera | No | Film and edit in one place | High | Medium | Works in both our versions |
| Record the screen, with your face in a corner | No | Tutorials and app videos | High | Medium | System sound differs by computer and browser |
| Choose size, frame rate and quality up to 4K, 60 fps | No | Sharper uploads, smaller files | High | Medium | May count as export redesign: owner decides |
| Speed that changes along a curve, with ready curves | No | The slow-fast look; CapCut lists it as a 2026 trend | High | Large | Preview, sound and both exports must count time the same way |
| Captions from speech | Partly | Most praised feature of all | High | Large | A speech model in the browser is a large download |
| Edit the video by deleting words in its text | Partly | Fastest way to cut a talking video | High | Large | Needs word times, desktop first |
| Steady a shaky video | No | Phone footage in motion | High | Large | FFmpeg's vidstab is GPL, so we would write our own |
| Templates with places to drop clips in time with music | Partly | Fast videos for beginners | High | Large | We must make every template and own its music |
| Phone and tablet app | No | Where most short videos are edited | High | Large | A new product, not a feature |
| Low-resolution copies for smooth editing | Partly | Smoother editing on weak computers | Medium | Small | - |
| Several copies or saved versions of a project | Partly | Try another version safely | Medium | Small | - |
| Split every track at once | No | Faster cutting | Medium | Small | - |
| Own markers | No | Remember places | Medium | Small | - |
| Select everything after the playhead | No | Makes room for a new clip | Medium | Small | - |
| Take the sound out of a video | Partly | Reuse a sound or voice | Medium | Small | - |
| Save your own looks | No | Same style every time | Medium | Small | - |
| Color or picture as background | No | Clean frames around old videos | Medium | Small | V17 and V18 use plain black bands, which work today |
| Script writing | Partly | Help with ideas | Medium | Small | Cheap text request |
| Sound only | No | Podcasts | Medium | Small | Export change: owner decides |
| Choose project frame rate and size | No | Smooth 60 fps and 4K | Medium | Medium | Goes with export choices |
| Stock video and picture library | No | Fills missing shots | Medium | Medium | Needs a provider; licences may not allow in-app libraries |
| Find the cuts in a finished video | No | Reuses an exported video | Medium | Medium | Can be calculated, no model |
| Line up separate sound with a video | No | For people with a separate microphone | Medium | Medium | Can be calculated, no model |
| Volume that changes over time | No | Exact control of music under speech | Medium | Medium | - |
| Voice changer: deep, high, echo, robot | No | Skits and memes | Medium | Medium | Pitch without the GPL rubberband filter |
| Text animations | Partly | Text that leaves as nicely as it came | Medium | Medium | - |
| Use your own font file | No | Brand look | Medium | Medium | The user must hold the rights; the exporter must read the file safely |
| Moving stickers and GIFs | Partly | Reactions and memes | Medium | Medium | GIPHY needs an agreement |
| One effect or color over many clips | Partly | One look for the whole video | Medium | Medium | - |
| Color by color (HSL) | No | Change one color only | Medium | Medium | - |
| Curves | No | Fine contrast | Medium | Medium | - |
| Open LUT files | No | Use bought looks | Medium | Medium | - |
| Match the color of two clips | No | Clips from two phones look alike | Medium | Medium | Can be calculated |
| Brand kit: logo, colors, fonts | No | Same look every time | Medium | Medium | Possible on one computer without cloud |
| Search media by what is seen or said | No | Finds a shot in much footage | Medium | Large | Image model on the computer; speech part is possible today on desktop |
| Smooth slow motion with made-up frames | No | Slow motion from normal footage | Medium | Large | FFmpeg's minterpolate is slow; the browser has no match |
| Split voice from music | No | Keep the voice, drop the music | Medium | Large | Needs a model with a fitting licence |
| Text that follows a moving thing | No | Labels on people and products | Medium | Large | Needs a tracker that matches in both versions |
| Follow a face or thing | Partly | Labels and blur that stay in place | Medium | Large | - |
| Remove a thing from a video | No | Cleans up a background | Medium | Large | Needs an inpainting model; weak on moving scenes |
| Reduce picture noise | No | Dark footage | Medium | Large | FFmpeg's hqdn3d is not allowed; another way must match the browser |
| Post straight to TikTok, YouTube, Instagram | No | One step less | Medium | Large | Every platform must approve the app |
| Projects on every device | No | Phone and computer | Medium | Large | Cloud sync is not authorised by AGENTS.md |
| Group clips | Partly | Moves parts together | Low | Small | - |
| Own keyboard shortcuts | Partly | Comfort for heavy users | Low | Small | - |
| Import from cloud drives or a phone by QR code | No | Fetches clips from elsewhere | Low | Medium | Google Drive and Dropbox need app approval |
| Many-band equalizer | No | Fine sound control | Low | Medium | CapCut says it has none |
| Song words as captions | Partly | Lyric videos | Low | Medium | - |
| Stickers made by AI | No | Fun, unusual stickers | Low | Medium | Paid image requests |
| Draw on the picture by hand | No | Point at something | Low | Medium | - |
| Color wheels | No | Film looks | Low | Medium | - |
| Change how a keyframe speeds up | No | Smoother movement | Low | Medium | - |
| Remove flicker | No | Lamp flicker | Low | Medium | - |
| GIF, HDR and newer video types | No | Special uses | Low | Medium | - |
| Open a Premiere project | No | Moves a project over | Low | Large | - |
| Nest several clips as one | No | Tidies big projects, one effect over many clips | Low | Large | - |
| Several cameras in step | No | Podcasts and events | Low | Large | - |
| Warn about music with copyright | No | Avoids muted posts | Low | Large | Needs a paid song database |
| Effects on a body or face | No | Glowing outlines, funny faces | Low | Large | Needs the person model from the trials |
| New lighting on a face | No | Fixes bad light | Low | Large | Needs a model |
| Draw your own mask | No | Unusual cut-outs | Low | Large | - |
| Make a video sharper or larger | No | Old or small clips | Low | Large | Heavy model, slow on common computers |
| Skin, teeth, make-up and body shape | No | Beauty edits | Low | Large | Changes how a person looks, so it is the owner's choice |
| Correct where the eyes look | No | Reading from a script | Low | Large | Needs a model |
| Wide pictures extended by AI | No | Fills black bars | Low | Large | Paid or heavy model |
| Share your templates with others | No | Community | Low | Large | Needs accounts and checks |
| Whole video from a script | No | Video without filming | Low | Large | Paid models; not authorised by AGENTS.md |
| AI video and picture generation | No | New shots | Low | Large | Paid models; not authorised by AGENTS.md |
| Digital presenter | No | Face without filming | Low | Large | Paid, and people may be copied without consent |
| Copy of your own voice | No | Fix a word without recording | Low | Large | Consent and misuse risk |
| Dubbing with moving lips | No | Other languages | Low | Large | Expensive models |
| Song maker | No | Own music | Low | Large | Paid, rights unclear |
| Plan posts for later | No | Regular posting | Low | Large | Needs a server and approvals |
| Team spaces and roles | No | Agencies | Low | Large | Collaboration is not authorised by AGENTS.md |
| Comments on a shared link | No | Client feedback | Low | Large | Same |

## Every feature

"Version" says where CapCut offers it. "Pro" appears only where a source says so. A letter links to its source, listed at the end.

### Project and import

| Feature | CapCut version | Source | ClipAide | Evidence or what is missing |
| --- | --- | --- | --- | --- |
| Import from the computer | All | [D](https://www.capcut.com/resource/capcut-desktop-tutorial) | Yes | MediaPool.tsx |
| Import from cloud drives or a phone by QR code | Web | [O](https://www.capcut.com/tools/online-video-editor) | No | No control or code found |
| Keep files where they are, and find lost files again | PC | [D](https://www.capcut.com/resource/capcut-desktop-tutorial) | Yes | Inspector.tsx (relink) |
| Low-resolution copies for smooth editing | PC | [D](https://www.capcut.com/resource/capcut-desktop-tutorial), [P](https://www.capcut.com/resource/pc-professional-video-editor) | Partly | local-media.ts: automatic on desktop, no switch, none in browser |
| Choose frame shape | All | [D](https://www.capcut.com/resource/capcut-desktop-tutorial), [X](https://www.creatorscollege.in/blog/capcut-interface-explained) | Yes | Viewer.tsx, five shapes |
| Choose project frame rate and size | All | [D](https://www.capcut.com/resource/capcut-desktop-tutorial) | No | contracts/timeline.ts: always 30 fps, 1080p class |
| Search media by name and type | PC | [D](https://www.capcut.com/resource/capcut-desktop-tutorial) | Yes | MediaPool.tsx |
| Search media by what is seen or said | PC | [W](https://www.capcut.com/tools/desktop-ai-power) | No | No control or code found |
| Stock video and picture library | All | [H](https://www.capcut.com/resource/how-to-use-capcut), [P](https://www.capcut.com/resource/pc-professional-video-editor) | No | No control or code found |
| Open a Premiere project | PC | [T](https://www.capcut.com/tools) | No | No control or code found |
| Several copies or saved versions of a project | PC | [K](https://www.skillademia.com/shortcuts/capcut-shortcuts/) | Partly | TopBar.tsx: checkpoint and undo; no copy of a project |

### Timeline and trimming

| Feature | CapCut version | Source | ClipAide | Evidence or what is missing |
| --- | --- | --- | --- | --- |
| Split, trim, delete, undo, redo | All | [D](https://www.capcut.com/resource/capcut-desktop-tutorial) | Yes | Timeline.tsx, shortcuts.tsx |
| Many video and sound tracks | All | [D](https://www.capcut.com/resource/capcut-desktop-tutorial) | Yes | Timeline.tsx |
| Snapping, zoom, fit | All | [D](https://www.capcut.com/resource/capcut-desktop-tutorial) | Yes | Timeline.tsx |
| Delete and close the gap | PC | [D](https://www.capcut.com/resource/capcut-desktop-tutorial) | Partly | Timeline.tsx: two steps, Delete then Close gaps |
| Trim to the playhead | PC | [D](https://www.capcut.com/resource/capcut-desktop-tutorial) | Yes | shortcuts.tsx |
| Split every track at once | PC | [D](https://www.capcut.com/resource/capcut-desktop-tutorial) | No | No control or code found |
| Copy, paste and duplicate clips | All | [K](https://www.skillademia.com/shortcuts/capcut-shortcuts/), [X](https://www.creatorscollege.in/blog/capcut-interface-explained) | Partly | TextInspector.tsx: texts can be duplicated, effects copied, clips not |
| Replace a clip and keep its look | Phone | [X](https://www.creatorscollege.in/blog/capcut-interface-explained) | No | No control or code found |
| Lock, hide and mute tracks | PC | [F](https://filmora.wondershare.com/advanced-video-editing/capcut-timeline.html) | Yes | TrackHeader.tsx |
| Link and unlink picture and sound | PC | [D](https://www.capcut.com/resource/capcut-desktop-tutorial), [F](https://filmora.wondershare.com/advanced-video-editing/capcut-timeline.html) | Yes | Timeline.tsx |
| Group clips | PC | [F](https://filmora.wondershare.com/advanced-video-editing/capcut-timeline.html) | Partly | Timeline.tsx: linking moves clips together; no named group |
| Nest several clips as one | PC | [F](https://filmora.wondershare.com/advanced-video-editing/capcut-timeline.html), Search summary only | No | No control or code found |
| Own markers | PC | [D](https://www.capcut.com/resource/capcut-desktop-tutorial), [F](https://filmora.wondershare.com/advanced-video-editing/capcut-timeline.html) | No | beatMarks.tsx has beat marks only |
| Mark in and out in the source | PC | [K](https://www.skillademia.com/shortcuts/capcut-shortcuts/) (weak) | Yes | SourceMonitor.tsx |
| Select everything after the playhead | PC | [F](https://filmora.wondershare.com/advanced-video-editing/capcut-timeline.html) | No | No control or code found |
| Find the cuts in a finished video | PC | [D](https://www.capcut.com/resource/capcut-desktop-tutorial), [F](https://filmora.wondershare.com/advanced-video-editing/capcut-timeline.html) | No | No control or code found |
| Several cameras in step | PC | Search summary only | No | No control or code found |
| Line up separate sound with a video | PC | [F](https://filmora.wondershare.com/advanced-video-editing/capcut-timeline.html) | No | No control or code found |
| Own keyboard shortcuts | PC | [D](https://www.capcut.com/resource/capcut-desktop-tutorial) | Partly | shortcuts.tsx: fixed list |

### Speed

| Feature | CapCut version | Source | ClipAide | Evidence or what is missing |
| --- | --- | --- | --- | --- |
| Constant speed | All | [D](https://www.capcut.com/resource/capcut-desktop-tutorial), [X](https://www.creatorscollege.in/blog/capcut-interface-explained) | Yes | SpeedSection.tsx, 0.25 to 4 times |
| Keep the voice's pitch | PC | [M](https://www.capcut.com/resource/how-to-mix-voiceover-music-and-sound-effects-in-video) | Yes | SpeedSection.tsx |
| Speed that changes along a curve, with ready curves | All | [H](https://www.capcut.com/resource/how-to-use-capcut), [Z](https://www.capcut.com/help/latest-capcut-editing-trends) | No | No control or code found |
| Play backwards | All | [H](https://www.capcut.com/resource/how-to-use-capcut), [O](https://www.capcut.com/tools/online-video-editor) | No | No control or code found |
| Freeze a frame | All | [H](https://www.capcut.com/resource/how-to-use-capcut), [F](https://filmora.wondershare.com/advanced-video-editing/capcut-timeline.html) | Yes | SpeedSection.tsx (Hold this frame) |
| Smooth slow motion with made-up frames | PC | [D](https://www.capcut.com/resource/capcut-desktop-tutorial), [P](https://www.capcut.com/resource/pc-professional-video-editor) | No | No control or code found |

### Audio

| Feature | CapCut version | Source | ClipAide | Evidence or what is missing |
| --- | --- | --- | --- | --- |
| Volume and fades | All | [D](https://www.capcut.com/resource/capcut-desktop-tutorial), [M](https://www.capcut.com/resource/how-to-mix-voiceover-music-and-sound-effects-in-video) | Yes | Inspector.tsx, ClipEffectFields.tsx |
| Volume that changes over time | All | [M](https://www.capcut.com/resource/how-to-mix-voiceover-music-and-sound-effects-in-video) | No | ClipEffectFields.tsx keys picture settings only |
| Sound effect library | All | [M](https://www.capcut.com/resource/how-to-mix-voiceover-music-and-sound-effects-in-video) | Yes | SoundShelf.tsx, 50 sounds |
| Music library | All | [H](https://www.capcut.com/resource/how-to-use-capcut) | No | Tracks are waiting for the owner's choice |
| Record a voiceover | All | [D](https://www.capcut.com/resource/capcut-desktop-tutorial), [M](https://www.capcut.com/resource/how-to-mix-voiceover-music-and-sound-effects-in-video) | Yes | SoundShelf.tsx |
| Remove background noise | All | [D](https://www.capcut.com/resource/capcut-desktop-tutorial), [M](https://www.capcut.com/resource/how-to-mix-voiceover-music-and-sound-effects-in-video) | Yes | CleanSound.tsx |
| Make a voice clearer | PC, Pro | [D](https://www.capcut.com/resource/capcut-desktop-tutorial), [M](https://www.capcut.com/resource/how-to-mix-voiceover-music-and-sound-effects-in-video) | No | No control or code found |
| Even loudness between clips | PC, Pro | [D](https://www.capcut.com/resource/capcut-desktop-tutorial), [M](https://www.capcut.com/resource/how-to-mix-voiceover-music-and-sound-effects-in-video) | No | No control or code found |
| Music gets quieter under speech by itself | Phone | [M](https://www.capcut.com/resource/how-to-mix-voiceover-music-and-sound-effects-in-video) | Partly | Inspector.tsx: lowers sound under B-roll, not under speech |
| Beat marks | All | [M](https://www.capcut.com/resource/how-to-mix-voiceover-music-and-sound-effects-in-video), [V](https://www.capcut.com/resource/best-voice-changer) | Yes | beatMarks.tsx |
| Take the sound out of a video | All, one report says paid | [D](https://www.capcut.com/resource/capcut-desktop-tutorial), [X](https://www.creatorscollege.in/blog/capcut-interface-explained) | Partly | composition.ts: a video can lie on an audio track; no one-click command |
| Voice changer: deep, high, echo, robot | All | [H](https://www.capcut.com/resource/how-to-use-capcut), [V](https://www.capcut.com/resource/best-voice-changer) | No | No control or code found |
| Split voice from music | All, Pro | [H](https://www.capcut.com/resource/how-to-use-capcut), [V](https://www.capcut.com/resource/best-voice-changer) | No | No control or code found |
| Warn about music with copyright | PC | [H](https://www.capcut.com/resource/how-to-use-capcut), [P](https://www.capcut.com/resource/pc-professional-video-editor) | No | No control or code found |
| Many-band equalizer | Not in CapCut | [M](https://www.capcut.com/resource/how-to-mix-voiceover-music-and-sound-effects-in-video) | No | No control or code found |

### Text

| Feature | CapCut version | Source | ClipAide | Evidence or what is missing |
| --- | --- | --- | --- | --- |
| Titles, fonts, colors, outline, box | All | [D](https://www.capcut.com/resource/capcut-desktop-tutorial) | Yes | TextStyleFields.tsx |
| Text animations | All | [H](https://www.capcut.com/resource/how-to-use-capcut), [I](https://www.capcut.com/resource/ipad-capcut-editing) | Partly | TextStyleFields.tsx: one choice; no separate in, out and loop |
| Ready text styles and templates | All | [D](https://www.capcut.com/resource/capcut-desktop-tutorial), [H](https://www.capcut.com/resource/how-to-use-capcut) | Yes | textPresets.ts |
| Glow, gradient, bent text and similar looks | All | [I](https://www.capcut.com/resource/ipad-capcut-editing) | Being built | Text slice: TextStyleFields.tsx |
| Several styles in one text | All | Search summary only | Yes | WordStyler.tsx |
| Use your own font file | PC | Search summary only | No | No control or code found |
| Text that follows a moving thing | PC, Pro | [P](https://www.capcut.com/resource/pc-professional-video-editor) | No | No control or code found |
| Text behind a person | All | studied videos | Being built | Trials slice, 8 of 38 videos need cut-out |

### Captions

| Feature | CapCut version | Source | ClipAide | Evidence or what is missing |
| --- | --- | --- | --- | --- |
| Captions from speech | All, one test found them paid | [D](https://www.capcut.com/resource/capcut-desktop-tutorial), [B](https://bigvu.tv/blog/capcut-free-vs-pro-what-2026s-restructure-actually-gives-you/) | Partly | CaptionsPanel.tsx: desktop only; the browser can only open a file |
| Correct, split, join captions | All | [D](https://www.capcut.com/resource/capcut-desktop-tutorial) | Yes | CaptionsPanel.tsx |
| Open SRT files | PC | [D](https://www.capcut.com/resource/capcut-desktop-tutorial) | Yes | CaptionsPanel.tsx |
| Save SRT files | PC | [D](https://www.capcut.com/resource/capcut-desktop-tutorial) | Yes | CaptionsPanel.tsx |
| Caption looks | All | [T](https://www.capcut.com/tools) | Yes | CaptionsPanel.tsx |
| Highlight the spoken word | All | [T](https://www.capcut.com/tools) | Yes | TextStyleFields.tsx |
| Color important words by itself | PC | [P](https://www.capcut.com/resource/pc-professional-video-editor), Search summary only | Partly | WordStyler.tsx: by hand |
| Two languages at once, and translation | PC, Web | Search summary only | No | No control or code found |
| Song words as captions | Phone | [Y](https://www.capcut.com/help/entrance-to-auto-lyrics) | Partly | CaptionsPanel.tsx: speech only, singing not tested |
| Edit the video by deleting words in its text | PC, Web | [D](https://www.capcut.com/resource/capcut-desktop-tutorial), [T](https://www.capcut.com/tools) | Partly | desktop agent can build from chosen lines; no text editor |
| Remove filler words | PC | [D](https://www.capcut.com/resource/capcut-desktop-tutorial), [W](https://www.capcut.com/tools/desktop-ai-power) | No | agent removes pauses only |

### Stickers and emoji

| Feature | CapCut version | Source | ClipAide | Evidence or what is missing |
| --- | --- | --- | --- | --- |
| Sticker library | All | [D](https://www.capcut.com/resource/capcut-desktop-tutorial), [X](https://www.creatorscollege.in/blog/capcut-interface-explained) | Yes | StickerShelf.tsx, 27 drawings |
| Color emoji | All | [X](https://www.creatorscollege.in/blog/capcut-interface-explained) | Being built | Text and Cards slices, 6 of 38 videos |
| Moving stickers and GIFs | All | [P](https://www.capcut.com/resource/pc-professional-video-editor), [X](https://www.creatorscollege.in/blog/capcut-interface-explained) | Partly | local-media.ts opens GIF on desktop; the browser version does not |
| Stickers made by AI | All | [A](https://www.capcut.com/resource/capcut-ai) | No | No control or code found |
| Draw on the picture by hand | Phone, not confirmed | Search summary only | No | Marks that draw themselves are in the Cards slice |

### Effects and filters

| Feature | CapCut version | Source | ClipAide | Evidence or what is missing |
| --- | --- | --- | --- | --- |
| Filters with strength | All | [H](https://www.capcut.com/resource/how-to-use-capcut) | Yes | LookPicker.tsx |
| Picture effects | All | [H](https://www.capcut.com/resource/how-to-use-capcut) | Yes | EffectShelves.tsx: blur, edges, split, bars, flash |
| Glow, grain, glitch, light leak | All | [H](https://www.capcut.com/resource/how-to-use-capcut) | Being built | Picture slice: visual-effects.ts |
| Effects on a body or face | All, many Pro | [H](https://www.capcut.com/resource/how-to-use-capcut), [X](https://www.creatorscollege.in/blog/capcut-interface-explained) | No | No control or code found |
| One effect or color over many clips | PC | [K](https://www.skillademia.com/shortcuts/capcut-shortcuts/) (weak) | Partly | Copy and paste effects between clips |
| Save your own looks | PC | Search summary only | No | No control or code found |

### Color and adjusting

| Feature | CapCut version | Source | ClipAide | Evidence or what is missing |
| --- | --- | --- | --- | --- |
| Brightness, contrast, saturation, warmth, tint | All | [C](https://www.capcut.com/resource/capcut-color-grading) | Yes | Inspector.tsx, ClipEffectFields.tsx |
| Exposure, highlights, shadows, sharpness | All | [C](https://www.capcut.com/resource/capcut-color-grading) | No | No control or code found |
| Color by color (HSL) | All | [C](https://www.capcut.com/resource/capcut-color-grading), [H](https://www.capcut.com/resource/how-to-use-capcut) | No | No control or code found |
| Curves | PC, Web | [C](https://www.capcut.com/resource/capcut-color-grading), [H](https://www.capcut.com/resource/how-to-use-capcut) | No | No control or code found |
| Color wheels | PC | [C](https://www.capcut.com/resource/capcut-color-grading) | No | No control or code found |
| Open LUT files | PC | [C](https://www.capcut.com/resource/capcut-color-grading) | No | No control or code found |
| One-click correction | PC | [A](https://www.capcut.com/resource/capcut-ai), [F](https://filmora.wondershare.com/advanced-video-editing/capcut-timeline.html) | No | No control or code found |
| Match the color of two clips | PC, phone | [C](https://www.capcut.com/resource/capcut-color-grading) | No | No control or code found |
| New lighting on a face | PC, Pro | [C](https://www.capcut.com/resource/capcut-color-grading), [H](https://www.capcut.com/resource/how-to-use-capcut) | No | No control or code found |

### Transitions, animation and keyframes

| Feature | CapCut version | Source | ClipAide | Evidence or what is missing |
| --- | --- | --- | --- | --- |
| Transitions between clips | All | [H](https://www.capcut.com/resource/how-to-use-capcut) | Yes | EffectShelves.tsx |
| Whip, blur, spin and card transitions | All | [H](https://www.capcut.com/resource/how-to-use-capcut) | Being built | Picture slice |
| Ready movements for a clip | All | [X](https://www.creatorscollege.in/blog/capcut-interface-explained) | Yes | EffectShelves.tsx |
| Separate in, out and loop movements | All | [X](https://www.creatorscollege.in/blog/capcut-interface-explained), [O](https://www.capcut.com/tools/online-video-editor) | Partly | EffectShelves.tsx: one movement for a clip |
| Keyframes for place, size, turn, opacity | All | [D](https://www.capcut.com/resource/capcut-desktop-tutorial) | Yes | ClipEffectFields.tsx |
| Change how a keyframe speeds up | PC | [D](https://www.capcut.com/resource/capcut-desktop-tutorial) | No | No control or code found |

### Pictures on top, masks and cut-out

| Feature | CapCut version | Source | ClipAide | Evidence or what is missing |
| --- | --- | --- | --- | --- |
| Picture or video on top | All | [D](https://www.capcut.com/resource/capcut-desktop-tutorial), [X](https://www.creatorscollege.in/blog/capcut-interface-explained) | Yes | ClipEffectFields.tsx |
| Blend modes | PC | [H](https://www.capcut.com/resource/how-to-use-capcut) | Yes | ClipEffectFields.tsx |
| Shape masks with soft edges | All | [H](https://www.capcut.com/resource/how-to-use-capcut) | Yes | ClipEffectFields.tsx |
| Draw your own mask | PC | Search summary only | No | No control or code found |
| Green screen | All | [H](https://www.capcut.com/resource/how-to-use-capcut), [P](https://www.capcut.com/resource/pc-professional-video-editor) | Yes | ClipEffectFields.tsx: green and blue only |
| Remove the background | All, Pro | [D](https://www.capcut.com/resource/capcut-desktop-tutorial), [A](https://www.capcut.com/resource/capcut-ai) | Being built | Trials slice |
| Crop with handles | All | [D](https://www.capcut.com/resource/capcut-desktop-tutorial), [O](https://www.capcut.com/tools/online-video-editor) | Partly | Inspector.tsx: zoom and position; no crop of a picture on top |
| Mirror and turn | All | [H](https://www.capcut.com/resource/how-to-use-capcut) | Yes | ClipEffectFields.tsx |
| Split-screen layouts and photo grids | Phone | Search summary only | Being built | Cards slice: CardShelf.tsx (pictures) |

### Tracking and repair

| Feature | CapCut version | Source | ClipAide | Evidence or what is missing |
| --- | --- | --- | --- | --- |
| Steady a shaky video | All | [H](https://www.capcut.com/resource/how-to-use-capcut), [I](https://www.capcut.com/resource/ipad-capcut-editing) | No | No control or code found |
| Follow a face or thing | PC, Pro | [H](https://www.capcut.com/resource/how-to-use-capcut), [P](https://www.capcut.com/resource/pc-professional-video-editor) | Partly | KeepFace.tsx follows a face for framing only |
| Blur or hide a face | PC | Search summary only | No | No control or code found |
| Remove a thing from a video | PC | [D](https://www.capcut.com/resource/capcut-desktop-tutorial), Search summary only | No | No control or code found |
| Make a video sharper or larger | PC, Web | [D](https://www.capcut.com/resource/capcut-desktop-tutorial), [A](https://www.capcut.com/resource/capcut-ai) | No | No control or code found |
| Reduce picture noise | PC, Web, Pro | [D](https://www.capcut.com/resource/capcut-desktop-tutorial) | No | No control or code found |
| Remove flicker | PC, Pro | [H](https://www.capcut.com/resource/how-to-use-capcut), [A](https://www.capcut.com/resource/capcut-ai) | No | No control or code found |
| Skin, teeth, make-up and body shape | All, many Pro | [W](https://www.capcut.com/tools/desktop-ai-power) | No | No control or code found |
| Correct where the eyes look | Phone, Web | Search summary only | No | No control or code found |
| Keep the subject in a new shape | PC, Pro | [D](https://www.capcut.com/resource/capcut-desktop-tutorial), [W](https://www.capcut.com/tools/desktop-ai-power) | Yes | KeepFace.tsx: faces only |
| Wide pictures extended by AI | PC | [D](https://www.capcut.com/resource/capcut-desktop-tutorial) | No | No control or code found |

### Background and canvas

| Feature | CapCut version | Source | ClipAide | Evidence or what is missing |
| --- | --- | --- | --- | --- |
| Fit or fill the frame | All | [D](https://www.capcut.com/resource/capcut-desktop-tutorial), [X](https://www.creatorscollege.in/blog/capcut-interface-explained) | Yes | Inspector.tsx |
| Blurred background | Phone | [X](https://www.creatorscollege.in/blog/capcut-interface-explained) | Yes | EffectShelves.tsx |
| Color or picture as background | Phone | [X](https://www.creatorscollege.in/blog/capcut-interface-explained) | No | No control or code found |

### Templates

| Feature | CapCut version | Source | ClipAide | Evidence or what is missing |
| --- | --- | --- | --- | --- |
| Ready looks for your own clips | All | [H](https://www.capcut.com/resource/how-to-use-capcut) | Yes | templates.ts |
| Templates with places to drop clips in time with music | All | [H](https://www.capcut.com/resource/how-to-use-capcut), [Z](https://www.capcut.com/help/latest-capcut-editing-trends) | Partly | templates.ts styles existing clips; no places or timing |
| Share your templates with others | All | [H](https://www.capcut.com/resource/how-to-use-capcut) | No | No control or code found |

### AI helpers

| Feature | CapCut version | Source | ClipAide | Evidence or what is missing |
| --- | --- | --- | --- | --- |
| Edit by writing what you want | PC, English | [E](https://www.capcut.com/tools/edit-pilot) | Partly | AssistantPanel.tsx: full on desktop, rules only in the browser |
| Script writing | All | [W](https://www.capcut.com/tools/desktop-ai-power), [A](https://www.capcut.com/resource/capcut-ai) | Partly | The desktop assistant can write text files; no script tool |
| Cut a long video into short ones | PC, Web | [A](https://www.capcut.com/resource/capcut-ai), Search summary only | Partly | The desktop agent can build one cut; it does not find several clips |
| Whole video from a script | All | [W](https://www.capcut.com/tools/desktop-ai-power), [A](https://www.capcut.com/resource/capcut-ai) | No | No control or code found |
| AI video and picture generation | All, credits | [T](https://www.capcut.com/tools), [G](https://www.capcut.com/pricing) | No | No control or code found |
| Digital presenter | All, Pro | [W](https://www.capcut.com/tools/desktop-ai-power), [A](https://www.capcut.com/resource/capcut-ai) | No | No control or code found |
| Text to speech | All | [D](https://www.capcut.com/resource/capcut-desktop-tutorial), [M](https://www.capcut.com/resource/how-to-mix-voiceover-music-and-sound-effects-in-video) | Being built | Trials slice |
| Copy of your own voice | All | [P](https://www.capcut.com/resource/pc-professional-video-editor) | No | No control or code found |
| Dubbing with moving lips | PC, Web, limited | Search summary only | No | No control or code found |
| Song maker | Web | [T](https://www.capcut.com/tools) | No | No control or code found |

### Recording

| Feature | CapCut version | Source | ClipAide | Evidence or what is missing |
| --- | --- | --- | --- | --- |
| Record with the camera | Phone, Web | [R](https://www.capcut.com/resource/how-to-record-a-video-in-capcut) | No | useVoiceover.ts records sound only |
| Read a script while recording | Phone | [R](https://www.capcut.com/resource/how-to-record-a-video-in-capcut) | No | No control or code found |
| Record the screen, with your face in a corner | PC, Web | [S](https://www.capcut.com/resource/how-to-record-your-screen-and-edit-the-recording-in-capcut) | No | No control or code found |

### Export and posting

| Feature | CapCut version | Source | ClipAide | Evidence or what is missing |
| --- | --- | --- | --- | --- |
| MP4 at the project's size | All | [D](https://www.capcut.com/resource/capcut-desktop-tutorial) | Yes | ExportDialog.tsx |
| Choose size, frame rate and quality up to 4K, 60 fps | All, 4K partly paid | [D](https://www.capcut.com/resource/capcut-desktop-tutorial), [B](https://bigvu.tv/blog/capcut-free-vs-pro-what-2026s-restructure-actually-gives-you/) | No | ExportDialog.tsx shows fixed values |
| Sound only | PC | [D](https://www.capcut.com/resource/capcut-desktop-tutorial), [M](https://www.capcut.com/resource/how-to-mix-voiceover-music-and-sound-effects-in-video) | No | No control or code found |
| Save one frame as a picture or cover | All | [H](https://www.capcut.com/resource/how-to-use-capcut), [X](https://www.creatorscollege.in/blog/capcut-interface-explained) | No | No control or code found |
| GIF, HDR and newer video types | Not confirmed | Search summary only | No | No control or code found |
| Post straight to TikTok, YouTube, Instagram | All | [H](https://www.capcut.com/resource/how-to-use-capcut), [O](https://www.capcut.com/tools/online-video-editor), [B](https://bigvu.tv/blog/capcut-free-vs-pro-what-2026s-restructure-actually-gives-you/) | No | No control or code found |
| Plan posts for later | Web | [B](https://bigvu.tv/blog/capcut-free-vs-pro-what-2026s-restructure-actually-gives-you/) (weak) | No | No control or code found |

### Cloud, teams and brand

| Feature | CapCut version | Source | ClipAide | Evidence or what is missing |
| --- | --- | --- | --- | --- |
| Projects on every device | All, storage paid above a limit | [O](https://www.capcut.com/tools/online-video-editor), [G](https://www.capcut.com/pricing) | No | No control or code found |
| Team spaces and roles | Web | [L](https://www.capcut.com/help/team-collaboration-feature) | No | No control or code found |
| Comments on a shared link | Web | Search summary only | No | No control or code found |
| Brand kit: logo, colors, fonts | Web, Team plan | [L](https://www.capcut.com/help/team-collaboration-feature) | No | No control or code found |
| Phone and tablet app | Phone, tablet | [T](https://www.capcut.com/tools) | No | No control or code found |

## Free or paid

- CapCut's own pages contradict each other. One says that automatic captions are Pro only and also lists them as a normal desktop tool. An [independent test](https://bigvu.tv/blog/capcut-free-vs-pro-what-2026s-restructure-actually-gives-you/) from October 2026 saw a Pro mark on them.
- Free storage, 4K and watermarks are also described differently by different pages.
- [CapCut's price page](https://www.capcut.com/pricing) showed ₦17,900 a month and ₦119,900 a year for Pro on 30 December 2026.

## What we could not confirm

- **Phone menus:** no complete official list. Skin and make-up tools, drawing by hand and picture layouts have weak sources.
- **Only named in search summaries:** cameras in step, own masks, own fonts, saved looks, GIF and HDR export, comments and dubbing with moving lips.
- **Conflicts:** sources disagree about planning posts, and the shortcut lists do not agree on some keys.
- **Most sources are CapCut's own advertising pages.** They say what a tool should do, not how well it works.

## Sources

| Letter | Page | Date on the page |
| --- | --- | --- |
| A, C, D, H | CapCut guides: AI, color, desktop, how to use | 23 Nov, 10 Sep, 8 Dec, 23 Nov 2026 |
| I, M, P, R, S, V | CapCut guides: iPad, mixing sound, PC editor, camera, screen, voice changer | 31 Dec 2025, then 8 Dec, 12 Nov, 14 Dec, 19 Dec, 23 Jan 2026 |
| L, Z | CapCut help: teams, trends | 25 Mar and 30 Mar 2026 |
| E, G, O, T, W, Y | CapCut pages: EditPilot, prices, web editor, tools, desktop AI, song words | No date noted |
| B | BIGVU, a competitor that tested the free plan | 2 Nov 2026 |
| F | Filmora, a competitor | Updated 29 Dec 2026 |
| K | Skillademia, shortcut list | No date noted |
| X | Creators College, phone screen explained | 3 Dec 2026 |
