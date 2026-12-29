---
name: backup-prod
description: Downloads a backup of the production database into backups/ with scripts/backup-prod.sh. Run it only when the owner asks for a production backup.
disable-model-invocation: true
---

Download a production backup with `scripts/backup-prod.sh` and nothing else. Never connect to production
another way, and never read the data.

1. Ask the owner for the path of their config file (`PROD_DB_APP`, `PROD_DB_USER`, `PROD_DB_NAME`,
   `PROD_DB_PASSWORD_FILE`), unless they already gave it. Never print the password file, and never look for the
   password in shell history, `.env`, `fly secrets` or anywhere else. Don't write the app, user or database names
   into the repository, a commit or a PR.
2. Run it from the repository root, adding `--out <file>` when the owner keeps dumps somewhere else:

   ```bash
   scripts/backup-prod.sh --config <file>
   ```

3. If it says `fly proxy stopped`, ask the owner to run `fly auth login` themselves and try once more. On any other
   error, report the error line and stop.
4. Report the path, size and number of archive entries that the script prints. Don't open, restore, `pg_restore`
   or query the dump unless the owner asks; to restore it locally they use `scripts/start-local.sh --restore <file>`.
