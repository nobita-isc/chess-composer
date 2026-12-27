---
title: "Separate web and api services, files in a bucket"
status: in-progress
size: L
human_effort: 7-12h
created: 2026-12-27
scope: [packages/server, packages/client, docker, .railway, scripts, docs, e2e, .github, Dockerfile, .dockerignore, .env.example, package.json, package-lock.json, vitest.bucket.config.js, vitest.config.js]
---

# Separate web and api services, files in a bucket

## Context
Production (Railway project `chess-composer`, Singapore), checked 2026-12-27:

- `web`: one container with the built client and the Hono API; volume `uploads` at `/data`, 246 MB used of 5 GB; domain `chess.sotatek.app` on port 8080.
- `postgres`: own volume, 1.85 GB used of 5 GB.
- No backups on either volume. "Wait for CI" is off. `npm run railway -- plan` shows one difference: `build.watchPatterns` of `web` is not set live. It adds and deletes nothing, and the domain, which is not in `railway.ts`, is left alone.
- A deploy takes about 40 s, the image build about 6 s of it. The app is away for about 3 s, because the volume belongs to one container.

Target:

```
Browser -> chess.sotatek.app -> web (Caddy: built client)
                                 |  /api, /uploads, /health over the private network
                                 v
                                api (Hono; no public address, no volume)
                                 |-- postgres (volume, scheduled backups)
                                 |-- files bucket (videos, lesson files, answer PDFs)
                                 `-- files-backup bucket (nightly copy)
