# Private alpha hardening

Checklist for packaging, diagnostics, backups, and rollback before expanding the cohort.

## Synced media-index quota (private alpha)

Portable indexes may sync to the control plane; masters never do.

| Limit | Value |
|---|---|
| Max silence / keep ranges | 2 000 each |
| Max frame samples | 500 |
| Max serialized index JSON | 512 KiB |
| Max indexed assets per project | 200 |

Enforced in `MediaIndex` schema + `SyncMediaIndex` command (`MEDIA_INDEX_QUOTA`).

## Feature flags (safe defaults)

| Flag | Default | Notes |
|---|---|---|
| `ACP_LOCAL_DIRECTOR_MODE` | `mock` | Forced `mock` when `CI=true` |
| `ACP_LOCAL_DIRECTOR_FALLBACK` | `true` | Vision failures fall back to labelled mock |
| `ACP_HW_ENCODE` | `0` | Opt-in hardware encoders |
| `ACP_RUN_LIVE_DIRECTOR` | unset | Live Gateway eval opt-in only |
| `ALLOW_UNVERIFIED_MODELS` | `false` | Blocks unverified cloud models |

## Desktop packaging / signing

- Config scaffold: `apps/desktop/electron-builder.yml`
- Produce unsigned local artifacts first: `pnpm --filter @acp/desktop build` then electron-builder once the dependency is installed.
- Windows: Authenticode cert via `CSC_LINK` / `CSC_KEY_PASSWORD` (or Azure Trusted Signing).
- macOS: Developer ID Application + notarization (`APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`).
- Auto-update: wire `electron-updater` only after the first signed channel exists; never ship a shared update key in the repo.

## Diagnostics

```bash
pnpm diagnostics
```

Writes a redacted bundle under `tmp/diagnostics/` (no absolute media paths, no API keys, no tokens). Attach that zip to support tickets.

## Database backup / restore drill

```bash
pnpm db:backup
# ... later ...
pnpm db:restore -- path/to/backup.sql
```

Drill: take a backup, apply a throwaway migration on a scratch DB, restore, confirm `prisma migrate status` and `pnpm smoke`.

## Migration / rollback runbook

1. Always `pnpm --filter @acp/api db:deploy` against a restored backup in staging before production.
2. Prefer expand/contract migrations (add nullable → backfill → enforce).
3. Rollback: restore the last known-good dump when a migration is irreversible; do not `migrate reset` on shared environments.
4. Record the migration id and backup path in the release note.

## FFmpeg licensing

Desktop ships / depends on system FFmpeg. For redistribution, review LGPL/GPL codec combinations and prefer an LGPL build without nonfree encoders in private-alpha packages. Document the exact FFmpeg build in the release notes.
