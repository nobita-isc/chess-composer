# Phase 01 — Engine Integration (Stockfish WASM Worker)

**Priority:** Critical · **Status:** Pending · **Depends:** none

Bundle Stockfish WASM locally and expose a clean async UCI wrapper. Revives the proven blob-Worker
approach in `core/ChessEngine.js` (full UCI, CDN) but loads the engine from a **local static URL** so
it works offline / under PWA.

## Key insights
- `core/ChessEngine.js` already implements UCI (`uci`/`isready`/`position fen`/`go depth`/parse
  `bestmove` + `info score cp|mate`). Reuse its parsing; swap the CDN URL for a local file.
- `core/ChessEngineV2.js` is broken (`import('stockfish')`, dep not installed) — **delete it**.
- Use **single-threaded lite** build → no `SharedArrayBuffer`, no COOP/COEP header changes on the
  Hono server / Vite dev server.

## Steps
1. Add Stockfish WASM. Install `stockfish` npm in client **or** vendor the lite single-threaded
   `.js` + `.wasm` into `packages/client/public/engine/`. Prefer vendoring to `public/engine/` →
   served at `/engine/...`, no Vite worker/wasm bundling needed (matches old CDN-URL pattern).
2. Create `packages/client/src/analysis/stockfish-engine.js` (<200 lines):
   - `init()` — spawn `new Worker('/engine/stockfish.js')`, handshake `uci`→`uciok`, `isready`→`readyok`.
   - `analyze(fen, { depth=15, multipv=1 })` → `Promise<{ bestMove, evalCp, mate, pv, lines[] }>`.
     Event-driven (resolve on `bestmove`), **not** polling/time-based (fix vs V2). Track last
     `info ... multipv k ... score cp/mate ... pv ...` per line.
   - `setOption(name, value)`, `stop()`, `quit()`, `isReady`. Queue commands; one analysis at a time.
3. Smoke test: analyze startpos + a mate-in-1 FEN; assert bestMove + score parse correctly.

## Files
- **Create:** `packages/client/src/analysis/stockfish-engine.js`, `packages/client/public/engine/*`
- **Delete:** `packages/client/src/core/ChessEngineV2.js` (broken). Optionally retire `ChessEngine.js`
  after the new wrapper subsumes it (it's unused).
- **Reference:** `packages/client/src/core/ChessEngine.js` (UCI parsing), `vite.config.js` (PWA glob —
  ensure `engine/*` cached for offline).

## Success criteria
- `analyze(startFen, {depth:12})` resolves with a legal `bestMove` and numeric `evalCp` in browser.
- multipv=2 returns 2 ranked lines. No CDN dependency. Works in `npm run dev` and built PWA.

## Risks
- Vite PWA may try to precache the large `.wasm`; add a `globPatterns`/`maximumFileSizeToCacheInBytes`
  tweak or exclude and lazy-cache. Lite build (~7MB) keeps this manageable.
