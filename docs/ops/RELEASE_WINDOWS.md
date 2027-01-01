# Windows installer

## Build it

On Windows x64 with Node 22.12 or later and pnpm 10.34.9:

```powershell
pnpm install --frozen-lockfile
pnpm --filter @acp/contracts build
pnpm --filter @acp/desktop package:win
```

| Result | Place |
|---|---|
| Installer | `apps/desktop/dist-installer/ClipAide-Setup-<version>-x64.exe` |
| Its SHA-256 | the same name with `.sha256` |
| Unpacked app, for a quick look | `apps/desktop/dist-installer/win-unpacked` |

- The version comes from `apps/desktop/package.json`. Raise it for every release.
- `node scripts/package-win.mjs --dir`, run in `apps/desktop`, stops at the unpacked app.
- The first build downloads FFmpeg (83 MB), Electron and the NSIS tools. Keep `apps/desktop/.cache`, `%LOCALAPPDATA%\electron\Cache` and the electron-builder cache between builds. `ELECTRON_BUILDER_CACHE` moves the last one to another disk.
- `ACP_FFMPEG_ZIP` names an FFmpeg zip that is already on the computer. The checksum must still match.
- The build stops if FFmpeg has another checksum, was built with GPL or non-free parts, or lacks an encoder that the app needs. It also stops if a bundled npm package has a GPL or unknown licence.

Do not run electron-builder directly. The script first prepares FFmpeg, the notices and the app folder.

## Check it

Run this on a computer where ClipAide is not installed:

```powershell
pnpm --filter @acp/desktop check:installer <installer.exe> <empty folder> <clip.mp4> [folder with the speech files]
```

It installs for the current user into that folder, starts the app with only the Windows folders on PATH, imports the clip and exports it through the real windows, and uninstalls. It fails if anything stays behind or if the user's projects are gone. The last argument is a folder with `whisper-bin-x64.zip` and `ggml-small.en-q5_1.bin`; with it the check also downloads, cancels and continues the speech set-up.

### Last result

1 January 2027, version 0.2.2, on the development computer, with the speech set-up: passed.

- Installer: 241,805,533 bytes, not signed, SHA-256 `f79f32688bbd8ef6c3f1b8f820011251e0c7c57f034d6c2ba2b3697322787622`.
- It installed, started in 4.4 s, set up speech recognition after a cancelled download, imported a clip and exported 59.7 s of 1920x1080 video with sound in 42 s. After the uninstall the projects stayed.
- The packaged app, started without speech files, asked for them at "make this good", got them from the internet in about 3 minutes, and then made and exported the edit with the real AI.
- Version 0.2.1 edited without captions on a tester's new computer, because the assistant did not ask for the speech files.

Before that:

1 January 2027, version 0.2.1, on the development computer, without the speech set-up: passed.

- Installer: 241,788,974 bytes, not signed, SHA-256 `904c7b544ff94b0ccc6cb919246c30fb5f699934e48ef0d8982a03ed595fc6b8`.
- It installed, started in 3.1 s, imported a clip and exported 59.7 s of 1920x1080 video with sound in 40 s.
- After the uninstall the projects stayed.
- The packaged app also made and exported an edit from "make this good" with the real AI.

Before that:

26 December 2026, version 0.1.0 with the name ClipAide, on the development computer (Windows 11 Pro, build 26300): passed twice in a row, with the speech set-up.

- Installer: 147,476,721 bytes, not signed, SHA-256 `96e846e8f343b89e575b7e251e75132eb21e073185dd93f6c998d03abf26ad7e`. A new build has a different checksum.
- Export of a clip of 7.2 s: H.264 1920x1080 with 216 frames and AAC sound, made with the FFmpeg in the app.
- The speech files came from a server on the same computer, not from the internet.
- After the uninstall the program folder, the uninstall entry and the shortcuts were gone. The projects stayed.
- The start screen usually came after 2 s, but twice, on the first start of a new build, after 22 and 35 s. We think that Windows was scanning the new files, but did not check.
- Earlier runs with the speech set-up failed at the file dialog. The app had opened it; the check script confirmed it too early and could not recover. The script now closes the message that is in the way.

Not tested: a clean computer, a computer without the Visual C++ runtime, a Windows N edition, the SmartScreen window, a signed build, and the speech download from the internet inside the installed app.

## What gets installed

| | |
|---|---|
| Name | ClipAide |
| Where | `%LOCALAPPDATA%\Programs`, for the current user, without an administrator. The user can choose another folder or all users |
| Projects and settings | `%APPDATA%\ClipAide`. An uninstall leaves them in place, with the speech files |
| appId | `com.clipaide.desktop`, set on 26 December 2026, before any release. Users never see it. Windows and the installer use it to find an earlier version, so it must not change after the first release |
| Sign in | Hidden, because no server is online. Setting `ACP_API_URL` brings it back; a hosted service will need a built-in address |

## FFmpeg

The exact file is pinned in `apps/desktop/scripts/ffmpeg-build.json`.

