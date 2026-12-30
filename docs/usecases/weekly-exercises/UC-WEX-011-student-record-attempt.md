# UC-WEX-011: Student Records Attempt

**Module:** weekly-exercises | **Actor:** Student | **Priority:** P0

## Description
What a student does is saved after every puzzle and every use of help.

## Preconditions
- Student authenticated
- `student_exercise` assigned to student

## Main Flow
1. Student solves a puzzle, uses help, or plays a wrong move
2. System PUTs `/api/student-exercises/:id/attempt` with `{ puzzleResults, puzzleHints, puzzleWrongs }`, empty for puzzles that did not change
3. Validates: puzzleResults `/^[01,]*$/`, puzzleHints `/^[012,]*$/`, puzzleWrongs `/^[0-9,]*$/`
4. Service keeps settled puzzles, adds the new ones and works out the score; a sent score is ignored
5. Returns 200 with updated assignment data

## Alternate Flows
- 4a. Exercise graded or closed → 400 "This exercise is already graded and can no longer be changed"
- 2a. No connection → kept on the device and sent later
- 3c. `puzzleResults` invalid chars → 400 "Invalid puzzleResults format"
- 3d. `puzzleHints` invalid chars → 400 "Invalid puzzleHints format"
- 3e. `puzzleWrongs` invalid chars → 400 "Invalid puzzleWrongs format"
- 4a. A result `0` without an opened solution comes from an older page: it counts as one wrong move, and the puzzle stays open

## Postconditions
- `student_exercises` attempt fields updated

## Business Rules
[SRS, section 6](../../requirements/srs.md#6-business-rules--validations): BR-010, BR-013, BR-014

## Related
- API: `PUT /api/student-exercises/:id/attempt`
- TCs: TC-WEX-011-01..07
