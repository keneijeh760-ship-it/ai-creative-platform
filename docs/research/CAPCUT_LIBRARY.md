# Transitions, effects, sounds and fonts from other editors: what to add next

Research from 30 December 2026. CapCut is the main focus. This continues [EDITING_FEATURES.md](EDITING_FEATURES.md) and does not repeat it.

**Nobody publishes usage numbers for single effects, sounds or fonts.** The order below is a judgement: how often a thing is named by the sources, how useful it is in short videos, and how much work it is.

## 1. Build list, best first

**Easy** means mostly new numbers in parts we already have. **Medium** means a new drawing step in the preview, the browser export and the FFmpeg export. **Hard** means it needs something we do not have, such as finding the person in the picture. These ratings come from reading the code. Nothing was built or tested.

### Transitions

| | Add | What you see | Work |
| --- | --- | --- | --- |
| 1 | Whip pan (left, right) | The picture smears sideways and lands on the next clip | Medium |
| 2 | Zoom shake | A fast zoom into the next clip that lands with a jolt | Medium |
| 3 | Blur | The old clip blurs out while the new one blurs in | Medium |
| 4 | Glitch | The colors split and strips jump for a few frames | Medium |
| 5 | Glare | The old shot burns out to white and the new one appears as it clears | Medium |
| 6 | Spin | The picture turns quickly into the next clip | Medium |
| 7 | Light leak | A warm streak of light crosses the cut | Medium |
| 8 | Circle reveal | A round opening grows and shows the next clip | Medium |
| 9 | Shake | The picture jerks at the cut | Medium |
| 10 | Paper tear | The old clip tears away | Medium |

Extras that are only data today: **Push down**, and dips through other colors than black and white. Both easy.

### Effects and filters

| | Add | What you see | Work |
| --- | --- | --- | --- |
| 1 | Flash and black flash | A short bright or dark pulse, once or repeating | Easy |
| 2 | Zoom punch | A quick zoom in and back, once or repeating | Easy |
| 3 | Glow | Bright parts spread a soft light | Medium |
| 4 | Film grain | Fine moving specks, like film | Medium |
| 5 | Old video tape (VHS) | Color bleed, scan lines and noise | Medium |
| 6 | Glitch | The color split we have, but jumping in bursts | Medium |
| 7 | Two-tone and negative filters | The picture in two colors, or with colors reversed | Easy |
| 8 | Old camcorder (Y2K) filters | Pale, slightly blue or green early digital camera looks | Easy |
| 9 | Light leak | Warm light drifting over the whole clip | Medium |
| 10 | Mosaic | Large square blocks. Later also useful to hide a face or a number plate | Medium |

### Sounds

| | Add | Use | How |
| --- | --- | --- | --- |
| 1 | Deep echo hit | The comedy or shock hit, in the spirit of the "vine boom" | Make our own |
| 2 | Reverse suck-in | Pulls into a cut | Make our own |
| 3 | Crowd laugh | Skits | CC0 recording |
| 4 | Applause | Wins and reveals | Make our own, or CC0 |
| 5 | Trailer horn | One huge low note for a dramatic title | Make our own |
| 6 | Riser with hit | A short build that ends on a hit | Make our own |
| 7 | Boing | Cartoon bounce | Make our own |
| 8 | Sad trombone | A fail | Make our own |
| 9 | Slide whistle, falling | A fall or a letdown | Make our own |
| 10 | Punch | Slaps, hits and hard cuts | Make our own |
| 11 | Magic chime | A change or a beauty reveal, longer than our Sparkle | Make our own |
| 12 | Paper rip | Goes with Paper tear | Make our own |
| 13 | Phone buzz | Message and phone scenes | Make our own |
| 14 | Thunder | Drama and horror | Make our own |
| 15 | Talking drum | A short hit with a local feel. Our suggestion, no source ranks it | Make our own, or CC0 |

### Fonts

All ten are under the SIL Open Font License 1.1, reserve no font name, and list ₦ and every Yoruba, Igbo and Hausa letter we need (section 5).

