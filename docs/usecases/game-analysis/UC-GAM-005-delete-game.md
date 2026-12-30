# UC-GAM-005: Delete a Game

**Module:** game-analysis | **Actor:** Admin, Student | **Priority:** P2
**Last Updated:** 2026-12-29

## Description
A user removes a game with its analysis.

## Preconditions
- The game is in the list

## Main Flow
1. User clicks "Delete"
2. App asks for confirmation
3. System DELETEs `/api/game-analyses/:id`
4. The game is gone from the list

## Alternate Flows
- 2a. Cancel → nothing changes
- 3a. Game of another user → 403; an admin may delete every game

## Postconditions
- The row in `game_analyses` is gone and cannot be restored

## Related
- API: `DELETE /api/game-analyses/:id`
- UI: `analysis-list.js`
