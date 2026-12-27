---
phase: 1
title: "Rules and fields"
status: completed
size: M
human_effort: 1h
dependencies: []
touches:
  - packages/server/src/routes/courses.js
  - packages/server/src/routes/lesson-content.js
  - packages/server/src/lessons/**
  - packages/server/tests/**
  - docs/**
  - e2e/student-course.spec.js
acceptance:
  - npm test
  - npm run test:e2e
  - npm run test:postgres
  - npx playwright test --config e2e/design-fidelity/playwright.config.js
---

# Phase 1: Rules and fields

## Requirements
R1-R6

## Changes
- `routes/courses.js`, `routes/lesson-content.js` (modify): `requireRole('admin')` on the four routes (R1); assignment checks (R2, R3); course from the content (R4)
- `lessons/CourseRepository.js` (modify): `isAssigned(courseId, studentId)`; `findAssignedContent(contentId, studentId)` joins content, lesson and assignment and also returns `course_id`
- `lessons/student-course-view.js` (create): the fields a student gets (R5)

## Implementation Steps
- [x] 1. Tests on the real routes with an in-memory SQLite, shown failing
- [x] 2. Rules, then fields
- [x] 3. API table in the docs

## Tests
- `tests/student-course-access.test.js`: assigned, not assigned, unknown id, student without record, admin for each route (R1-R3, R6); refused requests write no progress and no points (R3); a foreign `course_id` gives no badge check of that course (R4); exact field lists (R5)
- `e2e/student-course.spec.js`: a student opens each kind of item from the real server
- Existing: `tests/postgres/routes-on-postgres.test.js`, `e2e/puzzle-play.spec.js`, `e2e/design-fidelity` for the player

## Success Criteria
- [x] Acceptance commands pass, Postgres tests pass

## Risk Assessment
A field the player reads but the list leaves out: compare with every `item.` and `course.` use in `packages/client/src/lessons` and run the browser tests.