| | Add | Why |
| --- | --- | --- |
| 1 | TikTok Sans | TikTok's own caption font, free since 2025 |
| 2 | Danfo | Based on the vinyl lettering on Lagos buses |
| 3 | Agbalumo | Chunky, friendly brush letters. Closest complete choice to Lobster, Pacifico and Bangers |
| 4 | Tac One | Bold, based on the Festac '77 wordmark |
| 5 | Great Vibes | Formal script for weddings and beauty. We have no script font |
| 6 | Noto Sans Mono | For the typewriter look |
| 7 | Ojuju | Unusual heavy letters inspired by African masks |
| 8 | EB Garamond | Classic book serif for quiet, elegant titles |
| 9 | Freeman | Thick poster headline. An alternative to Archivo Black |
| 10 | Calistoga | Warm, rounded vintage poster letters |

### Text animations

| | Add | What you see | Work |
| --- | --- | --- | --- |
| 1 | Pop | Text springs up slightly too large, then settles | Easy to medium |
| 2 | Typewriter | Letters appear one at a time | Easy to medium |
| 3 | Stomp | Oversized text slams down to its size | Easy to medium |
| 4 | Slide in | Text comes in from the side | Easy |
| 5 | Flicker | Text blinks like a failing neon light | Easy |

**Suggested first batch:** Flash, Zoom punch, two-tone and Y2K filters, Pop, Typewriter, Stomp, TikTok Sans, Danfo, Agbalumo, and the sounds we make ourselves. After that, a blur that only smears one way opens Whip pan, and a "lighten" blend opens Glow, Glare and both light leaks.

## 2. Licensing: what we can and cannot do

