# UC-PSL-005: Wrong-but-Legal Move Handling

**Module:** puzzle-solving
**Actor:** Student
**Last Updated:** 2026-12-29

## Description
Student plays a chess-legal move that is not the puzzle solution. The board takes it back, the app counts it.

## Preconditions
- Puzzle is open and interactive

## Main Flow
1. Student makes a legal move that does not match the solution and is not checkmate
2. The board takes the move back
3. The app counts the wrong move and saves the new number at once
4. The message says "Not the best move", how many wrong moves there are so far, and that the puzzle now gives 0.5 points at most
5. Student tries again, now or on a later visit, until the puzzle is solved

## Alternative Flows
- 1a. Another checkmate than the one in the solution → the puzzle is solved, nothing is counted as wrong
- 3a. No connection → the number waits on the device and is sent later (UC-PSL-010)
- 5a. Puzzle no longer counts (settled, graded, closed) → the message disappears after 3 seconds, nothing is counted

## Postconditions
- Board position unchanged
- `puzzle_wrongs` of this puzzle is one higher; the puzzle is still open

## Business Rules
- Solved after one or more wrong moves: 0.5 points, also with a hint
- Leaving or reloading keeps the puzzle open and the number of wrong moves
- The rule is shown on "My exercises" and under the buttons of the puzzle
- A puzzle that was settled as wrong before 2026-12-30 stays settled; a reset opens it again
- [SRS, section 6](../../requirements/srs.md#6-business-rules--validations): BR-009, BR-010, BR-012

## Related TCs
TC-PSL-005-01..07