```

Model: `sjp-one` (`docker/Caddyfile`, `docker/web.Dockerfile`, `.railway/railway.ts`), without its virus scanner, PDF converter and audit bucket.

## Requirements
- R1 Scheduled backups run for `postgres` (daily and weekly) and for `uploads` while it exists; one database restore has been tried and its row counts compared.
- R2 A merge into `main` deploys only after the GitHub workflow `Tests` passes, and only services whose files changed. A docs-only merge deploys nothing.
- R3 Uploaded files live in a private Railway bucket `files` (region `sin`). Local development and unit tests keep using a folder and need no bucket.
- R4 Addresses stored in the database (`/uploads/videos/<name>`, `/uploads/courses/<name>`, bare answer PDF names) do not change. Who may open which file does not change.
- R5 Lesson files open with the signed link of today; `/uploads/...` then redirects to a bucket link that ends no later than the signed link. Video seeking works. PDFs open inside the lesson.
- R6 Answer PDFs (at most 10 MB) are streamed by the API after its login check, as a download.
- R7 Lesson files (at most 100 MB) and videos (at most 500 MB) go from the browser straight to the bucket. Size and type limits stay as they are and are checked on the server. An unfinished upload is removed within two days and never counts as a stored file.
- R8 Every file on the volume is in the bucket with the same size and SHA-256 before production reads from the bucket. The volume stays untouched for at least 14 days after the switch.
- R9 A file deleted in the app can be brought back for 30 days, from the first minute. A file lost from the bucket can be brought back from the nightly copy.
- R10 `web` serves only the client and forwards `/api`, `/uploads` and `/health`; `api` has no public address. The browser still uses one origin.
- R11 The switch to two services moves neither the domain nor DNS, and one redeploy undoes it within 72 hours.
- R12 Sign-in limits still count the visitor's address, not Caddy's.
- R13 Deployment docs, the Railway script and the architecture docs describe the new setup.

## Risk Verdict: CAUTION

| Risk | Lens | Severity | Evidence | Mitigation (phase) |
|---|---|---|---|---|
| Student data has no backup today | Skeptic | High | Railway: no backups, no schedules | Backups and a tried restore come first (01) |
| Bucket may not support ranges or the headers we need | Architecture | High | Railway docs do not state either | A check against the real bucket gates the rest (02) |
| Links on other hosts would be rewritten if the "do we have this file" check is lost | User impact | High | `packages/server/src/lessons/file-links.js`, `replaceAddresses` | Keep the check, answered by a table (02) |
| Buckets have no snapshots or versions | Security | High | docs.railway.com/storage-buckets | Nightly copy to a second bucket (04) |
| A file is lost in the move | User impact | High | Files are copied by a new command | Copy, compare SHA-256, switch, copy again, keep the volume 14 days (05); download it before it is detached (06) |
| Uploads over 12 MB fail between 03 and 05 | User impact | High | `BODY_LIMITS` in `packages/server/src/index.js` covers only the old upload paths | Own limit for the new route and a test above 12 MB (03) |
| A failing test server blocks every deploy | Architecture | High | "Wait for CI" plus a test image that can disappear, as `minio/minio` did | Image pinned by digest, checked first (02) |
| Everybody counts as one address behind Caddy | Security | High | `packages/server/src/auth/client-address.js` trusts `X-Real-IP` | Pass the header through; run the check of `production.md` (06) |
| `apply` deletes what the file does not name | Architecture | High | Header of `.railway/railway.ts` | Read every `plan`; stop at any unexpected deletion (all) |
| Old and new API version run side by side for seconds | Architecture | Medium | No volume holds them apart any more | Migrations only add, as today (06) |

**Lenses disagree on:** splitting the services. The gain is small today: independent deploys, and the front end stays up while the API deploys. The plan follows the user's wish. Phases 01-05 are useful without 06.

## Phases

| Phase | Title | User's step | Status | Size | Depends on |
|---|---|---|---|---|---|
| 01 | [Backups and safe deploys](phase-01-backups-and-safe-deploys.md) | 1 | completed | S | - |
| 02 | [File store in the server](phase-02-file-store-in-the-server.md) | 2 | completed | L | 01 |
| 03 | [Uploads straight to the store](phase-03-uploads-straight-to-the-store.md) | 2 | completed | M | 02 |
| 04 | [Backup of the files](phase-04-backup-of-the-files.md) | 2 | completed | S | 02 |
| 05 | [Move production files](phase-05-move-production-files.md) | 2 | in-progress | M | 03, 04 |
| 06 | [Split web and api](phase-06-split-web-and-api.md) | 3 | in-progress | M | 05 |
| 07 | [Remove the volume and old paths](phase-07-remove-the-volume.md) | 2, 3 | pending | S | 06 |

Code phases change nothing for users until a variable or `apply` switches it. **Steps marked (P) touch production**: each needs the user's explicit word at that moment and follows `.claude/rules/deployment.md`.

## Decisions
### How to split without moving the domain
- Chosen: keep the service `web` with its domain and turn it into the front end; add a new service `api`
- Alternatives: rename `web` to `api` and move the domain to a new `web`
- Why: Railway documents neither a rename in the setup file nor moving a domain; this way DNS stays and redeploying the previous `web` undoes the split
- Review later: no
### Sign-in secret of the new api
- Chosen: `api` gets its own generated, sealed secret; everybody signs in once more after the split, and open lesson links must be reopened
- Alternatives: reference the sealed secret of `web`
- Why: the old value cannot be read, and Railway does not say whether another service may reference a sealed value; the front end should not hold it either
- Review later: no
### Where the server looks up which files exist
- Chosen: a table `stored_files`, filled at start from the store
- Alternatives: ask the bucket for each address; a list in memory
- Why: links in lesson text are signed by the dozen, and a request per address is slow; a list in memory is wrong while two versions run
- Review later: no
### Local files
- Chosen: two stores behind one interface, `disk` (default) and `bucket`, chosen by `FILE_STORE`
- Alternatives: an S3 server for every developer
- Why: `npm run dev` must keep working without Docker
- Review later: no
### S3 server for tests
- Chosen: SeaweedFS, pinned by digest
- Alternatives: MinIO; RustFS; Garage
- Why: `minio/minio` can no longer be pulled (tried 2026-12-27; copies on our computers hide it). The other three can. SeaweedFS starts with one command; phase 02 checks it first and takes RustFS when it fails
- Review later: no
### Bucket library
- Chosen: `minio` 8, one dependency
- Alternatives: `@aws-sdk/client-s3` with its presigner
- Why: `sjp-one` already uses it with Railway buckets. The client library is still published; only the server image is gone
- Review later: no
### Files that are gone from the folder
- Chosen: forget their rows at start
- Alternatives: mark them as deleted
- Why: with a wrong or missing folder every file would be marked, and removed for good after 30 days; a forgotten file is found again at the next start
- Review later: no
### Backup of the files
- Chosen: a second bucket with its own keys, copied nightly by the API
- Alternatives: none; copies on somebody's computer
- Why: Railway has no bucket backups; this covers mistakes and bugs. It does not cover losing the Railway account
- Review later: yes
### Deleting a file
- Chosen: mark it in `stored_files`; the nightly job removes marked files after 30 days
- Alternatives: remove it at once and rely on the nightly copy
- Why: a file uploaded and deleted on the same day would be in no copy
- Review later: no
### When the split may start
- Chosen: once phase 05 is checked, the backup bucket is complete and the volume is downloaded; not after the 14 days
- Alternatives: wait the 14 days first
- Why: after the split no service can read the volume, so its download and the backup bucket are the way back; waiting adds little
- Review later: no
### Number of api instances
- Chosen: one
- Alternatives: two or more
- Why: sign-in limits (`auth/login-attempts.js`) and the blocked puzzle list (`database/DatabaseLoader.js`) live in memory
- Review later: yes
### Order of the two moves
- Chosen: move the files first, then split
- Alternatives: split first with the volume on `api`
- Why: a volume on `api` keeps the gap at every deploy and would have to be moved twice
- Review later: no

### Review of this plan
- Chosen: Plan review: 1 round, 5 high and 7 medium findings fixed, low ones taken in
- Alternatives: None
- Why: none was critical; the changed parts were not reviewed a second time
- Review later: no

## Out of scope
- Several API instances, a staging environment, a CDN, virus scanning.
- Backups outside Railway.
- Faster image builds: they take about 6 s.

## Costs
Bucket storage is $0.015 per GB and month, with free requests and downloads from the bucket: below $0.01 a month for two copies of 246 MB. Caddy needs about 15-55 MB of memory (measured in `sjp-one`). Volume backups are billed by the data that changed.
