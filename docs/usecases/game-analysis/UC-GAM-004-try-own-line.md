# UC-GAM-004: Try an Own Line

**Module:** game-analysis | **Actor:** Admin, Student | **Priority:** P2
**Last Updated:** 2026-12-29

## Description
A user tries another move than the one played in the game.

## Preconditions
- A game is open for review (UC-GAM-003)

## Main Flow
1. User plays a move on the board
2. App adds a line beside the move list and goes to the new position
3. App rates the move and explains it
4. User goes on with the line, or returns to the game by a click in the list

## Alternate Flows
- 1a. The move is the one of the game → the game goes on, no line
- 1b. A pawn reaches the last rank → "Promote to" asks for the piece; Cancel takes the move back
- 3a. The engine fails → "No evaluation"
- User removes the line

## Postconditions
- The game and its saved analysis stay as they were; lines are gone when the review closes

## Related
- UI: `review-lines.js`, `position-evaluator.js`, `promotion-dialog.js`
