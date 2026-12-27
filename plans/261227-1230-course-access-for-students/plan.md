---
title: "Course access for student accounts"
status: completed
size: M
human_effort: 1h
---

# Course access for student accounts

Issue #7. The server decides which course content a student account gets, not the screens.

Risk verdict: CAUTION (access rules). A rule that is too strict locks students out of their own lessons.

## Requirements
- R1: `GET /api/courses`, `/api/courses/:id`, `/api/courses/:id/lessons` and `/api/lessons/:id/content` answer 403 to every account that is not admin. Only teacher pages call them.
- R2: `GET /api/my/courses/:id` works only for a course assigned to the student. Otherwise 403 with one message, the same for unknown ids.
- R3: `PUT /api/my/content/:id/complete` and `/reset` work only for content of a course assigned to the student. Otherwise 403, and nothing is written.
- R4: The badge check after completing uses the course the content belongs to, not `course_id` of the request.
- R5: `/api/my/courses` and `/api/my/courses/:id` send named fields only. Stored JSON goes through whole, as text.
  - Course list: `course_id, title, skill_level, lesson_count, total_items, completed_items, cover_fen`
  - Course: `id, title, lessons`; lesson: `id, title, completed_items, content`
  - Item: `id, content_type, title, description, xp_reward, completed, video_url, file_path, quiz_data, puzzle_fen, puzzle_moves, puzzle_hints, puzzle_instruction, puzzle_video_url, puzzle_challenges`
- R6: Accounts without a student record keep the answer "Student account required", which the courses page looks for. Admin access, the teacher's preview and the student screens stay as they are.

## Phases
| Phase | File | Status |
|---|---|---|
| 1 | [phase-01-rules-and-fields.md](phase-01-rules-and-fields.md) | completed |

## Decisions
### Status for a course that is not assigned
- Chosen: 403, also for unknown ids.
- Alternatives: 404.
- Why: same as exercises; one answer for both does not tell which ids exist.
- Review later: no
### Where quizzes and puzzles are checked
- Chosen: in the browser, as today; the player needs the quiz and puzzle fields.
- Alternatives: check on the server.
- Why: a different design of the player and its scoring, not an access rule.
- Review later: yes

## Out of scope
- Uploaded files (#8), repeated points (#10)
- Points and badges already earned stay
- Taking an assignment back (no such function exists)

Plan review: 1 round, 3 high and 4 medium findings taken in (field lists, test on real server data, message for unlinked accounts).
Code review: approved; 1 medium and 4 low findings fixed.
