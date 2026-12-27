---
title: "Game review: evaluation bar, own lines, fuller comments"
status: completed
size: M
human_effort: 1-2h
created: 2026-12-27
---

# Game review: evaluation bar, own lines, fuller comments

## Requirements
- R1 Clicking a move, or stepping with the keys, keeps the move visible and never throws the list back to the top.
- R2 A vertical bar left of the board shows the current position: White's share at White's side of the board, turns with Flip, with the evaluation in pawns (`1.2`), mate (`M3`) or the result after checkmate (`1-0`, `0-1`).
- R3 On any position the user can play any legal move by drag or by two clicks, for the side to move, promotion included (choice of piece).
  - The next move of the game steps on in the game. Any other move starts a line.
  - Several lines can exist. Playing another move in the middle of a line makes a second line with the same beginning, so nothing is lost.
  - Lines are shown in the move list under the move they replace, can be clicked, stepped through and removed. The game itself never changes.
  - Each move of a line is rated by the engine; bar, best-move arrow and comment work as in the game.
- R4 When a move lowers the mover's win chance by 5 points or more, the comment also says, in Vietnamese: the opponent's best reply and what it does (capture, check, mate, attack on several pieces), the numbered line that follows, which pieces each side wins in it, and what the best move would have kept.
- R5 Analyses saved before this change show the bar, lines and fuller comments without a new analysis.
- R6 A move that gives checkmate counts as 100% for the mover (today 0%).

## Decisions
### Lines are not saved
- Chosen: kept while the review is open. Alternatives: store them with the game. Why: not asked; saving needs a storage format and rules for who may change it. Review later: yes
### Facts only in the comment
- Chosen: sentences built from the engine line with chess.js. Alternatives: a language model. Why: no cost, no made-up claims. Review later: no
### Strong moves are never "worse"
- Chosen: R4 does not apply to the engine's own choice or a move rated best, great or brilliant. Why: chances before and after come from two searches and can differ a few points for the same line. Review later: no
### No result when the line does not prove one
- Chosen: unfinished exchanges, promotions and unknown recaptures get no material sentence. Review later: no
### Reply line of old analyses
- Chosen: the best line stored with the next move is the opponent's best reply; new analyses store `replySan` themselves. Review later: no
### Ratings in a line
- Chosen: no "book" rating, which only means "early in the game". Review later: no
### Saved analyses
- Chosen: `saved-analysis.js` repairs them on load (checkmate ratings, accuracy, reply lines, White's chance at the start) and saves the repaired numbers. They hold rounded chances, so the bar shows `10+` instead of a mate count. Review later: no
### Shared engine
- Chosen: closing a review drops its waiting requests and never stops the engine, which may be working for "Analyze all". After a timeout the next search waits for the old one to end. Review later: no
### Plan review: 1 round, 10 findings added to this plan
### Design
- Chosen: the local GameReview artboard gets the bar and the longer comment, because the user asked for both after it was drawn. Review later: yes (the shared artifact)

## Changes (packages/client)
- `src/analysis/analysis-movelist.js`: `.ct-moves` is positioned, so `offsetTop` is already relative to it: drop the subtraction (R1). Draw lines; `setCurrent({ ply, line, index })`.
- `src/analysis/review-lines.js` (new, no DOM): where the user is and which lines exist: `go`, `goLine`, `step`, `toEnd`, `play(uci)`, `remove`, `current()`.
- `src/analysis/eval-bar.js` (new): the bar. Old records have only `winWhiteAfter`: the pawn value is computed back from it.
- `src/analysis/analysis-board.js`: legal moves for the side to move, `onMove(uci)`, promotion dialog.
- `src/analysis/move-explanation-vi.js` (new, no DOM): sentences of R4. A capture count stops at the last position after which the line has no capture, so half of an exchange is never reported. It starts with the played move's own capture. When these sentences show, they replace the general text of the rating; the best move is left out when it was played.
- `src/analysis/commentary-vi.js`, `analysis-verdict.js` (new, moved out of the review): show them.
- `src/analysis/game-analyzer.js`: `recordMove()` shared by game and lines; stores `evalWhite`, `replySan`, `replyUci`; `(none)` is no best move.
- `src/analysis/eval-math.js`: mate 0 means the side to move is mated (R6).
- `src/analysis/stockfish-engine.js`: `analyze` waits for its turn instead of refusing, because "Analyze all" can still run while a review is open.
- `src/analysis/saved-analysis.js`, `move-number.js` (new): repair of old records; number and side from the position, also when Black starts.
- `src/analysis/position-evaluator.js` (new): evaluates positions for lines, remembers them, stops when the review closes.
- `src/analysis/analysis-review.js`, `analysis-page.js`, `public/css/design/analysis.css`.
- `e2e/design-fidelity` sample and the local GameReview artboard.

## Tests
- Unit: move list scrolling (R1), review lines (R3), eval bar (R2, R5), explanations incl. mate, unfinished exchange and Black to move (R4), mate at the end (R6), engine queue.
- Browser with the real engine: scroll position after a click deep in a long game, play a different move, see bar, comment and line, remove it, promotion.
- Design checks for the review screen.

## Risks
- Chessground needs its cached bounds cleared after layout changes (see `shared/interactive-puzzle-board.js`).
- While the engine loads the comment says so; when it fails the move stays playable and a later visit tries again. The last move of a saved game has no reply line: it is asked for when shown.
- Engine answers may arrive after the user moved on or closed the review: results are attached to the move, never to the screen.

## Known limit
- Lines are played by mouse or touch, not by keyboard.

## Out of scope
- Saving lines, changing how game moves are classified, translating the screen.
