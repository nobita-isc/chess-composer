---
title: "Scores with hints and solutions, one scored try per puzzle, results for the teacher"
status: completed
priority: P2
size: M
human_effort: 1-2h
branch: feat/puzzle-scoring
created: 2026-12-27
---

# Scores with hints and solutions

Weekly exercises: every puzzle records whether a hint or the solution was used, counts once, and the teacher sees the result and fixes the score with one button.

Today: `puzzle_hints` holds '1' for a hint and for the solution alike, is sent only together with a result (a reload forgets the hint), hints cost nothing, and a wrong puzzle can be solved for the point on a later visit. The teacher types the score or marks each puzzle by hand.

## Requirements

- R1: Per puzzle the server knows: no help, hint used, solution opened. It is saved the moment the help is used, not only with the result.
- R2: Points per puzzle: solved without help 1, solved after a hint 0.75 (however many hints), solution opened before it was solved 0, wrong or open 0. The score is the sum, so it can end in .25, .5 or .75.
- R3: A puzzle counts once. It is settled when it is solved, when its solution is opened, or when the student leaves it after a wrong move without solving it. While they stay on the puzzle, wrong moves can be corrected, as today. A settled puzzle can be opened, looked at and played again; that changes neither result nor help nor score.
- R4: The server enforces R3: a later save, from another tab, an old page or the offline queue, changes no settled result and never lowers the recorded help. The server works out the score itself and ignores the score the student's browser sends.
- R5: Before the first hint and before the solution of an open puzzle the student is asked, with what it costs. After a wrong move the message says that leaving counts as wrong.
- R6: The teacher sees per student: number of puzzles done, points, and for each puzzle its result (solved, solved with a hint, solution opened, wrong, open) and points; also while the student is still working.
- R7: One button "Finalize score" there takes the points as the score and marks the exercise graded. When puzzles are still open it asks first and says how many count 0. Only an exercise already graded is refused; one the teacher closed (`is_final`) or with status submitted is not. The existing "Mark as final" is renamed "Close for the student", so that the two are not mixed up.
- R8: Marking puzzles by hand and quick grade stay. By hand, the server works out the score from the marks and the recorded help (R2) and ignores a sent score; an empty mark keeps the stored result. A puzzle marked correct whose solution was opened stays at 0 points, and the screen says so; quick grade can give any score. The grading screen loads the newest results when it opens. Quick grade takes quarter points.
- R9: "Reset score" clears results and help, and is how a teacher gives a student a new scored try. A page of the student that is still open does not bring the old results back.
- R10: The student sees the points and which puzzles had help, in the list, the review and Performance.
- R11: Exercises graded before keep their score. Old help values '1' mean a hint or the solution, which cannot be told apart; they count as a hint.

## Shared contracts

- `student_exercises.puzzle_results`: '1', '0' or empty per puzzle, comma separated, unchanged.
- `student_exercises.puzzle_hints`: '0' or empty none, '1' hint, '2' solution.
- `student_exercises.score`: DOUBLE PRECISION on Postgres; SQLite stores the fraction in the INTEGER column as it is.
- `PUT /api/student-exercises/:id/attempt` `{ score?, puzzleResults, puzzleHints }`: merges as in R4, answers with the stored row.
- `PUT /api/student-exercises/:id/finalize` (admin, no body): R7. 400 when graded already.
- `PUT /api/student-exercises/:id/grade`: `score` a multiple of 0.25.
- Points rule: `packages/server/src/exercises/puzzle-points.js` and the same in `packages/client/src/student/puzzle-points.js`; both tested with the same table of cases.

## Phases

| Phase | Name | Status |
|---|---|---|
| 1 | [Server](phase-01-server.md) | completed |
| 2 | [Pages](phase-02-pages.md) | completed |

Phase 1 is a pull request of its own, live and checked before phase 2 is merged: the server from before refuses help '2' and fractions, and the queue deletes refused answers. Going back: `web` first, then `api`.

## Decisions

### Who fixes the score
- Chosen: the teacher, with one button; the points are worked out by the app
- Alternatives: graded by itself as soon as all puzzles are done; the student hands in
- Why: the request names the button and the admin account; the teacher keeps the last word
- Review later: yes

### Wrong moves
- Chosen: no deduction while the student stays on the puzzle; leaving it unsolved after a wrong move settles it as wrong
- Alternatives: the first wrong move settles it; a wrong move costs points
- Why: that is today's rule and the request only takes points for help
- Review later: yes

### Puzzles that went wrong before this change, in open exercises
- Chosen: settled as wrong
- Alternatives: open them all once
- Why: one rule for all; the teacher can reset an exercise
- Review later: no

### Help recorded before this change
- Chosen: counts as a hint, 0.75, also in exercises that are open now
- Alternatives: free, as it was when it was used
- Why: one rule for all; the teacher sees it and can give another score
- Review later: yes

### Answers kept on the device that arrive after a reset
- Chosen: accepted
- Alternatives: a number per attempt in the row and in every save
- Why: needs a student offline during the reset; the teacher sees the result and can reset again
- Review later: no

### Where the merge happens
- Chosen: on the server, UPDATE only when the row still has the results that were read, else read again
- Alternatives: trust the browser
- Why: two tabs and the offline queue send whole lists, and an old list would open settled puzzles again
- Review later: no

### Reloading after a wrong move
- Chosen: closing or reloading the page is leaving the puzzle; the browser remembers it and settles it as wrong when the exercise opens again
- Alternatives: a reload is free
- Why: otherwise a reload gives any number of new tries for the full point
- Limits: another browser does not know of the wrong move; a reset by the teacher between the reload and the next opening does not clear it
- Review later: yes

Code review: 6 findings, all fixed; the choice of the current exercise has no unit test of its own.

## Risk verdict

CAUTION. The type of one column changes in production. ALTER COLUMN TYPE keeps the whole numbers exactly and the table is small; the previous server version reads and writes the new type too. It refuses help '2', so going back means `web` first, then `api`.

Plan review: 2 rounds, 9 findings, all taken into the plan

## Out of scope

Puzzles in lessons and courses (they give XP, no grade); checking moves on the server; enforcing the deadline on the server; grading all students at once.
