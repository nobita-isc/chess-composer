---
phase: 3
title: "Game review"
status: completed
size: M
human_effort: 1-2h
dependencies: [1]
touches:
  - packages/client/src/analysis/**
  - packages/client/tests/**
  - packages/client/public/css/design/**
  - e2e/design-fidelity/**
acceptance:
  - npm test
  - npm run build
  - npx playwright test --config e2e/design-fidelity/playwright.config.js --grep @review
---

# Phase 3: Game review

## Overview
The review screen, the games list and the upload dialog. Size M: one module.

## Requirements
Covers R2, R4, R5, R7, R8, R9.

## Architecture
`CATEGORIES` in `move-classifier.js` stays the one source of rating names, symbols and colors; only symbols and colors change. Classification logic does not change.

## Changes
- `analysis/move-classifier.js` (modify): symbols and colors
- `analysis/analysis-movelist.js`, `analysis-review.js`, `analysis-summary.js`, `eval-graph.js`, `analysis-board.js`, `analysis-list.js`, `analysis-uploader.js` (modify)
- `analysis/analysis-styles.js` (delete once its rules live in `public/css/design/analysis.css`)

## Implementation Steps
- [x] 1. Ratings, then move list per R5.
- [x] 2. Verdict, accuracy, win chance and controls; keep key moments and arrow keys.
- [x] 3. No badge on the board for book moves; games list and upload in the same style.

## Tests
- `packages/client/tests/analysis-move-list-rendering.test.js`: R5 book move has no icon, brilliant has one next to the move, one key shown

## Success Criteria
- [x] Matches the artboard; stepping, flipping and jumping to a move work.

## Risk Assessment
The best-move arrow in the app shows the next best move from the current position, while the design describes the better move that was missed. Keep the app's behavior and list it as a difference.