| Source | May we put the files inside ClipAide? | Why |
| --- | --- | --- |
| CapCut sounds, effects, fonts, templates | **No** | The [materials license](https://www.capcut.com/clause/material-license-agreement) forbids passing materials on by themselves, extracting them, and using them "in any manner that competes with the Platform" |
| Mixkit | **No** | The [terms](https://mixkit.co/terms/) forbid using items "to build a similar or competitive product or service", and sublicensing them |
| Pixabay | **No** | The [summary](https://pixabay.com/service/license-summary/) forbids distributing content on its own, and the [terms](https://pixabay.com/service/terms/) forbid bulk copying and building a competing service |
| Sonniss GDC bundles | **No** | The [license](https://sonniss.com/gdc-bundle-license) covers finished projects and apps, but not supplying the sounds to others as sounds or as part of a sound library. A sound panel does exactly that |
| ZapSplat | **No** | Its [license](https://www.zapsplat.com/license-agreement) forbids redistributing sounds, and names apps and sound libraries. Read only in a search summary |
| Freesound, CC0 only | **Yes** | [Freesound](https://freesound.org/help/faq/) allows nearly anything with CC0 sounds. Its other licenses need credit or forbid earning money, so check every file |
| Kenney packs | **Yes, after checking** | [Interface Sounds](https://kenney.nl/assets/interface-sounds) and [UI Audio](https://kenney.nl/assets/ui-audio) are listed as CC0. Read only in a search summary |
| Fonts under the SIL Open Font License | **Yes** | The [official FAQ](https://openfontlicense.org/ofl-faq/) allows bundling with sold software. Include the copyright and license text |

Traps:

1. **"Royalty free" is not enough.** It usually covers a finished video, not handing the file to our users.
2. **CC0 depends on the uploader being honest.** It also does not clear trademarks, privacy or [publicity rights](https://creativecommons.org/publicdomain/zero/1.0/). Avoid recognisable voices, films and songs, and keep a note of the link and date for each file.
3. **The original "vine boom" is not cleared.** [Remotion](https://www.remotion.dev/docs/sfx/vine-boom), which links to it, says it is not explicitly released under a free license. Make our own hit and call it something like "Deep echo hit".
4. **Some open fonts reserve their name.** If we change such a font, even to cut out one weight, it needs another name. Merriweather, Lobster and Lilita One do this. None of our ten do.
5. **An open font license does not give us a brand.** "TikTok Sans" can be the name in the font list, but we should not suggest that TikTok endorses us.
6. **More FFmpeg filters are off limits than our rule lists.** [FFmpeg's license page](https://github.com/FFmpeg/FFmpeg/blob/master/LICENSE.md) also marks these as GPL: `delogo`, `colormatrix`, `smartblur`, `histeq`, `stereo3d`, `lensfun`, `vaguedenoiser`, `owdenoise`, `blackframe`, `mpdecimate` and `tinterlace`.

Looks and ideas can be recreated with our own numbers and drawings. We should also use our own names and pictures for them. This is a reading of the published terms, not legal advice.

## 3. Transitions in detail

CapCut's categories change with the version. One of its pages names Trending, Basic, Camera, Overlay, Light Effect, Split, Distortion, Glitch, Blur, Social Media, Slide, MG and Mask (seen in a search summary). Its [transition tool page](https://www.capcut.com/tools/video-transition) names Night, Blur, Overlay, Moment and Camera.

CapCut's [2026 trends page](https://www.capcut.com/help/capcut-transitions) lists styles, not presets: speed ramps, beat sync, glitch, fade and zoom, AI, swipe, before and after, and slow motion with blur. It gives no numbers. Uppbeat ranks [its most downloaded transitions](https://uppbeat.io/blog/motion-graphics/video-transitions/the-most-downloaded-video-transition-effects), with light leaks first and paper tearing second, but publishes no counts.

CapCut names below come from its [film transitions page](https://www.capcut.com/resource/best-film-transitions) unless another link is given. That page groups names without describing each one, so descriptions marked * are our reading of the name.

| Name elsewhere | What it does | In ClipAide? | How we can offer it | Work | Source |
| --- | --- | --- | --- | --- | --- |
| Black Fade, White Flash, Superimpose | Through black, through white, one over the other* | Yes: Through black, White flash, Dissolve | Done | - | CapCut |
| Swipe Left, Wipe Right | One picture moves or wipes over the other* | Yes: slides, pushes and wipes | Add Push down | Easy | CapCut |
| Pull In, Pull Out | Fast zoom towards or away from the picture | Close: Zoom through, Zoom out | Add a faster version without the fade | Easy | [Third-party guide](https://www.capeditcut.com/pull-in-and-pull-out-transitions-in-capcut-guide), search summary |
| Whip pan, velocity zoom | Sideways smear into the next clip | No | Push plus a blur in one direction | Medium | [Blog](https://capsapk.com/trending-capcut-transitions-2026/) |
| Vertical Blur II | Smear up or down* | No | Same step as Whip pan | Medium | CapCut |
| Zoom Shake 2, Tremble Zoom | Zoom with a jolt* | No | Zoom through plus the wave we use for Shake | Medium | CapCut |
| Blur & Zoom | Blur and zoom together* | No | Fade a blurred copy over the sharp one | Medium | CapCut |
| Glare II | The old shot brightens, the new one emerges as the glare clears | No. White flash is flatter | Raise brightness on both sides of the cut | Medium | [CapCut](https://www.capcut.com/resource/how-to-do-flash-effect-and-flash-transition-in-capcut) |
| Light leaks, film burn | Streaks or burns of warm light | No | Calculate our own moving light and lighten the picture with it | Medium | Uppbeat |
| Glitch, RGB split | Colors split for a few frames, then snap back | No, only the still effect | Color split that changes in steps, plus moved strips | Medium | [Blog](https://capsapk.com/trending-capcut-transitions-2026/) |
| Whirl, Spin | The picture turns into the next* | No | Add an angle to our movement data, and zoom to hide the corners | Medium | [CapCut](https://www.capcut.com/tools/video-transition) names Whirl |
| Mask reveal | A shape, such as a circle, opens onto the next shot | No | One moving mask, which can then give circle, diamond and clock shapes | Medium | [CapCut](https://www.capcut.com/resource/popular-capcut-transitions-and-how-to-use-them) |
| Strobe | Flickers between shots* | No | Repeated short flashes. Keep it slow and optional, because flicker can trigger seizures | Easy | CapCut |
| Paper tear | Torn paper edges | No | Draw our own torn edge as a mask | Medium | Uppbeat |
| Split screen, doors | The picture parts in the middle | No | Two halves that move apart | Medium | Uppbeat |
| Shaky Inhale, Woosh, Blanch, Comic Cut, Pane, Apps Switch | No reliable description found | Unknown | Look at them in the app first | - | CapCut |
| 3D cube, page fold | The picture turns in space | No | FFmpeg's `perspective` is not allowed, so each frame would have to be bent another way | Hard | [Filmora on InShot](https://filmora.wondershare.com/mobile-editing-tips/inshot-transitions.html), search summary |
| Warp, liquid | The picture melts into the next | No | Must bend every pixel the same way in all three places | Hard | CapCut category "Distortion" |
| AI morph | AI makes the frames in between | No | Needs an AI video model | Hard | [CapCut](https://www.capcut.com/help/capcut-transitions) |
| Object pass, match cut | The filming hides the cut | Works already | A tutorial, not a feature | - | [CapCut](https://www.capcut.com/resource/tiktok-transitions) |

Premiere's current list has the same families: Flash, Light Leak, Pull, Pop, Luma Fade, Clock Wipe and Mosaic, from search summaries of [Adobe's page](https://helpx.adobe.com/premiere/desktop/add-video-effects/types-of-effects/transitions.html).

## 4. Effects, filters and text in detail

CapCut's [effects page](https://www.capcut.com/resource/capcut-effects-download) names the categories Trending, Opening & Closing, Lens, Light, Retro and Star online, and body, vintage and nightclub on desktop. CapCut's [2025 report](https://www.capcut.com/newsroom/revealing-the-creative-trends-on-capcut-in-2025) says Text, Effects, Extract Audio and Overlay are its most used core features, without ranking single effects.

### Video effects

| Name elsewhere | What it does | In ClipAide? | How we can offer it | Work | Source |
| --- | --- | --- | --- | --- | --- |
| Black Flash | Brief dark pulse on a beat | No | A color laid over the clip, with timing | Easy | [CapCut](https://www.capcut.com/resource/how-to-do-flash-effect-and-flash-transition-in-capcut) |
| Zoom Shake, beat zoom | Zoom with a jolt | Partly: Pulse, Shake | New movement numbers: sharp start, soft return | Easy | [CapCut](https://www.capcut.com/help/recommended-alternative-effects) |
| Camera shake | Imitates a shaken camera | Yes: Shake | Add gentle and strong versions | Easy | [CapCut](https://www.capcut.com/resource/capcut-effects-download) |
| RGB Split | Red and blue move apart | Yes: Color split | Done | - | [CapCut](https://www.capcut.com/help/recommended-alternative-effects) |
| Glitch | Looks like a digital fault | No | Fixed list of jumps, the same in all three places | Medium | [CapCut](https://www.capcut.com/resource/capcut-effects-download) |
| Dreamy Glow, Soft Focus | Soft light around bright parts | No | Lighten the picture with its own blurred copy | Medium | [CapCut](https://www.capcut.com/help/recommended-alternative-effects) |
| Movie Grain | Film specks | No | Ship our own calculated grain picture. Random noise made in each place would never match | Medium | Same page |
| VHS, Retro DV | Old tape or camcorder | No | Color split, softer color, lines and grain together. Build after grain | Medium | Same page, and [InShot](https://apps.apple.com/ng/app/id997362197) |
| Light leaks | Warm glow and flare | No | Our own moving light | Medium | [Adobe](https://helpx.adobe.com/premiere/desktop/add-video-effects/types-of-effects/effects.html), search summary |
| Mosaic | Square blocks | No | Shrink and enlarge without smoothing. Following a face is a separate, hard feature | Medium | Adobe has a Mosaic transition, search summary |
| Mirror, split views | The picture repeated or mirrored | No | Several copies of the clip in one frame | Medium | [CapCut](https://www.capcut.com/resource/video-effects-app) names "split" |
| Weather, sparkles, glitter | Moving particles on top | No | Our own animated overlays | Medium | [InShot](https://apps.apple.com/ng/app/id997362197) |
| Fisheye, ripple | Bends the picture | No | Must bend every pixel the same way in three places | Hard | [CapCut](https://www.capcut.com/resource/capcut-effects-download), "distortion" |

### Body effects

| Name elsewhere | What it does | In ClipAide? | Work | Source |
| --- | --- | --- | --- | --- |
| Stroke, glowing lines | A line around the person | No | Hard | [CapCut](https://www.capcut.com/resource/ai-effect), [CapCut](https://www.capcut.com/resource/video-effects-app) |
| Clone, body trails | Copies or trails of the person | No | Hard | [InShot](https://apps.apple.com/ng/app/id997362197) |
| Outline, Scribble, Glitter | AI effects in Instagram Edits | No | Hard | [Meta](https://about.fb.com/news/2025/04/introducing-edits-streamlined-video-creation-app/amp/) |
| Masks, funny faces, muscles | Changes the face or body | No | Hard. It also changes how real people look | [CapCut](https://www.capcut.com/resource/video-effects-app) |

All of these must find the person in every frame, which needs an AI model on the computer. That is the same work as "background removal" in the earlier list. Do that first, and Stroke and Clone become possible. Clips with a green screen can do without the model, because we already cut the person out.

### Filters

CapCut's page names the filter groups retro, life, movie and scenery. Its [trends page](https://www.capcut.com/help/latest-capcut-editing-trends) names "Y2K", "cozy" and "clean girl" looks, and [another page](https://www.capcut.com/help/recommended-alternative-effects) names Pastel Tone, Cyberpunk and Synthwave.

| Look | In ClipAide? | How | Work |
| --- | --- | --- | --- |
| Film, vintage, warm, cool, black and white | Yes, 26 filters | Done | - |
| Two-tone, negative | No | Fits the color numbers we already use | Easy |
| Y2K camcorder | No | New numbers. Grain and lines come with VHS | Easy |
| Clean, soft skin | Partly: Airy, Portrait | New numbers. Smoothing skin itself is separate and hard | Easy |
| Pastel, cozy | Partly: Washed, Honey | New numbers | Easy |
| Teal shadows with orange skin | Partly: Cinema | Exact versions treat dark and bright parts differently, which needs larger color tables and matching browser code | Medium |

Check new filters on dark skin as well as light skin before shipping them.

### Text animations and templates

CapCut has three slots: In, Out and Loop. Its [text page](https://www.capcut.com/resource/text-animation-online) names typewriter, flutter, ink print, flicker, donut, fade-in, fold, flip-up, scream, trail, glitch and dissolve. It does not explain them. Canva descriptions come from [a design blog](https://designbundles.net/design-school/how-to-animate-text-in-canva), not from Canva.

| Name elsewhere | What it does | In ClipAide? | How we can offer it | Work |
| --- | --- | --- | --- | --- |
| Fade, Rise | Appears softly, or moves up | Yes | Done | - |
| Word by word | Words appear in turn | Yes | Done | - |
| Pop (Canva) | Springs up and wiggles | No | Change the size in small steps, because the subtitle format has no spring | Easy to medium |
| Typewriter | Letters appear in turn | No | As Word by word, but per letter. Keep a letter and its marks together, as in ọ́ | Easy to medium |
| Stomp (Canva) | Large text slams down | No | Change size and opacity | Easy to medium |
| Pan (Canva) | Slides in with a fade | No | As Rise, but sideways | Easy |
| Flicker, Neon | Blinks like a bad light | No | A fixed pattern of on and off | Easy |
| Breathe (Canva) | Grows and shrinks slowly | No | First real loop animation | Medium |
| Wave, Bounce, Burst per letter | Each letter moves by itself | No | Each letter needs its own place in every engine, and spacing must match | Hard |
| Fold, flip-up | Turns in space | No | Hard to match between browser and FFmpeg | Hard |
| Glow around text | Neon edge | Partly: Bright edge, without blur | The two kinds of blur differ slightly, so compare them | Medium |

- **Structure:** separate In and Out choices would match what creators know from CapCut. We have one choice today.
- **Templates:** our title styles already do this job. After Pop and Stomp exist, add ready styles for Hook question, Price drop, Before and after, List number, Follow me and Quote.

## 5. Sounds and fonts in detail

### Sounds

CapCut's sound categories include Magic, Laugh, Transition, Fight and Horror (from a search summary of [its pages](https://www.capcut.com/tools/sound-effects)). [Another CapCut page](https://www.capcut.com/resource/best-sound-effects) names cartoon, movie, weather, trailer, explosion, vehicle, siren, fire and gun sounds. [Uppbeat](https://uppbeat.io/blog/sound-effects/sound-effects-youtubers-use) gives 14 sounds YouTubers use, and [Epidemic Sound](https://www.epidemicsound.com/youtube/transition-sound-effects/) covers sounds for cuts.

| Sound | In ClipAide? | How we can offer it | Work | Named by |
| --- | --- | --- | --- | --- |
| Whoosh, swish, riser, click, pop | Yes | Add 2 or 3 versions of Whoosh: short, deep, airy | Easy | Epidemic Sound, Uppbeat |
| Cash register, ding, bleep, typing, crickets, shutter, heartbeat | Yes | Done | - | Uppbeat |
| Explosion | Yes | Done | - | CapCut |
| Deep echo hit | Partly: Boom | Low hit with a long echo, made from scratch | Easy | [Sound directory](https://dubbingai.io/articles/en/collection/popular-tiktok-sound-effects), as "vine boom" |
| Reverse suck-in, riser with hit | No | Rising noise that stops suddenly, or ends in Boom | Easy | Epidemic Sound: reverse sounds |
| Trailer horn, horror hit | Partly: Suspense | Low, rough brass notes | Easy | CapCut: trailer |
| Boing, slide whistle | No | One moving tone | Easy | CapCut names boings. The whistle is our pick |
| Sad trombone | No | Four falling notes | Easy to medium | Our reading of Uppbeat's "meme fail" |
| Magic chime | Partly: Sparkle | Longer run of bells | Easy | CapCut: Magic |
| Punch | Partly: Thud | Thud with a sharp crack | Easy | CapCut: Fight |
| Applause, cheering | No | Many small claps can be calculated. Cheering needs a recording | Medium | Uppbeat |
| Laughter, gasps | No | Voices made by calculation sound false, so use CC0 recordings | Medium | CapCut: Laugh |
| Thunder, rain, waves, fire | No | Shaped noise | Easy to medium | CapCut, Uppbeat |
| Siren, car horn | No | Moving tones | Easy | CapCut |
| Paper rip, phone buzz | No | Shaped noise, low buzz | Easy | Our picks |
| Talking drum | No | A drum tone that bends | Medium | Our pick |
| Gunshot | No | Possible, but leave it out unless users ask | Easy | CapCut |
| "Bruh", film and TV clips | No | Do not ship. Real voices and recordings with unclear rights | - | [Remotion](https://www.remotion.dev/docs/sfx/vine-boom) lists "bruh" |
| Trending TikTok songs | No | Do not ship. Users add music in TikTok when posting | - | - |

Most rows are easy because we already have the script for making sounds. Someone must still listen to each one on a phone speaker.

### Fonts people ask for, and the free choice

CapCut publishes no list of its fonts that we could find. Its [TikTok font page](https://www.capcut.com/resource/tiktok-font-generator) names TikTok's styles: Classic, Typewriter, Handwriting, Neon and Serif. The other popular names come from vendor blogs.

| Font | Where it is named | May we bundle it? | ₦ and all our letters? | Use instead |
| --- | --- | --- | --- | --- |
| Montserrat, Inter, Anton | [Fonts guide](https://capcutguide.com/best-capcut-fonts.md) | Yes, already in ClipAide | Yes | - |
| Proxima Nova (TikTok "Classic" resembles it) | [CapCut](https://www.capcut.com/resource/tiktok-font-generator) | No, a paid font | Not checked | Montserrat, or TikTok Sans |
| The Bold Font | Common advice, no good source found | Unclear. Sites disagree | Not checked | Montserrat Black |
| Komika Axis | Common advice, no good source found | Unclear. The license text could not be opened | Not checked | Agbalumo |
| Helvetica Neue, Arial | [CapCut](https://www.capcut.com/resource/subtitle-font) | No, paid fonts | Not checked | Inter |
| Comic Sans | CapCut | No, belongs to Microsoft | Not checked | Playpen Sans, already in ClipAide |
| Poppins | [Blog](https://blitzcutai.com/blog/tiktok-fonts-capcut) | License allows it | **No.** Lacks ₦ and nearly all the letters | TikTok Sans |
| Bebas Neue | Fonts guide | License allows it | **No.** Same problem | Anton, already in ClipAide |
| Figtree, Lato | Blog, CapCut | License allows it | **No.** Same problem | TikTok Sans |
| Archivo Black, Luckiest Guy | Our check | License allows it | **No.** Same problem | Freeman, Agbalumo |
| Bangers, Oswald, League Spartan, Pacifico, Roboto | Our check | License allows it | **No.** Has ₦, lacks ṣ, ṅ and the Hausa letters | Agbalumo, Anton |
| Lobster, Baloo 2, Bungee | Our check | License allows it | **No.** Has Yoruba and Igbo letters, lacks Hausa | Agbalumo |
| Nunito | Our check | License allows it | **Almost.** Lacks only ƙ | TikTok Sans |
| Caveat | Fonts guide | License allows it | **No.** Has ₦, lacks ẹ ọ ị ụ and Hausa | Playpen Sans |

### The ten recommended fonts

| Font | Page | License | File note |
| --- | --- | --- | --- |
| TikTok Sans | [Page](https://fonts.google.com/specimen/TikTok+Sans) | [OFL](https://github.com/google/fonts/blob/main/ofl/tiktoksans/OFL.txt) | Variable |
| Danfo | [Page](https://fonts.google.com/specimen/Danfo) | [OFL](https://github.com/google/fonts/blob/main/ofl/danfo/OFL.txt) | Variable |
| Agbalumo | [Page](https://fonts.google.com/specimen/Agbalumo) | [OFL](https://github.com/google/fonts/blob/main/ofl/agbalumo/OFL.txt) | Single file |
| Tac One | [Page](https://fonts.google.com/specimen/Tac+One) | [OFL](https://github.com/google/fonts/blob/main/ofl/tacone/OFL.txt) | Single file |
| Great Vibes | [Page](https://fonts.google.com/specimen/Great+Vibes) | [OFL](https://github.com/google/fonts/blob/main/ofl/greatvibes/OFL.txt) | Single file. Never in capitals |
| Noto Sans Mono | [Page](https://fonts.google.com/noto/specimen/Noto+Sans+Mono) | [OFL](https://github.com/google/fonts/blob/main/ofl/notosansmono/OFL.txt) | Variable |
| Ojuju | [Page](https://fonts.google.com/specimen/Ojuju) | [OFL](https://github.com/google/fonts/blob/main/ofl/ojuju/OFL.txt) | Variable |
| EB Garamond | [Page](https://fonts.google.com/specimen/EB+Garamond) | [OFL](https://github.com/google/fonts/blob/main/ofl/ebgaramond/OFL.txt) | Variable |
| Freeman | [Page](https://fonts.google.com/specimen/Freeman) | [OFL](https://github.com/google/fonts/blob/main/ofl/freeman/OFL.txt) | Single file |
| Calistoga | [Page](https://fonts.google.com/specimen/Calistoga) | [OFL](https://github.com/google/fonts/blob/main/ofl/calistoga/OFL.txt) | Single file |

- **Variable** means one file holds many weights. We ship one fixed weight per font, so use a fixed version from the font's own project, or make one. Making one counts as a change, which these licenses allow.
- **How the letters were checked:** the character list Google Fonts publishes for each font, for ₦, ẹ ọ ṣ ị ụ ṅ ɓ ɗ ƙ in small and capital form, and the separate tone marks. No font was downloaded.
- **Still to check by eye:** text such as "ọ́ ẹ̀ ṣé ₦5,000" in the preview and in both exports.
- **Others that passed:** Jaro, Agu Display (Igbo and Cross River Nsibidi shapes), Sankofa Display, Science Gothic, Tiny5 (pixel letters), Noto Sans, Playfair and Roboto Serif. About 60 of the 1,961 families on Google Fonts passed.

## 6. What could not be confirmed

- **Popularity.** No source gives usage numbers. "Trending" on CapCut's pages is marketing, and the blogs do not show data.
- **CapCut's full lists.** The app was not opened. Its web pages name only some presets, disagree on categories, and rarely describe a preset. Names differ by version and country.
- **CapCut's fonts.** No official list was found. The Bold Font and Komika Axis are often said to be popular, but no reliable source was found, and their licenses are unclear.
- **The "vine boom".** Pages credit a commercial sound company, but the original source was not found.
- **Nigerian creators.** No source was found on the sounds or effects they prefer. The talking drum and the Nigerian fonts are our judgement. Ask a few users.
- **Pages that could not be opened:** Canva's, Adobe's and Kenney's own pages. Those facts come from search summaries or another site.
- **VN and DaVinci Resolve.** No official effect list was found for VN, and Resolve's was not read.
- **Instagram Edits.** Meta's page names a few effects and mentions fonts, but does not list transitions or sound effects.
- **Difficulty.** Ratings were not tested. The riskiest is making blur, glow and grain look the same in all three places.
