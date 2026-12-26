# Phase 05 — Review UI (board, move list, eval graph, summary)

**Priority:** High · **Status:** Pending · **Depends:** Phases 02, 04

The chess.com-style single-game review screen: interactive board with best-move arrows, classified
move list, eval/win% graph with key-moment markers, and a summary panel.

## Key insights
- Chessground config patterns: interactive `lessons/lesson-puzzle-player.js:76-91`; view-only
  `lessons/puzzle-composer.js:138-146`. Chessground supports `drawable.shapes` for arrows/highlights
  → use for best-move (green arrow) + played-move classification badge color.
- `getLegalMoves(chess)` from `shared/chess-puzzle-utils.js` for board dests when stepping.
- CSS: inline `STYLES` template-literal pattern (`lessons/video-manager-page.js`) + tokens in
  `public/css/styles.css`.

## Components (all `analysis/`, each <200 lines)
1. `analysis-board.js` — Chessground wrapper. `setPosition(fen, {lastMove, bestUci, orientation})`;
   draws played-move highlight + best-move arrow via `drawable.shapes`; orientation toggle.
2. `analysis-movelist.js` — renders moves in pairs with classification glyph/color
   (!!=brilliant, !=great, ★=best, etc.) per ply; click → `onSelect(ply)`; highlights current ply.
3. `eval-graph.js` — SVG/canvas line of Win% (white perspective) across plies; click → jump; render
   key-moment markers; current-ply indicator. No chart lib (KISS).
4. `analysis-summary.js` — accuracy W/B, category counts, and **key-moments list** with jump buttons +
   short reason ("Blunder — lost a rook", "Brilliant — sound sacrifice").
5. `analysis-review.js` — composition root. Holds review state (current ply), a chess.js instance
   stepped to ply, and the loaded analysis object. Controls: first/prev/next/last + ◀▶ arrow keys +
   flip board. Wires board + movelist + graph + summary.

## Flow
- Open game (`getGameAnalysis(id)`); if `status!=='done'` run Phase-02 analyzer with a progress bar
  (move N/total, cancelable), then `saveGameAnalysis(id, results)`; else load cached `analysis_json`.
- Stepping recomputes board FEN from ply (replay or stored per-move FEN) and updates all panels.

## Files
- **Create:** the 5 components above; styles inline or `analysis/analysis.css`.
- **Modify:** `analysis/analysis-page.js` (route into list vs review states — list in Phase 06).
- **Reference:** `lesson-puzzle-player.js`, `puzzle-composer.js`, `staticBoard.js`,
  `shared/chess-puzzle-utils.js`.

## Success criteria
- Open an analyzed game → board, classified move list, eval graph, summary all render and stay in sync
  while stepping. Best-move arrow shows; clicking a key moment jumps board+list+graph. Keyboard nav
  works. Flip board works.

## Risks
- Keep board/graph/movelist updates driven by a single `currentPly` source of truth to avoid desync.
