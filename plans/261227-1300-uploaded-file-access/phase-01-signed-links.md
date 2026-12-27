---
phase: 1
title: "Signed links"
status: completed
size: M
human_effort: 1h
dependencies: []
touches:
  - packages/server/src/**
  - packages/server/tests/**
  - packages/client/src/lessons/**
  - e2e/**
  - docs/**
acceptance:
  - npm test
  - npm run test:e2e
---

# Phase 1: Signed links

## Requirements
R1-R8

## Changes
- `packages/server/src/lessons/file-links.js` (create): `signFileLinks(text)` and `signFileLinksInMarkdown(text)` replace addresses (R3, R4), `keyValidFor(folder, name, key)` checks a key, `withoutKeys(data)` cleans what is saved (R5)
- `packages/server/src/auth/auth-secret.js` (create): the secret with its development fallback, from `AuthService.js`
- `packages/server/src/routes/lesson-content.js` (modify): R5
- `packages/server/src/lessons/student-course-view.js`, `routes/courses.js` (modify): sign the text fields of items
- `packages/server/src/routes/lesson-files.js` (create), `index.js` (modify): the two file routes check the key (R1, R7)
- `packages/client/src/lessons/lesson-puzzle-player.js`, `video-manager-page.js` (modify): R6, R8
- `e2e/helpers/test-database.js` (modify): uploads of the browser tests go to a folder of their own

## Implementation Steps
- [x] 1. Tests, shown failing on today's code
- [x] 2. Server, then client
- [x] 3. Docs

## Tests
- `packages/server/tests/file-links.test.js`: valid, missing, changed, ended key, other file, other folder, missing file, Range (R1, R2, R7); each form of address (R4)
- `packages/server/tests/student-course-access.test.js`: student and preview get keys, the editor does not (R3, R5)
- `e2e/student-course.spec.js`: a real uploaded PDF loads in the lesson, and not without its key

## Success Criteria
- [x] The acceptance commands pass

## Risk Assessment
A field that holds an address and is not signed leaves a video that does not play: therefore every text field of an item is covered, not a list of names.
