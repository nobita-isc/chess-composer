---
phase: 01
title: "Server"
status: completed
size: M
human_effort: 0-1h
dependencies: []
touches:
  - packages/server/**
acceptance:
  - npm test
---

# Phase 01: Server

## Overview
Columns, profile routes, password change, and sessions that end with it.

## Requirements
Covers R2, R3, R5-R9.

## Changes
- `database/migrations/017_add_profile_fields.js` (create): three columns with `addColumnIfNotExists`
- `users/UserRepository.js` (modify): `updateProfile`, `replacePassword` (only when the stored hash is still the one that was checked), a new random `token_version` with every new hash, `avatar` and `display_name` in `findAll`; `findForToken` with the version
- `users/profile.js` (create): checks for name and photo, and the profile answer
- `auth/AuthService.js` (modify): `tokensFor(user)`, version in refresh tokens, `changePassword`
- `auth/first-admin.js` (modify): `setAdminPassword` sets a new version
- `routes/profile.js` (create), `routes/auth.js` (modify: `PUT /password`), `routes/users.js` (modify: not the own password), `index.js` (modify: mount)

## Implementation Steps
- [x] 1. Migration and repository
- [x] 2. Tokens with version; every password change sets a new one
- [x] 3. Profile routes and password route

## Tests
- `tests/profile.test.js` with the memory database: R2 bounds; R3 wrong type, wrong bytes, too large, broken base64; R5 wrong, weak, same, 11th try; R6 old refresh token refused after each of the three ways, the new one works; own password refused in `PUT /api/users/:id`; R7 token without version; R9
- `tests/production-start.test.js`: its hand-made `users` tables get the new column
- `tests/postgres/routes-on-postgres.test.js`: profile and password on Postgres

## Success Criteria
- [x] Unit and Postgres tests pass; the R5-R7 tests fail without the change

## Risk Assessment
Migration only adds columns, so the previous version keeps running on the new schema.
