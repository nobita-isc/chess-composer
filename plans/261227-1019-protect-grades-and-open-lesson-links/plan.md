---
title: "Protect grades, reopen after reset, lesson links, e2e on own ports"
status: completed
size: M
human_effort: 0.5-1h
scope: [packages/server, packages/client, e2e]
---
# Protect grades, reopen after reset, lesson links, e2e on own ports

## Requirements
- R1: `PUT /student-exercises/:id/attempt` answers 400 and changes nothing when the assignment is `graded` or final.
- R2: `reset-score` sets status `assigned` and clears `graded_at`, score, results, hints and the final mark. Feedback and the answer PDF stay.
- R3: every `/student-exercises/:id` route answers 403 to a student who does not own the assignment, 404 when it does not exist. Admins keep full access.
- R4: `#/courses/<id>` and `#/courses/<id>/lessons/<id>` open that course or lesson for admins, and back/forward does not redraw the whole page.
- R5: `npm run test:e2e` uses its own ports (3200 client, 3201 API; `E2E_CLIENT_PORT`, `E2E_API_PORT`), so dev servers on 3000/3001 keep running.

## Decisions
- R1 answers 400, not 409: the client's waiting queue already drops an item refused with 400.
- R3 is one middleware on `/:id/*`, not a check per handler, so a new route is covered too.

## Out of scope
- Access rules of `/students` and `/exercises` (rest of issue 9).

## Tests
`packages/server/tests/student-exercise-access-and-grades.test.js`, `packages/client/tests/hash-router.test.js`, all of `npm run test:e2e`.
