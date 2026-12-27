---
phase: 02
title: "Page"
status: completed
size: M
human_effort: 1h
dependencies: [01]
touches:
  - packages/client/**
  - e2e/**
  - docs/**
acceptance:
  - npm test
  - npm run test:e2e
---

# Phase 02: Page

## Overview
The page, the photo in the frame and in the list of users.

## Requirements
Covers R1-R6, R8.

## Changes
- `client/src/profile/profile-page.js`, `profile/avatar-image.js` (crop and scale), `profile/my-profile.js` (loads the profile once and tells the frame about changes) (create)
- `shared/avatar.js` (create): photo or first letter, used by the frame, the page and the list of users
- `shared/password-field.js` (create): field with show/hide; User Management uses it too
- `core/app-frame.js`, `core/routeConfig.js`, `index.js`, `auth/StudentDashboard.js` (modify): entry points and route
- `auth/AuthManager.js` (modify): `changePassword`; it and the refresh run one at a time, in all tabs (`navigator.locks`), and neither overwrites tokens that changed meanwhile
- `auth/UserManagementPanel.js`, `api/ApiClient.js` (modify); `public/css/design/profile.css` (create)
- `docs/system-architecture.md`, `docs/codebase-summary.md`, `docs/conventions/deployment/production.md` (modify: a new password now ends sessions)

## Implementation Steps
- [x] 1. Shared parts and frame
- [x] 2. Page with three cards: photo and name, password, account
- [x] 3. Browser tests, looks on desktop and phone, docs

## Tests
- `client/tests/profile-page.test.js`: errors shown, passwords that differ are not sent, name is escaped
- `client/tests/auth-manager.test.js`: a refresh during the password change, and an answer that comes too late
- `e2e/profile.spec.js`: a student changes name, photo and password and signs in with the new one; an admin sees the photo in the list
- `e2e/design-fidelity`: canned answer for `GET /profile`; the drawn screens still match

## Success Criteria
- [x] Works with keyboard and on a phone; no errors in the console

## Risk Assessment
The frame is on every screen: a profile that cannot be loaded must leave it as it is today (first letter, username).
