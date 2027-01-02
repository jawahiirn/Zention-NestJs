# Zention API

The server of Zention. The app is in the `zention` repository.

Needs Node 24 and pnpm.

```
pnpm install
cp .env.example .env
pnpm db     # in a second terminal: a Postgres for development
pnpm dev
```

Then open http://localhost:3000/health. Set `PORT` to use another port.

Checks: `pnpm typecheck`, `pnpm test`, `pnpm build`.

## A copy of the online database

The host keeps only 6 hours, so we keep our own copy on this computer. It needs the PostgreSQL tools (`pg_dump`, `pg_restore`), of the same version as the online database or newer.

1. Once: make the file `.env.backup` with one line, `BACKUP_DATABASE_URL=` and the database's **direct** address (not the pooled one) from the Neon dashboard. Git ignores the file. It holds a password, so share it with nobody.
2. `pnpm backup` saves `zention-<time>.dump` in the folder `zention-backups` in your user folder. Set `BACKUP_FOLDER` for another place. Old copies are never deleted.
3. To bring one back, into an empty database: `pg_restore --no-owner --dbname=<address> <file>`.
