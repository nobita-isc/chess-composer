---
phase: 1
title: "Postgres"
status: completed
size: L
human_effort: 1-2h
dependencies: []
touches:
  - packages/server/**
  - playwright.config.js
  - vitest.config.js
  - package-lock.json
  - .gitignore
  - e2e/**
  - docs/**
  - docker-compose.dev.yml
  - .env.example
  - package.json
acceptance:
  - npm test
  - npm run test:postgres
  - npm run test:e2e
  - E2E_DATABASE_URL=<prepared copy> npm run test:e2e
---

# Phase 1: Postgres

## Overview
The app runs on Postgres and the data can be copied. Size L: every repository is affected.

## Requirements
Covers R1-R5, R13.

## Architecture
Repositories keep talking to the `database` object with `?` placeholders. Driver differences live only in `src/database/`. Every handle passed to a migration or repository names its driver (`name: 'sqlite' | 'postgres'`), including transaction handles.

## Changes
- `database/migrations/000_create_puzzle_tables.js` (create): `categories`, `themes`, `puzzles`, both drivers, `IF NOT EXISTS`.
- `database/migrations/014_create_report_tables.js` (create): tables now made by the report manager.
- `database/migrations/015_add_puzzle_search_indexes.js` (create): Postgres search indexes; plain rating/popularity indexes on both.
- `database/migrations/004_add_users_auth.js` (modify): no seed. `auth/first-admin.js` (create): start-up seed.
- `database/unique-violation.js` (create): `isUniqueViolation(error, column)` for both drivers; used by users, courses, progress, puzzles.
- `database/puzzle-search.js` (create): Postgres search. `DatabaseLoader.queryPuzzles` uses it when there is no theme index.
- `database/SqliteDatabase.js`, drivers, helpers, dialect (modify): driver names, async `getPuzzlesByIds`, int8 as number, `PG_POOL_MAX`, idle error handler.
- `lessons/CourseRepository.js` reorder in a transaction; `VideoLibraryRepository` search ignores case; `PuzzleReportManager` returns the new id.
- `cli/*` (modify): R4.
- `puzzles/PuzzleCreationService.js`: duplicate id on both drivers. `rebuildBlockedCache` lets errors through.
- Unique index on `student_exercises(student_id, exercise_id)` in migration 014, skipped with a warning when duplicates exist; gamification insert with `ON CONFLICT DO NOTHING`.
- `test-utils/seed-test-users.js` works through a driver. `playwright.config.js`: with `E2E_DATABASE_URL` (its name must contain `e2e`) the servers use that prepared Postgres copy instead of a SQLite clone.
- `vitest.config.js` leaves out `tests/postgres`; `vitest.postgres.config.js` runs it and fails without `TEST_DATABASE_URL`.

## Implementation Steps
- [x] 1. Driver names, types, pool, unique violations
- [x] 2. Migrations and first admin
- [x] 3. Theme search
- [x] 4. Repositories
- [x] 5. Copy tool
- [x] 6. Tests on a real Postgres; browser tests on Postgres
- [x] 7. Docs, compose file, `.env.example`

## Tests
- `packages/server/tests/postgres/*.test.js`, run by `npm run test:postgres` with `TEST_DATABASE_URL`, each file in its own temporary database: R1 all repositories, R3 empty database, R4 copy with orphans, resume, mismatch, server started first, missing source table, R5 themes, blocked, ranges.
- R13: parallel assign and parallel first completion.
- Unit tests for R2 and unique violations.

## Success Criteria
- [x] Copy of the real data completes and counts match, apart from the reported orphans
- [x] R5 measured on the full data

## Risk Assessment
Postgres refuses values SQLite accepts (decimals in integer columns, untyped parameters). The repository tests run every statement. Rollback: unset `DATABASE_URL`; the SQLite file is never changed by the copy.
