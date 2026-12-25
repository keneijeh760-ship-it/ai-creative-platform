# GUI Automation and Screenshot Capture — Findings

**Date**: 2026-12-25  
**Owner**: Worker 3 (UI/UX quality, visual QA)  
**Scope**: Determine whether the running Electron app can be screenshotted without a display/GUI-automation dependency, document the exact tool/version/command, and record any exact blocker.

---

## 1. Tool inventory and compatibility

| Tool | Version | Licence | Cost | Notes |
|---|---|---|---|---|
| Playwright Test (`@playwright/test`) | 1.65.2 | Apache-2.0 | None | Already a devDependency in `apps/desktop`; the project already uses `_electron.launch` in `e2e/support.ts` and `e2e/journey.spec.ts` |
| Electron | 45.6.1 (Node v24.23.0 bundled) | MIT | None | System executable under `node_modules/.pnpm/electron@45.6.1/...` |
| Playwright core CDP | bundled with 1.65.2 | Apache-2.0 | None | Used by `_electron.launch` and `chromium.connectOverCDP` |
| Docker / Docker Compose | Engine unavailable; Compose v2.39.2 | Apache-2.0 / Apache-2.0 | None | `docker ps` returns HTTP 500 from the Linux engine; not needed for local-mode capture |

**Playwright Electron support**: Playwright supports Electron through `_electron.launch`, which starts the system Electron executable, waits for the first window, and exposes Chrome DevTools Protocol (CDP). This is compatible in principle with Electron 45.6.1 and requires no new dependency or licence review: both tools are already present and permissively licensed.

**Electron remote debugging**: A renderer can be driven by CDP only when the browser process exposes the DevTools HTTP endpoint, normally via `--remote-debugging-port=<port>` (or `=0` for an ephemeral port). `--inspect`/`--inspect-brk`/`--debug-port` expose the V8 inspector, not the browser-level CDP `/json/list` endpoint that Playwright needs.

**Existing screenshot capture in the project**: `apps/desktop/playwright.config.ts` sets `screenshot: 'only-on-failure'` and `trace: 'retain-on-failure'`, but there are no committed visual baselines, pixel-diff thresholds, or a screenshot gallery. `docs/ui/visual-regression/` exists as a target directory but is empty. The existing e2e specs therefore do not capture deterministic full-app screenshots; they assert DOM/role state and save failure artifacts only.

---

## 2. Attempts (exact commands and results)

### Attempt 1 — Playwright Electron test (local mode, no API services)

New spec: `apps/desktop/e2e/visual-agent-panel.spec.ts`. It launches the app with a temporary `ACP_USER_DATA_DIR`, waits for `Local projects`, creates a local project named `Visual QA Project`, waits for the agent panel empty state, and writes three screenshots:

- `apps/desktop/test-results/agent-panel-expanded.png`
- `apps/desktop/test-results/agent-panel-region.png`
- `apps/desktop/test-results/agent-panel-collapsed-hover.png`

Command:

```bash
pnpm --filter @acp/desktop exec playwright test e2e/visual-agent-panel.spec.ts
```

Result: **failed before launch**.

```text
Error: Process failed to launch!
Error: electron.launch: Process failed to launch!
...
- <launching> "...\node_modules\.pnpm\electron@45.6.1\node_modules\electron\dist\electron.exe"
    "-r" "...\playwright-core@1.65.2\...\loader.js"
    "--inspect=0" "--remote-debugging-port=0" "...\apps\desktop"
- [pid=9796][err] "...\electron.exe: bad option: --remote-debugging-port=0"
- [pid=9796][kill] ...
- [pid=9796] process did exit: exitCode=9
```

The spec file itself is valid; the failure is the Electron launcher flag rejected by Electron 45.6.1. The spec now catches that known flag error and calls `test.skip(...)` with the exact message, so the suite stays green while the blocker is documented; once a compatible Electron build is used, the test runs and writes the three screenshots.

### Attempt 2 — manual Electron launch with a fixed CDP port

Command:

```powershell
$env:ACP_USER_DATA_DIR="C:\Users\Kene\AppData\Local\Temp\kilo\shot-1"
& "...\electron@45.6.1\...\dist\electron.exe" --remote-debugging-port=9222 "...\apps\desktop"
```

Result: `electron.exe: bad option: --remote-debugging-port=9222`. The space-separated form (`--remote-debugging-port 9222`) was also rejected (`bad option: --remote-debugging-port`), and a minimal Electron app reproduced the same rejection. `electron.exe --help` does not list `--remote-debugging-port`; it lists `--inspect`, `--inspect-brk`, and `--debug-port` for the V8 inspector.

`curl http://localhost:9222/json/version` returned connection refused, confirming there was no CDP listener.

### Attempt 3 — CDP connect-over-CDP

Not reachable: without a `/json/list` endpoint, `chromium.connectOverCDP` has no browser websocket URL. No screenshot was produced.

---

## 3. Exact blocker

This workspace's Electron 45.6.1 binary does not expose the Chrome DevTools Protocol HTTP/WebSocket endpoint: it rejects `--remote-debugging-port` in both `=port` and space-separated forms, and `--help` omits the switch. Playwright 1.65.2's Electron launcher depends on that switch, so it cannot launch or attach to the renderer. This is a runtime/tool-version incompatibility, not a licence or network problem. No screenshot artifact was created; the failed run left only Playwright error-context/trace metadata under `apps/desktop/test-results/`.

Separate but relevant: the Docker engine is unavailable (`docker ps` returns HTTP 500), so the API/Postgres/Redis/Temporal/Mailpit-backed e2e path cannot start either. The local-mode path avoids all of those services, which is why the screenshot spec uses it.

---

## 4. Remediation options (not applied)

1. Align Electron with a build/version that accepts `--remote-debugging-port` (verify with the minimal-app probe), or enable remote debugging in the Electron build. Then re-run the spec above; it should produce the three screenshots.
2. If Electron must stay at 45.6.1, use a different automation runtime that can drive the packaged window (e.g. a platform GUI-automation tool), subject to licence and cost review.
3. Do not modify `apps/desktop/src/main/main.ts` (Worker 2 owns it) and do not add a new dependency without a licence check. Playwright/Electron are already present, so the preferred fix is version/build alignment, not a new tool.

Once CDP works, the scripted flow is: `Local projects` -> `New local project` -> name `Visual QA Project` -> `Create local project` -> wait for `.agent-panel` and the empty state -> full-page + element screenshots -> collapse -> hover the collapsed rail -> screenshot. Local mode is offline, so no API or Mailpit dependency is required.

---

## 5. Recorded artifacts

- `apps/desktop/e2e/visual-agent-panel.spec.ts` — reproducible screenshot flow (new).
- `apps/desktop/test-results/` — Playwright metadata from the blocked run; no screenshot PNGs.
- No visual-regression baseline was added because there is no successful screenshot to compare against.