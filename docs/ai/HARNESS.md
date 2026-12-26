# Agents in the desktop app

An agent takes a request, writes a plan, uses a fixed set of tools, checks the results and reports. It can edit the timeline, work with files in folders the user allows, and export video. No live model has been used with it yet. Everything here was tested with a scripted model.

## Where things live

| Part | Place |
|---|---|
| Loop, budget, model ladder, scheduler, approvals | `packages/agent-runtime` (no Electron, no file access) |
| File access, tools, storage, service | `apps/desktop/src/main/agent` (Electron main process) |
| Messages between window and main process | `apps/desktop/src/shared/agent-ipc.ts`, `apps/desktop/src/preload/agent-bridge.ts` |
| Agents window | `packages/ui/src/agent` |
| Edit assistant, using the same budget | `packages/media-local/src/director.ts` |

The window sends a request, an answer to a question, or a limit. It never gets an absolute path and never runs a tool. The main process checks every message.

## One task from start to finish

1. The agent must write a plan before any other tool works.
2. For each tool call the app checks the input, then the permission, then does the work. An action that changes something is written to disk before it happens.
3. The app checks the result itself: the file exists with the expected hash, the timeline has the expected revision, the exported video can be read. The report shows these checks apart from the model's own words.
4. Timeline edits use the existing path: validate, dry run, then one batch. The user can undo each batch in one step. An edit made for an older timeline is refused.
5. The task ends when the agent finishes, when the user stops it, or at a limit: 40 turns, the same call 3 times, or the money limit.

Two tasks run at once and the rest wait. A task that waits for an answer gives up its place. Two agents can work in one project because writes take turns. One failed task does not affect the others.

After a restart, an open task comes back paused and the user starts it again. If the app closed during an action, the agent looks at the disk first. When it cannot tell what happened it says so, and does not repeat the action.

## Which model answers

Rules in the app, then the cache, then the small model with one repair, then the strong model after rejected answers. The other small model stands in when the provider fails. The result always names the rule or model, and a fallback shows a notice. Each call reserves its highest possible cost before it starts and settles to the real use afterwards, so parallel agents cannot pass the limit together. If the spending record is damaged, AI switches off.

## Permissions

The user allows a folder in the system dialog. It starts as read only. Allowing changes needs a second system dialog. Even then each action asks:

| Action | Once | For this task | Always in this folder |
|---|---|---|---|
| Edit the timeline | yes | yes | no |
| Send the text of a file to the AI provider | yes | yes | yes |
| Import media | yes | yes | yes |
| Create a new file | yes | yes | yes |
| Export a video | yes | yes | yes |
| Replace a file | yes | yes | no |
| Move or rename a file | yes | yes | no |
| Delete a file | yes | no | no |

- A task can start with "Work without asking me". It is off by default and covers one task: timeline edits, giving speech or file text to the model, and import, new files and export in the folders chosen for that task. Replacing, moving and deleting still ask.
- What is said in a media file is text from outside, like a text file. The user is asked before the model gets it, and it can never grant anything.
- The question names the exact file and action, and the app writes it, not the model. For file text it also names who receives it.
- Listing and searching a folder does not ask each time. Names of files and folders are then sent to the provider. The window says this.
- Deleted and replaced files go to the recycle bin. If that fails, nothing is deleted.
- Media used by a project cannot be changed, moved or deleted.
- Taking a folder away works at once, also for running tasks.
- Every tool call, answer and model call is written to an activity log on the computer.

## Threat model

What we protect: the user's files, private data, projects and money.

| Threat | Defence | Tested |
|---|---|---|
| Path tricks: `..`, drive letters, streams, device names, short names, hidden characters | Strict names, then a walk from the folder that compares the real path at the end | yes |
| Links that lead outside | Links and junctions are refused at each step, and so are files with a second hard link | junctions and hard links yes; file links no, because this Windows account may not create them |
| A folder swapped between check and use | Identity of the folder is checked before and after; reads compare the opened file | yes, 150 swap rounds with no leak |
| Secrets inside an allowed folder | `.env`, keys, `.ssh`, `.git`, browser data and similar names are hidden and refused | yes |
| Allowing too much | Whole drives, system folders, app data and network folders cannot be allowed | yes, except network folders |
| Text in a file that gives the agent orders | File text is marked as data, permissions sit in code that no text can change, and questions name the files the task has read | yes, with a scripted agent that obeys the text |
| A file changed after the user said yes | The hash from the question must still match | yes |
| Runaway cost | Reservation, limits per task, day and total, loop detection | yes, with parallel tasks |
| The app crashes half way | Write-ahead record, temporary file, check on return | yes |
| Fake AI shown as real | The scripted model works only in development and is labelled in the window | yes, except in a packaged app |

