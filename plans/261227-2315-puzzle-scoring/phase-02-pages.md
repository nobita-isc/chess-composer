---
phase: 2
title: "Pages"
status: completed
size: M
human_effort: 1h
dependencies: [1]
touches:
  - packages/client/**
  - e2e/**
  - docs/**
acceptance:
  - npm test
---

# Phase 2: Pages

## Overview
Solving, the student's list and Performance, the teacher's results. Size M: several screens share the solve screen.

## Requirements
Covers R1-R3, R5-R8, R10.

## Changes
- `src/student/puzzle-points.js` (create): points rule, text of a score ("2.75 of 4 points"), name of a puzzle's outcome.
- `src/student/solve-progress.js` (modify): help 0/1/2, saved at once; settled puzzles never change; `nextUnsolved` becomes `nextOpen` (open puzzles only).
- `solve-progress.js` sends only what changed since the last accepted save; afterwards it takes over the row the server answers with, except for changes made meanwhile, and tells the screen.
- `src/student/open-exercise.js` (modify): answers waiting on the device are sent one by one, in order, before a new save; each is deleted only when the server accepted or refused that one. A failed save of this visit replaces the one this visit put in the queue before. Waiting answers are laid over the row for display with the merge rule.
- `src/exercises/performance-tab.js` (modify): column "Points".
- `src/exercises/ExercisePuzzleViewer.js`, `solve-screen.js` (modify): questions before help, review message for a settled puzzle, points when grading by hand.
- `src/exercises/exercise-results-dialog.js` (create): R6, R7; opened from `exercise-assignments-dialog.js`, which shows done and points per student.
- `src/exercises/GradeDialog.js`, `student-performance-dialog.js`, `src/student/exercises-page.js`, `performance-page.js`, `src/api/ApiClient.js` (modify): fractions, "points" instead of "correct"; quick grade: `step="0.25"`, no `parseInt`; the exercise on top is the first with open puzzles, not with unsolved ones.
- `docs/`: use cases PSL-006, WEX-005, WEX-011, WEX-014, architecture, glossary terms.
- `e2e/design-fidelity/screens.js`: the score text differs from the artboards on purpose.

## Implementation Steps
- [x] 1. Points and progress with tests
- [x] 2. Solve screen
- [x] 3. Teacher's results and finalize
- [x] 4. Student's list and Performance
- [x] 5. Browser test, design comparison, docs

## Tests
- `solve-progress.test.js`: help saved at once; settled stays; solution then solved gives 0; the server's answer is taken over; nothing from before a reset is sent again.
- `open-student-exercise.test.js`: the flush fails, the exercise opens, a new save works: the help that was waiting is still recorded.
- `exercise-results-dialog.test.js`: outcomes and points, question with open puzzles, finalize.
- `e2e/puzzle-scoring.spec.js`: a student solves with a hint, reloads, cannot win the point back; the teacher sees 0.75 and finalizes; the student sees it.

## Success Criteria
- [x] Unit, Postgres, browser, image and design suites pass.

## Risk Assessment
`openExercisePuzzleViewer` also serves Generate and the teacher's "Play": without `progress` nothing may ask or save.
