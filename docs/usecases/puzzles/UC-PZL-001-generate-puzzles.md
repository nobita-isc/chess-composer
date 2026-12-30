# UC-PZL-001: Generate Puzzles

**Module:** puzzles | **Actor:** Admin | **Priority:** P0
**Last Updated:** 2026-12-29

## Description
Admin gets puzzles by theme and rating, to use in an exercise.

## Preconditions
- Admin is signed in
- The puzzle database is loaded

## Main Flow
1. Admin opens "Generate"
2. Admin picks themes, a rating range and a number from 1 to 20
3. System POSTs `/api/puzzles/generate`
4. App shows a card per puzzle with position, side to move, theme and rating
5. Admin plays a puzzle, opens it on Lichess, or clicks "Export FEN list"

## Alternate Flows
- 2a. Number outside 1 to 20 → "Enter a number from 1 to 20"; the API answers 400
- 3a. Too few puzzles in the range → the range is widened by 200 on both sides
- 3b. Still nothing → "No puzzles match"

## Postconditions
- Nothing is saved until an exercise is created (UC-WEX-001)

## Related
- API: `POST /api/puzzles/generate`, `GET /api/themes`
- UI: `GenerateView.js`
