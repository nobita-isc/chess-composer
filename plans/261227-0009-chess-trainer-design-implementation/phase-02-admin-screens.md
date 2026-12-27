---
phase: 2
title: "Admin screens"
status: completed
size: L
human_effort: 2-4h
dependencies: [1]
touches:
  - packages/client/src/views/**
  - packages/client/src/puzzles/**
  - packages/client/src/exercises/**
  - packages/client/src/reports/**
  - packages/client/src/auth/UserManagementPanel.js
  - packages/client/src/lessons/**
  - packages/client/public/css/design/**
  - packages/client/tests/**
  - e2e/design-fidelity/**
acceptance:
  - npm test
  - npm run build
  - npx playwright test --config e2e/design-fidelity/playwright.config.js --grep @admin
---

# Phase 2: Admin screens

## Overview
Generate, Exercises, Reports, Users, Courses, plus Videos in the same style. Size L: five large screens.

## Requirements
Covers R2, R4, R6, R7, R8, R9.

## Architecture
Rendering changes; data loading and handlers stay. Row actions drawn on the screen are buttons, all others go in a "More" menu. `ExercisePanel.js` (1,665 lines) is split by tab while it is rebuilt. Assigned and graded counts come from `total_assigned` and `total_graded`.

## Changes
- `views/GenerateView.js`, `puzzles/staticBoard.js` (modify): filter bar, cards, View button
- `exercises/ExercisePanel.js` (modify, split): this-week card, table, students and performance tabs
- `reports/AdminPanel.js`, `auth/UserManagementPanel.js` (modify): stats, tables
- `lessons/CourseManagementPage.js` and its panes, `lessons/video-manager-page.js` (modify)

## Implementation Steps
- [x] 1. Generate.
- [x] 2. Reports and Users.
- [x] 3. Exercises: split, then rebuild.
- [x] 4. Courses: three panes; then Videos with the same parts.
- [x] 5. Compare each screen with its artboard; list leftover differences.

## Tests
- `packages/client/tests/exercise-grading-label.test.js`: R6 "5 of 8", "All graded", none assigned
- `e2e/design-fidelity/`: R2, R4 per screen; R7 every old action is present

## Success Criteria
- [x] Five screens match; every action from before is still reachable.

## Risk Assessment
Dropping an action while moving it into a menu: write the action list per screen before editing and check it after. More data than the sample (long names, 50 rows) must not break the layout.
