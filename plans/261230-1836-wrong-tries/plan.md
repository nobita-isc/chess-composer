---
title: "Count wrong moves per puzzle; at most half a point after one"
status: completed
priority: P2
size: M
human_effort: 0.5-1h
branch: feat/wrong-tries
created: 2026-12-30
---

# Count wrong moves

Changes two rules of `plans/261227-2315-puzzle-scoring`: wrong moves were free while the student stayed, and leaving after one settled the puzzle as wrong with 0 points.

## Requirements

- R1: Per puzzle of a weekly exercise the server knows how many wrong moves the student played before it was settled. Each is saved at once, survives a reload and a lost connection, and never goes down except by a reset.
- R2: A puzzle solved after one or more wrong moves gives 0.5 points at most, also with a hint. Without a wrong move: 1, with a hint 0.75. Solution opened or not solved: 0.
- R3: A wrong move does not settle the puzzle. The student may leave, come back and solve it.
- R4: The student is told the rule on "My exercises" and on the solve screen, and after a wrong move how many there are and what the puzzle still gives.
- R5: The teacher sees the number of wrong moves per puzzle in "Results" and while grading; marks by hand follow R2.
- R6: Scores of exercises graded before stay.

## Shared contracts

- `student_exercises.puzzle_wrongs`: numbers, comma separated, one per puzzle; NULL counts as none. Migration 019.
- `PUT /api/student-exercises/:id/attempt` takes `puzzleWrongs`, the total so far per puzzle, not the increase: a save sent twice counts once.
- Points rule: `packages/server/src/exercises/puzzle-points.js`, the same in `packages/client/src/student/puzzle-points.js`, tested against each other.

## Decisions

### Hint and wrong move together
- Chosen: 0.5
- Alternatives: 0.25 or 0.375
- Why: the request says "at most 0.5" and names no further deduction
- Review later: yes

### Another checkmate than the one in the solution
- Chosen: right, solves the puzzle
- Alternatives: a wrong move, as before
- Why: a mate is correct, and a wrong move now costs half a point
- Review later: no

### A result "0" sent by a page from before this change
- Chosen: one wrong move, the puzzle stays open
- Alternatives: settle it as wrong
- Why: one rule for all while old pages are still open
- Review later: no

### Puzzles settled as wrong before this change, in open exercises
- Chosen: stay settled with 0; the teacher can reset the exercise
- Alternatives: open them again with one wrong move
- Why: does not rewrite stored answers
- Review later: yes

### A reset while the student has the puzzle open
- Chosen: a wrong move or solution sent for that puzzle afterwards still carries the old number
- Alternatives: a number per attempt in the row
- Why: same limit as for hints; needs a page left open during the reset
- Review later: no

### Two tabs at the same moment
- Chosen: each sends its total, the higher one is kept, so the number can be one too low
- Alternatives: send increases with an id per move
- Why: the points are the same, and a save sent twice must not count twice
- Review later: no

### Both services go live from one merge
- Chosen: one pull request
- Alternatives: `api` first, `web` after it is live
- Why: new pages against the old server only lack the wrong moves for those minutes; the browser keeps them and sends them at the next opening. A puzzle solved in between gives the old points
- Review later: no

## Risk

CAUTION: a new nullable column in production, nothing rewritten. The version before ignores `puzzleWrongs` and the column, so going back needs no order; it then settles puzzles as wrong again.

Plan review: by the author, no separate reviewer. Code review: 4 findings, 2 fixed, 2 recorded as decisions.

## Out of scope

Lesson and course puzzles (they give XP, no points); quizzes; changing scores already final.
