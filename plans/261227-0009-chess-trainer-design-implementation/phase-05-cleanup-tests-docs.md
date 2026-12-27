---
phase: 5
title: "Dialogs, cleanup, tests, docs"
status: completed
size: M
human_effort: 2-4h
dependencies: [2, 3, 4]
touches:
  - packages/client/**
  - e2e/**
  - docs/**
acceptance:
  - npm test
  - npm run build
  - npx playwright test --config e2e/design-fidelity/playwright.config.js
  - npm run test:e2e
---

# Phase 5: Dialogs, cleanup, tests, docs

## Overview
Everything not drawn, removal of dead styles, full checks and docs. Size M: wide but repetitive.

## Requirements
Covers R4, R8, R9, R11, R12.

## Architecture
No new design: dialogs use the shared parts from phase 1.

## Changes
- Dialogs, print preview controls, loading, empty and error states (modify)
- `packages/client/public/css/styles.css` (modify): remove rules nothing uses
- `docs/design/design-system.md` (create), `docs/README.md` (modify): tokens, parts, link to the design

## Implementation Steps
- [x] 1. Restyle dialogs and states; replace old hard-coded colors (printed pages keep theirs).
- [x] 2. Remove unused CSS, checking each class against the source first.
- [x] 3. Run every check; write the list of leftover differences to `reports/`.
- [x] 4. Update docs.

## Tests
- Full unit and browser tests; keyboard walk through sign in, solve and review

## Success Criteria
- [x] No `#4f46e5` left in `packages/client/src`, `index.html` or `public/css`; all checks pass.

## Risk Assessment
`npm run test:e2e` needs ports 3000 and 3001, which the developer's own servers may hold: ask before stopping them. Class names put together in code can look unused: search for prefixes too.
