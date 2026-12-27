---
phase: 05
title: "Move production files"
status: in-progress
size: M
human_effort: 1.5-2h
dependencies: [03, 04]
touches:
  - packages/server/src/cli/**
  - packages/server/tests/**
  - .railway/railway.ts
  - scripts/**
  - docs/conventions/deployment/production.md
acceptance:
  - npm test
  - npm run test:bucket
---

# Phase 05: Move production files

## Overview
Copies the volume to the bucket, switches, and checks. Size M: little code, careful steps on real data.

## Requirements
Covers R8, and proves R4, R5 and R7 in production.

## Architecture
`copy-uploads.js --to bucket` runs inside the container, where volume and bucket are both reachable. For each file: skip when size and SHA-256 agree, else copy, read back and compare. It leaves out files marked deleted for more than 30 days, so that nothing removed comes back. It never deletes, and ends with an error when one file differs. `--to disk` does the same in the other direction for a rollback. New files get generated names, so nothing is overwritten.

## Changes
- `packages/server/src/cli/copy-uploads.js` (create)
- `.railway/railway.ts` (modify): `FILE_STORE: "bucket"` for `web`, in its own small pull request
- `scripts/railway.sh` (modify), `scripts/copy-uploads-to-railway.mjs` (delete): `copy-uploads` meant "local to volume"; it becomes the new command in the container. `packages/server/tests/railway-script.test.js` follows
- `docs/conventions/deployment/production.md` (modify): variables, rollback, and step 5 of the first setup, which uses the old meaning

## Implementation Steps
- [x] 1. The command with tests; merge and let it deploy. Nothing changes yet.
- [x] 2. (P) Make a backup of `uploads` by hand.
- [x] 3. (P) Copy to the bucket. Done 2026-12-27: 3 files, 97,074,526 bytes, 0 different (the 246 MB of Railway include the file system). No file named in the database is missing. The first try failed: the S3 client cannot read how Railway confirms a file sent in parts, so files now go in one piece.
- [ ] 4. (P) Merge the `FILE_STORE` change, `plan` (one variable), `apply`.
- [ ] 5. (P) Copy once more: this catches files uploaded between steps 3 and 4. Expected: none or few copied, 0 different.
- [ ] 6. Compare database and bucket: every file named in `videos`, `lesson_content` and `student_exercises` exists. Files that were already missing before the move are listed, not counted as errors.
- [ ] 7. A lesson PDF opened twice within the hour is downloaded once (network panel). The user checks, signed in: play a video and jump to the middle, open a lesson PDF inside the lesson on a computer and a phone, download an answer PDF, upload a video and a PDF, delete a test video.
- [ ] 8. The next day: the backup bucket holds the same number of files.

## Tests
- `packages/server/tests/bucket/backup-and-move.bucket.test.js`: both directions, a repeated run copies nothing, a cut-off file is copied again, a differing file ends with an error (R8)

## Success Criteria
- [ ] Count and SHA-256 agree for every file.
- [ ] All checks of step 7 pass.
- [ ] The volume is still mounted and unchanged.

## Risk Assessment
- Rollback: `copy-uploads.js --to disk`, then unset `FILE_STORE` and apply. Without the first command, files uploaded since the switch would be missing.
- The volume stays mounted, so deploys still have the short gap until phase 06.
