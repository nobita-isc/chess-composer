---
phase: 04
title: "Backup of the files"
status: in-progress
size: S
human_effort: 0.5-1h
dependencies: [02]
touches:
  - packages/server/src/files/**
  - packages/server/src/cli/**
  - packages/server/src/index.js
  - packages/server/tests/**
  - .railway/railway.ts
  - docs/conventions/deployment/production.md
acceptance:
  - npm test
  - npm run test:bucket
---

# Phase 04: Backup of the files

## Overview
Railway buckets have no snapshots. A nightly job copies new files to a second bucket and removes files that were deleted 30 days ago. Size S: one job and one command.

## Requirements
Covers R9.

## Architecture
Once a day (first some minutes after start, then every 24 h) the API compares the lists of `files` and `files-backup` and copies what is missing, one file at a time as a stream. Files marked deleted for more than 30 days are not copied; they are removed from both buckets, and from the folder with the folder store. `incoming/` is never looked at. A file that is missing in `files` but not marked deleted is **never** removed from the backup; it is logged as an error. Running twice does no harm.

## Changes
- `packages/server/src/files/backup-files.js` (create): the comparison as a pure function, and the job
- `packages/server/src/cli/restore-file.js` (create): clears the deletion mark of one key and, when the object is gone, copies it back; or brings back all missing ones. A deleted video also lost its row: the command creates it again with the file name as title; prints what it would do unless `--yes` is given
- `packages/server/src/index.js` (modify): start the job; the copying part only with `FILE_STORE=bucket` and backup settings; stop it at SIGTERM
- `.railway/railway.ts` (modify): bucket `files-backup`, region `sin`, and `S3_BACKUP_*` references with its own keys
- `docs/conventions/deployment/production.md` (modify): restoring a file

## Implementation Steps
- [x] 1. Comparison with tests, then job and command.
- [ ] 2. (P) `plan` shows the second bucket and its variables only; `apply`.

## Tests
- `packages/server/tests/backup-files.test.js`: new, unchanged, deleted 29 and 31 days ago (clock passed in), missing without a mark, an object in `incoming/`, a second run that does nothing (R9)
- `packages/server/tests/bucket/backup-and-move.bucket.test.js`: delete a file one minute after its upload and restore it; remove an object and restore it from the copy, same SHA-256

## Success Criteria
- [x] The restore test passes. The job in production is checked in phase 05, when the bucket is in use.

## Risk Assessment
- Does not protect against losing the Railway project (see Decisions in `plan.md`).
- Personal data: a deleted file stays in the backup for 30 days. Say so when somebody asks for deletion.
