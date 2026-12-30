# UC-GAM-002: Analyze Games

**Module:** game-analysis | **Actor:** Admin, Student | **Priority:** P1
**Last Updated:** 2026-12-29

## Description
The engine rates every move of a game in the browser.

## Preconditions
- At least one game is in the list

## Main Flow
1. User clicks "Analyze" for a game, or "Analyze all"
2. App starts Stockfish in the browser and shows the percentage
3. App rates every move at depth 14
4. System PUTs `/api/game-analyses/:id/analysis`
5. The list shows the accuracy of White and Black

## Alternate Flows
- 2a. The engine does not start or stops → "Analysis failed"; the user can try again
- 4a. Saving fails → message; the game stays unanalyzed in the list
- User leaves the page → an analysis started from the list goes on while the app stays open; closing or reloading the app ends it

## Postconditions
- Status `done`; the game opens at once next time

## Related
- API: `PUT /api/game-analyses/:id/analysis`
- UI: `analysis-page.js`, `game-analyzer.js`
