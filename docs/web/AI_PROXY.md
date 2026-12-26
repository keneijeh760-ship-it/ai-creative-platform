# Where AI connects to the web editor

Status: the server is built and tested on one computer, and not deployed. See [`docs/ops/AI_SERVER.md`](../ops/AI_SERVER.md). The desktop app can use it. The web editor is not connected: it has only the built-in rules, and it says so in the assistant panel.

## The rule

Everything in the web app can be read by anyone who opens it. A model provider key placed there will be copied and used by strangers at our cost. So the browser talks to a small server of ours, and only that server holds the key.

## The seam

`apps/web/src/platform/planner.ts` defines it:

```ts
export interface EditPlanner {
  propose(input: {
    instruction: string;
    range: EditRange;
    content: LocalProjectContent;
    assets: LocalMediaAsset[];
    signal: AbortSignal;
  }): Promise<LocalEditProposalView>;
}
```

`RulePlanner` implements it today. An AI version would be a second class, chosen in `createWebPlatform`. The review card, Apply, Reject and undo stay as they are, because a planner only returns a proposal and never touches the timeline.

## What the second planner does

1. Build a small summary from `content` and `assets`: track and clip ids, times, file kinds, silence ranges. `timelineSummary` in the desktop director already makes most of it. File names can hold personal details, so replace them with short labels before sending.
2. `POST` it with the instruction to our server and pass `signal`, so Stop ends the request.
3. Check the answer with `TimelineEditAction` from `@acp/contracts`. Reject anything that does not parse. Then use `toTimelineEditActions`, as the rules do.
4. Return the proposal with its real source. If the server fails, say so and offer the rules as a separate choice. Never swap in rules silently.

No video, picture or sound needs to leave the browser for this. If a later feature needs frames or speech, ask first and say exactly what will be sent.

## What the server must do

All of this is in `apps/ai-server`. A person is known by a licence key, so the web editor also needs a place to enter one. `ServerModelClient` in `packages/agent-runtime` sends the requests.

- Hold the key, pick the model and cap the tokens for each request. The router in `packages/agent-runtime` belongs there.
- Know who is asking, and enforce a daily limit per person and a hard monthly limit for the whole service. An open endpoint can empty a small budget overnight.
- Accept requests from our site address only, limit the request size, and keep no instructions in logs.

## Changes needed when it arrives

- `connect-src` in `apps/web/vite.config.ts` must list the server address. Today it allows nothing outside the site, and that protects users.
- `getLocalDirectorStatus` must report the real mode, so the panel stops saying "not an AI model".
- The privacy page and the assistant text on the website must change in the same release.
