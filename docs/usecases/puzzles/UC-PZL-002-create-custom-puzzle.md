# UC-PZL-002: Create Custom Puzzle

**Module:** puzzles | **Actor:** Admin | **Priority:** P1
**Last Updated:** 2026-12-29

## Description
Admin adds a puzzle of their own to the pool.

## Preconditions
- Admin is signed in

## Main Flow
1. Admin clicks "Create puzzle" on "Puzzle reports"
2. Admin picks a way: "Enter moves", "From Lichess", "On a board" or "From a PGN"
3. Admin gives the position and the solution, themes and rating
4. App checks the position and the moves
5. System POSTs `/api/puzzles`, verifies the solution again and saves it

## Alternate Flows
- 2a. Lichess does not know the puzzle → 404 "Puzzle not found on Lichess"
- 4a. Position or move not legal → message; "Create puzzle" stays off
- 5a. The id exists already → 400

## Postconditions
- The puzzle is in `puzzles` with its source

## Business Rules
[SRS, section 6](../../requirements/srs.md#6-business-rules--validations): BR-008

## Related
- API: `POST /api/puzzles`, `GET /api/lichess/puzzle/:id`
- UI: `CreatePuzzleDialog.js`
