---
phase: 02
title: "File store in the server"
status: in-progress
size: L
human_effort: 1-2h
dependencies: [01]
touches:
  - packages/server/src/**
  - packages/server/tests/**
  - packages/server/package.json
  - package.json
  - package-lock.json
  - vitest.bucket.config.js
  - vitest.config.js
  - .github/workflows/tests.yml
  - .railway/railway.ts
  - .env.example
acceptance:
  - npm test
  - npm run test:postgres
  - npm run test:bucket
  - npm run test:e2e
---

# Phase 02: File store in the server

## Overview
All file access goes through one interface with a folder and a bucket behind it. Production stays on the folder. Size L: every upload, download and lesson link passes here.

## Requirements
Covers R3, R4, R5, R6.

## Architecture
`files/file-store.js` returns the store named by `FILE_STORE` (`disk` by default, or `bucket`). Keys are `videos/<name>`, `courses/<name>` and `answers/<name>`. The disk store maps `answers/` to the uploads folder itself, where answer PDFs lie today.

| Method | Meaning |
|---|---|
| `put(key, body, { type })` | save a buffer or stream |
| `stat(key)` | `{ size, type }` or `null` |
| `remove(key)` | no error when it is gone |
| `list()` | keys with size under `videos/`, `courses/` and `answers/`; never `incoming/` |
| `respond(c, key, { headers, seconds, stream })` | disk: today's `sendStoredFile`, ranges included. Bucket: 302 to a presigned link valid for `seconds`, or the bytes when `stream` is set |

The table `stored_files (key PRIMARY KEY, size, created_at, deleted_at)` says which files exist. At start the server lists the store and adds what the table lacks, so existing files need no extra step; it never clears a mark. With the folder store it also drops the rows of files that are gone from the disk; it does not mark them as deleted, see Decisions in `plan.md`. Deleting in the app only sets `deleted_at`; phase 04 removes the file after 30 days.

Invariants:
- Only a file in `stored_files` that is not deleted gets a signed link. An address on another host whose name we do not have stays as written.
- `/uploads` checks the key first, then that the file is not marked deleted, then asks the store. The bucket link lives `keyValidFor(...)` seconds, never longer. The redirect is `Cache-Control: private` with a `max-age` one minute shorter than the link, so that a browser keeps using one address and its cached file, as today.
- `HEAD` gets a link signed for `HEAD`.
- Presigned links are never logged and never stored in the database.
- The content type comes from the file extension (table in `uploaded-files.js`), not from the uploader.

## Changes
- `packages/server/src/files/file-store.js`, `disk-store.js`, `bucket-store.js` (create)
- `packages/server/src/files/stored-files.js` (create): find many keys in one query, add, mark deleted, sync with the store
- `packages/server/src/database/migrations/016_add_stored_files.js` (create): the table, for SQLite and Postgres
- `packages/server/src/lessons/file-links.js` (modify): signing becomes async. Collect the candidate names (also the one without closing underscores), one query, then replace as today
- `packages/server/src/lessons/student-course-view.js`, `routes/courses.js`, `routes/lesson-content.js` (modify): await it, with one query per course and not per field
- `packages/server/src/routes/lesson-files.js`, `videos.js`, `student-exercises.js` (modify): use the store; no `fs` left in routes
- `packages/server/src/config/production-checks.js` (modify): with `FILE_STORE=bucket`, name every missing `S3_*` variable at start
- `packages/server/src/cli/check-bucket.js` (create): the gate below
- `.railway/railway.ts` (modify): bucket `files`, region `sin`, `corsRules: [{ origins: ["https://chess.sotatek.app"], methods: ["GET", "HEAD", "PUT"], maxAgeSeconds: 3600 }]`, `expiryRules: [{ prefix: "incoming/", days: 1 }]`. `web` gets `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY` and `S3_SECRET_KEY` as references to the bucket (`ref(files, "ACCESS_KEY_ID")`, as in `sjp-one`). `S3_ENDPOINT` is a URL and the library wants host, port and TLS: the store takes it apart. `FILE_STORE` stays unset
- `package.json`, `vitest.bucket.config.js`, `vitest.config.js`, `.github/workflows/tests.yml` (modify, create): `npm run test:bucket` against SeaweedFS started with `docker run`, pinned by digest; excluded from `npm test`, as the Postgres tests are
- `packages/server/src/cli/table-manifest.js` (modify): `stored_files` is not copied to another database, and not warned about
- `.env.example` (modify): names of the new variables

## Implementation Steps
- [x] 1. Start the S3 test server from an empty Docker cache and check presigned PUT and GET, ranges and a copy inside the bucket.
- [x] 2. Gate, before the rest: write the bucket store and `check-bucket.js`. It uploads a small file and checks: whole and ranged GET (206 and `Content-Range`), content type and disposition set through the link, browser preflight for PUT, a wrong signature refused, an ended link refused. It prints headers that forbid framing and removes its file.
- [ ] 3. Pass it against the test server, then merge step 2 together with the bucket in `railway.ts`. (P) `plan` must show only the bucket and the variables; `apply`; run the check inside the `web` container with `railway ssh`.
- [ ] 4. When ranges, the content type or framing fail on Railway: stop and report. The fallback, streaming everything through the API, changes R5 and is the user's call. When only the preflight fails, use path-style addresses as `sjp-one` does.
- [x] 5. Table, repository and sync at start.
- [x] 6. Move the routes to the store; `sendStoredFile` stays inside the disk store.
- [x] 7. Async signing. The expected results in `file-links.test.js` and `student-course-access.test.js` stay the same. Both put files on disk only today: their setup gets a database and runs the start sync.
- [ ] 8. Run all suites and merge. Production still uses the folder.

## Tests
- `packages/server/tests/file-store.test.js`: one set of cases for the disk store: put, stat, list, remove twice, names with `..` refused (R3)
- `packages/server/tests/bucket/file-store.bucket.test.js`: the same set on the test server, plus redirect with its cache time, end of the link, range, and an object in `incoming/` that is not listed (R3, R5)
- `packages/server/tests/file-links.test.js`: an unknown file on another host stays; a file marked deleted gets no link; one query for a whole course (R4)
- `packages/server/tests/served-files.test.js`: an ended key gives 403 and no redirect; a valid key of a deleted file gives 404; an answer PDF is streamed and needs a login (R5, R6)
- `packages/server/tests/postgres/routes-on-postgres.test.js`: the table and the sync on Postgres

## Success Criteria
- [ ] The check passes on the real bucket.
- [x] No route or lesson module imports `fs`.
- [x] Local development works without new settings.

## Risk Assessment
- The lesson PDF is shown in an `<iframe>` and then comes from the bucket's host. The gate looks at the headers, phase 05 looks at it in a browser.
- Rollback: revert the pull request; the new table stays and harms nothing.
