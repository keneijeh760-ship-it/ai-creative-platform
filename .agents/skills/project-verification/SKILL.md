---
name: project-verification
description: Select and run the smallest relevant verification for this repository. Use when a task asks to verify local editing, desktop Playwright, cloud isolation, builds, typechecks, lint, or to report what was actually executed.
---

# Project verification

This skill selects and runs verification. It does not authorise implementation, repository operations, or scope expansion.

Read [`AGENTS.md`](../../../AGENTS.md) first. Owner approval still controls scope. Do not treat a passing command as permission to continue into unrelated work.

## 1. Identify the affected surface

Name the surface before choosing a command:

| Surface | Typical paths | Default harness |
|---|---|---|
| Local project store and IPC | `apps/desktop/src/main/local-*.ts` | Desktop `node:test` files |
| Local editor UI | `packages/ui/src/screens/Local*.tsx`, `localTimelineMath.ts` | `@acp/ui` Vitest |
| Desktop shell and preload | `apps/desktop/src/main/main.ts`, `preload.ts`, `shared/bridge.ts` | Typecheck, then relevant Playwright |
| Cloud editor and API client | `packages/ui` cloud screens, `apps/api` | UI Vitest, API Jest, cloud Playwright |
| Contracts | `packages/contracts` | `@acp/contracts` Vitest |
| Local media | `packages/media-local`, `apps/desktop/src/main/local-media.ts` | `@acp/media-local` Vitest and relevant desktop tests |
| API unit or integration | `apps/api` | `@acp/api` Jest |
| Python AI worker | `services/ai-worker` | `pnpm test:ai-worker` |
| Cloud generation journey | desktop e2e `journey.spec.ts`, `workspace.spec.ts` | Playwright after services are up |

If the change is documentation or skill configuration only, do not run product tests merely to appear thorough. Report that product tests were out of scope.

## 2. Select the smallest relevant tests

Run the narrowest harness that can fail for the change.

1. Prefer one package or one spec file over `pnpm test` or `pnpm test:e2e`.
2. Add a second harness only when the change crosses a surface boundary.
3. Run the full suite only when the owner task asks for it, or when the change is repository-wide and a smaller set cannot cover it.
4. Record skipped harnesses as unverified. Do not treat an unrun suite as passed.

## 3. Local editing regression tests

Desktop local tests live in:

- `apps/desktop/src/main/local-projects.test.ts`
- `apps/desktop/src/main/local-project-content.test.ts`
- `apps/desktop/src/main/local-media-binding.test.ts`
- `apps/desktop/src/main/local-project-ipc.test.ts`
- `apps/desktop/src/main/local-content-ipc.test.ts`

These files use `node:test`. `@acp/desktop` has no `test` script. Do not invent a passing result if no working invocation is established.

UI local-editing tests:

```powershell
pnpm --filter @acp/ui exec vitest run src/screens/localTimelineMath.test.ts src/screens/LocalTimelinePanel.test.ts
```

If a TypeScript `node:test` file cannot be loaded by the available runner, report an environmental or harness failure. Do not rewrite product code merely to make the runner start.

## 4. Desktop Playwright tests

Config: `apps/desktop/playwright.config.ts`. Specs: `apps/desktop/e2e/`.

Prerequisites recorded by the repository:

- Build the desktop app first: `pnpm --filter @acp/desktop build`
- `workspace.spec.ts`, `journey.spec.ts`, and `local-first.spec.ts` call `assertServicesUp()` and need the API on `:4000`
- README also requires both workers for the full Electron journey
- `local-projects.spec.ts` has signed-out cases and a later signed-in case that calls `assertServicesUp()`

Commands:

```powershell
pnpm --filter @acp/desktop build
pnpm --filter @acp/desktop exec playwright test e2e/local-projects.spec.ts
pnpm --filter @acp/desktop test:e2e
```

Use the single-spec form unless the owner task requires the full desktop Playwright suite. Do not start Docker, the API, or workers unless the selected spec needs them and the owner task allows that environment work.

## 5. Cloud isolation

Keep existing cloud workflows isolated from local-editing work.

When local editing changed:

1. Run the relevant local tests.
2. Also run at least one existing cloud regression that would fail if local work broke cloud launch, auth, or the cloud editor. Candidates: `apps/desktop/e2e/workspace.spec.ts`, `apps/desktop/e2e/journey.spec.ts`, `apps/desktop/e2e/local-first.spec.ts`, and the API unit or integration tests that cover the touched cloud path.
3. Confirm local signed-out flows do not require the cloud editor. `local-projects.spec.ts` asserts that the signed-in local path does not show `Editor pages`.

Do not claim cloud isolation from a local-only test run.

## 6. Builds, typechecks, and lint

Use the existing root or package scripts:

```powershell
pnpm --filter @acp/desktop typecheck
pnpm --filter @acp/ui typecheck
pnpm --filter @acp/api typecheck
pnpm typecheck
pnpm lint
pnpm --filter @acp/desktop lint
pnpm build
```

Turbo `typecheck`, `lint`, and `test` depend on `^build`. A failure during dependency build is not automatically a failure of the package under test. Report the actual failing command.

Root `pnpm test` runs package `test` scripts. It does not currently include the desktop `node:test` files.

## 7. Running API or worker processes and Windows Prisma locks

README: after changing `apps/api/prisma/schema.prisma`, run `pnpm --filter @acp/api db:generate` or `pnpm build`. On Windows, stop the API and worker first because the Prisma query engine DLL is locked while they run.

Rules:

- Do not stop unrelated processes.
- Stop the API or worker only when this verification task must run Prisma generate or a build that regenerates the client, and those processes are locking the DLL.
- If you did not start a process, do not stop it unless the owner task explicitly allows that.
- After a required generate, restart only the processes this task itself stopped, and only if later selected tests need them.
- Do not kill Docker, unrelated Node processes, or the owner's editor.

## 8. Distinguish test failures from environmental failures

Treat as environmental unless product assertions prove otherwise:

- API, worker, Docker, Mailpit, or FFmpeg not running when a spec requires them
- Desktop app not built before Playwright
- Prisma DLL lock during generate
- Port already in use
- Missing `.env` or local infra
- Test runner cannot load TypeScript `node:test` files

Treat as product or test failures when the harness started and an assertion, type error, or lint error failed.

Report both classes separately. Do not convert an environmental failure into a product pass or a product fail.

## 9. Report exact commands and outcomes

For every command actually run, report:

- the exact command
- working directory if it was not the repository root
- exit code
- pass, fail, or environmental failure
- the failing assertion or error line when it failed

Do not paraphrase an unrun command as executed.

## 10. Record unverified areas honestly

List every relevant surface that was not executed. Examples: full Playwright, API integration, Python worker, macOS, live providers, dirty working-tree behaviour that was not re-run.

A skipped check is unverified. It is not a pass.

## Prohibitions

This skill does not authorise:

- Automatically fixing unrelated failures
- Staging, committing, or pushing
- Resetting, stashing, or cleaning dirty work
- Stopping unrelated processes
- Expanding the scope of an approved milestone
- Claiming tests passed without actual execution evidence
- Changing architecture documents, the Owner Decision Register, or `AGENTS.md`
- Creating GitHub issues, labels, pull requests, or remotes
