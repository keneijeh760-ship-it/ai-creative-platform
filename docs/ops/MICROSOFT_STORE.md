# Put ClipAide in the Microsoft Store

The Store signs the app, so people who install it from there get no warning from Windows.

## What only the owner can do

1. Do not open an account before the business is registered. The free sign-up starts at https://storedeveloper.microsoft.com. An **Individual** account is for apps that are not part of a business, and it cannot be changed to **Company** later. A Company account needs proof of a registered business. Ask storesupport@service.microsoft.com first whether a CAC business name certificate is enough.
2. Choose **Apps and games**, **New product**, **MSIX or PWA app**, and reserve the name **ClipAide**.
3. Open **Product identity** and copy three values: `Package/Identity/Name`, `Package/Identity/Publisher` and `Package/Properties/PublisherDisplayName`. They are not secret.

## Build the package

```powershell
$env:STORE_IDENTITY_NAME = '<Package/Identity/Name>'
$env:STORE_PUBLISHER = '<Package/Identity/Publisher>'
$env:STORE_PUBLISHER_NAME = '<PublisherDisplayName>'
pnpm --filter @acp/desktop package:store
```

The file is `apps/desktop/dist-installer/ClipAide-Store-<version>-x64.appx`. It is unsigned on purpose: the Store signs it.

**Test it before the first submission.** The app runs inside a container there. Install the package on a Windows computer with Developer Mode on, make a short video with captions, and export it. Nobody has done this yet.

## The submission

| Field | Text |
|---|---|
| Category | Photo & video, Video editor |
| Price | Free |
| Short description | Edit video on your own computer. No upload, no watermark. |
| Privacy policy | the address of the privacy page. The Store refuses the app without it, so the website comes first |
| Support contact | the support email |
| Restricted capability `runFullTrust` | ClipAide is a desktop program made with Electron. It starts FFmpeg, which is in the package, to read and export video files that the user chooses. |

Description:

> Cut, arrange and export videos on your own Windows computer. Your files stay where they are.
>
> - Split, trim and layer video, sound and pictures
> - Wide, vertical, portrait and square videos
> - Captions made from English speech on your computer, which you can correct
> - Nine looks and eighteen sound effects
> - MP4 export without a watermark
>
> This is a beta. Keep your original files.

Use at least one picture of 1366 x 768 or larger. Answer the age rating questions for an app without content of its own.

## Before you submit

- The app offers to download the speech recognition program. The rules of the Store about programs that download other programs may apply. If Microsoft refuses it, the program has to go inside the package.
- If the package sells a plan, say so under **In-app purchases** and name Paystack. Without an AI server address in the build there is nothing to buy.
- Raise the version in `apps/desktop/package.json` for each submission.
