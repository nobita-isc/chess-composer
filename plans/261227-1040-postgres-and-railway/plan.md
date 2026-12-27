---
title: "Postgres as the database, ready for Railway"
status: completed
scope: [packages/server, packages/client, e2e, docs]
---

# Postgres as the database, ready for Railway

Work happens in its own worktree, so the user's running dev servers are not touched.

## Requirements
- R1 The whole app works on Postgres: every route, theme search over 1.8 million puzzles, reports, duplicate messages, reorder. SQLite keeps working.
- R2 `DATABASE_URL` alone selects Postgres; `DATABASE_DRIVER` still wins. In production (`NODE_ENV=production`) Postgres is required.
- R3 An empty Postgres gets its full schema from the migrations. A failed migration stops the server.
- R4 One command copies the SQLite data in one read transaction. It never writes to the source, treats a missing source table as empty, skips rows whose parent is gone and names the count per table, can be resumed, runs `ANALYZE`, and fails when counts differ. When the target holds only the admin made at server start, it replaces that row; any other data stops it. It warns when the target is not local and has no TLS, and lists upload files that rows name but the uploads folder lacks.
- R5 Theme search on Postgres: no puzzle list in memory; wraps around at the end of the hash range; under 300 ms on the full data for a common theme, a rare theme, a common theme with a narrow rating range, and no theme; blocked puzzles stay out.
- R6 In production the server refuses to start, before opening the database, without a `JWT_SECRET` of 32+ characters that is not the public fallback, or with an `ADMIN_PASSWORD` that is shorter than 12 characters or the public default. After the migrations and before listening it refuses when no admin exists or an admin still has the public default and `ADMIN_PASSWORD` is not set; with it, the admin is created or its password replaced. Nobody, student or admin, can log in with, or be given, the public default password in production.
- R7 The server serves the built client on the same origin, stops cleanly on SIGTERM, survives a dropped idle database connection, limits request sizes, streams files, and keeps tokens out of the log. PDFs and downloads still open once the service worker is active.
- R8 `UPLOADS_DIR` moves all uploads (exercise PDFs, course files, videos) to a volume, deleting included. Default unchanged.
- R9 A Dockerfile builds one image holding server and client, with `NODE_ENV=production`, started by `node` directly, installed from the committed lock file. `.railway/railway.ts` declares Postgres, the web service, volume, health check and variables. No secret in the repository or the image.
- R10 Docs: local Postgres; Railway in this order: Postgres, copy with TLS, close public access, upload files, set `ADMIN_PASSWORD`, first web start; rollback; Hobby plan or higher (the database is 516 MB, trial volumes hold 500 MB); what to do before sharing the address (#7, #8, login rate limit).
- R11 Nothing is created, changed or deployed on Railway.
- R12 Student accounts reach only what their screens use in the students, puzzles, reports and exercises routes; the rest needs the admin role (rest of #9).
- R13 Two requests at the same moment cannot assign an exercise twice or fail while creating the gamification row. Decimals in whole-number fields are refused with a 400, not a 500.

## Risk Verdict: CAUTION

| Risk | Lens | Severity | Evidence | Mitigation (phase) |
|---|---|---|---|---|
| Public default admin password and JWT fallback | Security | High | `migrations/004_add_users_auth.js`, `auth/AuthService.js` | R6 (phase 2) |
| Copy tool stops on every fresh target: migration 004 adds an admin, then the target counts as not empty | Architecture | High | `cli/migrate-to-postgres.js` checkTargetEmpty | Seed moves out of the migration into start-up (phase 1) |
| Theme filter ignored on Postgres, all ids loaded | Performance | High | `database/DatabaseLoader.js` queryPuzzles | SQL search with indexes (phase 1) |
| Orphan rows break foreign keys | Skeptic | Medium | 5 rows in `student_gamification` | Skip and report (phase 1) |
| Uploads lost on redeploy | User impact | High | paths next to the source | R8 with a volume (phase 2) |
| Public default password on student accounts too | Security | High | `users` table | Refused at login and when set, in production (phase 2) |
| Service worker answers PDF and download pages with the app | User impact | High | `packages/client/vite.config.js` | Denylist, no-cache for the worker, browser test on the second load (phase 2) |
| Server started before the copy | Architecture | High | R6 admin row | Copy replaces only that row (phase 1) |
| Open access issues #7, #8 on a public address | Security | High | GitHub issues | Out of scope here; docs and PR name them as "before sharing the address" (phase 2) |

**Lenses disagree on:** None

## Decisions
- SQLite stays for tests and for a checkout without Postgres. Removing it would break the running dev setup and the browser tests. Review later: yes.
- Theme search: GIN index on `string_to_array(themes, ',')` and an index on `left(md5(id), 8)`. A search starts at a random hash and takes the next ids, so common themes need no full sort; the final pick is random among 20x the wanted number. Not chosen: a join table (about 8 million rows) and the in-memory index (memory cost on Railway).
- Railway's Infrastructure as Code file, not `railway.json`: Railway stops reading that on 2027-01-01.
- The Railway file names no GitHub source, so a merge to main does not deploy by itself. Deploy with `railway up`. Review later: yes.
- Uploads on a volume, not a bucket: no code change for reading and writing. One replica only, short downtime on deploy.
- Migrations run at server start, as today.
- The container runs as root: a Railway volume needs it (`RAILWAY_RUN_UID=0` is their documented answer for other users).
- Student passwords are not changed in the database: login with the public default is refused with "ask your teacher for a new password". Not chosen: overwriting hashes.
- No content security policy yet: videos may come from any https address. Shipped: nosniff, same-origin framing, referrer policy, HSTS.
- `sslmode` for the copy: `uselibpqcompat=true&sslmode=require` (encrypted, certificate not verified), because Railway's Postgres image makes its own certificate.
- Issue #12 (Range) is fixed on the way: both upload routes get one file sender.
- The start banner shows the driver really used, so a `.env` that switches the driver is visible.
- The dev script reads the root `.env` when it exists.
- The local compose file listens on 127.0.0.1:5433 instead of all interfaces on 5432.

## Out of scope
Issues #7, #8, #10; CI; login rate limit; moving the user's own dev setup to Postgres; any action on Railway.

## Phases
| Phase | Name | Status |
|---|---|---|
| 1 | [Postgres](phase-01-postgres.md) | completed |
| 2 | [Railway](phase-02-railway.md) | completed |

## Plan review
Round 1: 1 critical, 6 high, 13 medium, 9 low. All taken in, except a content security policy and unique lesson order numbers (a tie only makes the order of two items arbitrary). Round 2: approved, nothing critical or high open. A resume needs `--allow-non-empty`; after a copy into a running service the web service must be restarted.

## Code review
1 high (public default accepted with a zero byte added), 4 medium, 7 low. All fixed, except overwriting rows on a resumed copy: it could replace newer data in Postgres, so the tool says that existing rows were not compared.
