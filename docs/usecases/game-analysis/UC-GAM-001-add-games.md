# UC-GAM-001: Add Games

**Module:** game-analysis | **Actor:** Admin, Student | **Priority:** P1
**Last Updated:** 2026-12-29

## Description
A user adds chess games to have them analyzed.

## Preconditions
- User is signed in

## Main Flow
1. User opens "Game analysis" and clicks "Add games"
2. User drops `.pgn` files or pastes PGN
3. System POSTs `/api/game-analyses/upload` or `/api/game-analyses`
4. The games are in the list with their players and result

## Alternate Flows
- 2a. Nothing chosen → "Choose a file or paste a PGN"
- 3a. No game can be read → 400 "No valid games found in PGN"
- 3b. More than 2 MB → 400
- 3c. More than 100 games → the first 100 are added

## Postconditions
- One row per game in `game_analyses`, status `pending`, owned by the user

## Business Rules
[SRS, section 6](../../requirements/srs.md#6-business-rules--validations): BR-024

## Related
- API: `POST /api/game-analyses`, `POST /api/game-analyses/upload`
- UI: `analysis-uploader.js`
