---
phase: 07
title: "Remove the volume and old paths"
status: pending
size: S
human_effort: 0.5-1h
dependencies: [06]
touches:
  - Dockerfile
  - .railway/railway.ts
  - packages/server/src/**
  - packages/server/tests/**
  - scripts/**
  - docs/**
  - e2e/**
  - package.json
  - .env.example
acceptance:
  - npm test
  - npm run test:e2e
  - npm run test:e2e:images
---

# Phase 07: Remove the volume and old paths

## Overview
Cleans up, at the earliest 14 days after the switch in phase 05, and after pull request C of phase 06. Size S.

## Requirements
Covers R8 (end of the waiting time), R13.

## Changes
- `.railway/railway.ts` (modify): `uploads` leaves the file
- `Dockerfile` (delete): both services use `docker/`
- `packages/server/src/client-files.js` with its test, and `e2e/built-app/` (delete): once `test:e2e:images` covers the same cases, the service worker included
- `packages/server/src/routes/videos.js`, `lesson-content.js`, `index.js` (modify): the old multipart upload routes and their body limits go
- `packages/server/src/cli/copy-uploads.js`, `scripts/copy-uploads-to-railway.mjs` (delete)
- Docs and `.env.example` (modify): `UPLOADS_DIR` is for local development only

## Implementation Steps
- [ ] 1. Check: 14 days have passed, no missing file was reported, the backup bucket is complete.
- [ ] 2. The download of phase 06 still opens and has the noted count.
- [ ] 3. Code and docs in one pull request.
- [ ] 4. (P) `plan` must list exactly one deletion: volume `uploads`. The user confirms this deletion by name. Railway keeps a deleted volume for 48 hours; its backups go with it.
- [ ] 5. The user deletes the download, or keeps it on purpose: it holds personal data.

## Tests
- The suites above; no test may still name the root `Dockerfile` or `/data`.

## Success Criteria
- [ ] `plan` shows no changes. What remains: `web`, `api`, `postgres` with its volume, `files`, `files-backup`.

## Risk Assessment
- The only step that deletes data. After it, going back to the folder means copying from the bucket.
