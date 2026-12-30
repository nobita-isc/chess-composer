# UC-PZL-004: Handle Puzzle Reports

**Module:** puzzles | **Actor:** Admin | **Priority:** P1
**Last Updated:** 2026-12-29

## Description
Admin decides what happens with a reported puzzle.

## Preconditions
- Admin is signed in

## Main Flow
1. Admin opens "Puzzle reports" and sees the counts and 20 reports per page
2. Admin dismisses a report, edits the FEN, or blocks the puzzle
3. System PUTs `/api/reports/:id/dismiss`, `/api/puzzles/:id/fen` or `/api/puzzles/:id/block`
4. List and counts are updated

## Alternate Flows
- 2a. FEN not valid → "This is not a valid position"; "Save" stays off
- 2b. Puzzle is blocked → "Unblock" puts it back into the pool

## Postconditions
- A blocked puzzle is no longer generated
- An edited position replaces the original one

## Business Rules
[SRS, section 6](../../requirements/srs.md#6-business-rules--validations): BR-025

## Related
- API: `/api/reports`, `/api/puzzles/:id/block`, `/api/puzzles/:id/unblock`, `/api/puzzles/:id/fen`
- UI: `AdminPanel.js`
