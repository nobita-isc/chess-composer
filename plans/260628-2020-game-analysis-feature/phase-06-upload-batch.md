# Phase 06 — Upload + Multi-Game Batch

**Priority:** Medium · **Status:** Pending · **Depends:** Phases 04, 05

Entry point: upload/paste PGN (single or many games, multiple files), see a library list with
summaries, queue/track batch analysis, open any game into the Phase-05 review screen.

## Key insights
- Multi-game PGN = several `[Event ...]` blocks concatenated; split server-side (Phase 03
  `pgn-header-parser.js`) and/or client-side before upload. chess.js parses each.
- Upload UI/progress: reuse `api/ApiClient.js` XHR pattern + uploader UX from
  `lessons/lesson-content-upload-dialog.js` / `video-manager-page.js`.

## Components (all `analysis/`)
1. `analysis-uploader.js` — drag-drop / file picker (accept `.pgn`, multiple) **and** a paste
   textarea. Calls `uploadPgnFiles` or `createGameAnalyses`; shows upload progress; on success
   refreshes the list.
2. `analysis-list.js` — library table of the user's games: White–Black, result, date, status
   (pending/done), accuracy W/B, blunder count. Row actions: Analyze, Open, Delete.
3. Batch runner in `analysis-page.js` — sequential queue over selected/all `pending` games: for each,
   run the Phase-02 analyzer (shared single engine instance — one analysis at a time), update a
   per-game progress indicator, `saveGameAnalysis`, then next. Cancelable; resumable (skips `done`).
4. `analysis-page.js` becomes the controller: state machine `list ⇄ review`; "＋ Upload" opens
   uploader; row "Open" mounts `analysis-review.js`.

## Flow
```
Upload N games → rows appear (status=pending)
  → "Analyze all" → queue runs games one-by-one (board engine reused), progress per row
  → status=done, accuracy populated
  → "Open" any game → review screen (cached analysis, instant)
```

## Files
- **Create:** `analysis/analysis-uploader.js`, `analysis/analysis-list.js`
- **Modify:** `analysis/analysis-page.js`
- **Reference:** `lessons/lesson-content-upload-dialog.js`, `lessons/video-manager-page.js`,
  `puzzles/CreatePuzzleDialog.js` (PGN paste handling, lines ~177-223, 607-644)

## Success criteria
- Upload a file with 3 games → 3 rows. "Analyze all" processes sequentially with visible progress;
  each finishes `done` with accuracy. Open any → review screen loads cached result instantly. Delete
  removes row + server record.

## Risks
- Long batches: one engine instance, sequential (avoid spawning many Workers / CPU thrash). Allow
  cancel + per-game retry. Persist after each game so a refresh doesn't lose completed work.