| | |
|---|---|
| Build | `ffmpeg-n9.1-7-gb19b76de55-win64-lgpl-shared-9.1.zip`, made by BtbN on 30 November 2026 |
| Link | https://github.com/BtbN/FFmpeg-Builds/releases/tag/autobuild-2026-11-30-12-45 |
| SHA-256 | `6a8af335105d39a89a4314b03d913e5e2d37a54301ba3c88e9d4a02b04fdced7` |
| Licence | LGPL version 3 or later. No `--enable-gpl`, no `--enable-nonfree`. The libraries are separate DLL files that a user can replace |
| Licence text | `resources\ffmpeg\LICENSE.txt` (LGPL 3) and `GPL-3.0.txt`, which the LGPL refers to |
| Source of FFmpeg | https://github.com/FFmpeg/FFmpeg/commit/b19b76de5528db185d0887a931957afbb16d3194 |
| Build scripts and versions of all libraries | https://github.com/BtbN/FFmpeg-Builds/archive/refs/tags/autobuild-2026-11-30-12-45.tar.gz |

BtbN deletes daily builds after about two weeks and keeps the last build of a month for longer, so a month-end build is used. **Attach the FFmpeg zip, the FFmpeg source archive and the build scripts to our own GitHub release.** Then the source stays available as long as we offer the installer, whatever others delete.

### Encoders

The app used `libx264`, which is GPL. The LGPL build does not have it. The app now asks FFmpeg what it has: with `libx264` present, as on a developer's computer, it uses that; otherwise it uses `h264_mf`, the H.264 encoder that is part of Windows. Sound uses FFmpeg's own AAC encoder.

Measured on 25 and 26 December 2026 on the owner's Windows 11 computer, 1920 x 1080 at 30 frames a second, 5 seconds. VMAF and SSIM compare with the source, higher is better. The two clips are drawn by FFmpeg, not filmed.

| Encoder | Moving pattern with noise | Hard edges |
|---|---|---|
| `libx264`, veryfast, as before | 2.4 Mbit/s, VMAF 70.4, SSIM 0.968 | 5.4 Mbit/s, VMAF 73.6, SSIM 0.980 |
| **`h264_mf`, quality 50, now used for exports** | 3.7 Mbit/s, VMAF 70.7, SSIM 0.965 | 7.8 Mbit/s, VMAF 74.3, SSIM 0.975 |
| `h264_mf`, quality 60 | 5.8 Mbit/s, VMAF 73.8, SSIM 0.967 | 10.1 Mbit/s, VMAF 75.0, SSIM 0.978 |

So exports look about the same and the files are about half as large again. Every frame arrived and the length was right. 128 x 72, 640 x 360, 1280 x 534, 1080 x 1080, 1080 x 1920, 3840 x 2160 and 2160 x 3840 all worked. The same encoder in graphics card mode failed on this computer, so it is not used.

- **FFmpeg filters.** Some FFmpeg filters are GPL as well and are missing here. The colour correction used one of them, `eq`, and would have failed in the installed app; it now uses `lutyuv` with nearly the same result (38 dB PSNR or better against `eq` in five settings). Do not use `boxblur`, `eq`, `hqdn3d`, `cropdetect`, `delogo`, `perspective`, `smartblur`, `pullup`, `vidstabdetect` or `rubberband`. For a blur, `gblur` works.
- After every change to an FFmpeg command, run the media tests with the FFmpeg that is shipped: set `FFMPEG_PATH` and `FFPROBE_PATH` to the files in `apps/desktop/dist-package/ffmpeg/bin`, then `pnpm --filter @acp/media-local test`.
- Windows N editions have no media features until the user installs the Media Feature Pack. The export then says so. This message was not tested on an N edition.
- `ACP_HW_ENCODE=1` still picks a graphics card encoder. It is off by default.

## Speech recognition

Not in the installer. The user downloads it from **About, Set up speech recognition**, after seeing the size and the source. Any screen can open the same window: `SpeechSetupDialog` in `packages/ui/src/setup`. `useSpeechSetup().ready`, or `platform.speech.status()` with `phase === 'ready'`, answers whether it can run.

| File | Size | SHA-256 |
|---|---|---|
| whisper.cpp b5130, `whisper-bin-x64.zip`, from GitHub, MIT | 8,573,270 bytes | `f9ec6c52a2e949b62ab51fa21d0d497958f9e41c3010c157c4e42932d5316f3c` |
| `ggml-small.en-q5_1.bin`, from Hugging Face at a fixed commit, MIT | 190,098,681 bytes | `bfdff4894dcb76bbf647d56263ea2a96645423f1669176f4844a1bf8e478ad30` |

- The files go to `speech` in the app's data folder. An unfinished download stays there and goes on later, also after a restart. A file with a wrong checksum is deleted.
- The program needs the **Microsoft Visual C++ runtime**, which a new Windows computer may not have. The app starts the program once before it calls it ready. If the runtime is missing, the window says so and opens Microsoft's page. That installer asks for an administrator. We do not ship the runtime files, because Microsoft allows that only under the Visual Studio licence; the owner can decide to accept it and include them.

## Notices

