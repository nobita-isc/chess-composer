# UC-PPL-004: Wrong Move Snapback / No Progress Recorded

**Module:** puzzle-play
**Actor:** Student
**Last Updated:** 2026-12-29

## Description
Student plays a chess-legal but incorrect move; the piece snaps back and no partial progress is written to the backend.

## Preconditions
- Lesson puzzle open and interactive (UC-PPL-001)

## Main Flow
1. Student plays a legal move that is not the puzzle solution
2. Wrong-move visual feedback shown (red highlight / shake animation)
3. Piece snaps back to origin after ~500ms
4. No API write occurs for the wrong move
5. Student may retry, without a limit

## Postconditions
- Board position unchanged
- Backend not called mid-attempt (only on full completion)
- Wrong moves are not counted

## Business Rules
- No partial progress persisted for lesson puzzles (differs from weekly exercises, where leaving after a wrong move counts: UC-PSL-005)
- Snapback must fully complete before next input accepted
- Wrong moves change neither the completion nor the XP

## Related TCs
TC-PPL-004-01, TC-PPL-004-02
