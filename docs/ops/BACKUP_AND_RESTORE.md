# Backup and restore

| Data | Where | Backup |
|---|---|---|
| Projects and videos | on the user's computer or in their browser | ours cannot exist; the app and the site must say so |
| Licences and payments | D1, the AI server's database | Cloudflare keeps 7 days on the free plan. For longer: `npx wrangler@4 d1 export creative-studio-ai --remote --output <file>`. The file holds email addresses, so keep it private |
| `LICENCE_SECRET` | Cloudflare, cannot be read back | keep a copy in a password manager |
| Code | GitHub | any copy of the repository |
| Postgres | only in the large cloud system | below |

## Postgres in the large cloud system

Make a backup, on the server, in the repository folder:

```bash
docker compose -f infra/production/compose.yml exec -T postgres bash /ops/backup.sh
```

It writes a compressed file to `infra/production/backups` (or `BACKUP_FOLDER`), checks that the file can be read, and removes files older than 14 days. For every night at 02:30, with `crontab -e`:

```
30 2 * * * cd /srv/ai-creative-platform && docker compose -f infra/production/compose.yml exec -T postgres bash /ops/backup.sh >> /var/log/acp-backup.log 2>&1
```

**A backup on the same server is lost with the server.** Copy the folder to another place each night. R2 is free up to 10 GB. Use a bucket and a key that are only for backups. The files hold personal data and are not encrypted by the script.

At most one day of work is lost this way. Temporal's databases are not in the backup. After a restore, jobs that were running are gone and must be started again.

### Restore

The script never writes over the running database. It fills a new one:

```bash
docker compose -f infra/production/compose.yml exec -T postgres bash /ops/restore.sh creative_platform-20270101T023000Z.dump creative_restored
```

Look at the restored data. To switch over, stop the programs and swap the names:

```bash
docker compose -f infra/production/compose.yml stop api worker ai-worker
docker compose -f infra/production/compose.yml exec -T postgres psql -v ON_ERROR_STOP=1 -U postgres \
  -c 'ALTER DATABASE creative_platform RENAME TO creative_before_restore' \
  -c 'ALTER DATABASE creative_restored RENAME TO creative_platform'
docker compose -f infra/production/compose.yml up -d
```

Remove `creative_before_restore` only when you are sure.

CI makes a backup of an empty system and restores it each time these files change. That proves the scripts, not your data. Once a month, restore the newest real backup into a new database, look at it, and remove it.

For the local development database, `pnpm db:backup` and `pnpm db:restore` still work as before.
