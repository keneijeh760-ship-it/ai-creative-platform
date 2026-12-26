# ClipAide

A video editor that does the first cut for you. Tell it what you want, by typing or by voice, and it cuts, trims and captions your clips. You see every change by the assistant before it touches the timeline, and one undo takes it back. Your videos stay on your computer.

**Status:** test version, not on sale yet. Payments run in Paystack's test mode only.

| Part | Where it runs | State |
|---|---|---|
| Windows app: timeline, captions, voice, assistant and agents | the user's computer | installer built and checked on one computer, not signed |
| Browser editor: the same timeline, without AI | the user's browser | tested in Edge, Chrome and Firefox on Windows |
| AI server: licence keys, spending limits, payments, model calls | Cloudflare Workers | running at a test address |
| Website | static pages | built, not published |

## How the AI works

- The app sends text and sometimes small still pictures, never whole videos. An agent asks before it sends what is said in a clip or the text of a file.
- Requests go to the AI server, which holds the provider key, counts the cost and stops at a limit for each user.
- GPT-6 Luna does almost everything. Claude Haiku 5.5 steps in when it fails, and Claude Sonnet 5.6 after rejected answers. Scores and costs: [MODEL_AND_BUDGET.md](docs/ai/MODEL_AND_BUDGET.md).
- Speech, for captions and for voice, is written down on the computer by whisper.cpp. It understands English only.
- Without a plan, built-in rules answer simple requests. The app says that they are not AI.

## Code

| Path | What it is |
|---|---|
| `apps/desktop` | Windows app (Electron), its installer and its real-app tests |
| `apps/web` | browser editor |
| `apps/site` | website |
| `apps/ai-server` | AI server |
| `packages/ui` | screens shared by the app and the browser editor |
| `packages/media-local` | FFmpeg export, captions, speech, and the assistant's planning |
| `packages/agent-runtime` | agents, model clients, prices and budgets |
| `packages/contracts` | types and schemas shared by all of them |
| `apps/api`, `services/ai-worker`, `infra` | an earlier cloud system that ClipAide does not need: [CLOUD_SYSTEM.md](docs/engineering/CLOUD_SYSTEM.md) |

## Run it

You need Windows 11, Node.js 22.12 or later, pnpm 10.34.9 and [FFmpeg](https://ffmpeg.org/download.html) on PATH.

```powershell
pnpm install
pnpm --filter @acp/contracts build
pnpm --filter @acp/desktop build
pnpm --filter @acp/desktop dev     # Windows app
pnpm --filter @acp/web dev         # browser editor
pnpm --filter @acp/site dev        # website
pnpm --filter @acp/ai-server dev   # AI server with made-up AI and payments
```

To use real AI without the server, set `OPENROUTER_API_KEY` and `ACP_LOCAL_DIRECTOR_MODE=vision` before starting the app. This spends your own credit. [`.env.example`](.env.example) lists the other settings.

## Test it

```powershell
pnpm lint; pnpm typecheck; pnpm test
pnpm --filter @acp/desktop exec playwright test local-   # the real app; build it first
pnpm --filter @acp/web exec playwright test --project=edge
pnpm --filter @acp/site exec playwright test
```

`local-first.spec.ts` and one test in `local-projects.spec.ts` also need the cloud system. The voice and speech tests need `WHISPER_PATH` and `WHISPER_MODEL`, and are skipped without them.

## Release it

- [DEPLOYMENT.md](docs/ops/DEPLOYMENT.md): website and AI server
- [RELEASE_WINDOWS.md](docs/ops/RELEASE_WINDOWS.md): installer, signing and licences
- [AI_SERVER.md](docs/ops/AI_SERVER.md): secrets, payments and daily work
- [LAUNCH_CHECKLIST.md](docs/web/LAUNCH_CHECKLIST.md): what is still missing before the website goes public
- [TESTER_GUIDE.md](docs/ops/TESTER_GUIDE.md): text to send with the installer

Merging into `main` runs the checks, and then the deploy workflows start. They do nothing until the owner has stored the Cloudflare settings in GitHub.