`resources\THIRD_PARTY_NOTICES.txt`, also under **About, Licences**. The build writes it from the packages whose code is really in the app. The licence texts of the libraries inside FFmpeg are in `apps/desktop/licenses/ffmpeg`, taken from the source versions named by the build scripts. When FFmpeg changes, renew that folder.

Known gaps: the Rust libraries `librsvg` and `rav1e` contain many small crates whose texts are not in the folder; the texts of code nested inside other libraries were not collected; and the npm package `@ai-sdk/provider-utils` ships no licence file, so only its licence name (Apache-2.0) is given.

## Crash reports

Off by default. **About** has the switch. When it is on, the time, the app, Electron and Windows versions and the error text go to `diagnostics\crashes.jsonl` in the data folder. File paths are removed. Nothing is sent: the user opens the folder and sends the file. A crash inside Chromium or a driver leaves only its type and exit code, not a memory dump, because a dump can hold private content.

## Signing

The installer is **not signed**. It works, but a user who downloads it with a browser sees this:

1. The browser may say that the file is not commonly downloaded and hide the button to keep it.
2. Windows shows a blue window, "Windows protected your PC", with "Unknown publisher". The user must choose **More info**, then **Run anyway**. The exact words differ between Windows versions.
3. Computers with Smart App Control, and managed work computers, can block it with no way to continue.

Each new unsigned file starts again without a reputation. Tell testers about this before they download, and publish the SHA-256 next to the file.

| Option | Cost | For a Nigerian owner | Warning |
|---|---|---|---|
| Microsoft Store, as MSIX | free, with free registration | Listed as worldwide | none |
| SignPath Foundation | free | Only for open source projects under an approved licence, without proprietary parts. Fits only if the product becomes open source. The certificate names SignPath | until the file has a reputation |
| Standard (OV) certificate | about $150 to $300 a year according to Microsoft | Available worldwide, after an identity check. The key must be on a hardware token or a cloud service | until the publisher has a reputation |
| Azure Artifact Signing | about $9.99 a month | Not available: organisations in the US, Canada, EU and UK, individuals in the US and Canada | until the publisher has a reputation |
| EV certificate | from about $400 a year | Not worth it: since 2024 it no longer removes the warning | the same |

Source for the prices and countries: https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options, updated 10 November 2026.

**Recommendation within the budget:** give testers the unsigned installer with clear instructions, and put the app in the Microsoft Store as described in [MICROSOFT_STORE.md](MICROSOFT_STORE.md). Starting FFmpeg from inside such a package is untested.

With a certificate file, set `CSC_LINK` and `CSC_KEY_PASSWORD` as secrets for the same build command; electron-builder then signs the app, the installer and the FFmpeg programs. This was not tested, because there is no certificate. A token or cloud key needs its own signing step.

## Update check (design only, not built)

Nothing in the app looks for updates. The plan:

1. **Ask first.** After the second start the app asks once: "Look for new versions once a day?" No is the default. It can be changed in About, which also has "Check now".
2. **Request.** The main process, not the window, sends `GET https://api.github.com/repos/<owner>/<repo>/releases/latest` at most once a day, with a general User-Agent and no user or device id. GitHub sees the IP address, and the question says so. The repository with the releases must be public. No token may be in the app.
3. **Compare.** Accept only a tag of the form `v1.2.3` that is higher than the running version. Skip drafts and test releases. On any error, stay silent and try the next day.
4. **Show.** A small line on the start screen: version, size, and a button that opens the release page in the browser. Never during an export and never a window in the way.
5. **No automatic install while the app is unsigned.** With `electron-updater`, whoever controls the GitHub account could put a program on every computer, and nothing would check who made it. After signing starts, `electron-updater` can download and install, with the publisher name checked and the user choosing when.
6. **Withdraw.** To stop a bad version, mark the release as a pre-release; "latest" then points to the one before it.

The build sets `publish: null` and makes no update files. Turning updates on later needs `nsis.differentialPackage`, `latest.yml` and the `electron-updater` package.

## What a lawyer must confirm before any sale

1. **H.264.** Exports use the encoder in Windows. We found no statement from Microsoft that its patent licence covers another maker's paid product. Does ClipAide need its own licence from Via LA for encoding, and for the H.264 decoder in FFmpeg and in Electron? Via LA lists no royalty for the first 100,000 units a year; is a signed licence still needed?
2. **AAC.** Exports use FFmpeg's own AAC encoder, which brings no patent licence. Via LA lists a fee per unit from the first unit. Does it apply to free downloads? Would `aac_mf`, the encoder in Windows, change the answer?
3. **Other formats in the FFmpeg file.** The build also contains decoders and encoders that the app does not use, such as HEVC, VVC, AC-3 and OpenH264 compiled from source, which Cisco's paid licence does not cover. A smaller build of our own would remove them. Is that needed?
4. **LGPL.** We ship separate DLLs, the licence texts, the exact source and a way to replace the files. Is that enough, with FFmpeg run as a separate program? Our terms must not forbid changing FFmpeg or studying how it works with the app.
5. **Notices.** Is the notices file complete, given the gaps listed above?
6. **Names.** Is "ClipAide" free to use, and which legal name goes in the copyright line and on a certificate?
