---
phase: 2
title: "Railway"
status: completed
size: M
human_effort: 1-2h
dependencies: [1]
touches:
  - Dockerfile
  - .dockerignore
  - .railway/**
  - packages/server/**
  - packages/client/vite.config.js
  - e2e/**
  - package-lock.json
  - package.json
  - docs/**
acceptance:
  - npm test
  - docker build -t chess-composer-check .
---

# Phase 2: Railway

## Overview
One image that runs anywhere, and the Railway file that describes it. Size M.

## Requirements
Covers R6-R12.

## Changes
- `config/production-checks.js` (create): R6 environment checks, before the database opens. `auth/first-admin.js`: account checks after the migrations; never uses the public default in production.
- `config/uploads-dir.js` (create): one place for `UPLOADS_DIR`; used by the four routes and `index.js`.
- `client-files.js` (create): static client with cache rules, security headers that keep YouTube and PDF frames working. API paths keep their JSON 404.
- `uploaded-files.js` (create): one streaming sender with ranges for both upload routes.
- `packages/client/vite.config.js`: `navigateFallbackDenylist` for `/api/` and `/uploads/`.
- `routes/{students,puzzles,reports,exercises}.js`: R12, after checking which calls the student screens make.
- `index.js` (modify): body limits, token kept out of the log, stop on failed migration, SIGTERM, localhost CORS only outside production.
- `Dockerfile`, `.dockerignore`, `.railway/railway.ts` (create); `railway` as a dev dependency.
- `ADMIN_PASSWORD: preserve()`, `JWT_SECRET` generated and sealed in `railway.ts`.
- `docs/conventions/deployment.md`, `docs/conventions/deployment/{local,production}.md`, `docs/deployment-guide.md`.

## Implementation Steps
- [x] 1. Checks, uploads folder, client files, shutdown
- [x] 2. Image; run it against Postgres with a volume
- [x] 3. Railway file, evaluated locally
- [x] 4. Docs with exact steps, rollback and the open access issues

## Tests
- R6 each refusal and the replaced password; R7 client files, API 404, traversal, SIGTERM; R8 upload lands in the folder; PDF page on a second load with the service worker; R12 student and admin for each route; R9 image has no `.env`, database or uploads.

## Success Criteria
- [x] The container logs in, serves the app, stores an upload that survives a new container, and stops within a second

## Risk Assessment
Railway's behaviour cannot be proven without deploying; the docs mark those steps as not yet run. Rollback of a deploy: redeploy the previous one; migrations only add.
