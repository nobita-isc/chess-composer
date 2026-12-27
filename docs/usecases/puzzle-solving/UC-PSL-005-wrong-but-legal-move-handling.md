# UC-PSL-005: Wrong-but-Legal Move Handling

**Module:** puzzle-solving
**Actor:** Student
**Last Updated:** 2026-05-03

## Description
Student plays a chess-legal move that is not the puzzle solution. Board shows feedback and snaps back.

## Preconditions
- Puzzle is open and interactive

## Main Flow
1. Student makes a legal move that does not match puzzle solution
2. System detects mismatch
3. Visual "wrong" feedback shown (red flash or shake)
4. Piece snaps back to origin after short delay
5. Student may try again (or use hint)

## Postconditions
- Board position unchanged
- Nothing is saved yet

## Business Rules
- Wrong moves cost no points while the student stays on the puzzle
- Leaving the puzzle unsolved after a wrong move settles it as wrong; the message says so. Closing or reloading the page is leaving too: it is settled the next time the exercise opens in that browser
- Snapback must complete before board accepts next input

## Related TCs
TC-PSL-005-01, TC-PSL-005-02, TC-PSL-005-03
