# UC-PSL-010: Solve Full Puzzle → Backend Persists Result and Score

**Module:** puzzle-solving
**Actor:** Student, System
**Last Updated:** 2026-12-29

## Description
After the student completes all moves in a puzzle, the system saves the result; the server works out the score.

## Preconditions
- Student has solved every required move in the puzzle
- Valid session/JWT present

## Main Flow
1. Student plays final correct move
2. System detects puzzle completion (no more engine replies pending)
3. Success UI shown (confetti / completion banner)
4. System calls `PUT /api/student-exercises/:id/attempt` with the puzzles that changed
5. Server keeps settled puzzles, adds the new ones, works out the score, returns the row
6. If all puzzles are done, the teacher can finalize the score (UC-WEX-005)

## Postconditions
- `student_exercises`: `puzzle_results`, `puzzle_hints`, `puzzle_wrongs` and `score` updated
- The puzzle is settled: it can be played again, but result, help and score stay

## Business Rules
- Points per puzzle: solved 1 point, solved after a hint 0.75, solved after a wrong move 0.5, solution opened, wrong or open 0
- Saving the same again, or something else for a settled puzzle, changes nothing
- Must be authenticated; when the session ends mid-solve the answer waits in the browser
- [SRS, section 6](../../requirements/srs.md#6-business-rules--validations): BR-009, BR-010, BR-013

## Related TCs
TC-PSL-010-01..04
