# Phase 02 — Analysis Pipeline + Classifier (pure logic)

**Priority:** Critical · **Status:** Pending · **Depends:** Phase 01

Turn a PGN game into a full analysis object: per-move eval, classification, accuracy, key moments.
Pure/testable modules — no DOM, no network.

## Key insights
- chess.js already parses PGN everywhere: `chess.loadPgn(pgn)`, `chess.history({verbose:true})`,
  `chess.move()`, `chess.fen()` (see `puzzles/CreatePuzzleDialog.js:607-644`).
- Reuse `shared/chess-puzzle-utils.js` (`uciMovesToSan`) to render engine `bestMove` (UCI) as SAN.
- Classification uses **Win% loss**, robust vs raw centipawns (Lichess method).

## Modules (all `packages/client/src/analysis/`, each <200 lines)
1. `eval-math.js` — pure functions:
   - `cpToWinPercent(cp)` = `50 + 50*(2/(1+exp(-0.00368208*cp)) - 1)` (clamp mate to ±~1000cp).
   - `accuracyFromWinDelta(d)` = `103.1668*exp(-0.04354*d) - 3.1669` (clamp 0–100).
   - Helpers: mate→cp, perspective flip (eval always from side-to-move).
2. `move-classifier.js` — `classify({ winBefore, winAfter, playedIsBest, secondBestWin, sacrifice,
   ply, evalBefore, evalAfter })` → one of `brilliant|great|best|excellent|good|book|inaccuracy|
   mistake|miss|blunder`. Bands on Win% loss (mover's perspective), e.g. best-match→`best`;
   `<2`→excellent; `<5`→good; `<10`→inaccuracy; `<20`→mistake; `≥20`→blunder. Overrides:
   - `brilliant`: sound material sacrifice (see `sacrifice-detector`) that stays favorable and the
     position wasn't already winning, and move is best/near-best.
   - `great`: state-changing only-good-move (losing→equal or equal→winning, and `secondBestWin` much
     worse) — i.e., the single move that holds the result.
   - `miss`: opponent left a big win on the table (large available swing) but player failed to take it
     while still ahead/equal.
   - `book`: opening phase (ply ≤ ~16) + near-best + |eval| small. Light heuristic (no opening DB).
3. `sacrifice-detector.js` — `detectSacrifice(chessBeforeMove, move)`: conservative material-count
   heuristic via chess.js (piece left hanging / net material given up over the immediate recapture)
   while eval stays good. False negatives acceptable.
4. `game-analyzer.js` — orchestrator:
   - Input PGN → positions array (FEN before each ply + played SAN/UCI).
   - For each: `engine.analyze(fen, {depth, multipv:2})`; compute winBefore (best line) and winAfter
     (eval after the *played* move, from a one-ply re-analysis or `info` of played move).
   - Build per-move record `{ ply, san, uci, fen, bestUci, bestSan, evalCp, winBefore, winAfter,
     classification, accuracyPct }`.
   - Aggregate: `accuracyWhite/Black` (mean of per-side move accuracies), category counts per side.
   - `keyMoments`: top-N moves by |Win% swing| ∪ all blunder/mistake/brilliant/great/miss, sorted by
     ply, each with a short reason label.
   - Emit `onProgress(done,total)`; support `cancel()`.

## Files
- **Create:** the 4 modules above.
- **Reuse:** `shared/chess-puzzle-utils.js`, chess.js.

## Success criteria
- Known game produces sane accuracy (~matches Lichess ballpark) and flags an obvious blunder.
- Classifier unit-tested on crafted positions (Phase 07): one case per category.

## Risks
- "winAfter" needs the eval of the *played* (often non-best) move. Cheapest correct approach: after
  playing the move, analyze the resulting position to depth-1/shallow and negate — document the chosen
  method. Avoid double full-depth searches per ply where possible (perf).
