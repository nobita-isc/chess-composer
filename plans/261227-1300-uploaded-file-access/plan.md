---
title: "Access to uploaded files"
status: completed
size: M
human_effort: 1h
---

# Access to uploaded files

Issue #8. Files under `/uploads/videos/` and `/uploads/courses/` are sent only for a link the server signed for somebody who may see the lesson. `<video>` and `<iframe>` cannot send a login header, so the permission is part of the address.

Risk verdict: CAUTION (access rules). A mistake stops videos and PDFs in lessons.

## Requirements
- R1: `GET` and `HEAD` of `/uploads/videos/:name` and `/uploads/courses/:name` need `?key=`, a signature over folder, name and end time. Without it, changed, for another file, or ended: 403, the same for files that do not exist. Parts for seeking (Range) work as before.
- R2: A key is valid for 5 to 6 hours. The end time is rounded to full hours, so an address stays the same for up to an hour. File answers carry `Cache-Control: private, max-age=<seconds until the key ends>` and `Last-Modified`, a 403 `no-store`.
- R3: `GET /api/my/courses/:id` (assigned courses only) and `GET /api/courses/:id/preview` (admin) return addresses with a key, in every text field of an item: `video_url`, `file_path`, `puzzle_video_url`, `puzzle_challenges`, links in `description`.
- R4: In these fields an address counts when it is `/uploads/(videos|courses)/<name>`, alone or after `http(s)://<host>`, and the file exists on this server. It is replaced by the path with a key, without the host: "Copy link" of the video library gives whole addresses, which then also work after the app moves. An existing query is replaced by the key, a `#page=3` stays. In `description` a whole address that is not yet a link target becomes `[name](signed path)`: markdown makes no link of a path alone. All other text stays as it is, also the same path on another site below another folder.
- R5: Everything the lesson editor and the video library get and save stays without a key. A key copied into a field is removed when it is saved.
- R6: The video button of a puzzle opens library files too; today it opens only `http(s)` addresses.
- R7: Keys do not appear in the server's log. `/uploads/*` is sent with `Referrer-Policy: no-referrer`.
- R8: "Copy link" says that the link is for lessons: it does not open on its own any more.

## Phases
| Phase | File | Status |
|---|---|---|
| 1 | [phase-01-signed-links.md](phase-01-signed-links.md) | completed |

## Decisions
### How a file request proves its right
- Chosen: signed links
- Alternatives: a login cookie for `/uploads`, checked against the assigned courses at each request
- Why: no cookie to keep in step with login and logout on shared computers, and no database query for each part of a video. Cost: somebody who passes a link on shares the file for up to 6 hours, and a removed assignment ends with the link
- Review later: no
### Secret
- Chosen: `JWT_SECRET`, with a text of its own in front of what is signed
- Alternatives: a second secret
- Why: nothing new to set up; neither signature can be used as the other
- Review later: no
### A page open longer than the key
- Chosen: the video stops loading until the lesson is opened again
- Alternatives: renew links in the player
- Why: 5 hours are longer than any lesson
- Review later: no

### Notes saved as PDF
- Chosen: links to uploaded files in them end after 6 hours
- Alternatives: remove these links from the PDF
- Why: a link that works for ever would be the open door this change closes
- Review later: no

## Out of scope
- Uploaded images in the preview while a teacher writes notes: they show in the lesson and in the course preview
- Answer PDFs of weekly exercises: they are sent by the API and already checked
- Watching a video inside the video library

Plan review: 1 round, 1 high, 3 medium and 4 low findings taken in.
Code review: 1 medium (ways to write an address in notes) and 6 low findings, all fixed.
