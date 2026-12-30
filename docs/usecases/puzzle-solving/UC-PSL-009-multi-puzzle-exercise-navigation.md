# UC-PSL-009: Multi-Puzzle Exercise Navigation

**Module:** puzzle-solving
**Actor:** Student
**Last Updated:** 2026-12-29

## Description
Student navigates between multiple puzzles within the same exercise using previous/next controls.

## Preconditions
- Exercise contains ≥2 puzzles
- At least one puzzle is open

## Main Flow
1. Student completes or skips current puzzle
2. "Next Puzzle" button becomes active
3. Student clicks Next → board loads subsequent puzzle position
4. Student may click Previous to revisit earlier puzzles (a settled puzzle can be played again without changing the score)
5. Progress indicator updates (e.g., "Puzzle 2 of 4")

## Postconditions
- Active puzzle index updated
- A puzzle that is left unsolved stays open, also after a wrong move (UC-PSL-005)

## Business Rules
- Skipping a puzzle costs nothing
- [SRS, section 6](../../requirements/srs.md#6-business-rules--validations): BR-010, BR-012
- Final puzzle completion triggers UC-PSL-010

## Related TCs
TC-PSL-009-01..04
