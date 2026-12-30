# UC-PPL-002: Solve Single-Challenge Lesson Puzzle

**Module:** puzzle-play
**Actor:** Student
**Last Updated:** 2026-12-29

## Description
Student solves a lesson puzzle that has exactly one challenge (one move sequence to find).

## Preconditions
- Puzzle content item open (UC-PPL-001)
- Puzzle has a single challenge/solution line

## Main Flow
1. Student makes correct move(s) in the solution line
2. Engine replies play automatically after each correct student move
3. Final correct move played → success state shown (banner/animation)
4. System PUTs `/api/my/content/:id/complete`
5. The item is finished and gives its XP

## Postconditions
- `lesson_progress` has the item as finished
- The item shows as finished on the next visit; the puzzle can be solved again

## Business Rules
- Progress write only on full completion, not partial
- Lesson puzzles have no score: wrong moves and hints are free and not recorded
- [SRS, section 6](../../requirements/srs.md#6-business-rules--validations): BR-019

## Related TCs
TC-PPL-002-01, TC-PPL-002-02