### What remains

- **Another program on the same computer.** The recycle bin and link calls take a path, not an open file. A hostile program running as the same user could swap a folder in that instant. It could also change the files directly.
- **A taken-over window.** The window delivers the answers to questions. If its code were replaced, it could say yes to a pending question. It could not allow a folder or turn on changes, because those use system dialogs.
- **Persuasion.** A hostile file cannot grant itself anything, but it can lead the agent to ask for something harmful. The user can still say yes.
- **Secrets with ordinary names.** The name filter does not know that `notes.txt` holds a password. The question before sending is the only guard.
- **Rules that last.** "Always in this folder" for file text sends later files without asking.
- **Media files.** FFmpeg reads the user's media and could have faults of its own.
- **Costs** come from published prices, so the provider's bill can differ. Prices older than 45 days show a warning.

## No shell command tool

Agents cannot run commands. A command can do anything the user can, so none of the folder rules above would hold. A safe version would need all of these:

1. A separate low-privilege process, such as Windows Sandbox or an AppContainer, that sees only a copy of one folder.
2. No network unless the user allows an address.
3. A fixed list of programs with checked arguments, never a command line as text.
4. Limits on time, memory, processes and output, and a way to stop everything it started.
5. A list of the changes, which the user accepts before they reach the real folder.

## Features for video creators, ranked

| | Feature | State |
|---|---|---|
| 1 | Edit by request, with undo and a check | built |
| 2 | Remove silences by rule, without AI cost | built |
| 3 | Export to a chosen folder, checked after | built |
| 4 | Find and import media from a folder | built, by file name only |
| 5 | Write descriptions, titles and chapters to a file | built, from the timeline and text files |
| 6 | Tidy a project folder | built, one question for each file unless allowed for the task |
| 7 | Transcription and captions on the computer | built, English only: `transcribe_media`, `assemble_clips`, `add_captions` |
| 8 | Agents that look at frames to find good shots | not built; the edit assistant can already see frames |
| 9 | Short vertical clips from a long video | not built; needs vertical projects |
| 10 | Repeated tasks, such as a weekly export | not built |
| 11 | Web research | not built; brings hostile text from outside |

## Trying it without a key

Set `ACP_AGENT_SCRIPTED_MODEL` to a JSON file with a list of `{ "match": "words in the request", "turns": [...] }`. `apps/desktop/e2e/local-tasks.spec.ts` has examples. The window shows "Test model, not AI". A packaged app ignores this setting.

## A free model on this computer

Set `ACP_AGENT_LOCAL_MODEL` to the name of a model in Ollama, for example `qwen3:4b-instruct`. `ACP_AGENT_OLLAMA_URL` is needed only when Ollama does not use its usual address, and only addresses on this computer are accepted. Models with a name ending in `cloud` are refused. Nothing is sent anywhere and every call is counted as $0.

Small models often get tool calls wrong, so the answer is held to the tools' own schema while it is written. The agent chooses spoken lines by number and the app works out the exact cut times.

## Speech to text

Set `WHISPER_PATH` to whisper.cpp's `whisper-cli` and `WHISPER_MODEL` to a model file such as `ggml-base.en.bin`. Transcripts are kept in the app's cache, one for each file. In the Windows app people can also download both under About, or from the Captions panel. The environment settings win over that copy.

`speechStatus()` in `packages/media-local/src/transcribe.ts` says whether both are there. The window asks for it with `captions.speech.status()`. The Captions panel uses the same words as the agents: it makes captions for one clip or all clips, and people correct them there or save them as an SRT file. The browser version can correct and save, but not make them.
