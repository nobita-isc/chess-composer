# UC-GAM-003: Review a Game

**Module:** game-analysis | **Actor:** Admin, Student | **Priority:** P1
**Last Updated:** 2026-12-29

## Description
A user goes through a game and sees what was good and what was not.

## Preconditions
- The game is in the list; without an analysis it is analyzed first (UC-GAM-002)

## Main Flow
1. User clicks "Review"
2. App shows board, evaluation bar, move list, graph, accuracy and key moments
3. User selects a move by list, graph, buttons or keys
4. App shows the position, the category (for example Brilliant, Book, Mistake), and an explanation in Vietnamese
5. For a move that makes the position worse, the explanation adds the better move and the line of the opponent

## Alternate Flows
- User clicks "Analyze again" → the game is analyzed anew and replaces the saved analysis

## Postconditions
- The move list stays where it is when a move is clicked

## Related
- API: `GET /api/game-analyses/:id`
- UI: `analysis-review.js`, `analysis-movelist.js`, `move-explanation-vi.js`
