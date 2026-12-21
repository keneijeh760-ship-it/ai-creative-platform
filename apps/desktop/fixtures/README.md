# Desktop media fixtures (ADR-026 spike)

Keep short sample clips **out of git** if they are large. Place local test files here for S1–S4 spikes:

- `talking-head.mp4` (~15–30s)
- `broll.mp4`
- `music-bed.mp3` (optional)

Import via **Import local** in the Media bin — masters stay on disk and are never sent through `CreateUploadIntent` / S3.
