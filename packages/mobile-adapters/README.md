# Mobile adapters (M16)

Local-first mobile runners share the same composition snapshot + edit proposal contracts as desktop (`@acp/media-local` / `@acp/contracts`).

| Platform | Engine id | Native stack | Status |
|---|---|---|---|
| iOS | `avfoundation-ios` | AVFoundation + VideoToolbox | Contract stub (`AvFoundationMediaEngine`) |
| Android | `media3-android` | Media3 / MediaCodec | Contract stub (`Media3MediaEngine`) |
| Desktop | `ffmpeg-desktop` | FFmpeg (+ optional HW encode) | Implemented |

## Vertical slice (v1)

1. Import local media (device library / Files) → register `LOCAL_ONLY` asset binding (same shape as desktop).
2. Build portable `MediaIndex` on-device (no master upload).
3. Run mock/vision director with bounded frame packs.
4. Apply timeline commands against the shared graph API.
5. Render via the platform `MediaEngine` (not FFmpeg on device).

Until native apps land, desktop remains the proving ground; these stubs keep the boundary explicit so mobile work does not fork the graph.
