# Design research for the website

All pages were opened on 25 December 2026 in Edge at 1280 by 800. I looked at the first screen and one screen further down, and read the headings of the whole page. Only principles were taken. No code, pictures or wording were copied.

| Site | What it does | What we took or avoided |
| --- | --- | --- |
| [Descript](https://www.descript.com/) | One strong colour field, then the product cut off by the bottom of the first screen | Took: one owned colour, and the product visible before any scrolling |
| [CapCut](https://www.capcut.com/) | "Try online" and "Download" side by side | Took: both routes together. Avoided: one word of the headline in another colour |
| [DaVinci Resolve](https://www.blackmagicdesign.com/products/davinciresolve) | Very long page, one section for each job in the program | Took: features grouped by job. Avoided: 23 screens of it |
| [Runway](https://runwayml.com/) | Left aligned headline, one large picture | Took: calm type and left alignment |
| [OpusClip](https://www.opus.pro/) | A working input in the first screen | Took: let people do something before they read. Avoided: numbers of users, which we do not have |
| [Captions](https://www.captions.ai/) | A pause button for its moving row | Took: every moving thing can be paused |
| [VEED](https://www.veed.io/) | Shows results, with local faces and styles | Took: footage that belongs to the audience |
| [Kapwing](https://www.kapwing.com/) | Bright field with an input on it | Avoided: heavy media. The page reported over 200 MB of files |
| [Cursor](https://cursor.com/) | Little copy, large working product views | Took: show the real interface, large |
| [Linear](https://linear.app/) | Product capture under a short headline, exact spacing | Took: short sentences. Avoided: near-black page with one accent, which many software sites now share |

Galleries: the [Awwwards software list](https://www.awwwards.com/websites/software/) gave names but no detail that changed a decision. [Land-book](https://land-book.com/) refused an automated visit.

## Principles

1. The first screen is the product, and it works. Visitors can split and trim before they read a second sentence.
2. Say the one thing other online editors cannot: the footage is not uploaded. Show it with two bars drawn to scale.
3. One idea for each section, and no section that repeats another.
4. State limits as plainly as features. There is a "Not here yet" list.
5. Spend very little of the visitor's data.

## Art direction

A yellow field with a black desk set into it. The yellow is the editor's playhead colour. Yellow with black stripes is also the look of a Lagos bus, and one crosses the bridge in the demo footage. The desk is the editor itself. The sections between them are plain white and pale blue-grey.

- **Type:** Archivo (SIL Open Font License 1.1), one variable file cut down to 31 KB. Headings are set wide and heavy, close to transport lettering. Text uses the normal width.
- **Footage:** four scenes drawn by code: a bridge at sunrise, a market from above, a free kick, a road at night. The same scenes were rendered to MP4 and edited in the real web editor for every screenshot.
- **Motion:** the demo plays once and stops. Moving between pages uses the browser's own crossfade. People who ask for less motion get neither.

## Page weight

Budget: 150 KB for any page of the website and 500 KB to open the editor, including its video worker. The build stops if the editor goes over the figure shown on the home page.

Measured on 25 December 2026 with the production build in Edge, on an emulated 400 kbit/s connection. Compressed sizes, whole page scrolled.

| Page | At 360 px | At 1280 px | Largest item painted (360, 1280) |
| --- | --- | --- | --- |
| Home | 101 KB | 143 KB | 1.4 s, 1.3 s |
| Features | 49 KB | 92 KB | 1.1 s, 1.0 s |
| Editor, first load | 231 KB | 231 KB | 5.6 s, 5.6 s |

The editor fetches about 194 KB more when the first file is imported. Firefox also fetches an AAC encoder at the first export. Images and type on the site are our own or under the SIL Open Font License; the licence text ships at `/fonts/OFL.txt`.
