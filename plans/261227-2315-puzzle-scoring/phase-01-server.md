---
phase: 1
title: "Server"
status: completed
size: M
human_effort: 0.5h
dependencies: []
touches:
  - packages/server/**
acceptance:
  - npx vitest run packages/server/tests/puzzle-scoring.test.js packages/server/tests/student-exercise-access-and-grades.test.js
---

# Phase 1: Server

## Overview
Points, merge of attempts, finalize. Size M: contract and column type change.

## Requirements
Covers R1-R4, R7-R9, R11.

## Changes
- `src/database/migrations/018_allow_quarter_points.js` (create): on Postgres `ALTER TABLE student_exercises ALTER COLUMN score TYPE DOUBLE PRECISION`; nothing on SQLite.
- `src/exercises/puzzle-points.js` (create): read the two lists for a number of puzzles, points per puzzle, total, merge (stored, sent).
- `src/exercises/ExerciseService.js`, `ExerciseRepository.js`, `src/routes/student-exercises.js` (modify).

## Implementation Steps
- [x] 1. Points and merge. Merge per puzzle: stored result settled → keep stored result and help; else help = the larger one, result = the sent one, but '0' when the help is 2.
- [x] 2. `saveStudentAttempt`: merge with the stored row, score from the merge, UPDATE only when results and help are still those that were read (NULL counts as empty) and the exercise is open; read again up to 5 times. More entries than puzzles are cut off.
- [x] 3. `finalizeScore`: only when results and help are still those that were read and it is not graded; `is_final` does not matter; status graded, `graded_at`, notes stay.
- [x] 4. Grade: multiples of 0.25; with `puzzleResults` the server merges the marks over the stored results and works out the score; UPDATE only when results and help are still those that were read, else read again, up to 5 times; graded and `is_final` do not matter, because the grading screen saves every single mark. Attempt: hints pattern `[012,]`.
- [x] 4b. `ThemeAnalyticsService`: a fraction without results per puzzle is rounded down.
- [x] 5. Migration.

## Tests
- `tests/puzzle-scoring.test.js`: R2 table; R1 hint alone is stored; R4 settled result and help stay, sent score ignored, two saves at the same moment lose nothing; R7 finalize, open puzzles 0, twice refused, student 403; finalize with `is_final` and with status submitted; R8 quarter accepted, 0.3 refused, empty marks keep results, help counts, two marks in a row, a changed mark on a graded exercise, a mark with `is_final`; R9.
- `tests/postgres/routes-on-postgres.test.js`: a fraction is stored and read as a number.

## Success Criteria
- [x] Acceptance passes, and the merge test fails without the merge.

## Risk Assessment
Answers of old pages still open at the deploy: they send whole lists with '0'/'1'; the merge takes them.
