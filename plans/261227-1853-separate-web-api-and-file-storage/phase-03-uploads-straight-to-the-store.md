---
phase: 03
title: "Uploads straight to the store"
status: completed
size: M
human_effort: 1h
dependencies: [02]
touches:
  - packages/server/src/**
  - packages/server/tests/**
  - packages/client/src/api/**
  - packages/client/src/lessons/**
  - packages/client/tests/**
  - e2e/**
acceptance:
  - npm test
  - npm run test:bucket
  - npm run test:e2e
---

# Phase 03: Uploads straight to the store

## Overview
Large files no longer pass through the API, which holds up to 500 MB in memory today. Railway also ends a request whose body takes longer than 5 minutes to arrive. Size M: a new upload contract with two callers.

## Requirements
Covers R7.

## Architecture
Admin only, three steps:

1. `POST /api/file-uploads` with `{ kind: "video" | "lesson", name, type, size }` checks type and size and answers `{ id, url, headers }`. The object goes to `incoming/<generated name>`; `id` is signed and holds that name, kind, type, size, original name and end time, so that step 3 accepts only what step 1 gave out, and a lesson file cannot become a video. The link is valid for one hour.
2. The browser sends the file with `PUT` to `url` and shows progress.
3. `POST /api/videos` with `{ id, title, folder }`, or `POST /api/content/files` with `{ id }`. The server reads the size from the store, refuses anything but the announced size, checks type and limits again, moves the object to `videos/` or `courses/`, adds the row and answers as the old upload did, `file_name` included. Asked twice with one `id`, it answers with the file of the first time and adds nothing.

With the folder store, `url` is `PUT /api/file-uploads/content?key=<signed>`, which writes the stream to disk, so the client has one way only. The route is mounted before `authRequired()`: the key is the permission, as with a bucket link, and `hideKeys` already keeps `key` out of the log. It is mounted before the general body limits, checks the key first and stops at the announced size; all other API paths stop at 12 MB.

Production uses this folder route between this phase and phase 05. Railway's limit of 5 minutes for a request body still holds until then. Rows are created in step 3 only. The expiry rule of `incoming/` in the bucket (phase 02) and an hourly sweep for the folder remove what was never finished.

Answer PDFs stay a normal upload through the API: at most 10 MB, checked by content.

## Changes
- `packages/server/src/files/uploads.js` (create): start, signed id, finish
- `packages/server/src/routes/file-uploads.js` (create)
- `packages/server/src/routes/videos.js`, `lesson-content.js`, `index.js` (modify): finish routes. The old multipart routes and their 510 MB and 110 MB body limits stay until phase 07, because open browser tabs still use them; they save through the store
- `packages/client/src/api/file-upload.js` (create): the three steps with progress, used by both dialogs
- `packages/client/src/api/ApiClient.js`, `lessons/video-upload-dialog.js`, `lessons/lesson-content-upload-dialog.js` (modify)

## Implementation Steps
- [x] 1. Server: start and finish, with tests for every refusal.
- [x] 2. Folder route for the PUT; it stops at the announced size.
- [x] 3. Client module, then both dialogs. Errors keep the wording of today; a failed PUT can be tried again.
- [x] 4. Browser test: upload a small video and a lesson PDF, open both.

## Tests
- `packages/server/tests/file-uploads.test.js`: students refused; wrong type; too large; larger or smaller than announced; a made-up id; a lesson `id` used for a video; finishing twice; an ended link. One body above 12 MB goes through the whole server (R7)
- `packages/server/tests/bucket/file-uploads.bucket.test.js`: the full way on the S3 test server, `incoming/` empty afterwards
- `packages/client/tests/file-upload.test.js`: progress, failure in each step
- `e2e/lesson-uploads.spec.js`: the two dialogs

## Success Criteria
- [x] Memory of the API stays flat during a 500 MB upload to the folder (measure once, note it in the pull request).
- [x] Both dialogs work with the folder and with the S3 test server.

## Risk Assessment
- A presigned PUT does not limit the size by itself: the check in step 3 decides, and an object that is too large is removed at once.
- Rollback: revert; the old routes still exist.
