# UC-PZL-003: Report a Puzzle

**Module:** puzzles | **Actor:** Admin | **Priority:** P2
**Last Updated:** 2026-12-29

## Description
Admin marks a puzzle that has a problem.

## Preconditions
- Admin is signed in
- A generated puzzle is open

## Main Flow
1. Admin clicks "Report a problem"
2. Admin picks a reason and may add notes
3. System POSTs `/api/reports`
4. App says "Report sent"

## Alternate Flows
- 3a. Unknown reason or notes too long → 400
- 3b. Not an admin → 403; students cannot report puzzles

## Postconditions
- A pending report exists; the puzzle stays in the pool

## Business Rules
[SRS, section 6](../../requirements/srs.md#6-business-rules--validations): BR-025

## Related
- API: `POST /api/reports`
- UI: `GenerateView.js`
