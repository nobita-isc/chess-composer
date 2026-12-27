---
adf-template: .claude/templates/docs/conventions/stack-notes.md@9dafa832695939f5
description: This project's stack, the libraries chosen for each job, known pitfalls and commands; read before writing code against a library or platform
---

# Stack notes

Agents read the version of each library from the lockfile and check its APIs against that version's docs. This file holds what the docs cannot tell them: which libraries this project chose, how it uses them, and what went wrong before. Keep it short. Split a stack into its own `docs/conventions/<stack>.md` when its notes grow past a screen.

## Stack

- Client: vanilla JS with Vite, PWA. Server: Hono on Node. Versions in `package-lock.json`.
- Database: Postgres through `pg`, SQLite through `better-sqlite3`; rules for queries in `docs/database-driver.md`.
- Uploaded files: `packages/server/src/files/`, in a folder or in an S3 bucket (`FILE_STORE`), through `minio`. Tests use SeaweedFS: the MinIO server image can no longer be pulled.
- Hosting: Railway, described in `.railway/railway.ts` (`railway` package). Not `railway.json`: Railway stops reading it on 2027-01-01.

## Chosen libraries

<!-- One library per job, so agents do not add a second one, for example:
- Forms: react-hook-form + zod (not Formik)
- Dates: date-fns (not moment) -->

## Pitfalls

- The service worker answers every page address with the cached app, except those in `navigateFallbackDenylist` (`packages/client/vite.config.js`). A new server path that opens as a page belongs there.
- npm 10 and npm 11 write different lock files. The image uses npm 10: check a dependency change with `docker build`.
- Hono: set headers of `serveStatic` on the response, not with `c.header` in `onFound`.

## Commands

- `npm test`, `npm run test:e2e`, `npm run test:e2e:built`, `npm run test:postgres`: `docs/testing-guide.md`
- `npm run db:migrate-to-postgres -w @chess-composer/server`: copy SQLite to Postgres
