---
phase: 1
title: "Tokens, shared parts, app frame, sign in"
status: completed
size: M
human_effort: 1-2h
dependencies: []
touches:
  - packages/client/index.html
  - packages/client/public/css/**
  - packages/client/src/index.js
  - packages/client/src/shared/**
  - packages/client/src/auth/**
  - packages/client/tests/**
  - e2e/**
acceptance:
  - npm test
  - npm run build
  - npx playwright test --config e2e/design-fidelity/playwright.config.js --grep @shell
---

# Phase 1: Tokens, shared parts, app frame, sign in

## Overview
Everything the other phases build on, plus the check that measures the match. Size M: shared files, no contract change.

## Requirements
Covers R1, R2, R3, R4, R9.

## Architecture
CSS custom properties hold the tokens. The role accent is set once by a class on the root (`role-admin` or `role-student`), so shared parts use one `--accent-*` set. Icons come from one module instead of repeated inline SVG.

## Changes
- `packages/client/public/css/design/` (create): `tokens.css`, `components.css`, `shell.css`, `login.css`
- `packages/client/src/shared/ui-icons.js`, `ui-parts.js` (create): icons, badge, progress bar, stat card, tabs; all text escaped
- `packages/client/index.html`, `src/index.js`, `src/auth/LoginView.js`, `src/auth/StudentDashboard.js` (modify): frame, sidebar, phone bar, sign in
- `e2e/design-fidelity/` (create): own config and port 3100, canned API answers, region comparison

## Implementation Steps
- [x] 1. Add tokens and shared parts; load the new files after `styles.css`.
- [x] 2. Write the comparison check from `design/artboards/`, and prove it fails on the current app.
- [x] 3. Rebuild the admin sidebar, student sidebar and phone bar (add Courses and Analysis; keep logout reachable).
- [x] 4. Rebuild sign in; the puzzle board on the left is view only.

## Tests
- `packages/client/tests/ui-parts.test.js`: R1 parts escape text and carry accessible names
- `e2e/design-fidelity/`: R2, R3, R4 for sign in and frame

## Success Criteria
- [x] Sign in and frame match at 1440 and 390 px.
- [x] The check was seen failing before the change.

## Risk Assessment
Two stylesheets overlap for a while: scope new rules under new class names. Fonts load from Google; the check waits for fonts before measuring.
