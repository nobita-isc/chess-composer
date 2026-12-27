---
phase: 01
title: "Backups and safe deploys"
status: completed
size: S
human_effort: 1h
dependencies: []
touches:
  - docs/conventions/deployment/production.md
acceptance:
  - npm run railway -- plan
---

# Phase 01: Backups and safe deploys

## Overview
Fixes what is missing today. Size S: settings and one tried restore, no code.

## Requirements
Covers R1, R2.

## Changes
- `docs/conventions/deployment/production.md` (modify): the backup schedule, the restore steps that were tried, `last_verified`.

## Implementation Steps
- [x] 1. (P) Railway, `postgres`, Backups: switch on Daily and Weekly, then make one backup by hand. Railway keeps daily ones 6 days, weekly ones 27 days.
- [x] 2. (P) The same for `web` (volume `uploads`).
- [x] 3. (P) `web`, Settings, Source: switch on "Wait for CI". Later also in `railway.ts` (`checkSuites: true`): without it, `apply` switches it off. The workflow already runs on pushes to `main`, as Railway requires.
- [x] 4. (P) `npm run railway -- plan` must list exactly one change, `build.watchPatterns` of `web`, and 0 to destroy. Then `apply`, and `plan` again: no changes.
- [x] 5. (P) Try a restore: a backup of `postgres`, its menu, "Restore into new service", Deploy. Compare the row counts of `users`, `students`, `courses`, `lesson_content`, `student_exercises` and `game_analyses` with production, then delete the copy. Do not run `apply` while the copy exists: it is not in `railway.ts`. Never use "Restore" in place for this test.
- [x] 6. Merge the docs change. It touches only `docs/`: no deployment may start. The next code merge must show `WAITING` until `Tests` has passed.

## Tests
- Steps 5 and 6 are the tests (R1, R2); write their results into the pull request.

## Success Criteria
- [x] Both volumes list a schedule and at least one backup.
- [x] The restored copy had the same counts, and the copy is gone.
- [x] A docs-only merge deployed nothing.

## Risk Assessment
- Railway does not state whether the Hobby plan limits schedules. If one cannot be switched on: write a `pg_dump` command over the existing private tunnel (`scripts/railway.sh`, `copy_data`), and do not start phase 05 before it works.
- The restored copy is personal data: no public address, deleted the same day.
