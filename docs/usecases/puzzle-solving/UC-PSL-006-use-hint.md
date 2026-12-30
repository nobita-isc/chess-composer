# UC-PSL-006: Use Hint (Reveal Correct Move)

**Module:** puzzle-solving
**Actor:** Student
**Last Updated:** 2026-12-29

## Description
Student asks for a hint: the app names the piece to move and records that this puzzle had help.

## Preconditions
- Puzzle is open and interactive
- Student has not yet solved current move

## Main Flow
1. Student clicks "Hint"
2. On the first hint of a puzzle that still counts, the app asks: 0.75 points instead of 1. Cancel costs nothing. After a wrong move it does not ask, because the hint costs nothing more
3. System saves the hint at once and says which piece to look at
4. Student goes on solving

## Postconditions
- `puzzle_hints` of this puzzle is 1, also after a reload

## Business Rules
- More hints on the same puzzle cost nothing more
- "Solution" asks too; it gives the puzzle 0 points and settles it (`puzzle_hints` 2, result 0)
- On a settled puzzle help is free and not recorded
- Hint does not auto-play the move; student must still execute it
- [SRS, section 6](../../requirements/srs.md#6-business-rules--validations): BR-009, BR-011

## Related TCs
TC-PSL-006-01..05
