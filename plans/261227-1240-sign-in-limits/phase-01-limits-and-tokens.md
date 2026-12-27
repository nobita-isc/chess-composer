---
phase: 1
title: "Limits and tokens"
status: completed
size: M
human_effort: 1h
dependencies: []
touches:
  - packages/server/src/auth/**
  - packages/server/src/routes/auth.js
  - packages/server/src/middleware/authMiddleware.js
  - packages/server/tests/**
  - docs/**
acceptance:
  - npm test
  - npm run test:e2e
---

# Phase 1: Limits and tokens

## Requirements
R1-R10

## Changes
- `auth/login-attempts.js` (create): `createLoginAttempts({ now })` with `start({ username, address, browser })`, which returns `{ retryAfter }` or `{ failed(), succeeded(), cancelled() }`; no timers, the clock is injected
- `auth/client-address.js` (create): R7, with `getConnInfo` of `@hono/node-server/conninfo`
- `auth/known-browser.js` (create): R8
- `auth/AuthService.js` (modify): same time for unknown usernames; tells when only the password is too weak for production
- `routes/auth.js` (modify): checks the input, counts around `authService.login`
- `middleware/authMiddleware.js` (modify): refuses tokens with a `type`

## Implementation Steps
- [x] 1. Tests, shown failing
- [x] 2. Counters, address, route, middleware
- [x] 3. Docs: production.md, deployment-guide.md, system-architecture.md

## Tests
- `tests/login-attempts.test.js`: each limit at its boundary, refused attempts, end of the 15 minutes, success and error in every order, removal order (R1-R5, R9)
- `tests/login-route.test.js`: the real route with a stubbed user table: 429, unknown and malformed input, server error, address, known browser (R2, R5-R8)
- `tests/auth-middleware.test.js`: other tokens get 401 as header and as `?token=` (R10)

## Success Criteria
- [x] Acceptance commands pass

## Risk Assessment
The proxy must overwrite `X-Real-IP`: if it does not set it, everybody shares one address; if it passes on what the client sent, only the limit per username is left. The deployment guide shows the line for nginx; on Railway, send a made-up header after the first deploy to check.
