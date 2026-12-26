# Going back to an older version

Go back first, look for the cause afterwards. None of this has been practised on a live system yet.

| Part | How | Time |
|---|---|---|
| Website and browser editor | Cloudflare, Workers and Pages, the project, Deployments, choose the last good one, *Rollback to this deployment* | under a minute |
| AI server | `npx wrangler@4 rollback --name creative-studio-ai` | under a minute |
| AI only | send `{"on":false}` to `/owner/ai`, see `AI_SERVER.md`. Editing goes on without it | seconds |
| Windows app | see below | |
| Large cloud system | see below | minutes |

After going back, also undo the change on `main` (`git revert`). Otherwise the next deploy brings the fault back.

## Website and browser editor

Cloudflare keeps the 100 newest deployments, and preview deployments count too. People's projects are in their browsers, so going back does not remove them. It can still hurt: an older editor may not open a project that a newer one saved. Check that before going back over a change to the project format.

## AI server

`rollback` changes the program, not the database. Database changes must therefore only add things, so that the older program still works. If data was damaged, D1 can go back up to 7 days on the free plan: `npx wrangler@4 d1 time-travel restore creative-studio-ai --timestamp=<time>`. Payments received after that time are lost from the database, so compare with Paystack afterwards.

## Windows app

There is no automatic update, so nobody is moved back by force. Edit the bad release on GitHub, mark it as a pre-release and say what is wrong. Point `site.windows` in `apps/site/src/config.ts` at the last good installer and merge. Then publish a fixed version with a higher number. Never replace the file of a published release: its checksum is public.

## Large cloud system

1. Take a backup (`BACKUP_AND_RESTORE.md`).
2. Set `API_IMAGE` and `AI_WORKER_IMAGE` in `infra/production/.env` to the images of the last good commit.
3. `docker compose -f infra/production/compose.yml up -d --no-build`

Migrations are not undone. Write each one so that the version before it still works: first add, then move the data, and remove old columns only in a later release. If a migration destroyed data, restore the backup into a new database and switch over.
