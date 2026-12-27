---
phase: 4
title: "Student screens and saved progress"
status: completed
size: L
human_effort: 3-5h
dependencies: [1]
touches:
  - packages/client/src/auth/StudentDashboard.js
  - packages/client/src/student/**
  - packages/client/src/exercises/ExercisePuzzleViewer.js
  - packages/client/src/lessons/student-courses-page.js
  - packages/client/src/lessons/lesson-player.js
  - packages/client/src/lessons/lesson-puzzle-player.js
  - packages/client/tests/**
  - packages/client/public/css/design/**
  - e2e/**
acceptance:
  - npm test
  - npm run build
  - npx playwright test --config e2e/design-fidelity/playwright.config.js --grep @student
---

# Phase 4: Student screens and saved progress

## Overview
My exercises, Solve, My courses, Lesson player and Performance on desktop and phone, plus saved progress. Size L: many screens and a behavior fix.

## Requirements
Covers R2, R3, R4, R6, R7, R8, R9, R10.

## Architecture
A new module turns solving events into the string the server accepts (`1`, `0` or empty per puzzle, comma separated) and calls `ApiClient.saveStudentAttempt`. An exercise that is final, graded or past its deadline opens for review and never saves. Card labels follow `status`, never "score is set". Offline saving through `shared/offline-storage.js` keeps working.

## Changes
- `student/solve-progress.js` (create): assemble, merge and restore results; next unsolved puzzle
- `exercises/ExercisePuzzleViewer.js` (modify): student mode, Solve layout, test hooks kept
- `auth/StudentDashboard.js` (modify, split into `student/`): exercises and performance
- `lessons/student-courses-page.js`, `lessons/lesson-player.js` (modify)

## Implementation Steps
- [x] 1. Write the failing test for lost progress, then restore saving.
- [x] 2. My exercises: current exercise first, earlier weeks below.
- [x] 3. Solve, desktop and phone.
- [x] 4. Performance: score by week from history, theme breakdown.
- [x] 5. My courses and Lesson player.

## Tests
- `packages/client/tests/solve-progress.test.js`: R10 partial result, resume at first unsolved, no save when final, graded or past the deadline
- `e2e/student-progress.spec.js`: R10 solve one, close, reopen, progress is kept
- `e2e/design-fidelity/`: R2, R3, R4

## Success Criteria
- [x] The student artboards match on desktop and phone; progress survives a reload.

## Risk Assessment
The old player's rules for a wrong try and for hints are the reference: read its student mode before writing the module. If saving fails, tell the student and keep the result for retry.
