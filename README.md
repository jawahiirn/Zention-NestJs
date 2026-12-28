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
