---
phase: 06
title: "Split web and api"
status: in-progress
size: M
human_effort: 1.5-3h
dependencies: [05]
touches:
  - docker/**
  - .dockerignore
  - .railway/railway.ts
  - scripts/**
  - packages/server/tests/**
  - e2e/**
  - package.json
  - docs/**
acceptance:
  - npm test
  - npm run test:e2e
  - npm run test:e2e:images
---

# Phase 06: Split web and api

## Overview
Adds `api` next to the running app, checks it, then turns `web` into the front end. Size M: two images and one switch in production.

## Requirements
Covers R2, R10, R11, R12, R13.

## Architecture
- `docker/api.Dockerfile`: the second stage of today's `Dockerfile` without the client. The server already skips the client when it is not there (`client-files.js`).
- `docker/web.Dockerfile`: compiles the client, then `caddy:2-alpine`.
- `docker/Caddyfile`, listening on `{$PORT}`:
  - `/api/*`, `/uploads/*` and `/health` go to `{$API_UPSTREAM}`. `X-Real-IP` from Railway passes unchanged. No body limit in Caddy; the API keeps its own.
  - Files get the cache rules of `cacheRule()` in `client-files.js`. An unknown path answers 404 as today: the app uses `#` addresses.
  - Headers as in `index.js`: `nosniff`, `X-Frame-Options SAMEORIGIN`, the referrer policy, HSTS. For forwarded requests the API sets them; Caddy must not add a second value.
  - zstd and gzip for text files.
- Service settings:

| | `web` | `api` |
|---|---|---|
| Image | `docker/web.Dockerfile` | `docker/api.Dockerfile` |
| Port | 8080, which the domain points to | 3001 |
| Health check | `/` | `/health` |
| Variables | `PORT`, `API_UPSTREAM` = private domain of `api` with `:3001` | `PORT`, `DATABASE_URL`, `JWT_SECRET` (generated, sealed), `FILE_STORE`, `S3_*`, `S3_BACKUP_*`, draining 10 s |
| Watch patterns | client, `docker/web.Dockerfile`, `docker/Caddyfile`, package files, `.dockerignore` | server, `docker/api.Dockerfile`, package files, `.dockerignore` |
| Volume, domain | domain only | none |

`api` needs no `ADMIN_PASSWORD` while an admin with an own password exists. Should the start ask for it (`auth/first-admin.js`), set it with `npm run railway -- admin-password`; `ADMIN_PASSWORD: preserve()` keeps it.

## Changes
Pull request A (the running app stays as it is):
- `docker/api.Dockerfile`, `docker/web.Dockerfile`, `docker/Caddyfile` (create); `.dockerignore` (modify)
- `e2e/images/` (create), `package.json` (modify): `npm run test:e2e:images` starts both images and Postgres in a Docker network and runs the checks below
- `.railway/railway.ts` (modify): add `api`; `web` stays on the root `Dockerfile`
- `scripts/railway.sh` and its test (modify): `docker` joins the paths that must be committed (`CODE`); `deploy` takes `web`, `api` or both; `admin-password` goes to `api`

Pull request B (the switch):
- `.railway/railway.ts` (modify): `web` gets image, port, health check and watch patterns of the table plus its two variables; the volume mount leaves. **The old variables stay for now**, so that going back needs nothing else. `uploads` stays declared, unmounted
- `docs/conventions/deployment/production.md`, `docs/system-architecture.md`, `docs/codebase-summary.md` (modify)
- `scripts/railway.sh` (modify): `copy-uploads` goes away, no service has both the volume and the server any more

Pull request C (at least 72 hours after B):
- `.railway/railway.ts` (modify): the old variables leave `web`

Merging B or C deploys nothing by itself: `.railway/` and `docs/` are in no watch pattern. `apply` is the switch.

## Implementation Steps
- [x] 1. Images, Caddyfile and tests on this computer.
- [x] 2. (P) Merge A. `plan`: 1 to add (`api`), 0 to destroy. `apply`. The source of `api` has `checkSuites: true` ("Wait for CI"). It must have no public domain.
- [x] 3. (P) From the `web` container, `wget -qO- http://api.railway.internal:3001/health` answers ok, and the log of `api` shows the right number of puzzles.
- [x] 4. (P) Last use of the volume: make a backup of `uploads` by hand, then download it with `railway volume files` to a place the user names. Compare count and bytes with phase 05, and check that `files-backup` is complete. After step 7 no service can read the volume, and its schedule stops. The download holds personal data: it is deleted in phase 07.
- [ ] 5. Tell teachers and students that everybody signs in again once. Choose a quiet hour. Merge no migration between A and the end of step 7: two services would run it at once.
- [x] 6. (P) Restart `api`, so that it knows the puzzles blocked since step 2. Merge B. Before `apply`, read `plan`: the only line that takes something away is the mount of `uploads` on `web`. Stop at any other, above all a deleted service, volume or bucket. When Railway cannot detach it without deleting, stop and leave it mounted on `web` until phase 07.
- [ ] 7. (P) Check that the last version before B offers "Rollback", then apply. The deployment must name the commit of B. At once: page loads, sign-in, puzzles, video, PDF, upload.
- [x] 8. (P) Run the address check of `production.md` ("Verify", 11 wrong sign-ins with made-up `X-Real-IP`): it must end with 429, and a phone on another network must still get the normal answer.
- [ ] 9. Merge a client-only change: only `web` deploys. While `api` redeploys, `/health` once a second for two minutes shows no failure.
- [ ] 10. (P) After 72 hours without trouble: merge C, `plan` lists only the old variables of `web`, `apply`.

Switched on 2026-12-27 at 11:31 UTC. `/health` failed for about 60 seconds while the volume was detached. The volume was downloaded first: 3 files, SHA-256 equal. Steps done from the outside: page, assets, 404, refused file, sign-in limit (429 at the 11th try; another network still got 401), all checks of `check-bucket.js`. Replacing `api`: 110 requests in about 90 seconds, no failure. Open: the signed-in checks of step 7, a client-only merge (step 9). Step 10 from 2026-12-30 11:32 UTC, phase 07 from 2027-01-10.

## Tests
- `npm run test:e2e:images`: page, assets and their cache headers, 404 for an unknown path, sign-in through Caddy, `/uploads` redirect, `X-Real-IP` reaches the API, single security headers, a 100 MB body is not cut, replacing the `api` container while requests run gives no error (else set `lb_try_duration`), service worker update (R10, R12)
- `packages/server/tests/railway-script.test.js`: the changed commands

## Success Criteria
- [ ] Steps 7 to 9 pass and are noted in the pull request.
- [ ] After C, `web` has no secret and no database address.

## Risk Assessment
- Rollback (R11), in this order: "Rollback" on the last `web` deployment before B (image, settings and variables; Railway offers it for 72 hours on the Hobby plan), then merge the revert of B, then `apply`. Without `apply` the live settings still point to Caddy, and the next client merge switches again. People sign in again.
- After 72 hours: merge the revert of B and `apply`; that takes minutes. After C the old variables must be set again first.
- The old image then runs without the volume, on the bucket. Tried on 2026-12-27 with the root `Dockerfile`: page, sign-in and upload work.
- During the switch old and new version answer for a few seconds; both use the same database and bucket.
- Private addresses do not exist while an image is made: that step must not call the API.
