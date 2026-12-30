# Zention API

**At the start of a session, read `docs/README.md`, `docs/next.md` and `docs/api/contract.md` in the app's repository** (`jawahiirn/Zention`, on this computer at `D:\Projects\Build\nextjs\zention`). The project's plans, decisions and list of parts live there. Do not copy them here.

**Those documents are "the brain".** When the owner says "check brain", or wants something added to it, follow "The brain" and "Updating the brain" in `D:\Projects\Build\nextjs\zention\CLAUDE.md` at once, before answering.

## Work in tiny parts

The owner reviews all code and wants each review to be quick.

1. **One part, one branch, one purpose.** Take one unticked part from the app's `docs/next.md`. Start its branch from the latest `main`, with a name that says what it does, such as `feat/health-check`.
2. **Keep it small:** aim for under 200 changed lines, tests included. Lock files and generated code do not count, but say they are there. If it grows past that, stop, split it, and write the new parts in `next.md`.
3. **Nothing extra.** No clean-up, renaming or fixes outside the part. Write those down as new parts.
4. **Each part works by itself:** the checks pass, and merging it alone breaks nothing.
5. **Push the branch and stop.** Never merge or push to `main`; the owner does that or asks for it. This repository is public: anything pushed can be read by everyone.
6. A part that needs another one waits until that one is merged.

Finish with a short note to the owner: how to compare the branch with `main`, what it does in one or two sentences, the number of changed lines, which file to read first, how it was checked, and anything they should decide.

Update the app's documents too, on a branch there. Its `CLAUDE.md` says what goes where.

## Rules of the project

- This is an ordinary NestJS app, organised by what the server needs. **Do not copy the module structure of the app**, and share no code with it.
- One folder for each subject, with a controller, a service and an entity. No layers, commands or ports. Give a boundary only to what may be swapped, and keep complicated rules in plain functions.
- The contract is the only thing the two share. Do not change it without the owner.
- The old backend, on the branch `old-backend`, is for copying useful parts from: Google sign-in, workspaces, roles, invitations. Not its passwords, tokens or guest role. Do not change it.
- Never print or commit secrets.
- Ask before creating online services, merging, or deleting anything for good.

Before calling code finished: `pnpm typecheck`, `pnpm test`, `pnpm build`.
