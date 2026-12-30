# UC-PPL-003: Solve Multi-Challenge Composed Puzzle (Composer-Built)

**Module:** puzzle-play
**Actor:** Student
**Last Updated:** 2026-12-29

## Description
Student solves a lesson puzzle composed of multiple sequential challenges built by admin in the puzzle composer.

## Preconditions
- Puzzle content item open (UC-PPL-001)
- Puzzle has ≥2 challenges in sequence

## Main Flow
1. Student solves challenge 1 (correct move sequence)
2. Success feedback shown; board transitions to challenge 2 position
3. Repeat for each challenge
4. When all challenges are solved in this visit, System PUTs `/api/my/content/:id/complete`
5. Progress indicator updates between challenges (e.g., "Challenge 2 of 3")

## Postconditions
- The item is finished once, after its last puzzle, and gives its XP

## Business Rules
- Each challenge is an independent FEN + solution line
- Failing challenge N does not reset challenges 1..N-1
- Student must solve all challenges in one visit; solved ones are not kept when the item is left
- [SRS, section 6](../../requirements/srs.md#6-business-rules--validations): BR-019

## Related TCs
TC-PPL-003-01, TC-PPL-003-02, TC-PPL-003-03
