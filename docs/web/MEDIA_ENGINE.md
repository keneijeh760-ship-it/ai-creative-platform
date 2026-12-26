# Media engine for the web editor

Measured on 25 December 2026 on one laptop: Ryzen 5 3550H, Vega 8 and GTX 1050 graphics, Windows 11, about 3 GB of free memory.

## Decision

WebCodecs, which is the browser's own video encoder and decoder, with [Mediabunny](https://mediabunny.dev) 1.66.8 to read and write the files.

| | WebCodecs and Mediabunny | ffmpeg.wasm |
| --- | --- | --- |
| Licence | MPL-2.0. Changes to its own files must be shared, our code is unaffected. | `@ffmpeg/core` is GPL-2.0-or-later according to its npm record, which rules it out for shipped code. |
| Special headers | None | Its threaded build needs cross-origin isolation headers |
| Hardware speed | Uses the computer's video hardware where the browser offers it | Runs on the processor only |
| Memory | Streams from and to disk | Works on files in memory |

I did not run ffmpeg.wasm. The licence decided it.

## Results

| Check | Edge 159 | Firefox (Playwright build 1586) | Safari |
| --- | --- | --- | --- |
| Import H.264 and AAC in MP4 | works | works | not tested |
| Export H.264 | works | works | not tested |
| Export AAC | browser's encoder | WebAssembly encoder, loaded only during export | not tested |
| Exported frames match the cut, frame for frame | works | works | not tested |
| Sound within 10 ms of the picture | works | works | not tested |

Playwright's WebKit on Windows gives pages no private file storage, so it reached the "cannot open here" screen and nothing further. Chrome is not installed on this computer and was not tested.

One minute of noisy 1080p at 30 frames per second (61 MB) exported in 41 seconds in Edge. All Edge processes together peaked at 915 MB.

## How the export stays equal to the preview

- The export plan comes from the functions the preview uses: `planPlayback`, `visibleEntry` and `colorMatrix` in `packages/ui`.
- `apps/web/e2e/editing.spec.ts` uses a clip whose frames carry their own number, and reads all 150 numbers back from the exported file.
- `apps/web/e2e/look.spec.ts` compares the preview on screen with the exported picture, including zoom, colour and an upper track. The average difference is about 2 of 255.

## Known differences

- **Captions.** A project can hold captions, though nothing in the interface makes them. The export uses the desktop export's style (Arial Black or Arial, larger). The preview uses its own lighter style. The desktop app has the same difference.
- **Files with incomplete colour labels.** Edge shows some of these with slightly wrong colours in the preview. The export follows the label. Small files with no label at all differ a little for very strong colours.
- **Loud mixes.** The export turns down peaks that would clip. The preview does not.

## Storage

Projects are in IndexedDB. Imported media is copied to the browser's private file storage. Files over 500 MB, and files with no room for a copy, stay where they are if the browser can reopen them, which Edge and Chrome can. Browsers may clear a site's storage when a disk is nearly full, so the editor asks for protected storage at the first import. The browser may refuse.

## Licences shipped with the editor

| Package | Licence | Note |
| --- | --- | --- |
| mediabunny 1.66.8 | MPL-2.0 | |
| @mediabunny/aac-encoder 1.66.8 | MPL-2.0, containing FFmpeg's AAC encoder under LGPL 2.1 | Used only where the browser has no AAC encoder. LGPL asks for a notice and a way to get the source. Settle this before launch, or drop it and export without it in Firefox. |
| @noble/hashes 2.5.1 | MIT | |
